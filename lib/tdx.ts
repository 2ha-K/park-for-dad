import { distanceInMeters, type Coordinate } from './geo'
import { findCitiesNear } from './city-lookup'
import type { ParkingPlace, ParkingType } from '@/types/parking'

const API_ROOT = 'https://tdx.transportdata.tw/api/basic/v1/Parking'
const TOKEN_URL = 'https://tdx.transportdata.tw/auth/realms/TDXConnect/protocol/openid-connect/token'

type UnknownRecord = Record<string, unknown>
type TokenCache = { value: string; expiresAt: number }
let tokenCache: TokenCache | null = null

function text(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) return value.trim()
  if (value && typeof value === 'object') {
    const record = value as UnknownRecord
    return text(record.Zh_tw) ?? text(record.ZhTw) ?? text(record.En)
  }
  return null
}

function number(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null
}

function position(record: UnknownRecord, type: ParkingType): Coordinate | null {
  const candidate = (type === 'off_street'
    ? record.CarParkPosition
    : record.ParkingSegmentPosition ?? record.SegmentPosition) as UnknownRecord | undefined
  const lat = Number(candidate?.PositionLat ?? record.PositionLat)
  const lng = Number(candidate?.PositionLon ?? candidate?.PositionLng ?? record.PositionLon)
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < 20 || lat > 27 || lng < 117 || lng > 124) return null
  return { lat, lng }
}

function list(payload: unknown, keys: string[]): UnknownRecord[] {
  if (Array.isArray(payload)) return payload as UnknownRecord[]
  if (!payload || typeof payload !== 'object') return []
  const record = payload as UnknownRecord
  for (const key of keys) if (Array.isArray(record[key])) return record[key] as UnknownRecord[]
  return []
}

function getId(record: UnknownRecord, type: ParkingType) {
  const raw = type === 'off_street'
    ? record.CarParkID ?? record.CarParkCode
    : record.ParkingSegmentID ?? record.SegmentID
  return String(raw ?? '')
}

function availabilityMap(payload: unknown, type: ParkingType) {
  const rows = list(payload, ['ParkingAvailabilities', 'ParkingSegmentAvailabilities'])
  return new Map(rows.map((row) => [getId(row, type), row]))
}

function rateMap(payload: unknown, type: ParkingType) {
  const rows = list(payload, ['ParkingRates', 'ParkingSegmentRates'])
  return new Map(rows.map((row) => [getId(row, type), row]))
}

function formatRate(value: unknown): string | null {
  const direct = text(value)
  if (direct) return direct
  if (!Array.isArray(value)) return null
  return value
    .map((item) => {
      if (!item || typeof item !== 'object') return null
      const row = item as UnknownRecord
      return text(row.Description) ?? text(row.RateDescription) ?? text(row.ChargeDescription)
    })
    .filter(Boolean)
    .join('、') || null
}

function freshness(updatedAt: string | null): ParkingPlace['freshness'] {
  if (!updatedAt) return 'unknown'
  const timestamp = Date.parse(updatedAt)
  if (!Number.isFinite(timestamp)) return 'unknown'
  return Date.now() - timestamp <= 15 * 60 * 1000 ? 'live' : 'stale'
}

export function normalizePlaces(
  basicPayload: unknown,
  availabilityPayload: unknown,
  ratePayload: unknown,
  type: ParkingType,
  center: Coordinate,
): ParkingPlace[] {
  const basics = list(basicPayload, type === 'off_street' ? ['CarParks'] : ['ParkingSegments'])
  const availabilities = availabilityMap(availabilityPayload, type)
  const rates = rateMap(ratePayload, type)

  return basics.flatMap((basic) => {
    const id = getId(basic, type)
    const coordinates = position(basic, type)
    if (!id || !coordinates) return []
    const available = availabilities.get(id) ?? {}
    const rate = rates.get(id) ?? {}
    const updatedAt = text(available.UpdateTime) ?? text(basic.UpdateTime)
    const name = text(basic.CarParkName ?? basic.ParkingSegmentName) ?? (type === 'off_street' ? '未命名停車場' : '路邊停車區')
    return [{
      id: `${type}:${id}`,
      type,
      name,
      position: coordinates,
      distanceMeters: distanceInMeters(center, coordinates),
      address: text(basic.Address) ?? text(basic.RoadName),
      totalSpaces: number(available.TotalSpaces ?? basic.TotalSpaces ?? basic.ParkingSpaces),
      availableSpaces: number(available.AvailableSpaces ?? available.AvailableCarSpaces),
      serviceHours: text(basic.ServiceTime ?? basic.OperationTime),
      rateDescription: formatRate(rate.Rates ?? rate.FareDescription ?? basic.FareDescription),
      updatedAt,
      freshness: freshness(updatedAt),
    } satisfies ParkingPlace]
  })
}

async function getToken() {
  if (tokenCache && tokenCache.expiresAt > Date.now() + 30_000) return tokenCache.value
  const clientId = process.env.TDX_CLIENT_ID
  const clientSecret = process.env.TDX_CLIENT_SECRET
  if (!clientId || !clientSecret) throw new Error('TDX_NOT_CONFIGURED')
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: clientId, client_secret: clientSecret }),
    cache: 'no-store',
  })
  if (!response.ok) throw new Error(`TDX_AUTH_${response.status}`)
  const payload = await response.json() as { access_token: string; expires_in?: number }
  tokenCache = { value: payload.access_token, expiresAt: Date.now() + (payload.expires_in ?? 900) * 1000 }
  return payload.access_token
}

async function getJson(path: string, revalidate: number) {
  const token = await getToken()
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await fetch(`${API_ROOT}${path}?%24format=JSON`, {
      headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
      next: { revalidate },
    })
    if (response.ok) return response.json()
    const retryable = response.status === 429 || response.status >= 500
    if (!retryable || attempt === 2) throw new Error(`TDX_${response.status}`)
    await new Promise((resolve) => setTimeout(resolve, 250 * (2 ** attempt)))
  }
  throw new Error('TDX_UNAVAILABLE')
}

const paths = {
  off_street: {
    basic: (city: string) => `/OffStreet/CarPark/City/${city}`,
    availability: (city: string) => `/OffStreet/ParkingAvailability/City/${city}`,
    rate: (city: string) => `/OffStreet/ParkingRate/City/${city}`,
  },
  on_street: {
    basic: (city: string) => `/OnStreet/ParkingSegment/City/${city}`,
    availability: (city: string) => `/OnStreet/ParkingSegmentAvailability/City/${city}`,
    rate: (city: string) => `/OnStreet/ParkingSegmentRate/City/${city}`,
  },
} as const

export async function fetchNearbyParking(center: Coordinate, radius: number) {
  const cities = findCitiesNear(center, radius)
  const warnings: string[] = []
  if (!cities.length) return { places: [], warnings: ['目前位置找不到對應的縣市資料。'] }

  const groups: ParkingPlace[][] = []
  for (const city of cities) {
    for (const type of ['off_street', 'on_street'] as const) {
      const endpoint = paths[type]
      let basicPayload: unknown
      try {
        basicPayload = await getJson(endpoint.basic(city.code), 21_600)
      } catch {
        warnings.push(`${city.name}的${type === 'off_street' ? '停車場' : '路邊停車'}資料暫時無法取得。`)
        groups.push([])
        continue
      }
      const details = await Promise.allSettled([
        getJson(endpoint.availability(city.code), 60),
        getJson(endpoint.rate(city.code), 21_600),
      ])
      if (details[0].status === 'rejected') warnings.push(`${city.name}的即時空位暫時未提供。`)
      if (details[1].status === 'rejected') warnings.push(`${city.name}的收費資料暫時未提供。`)
      groups.push(normalizePlaces(
        basicPayload,
        details[0].status === 'fulfilled' ? details[0].value : [],
        details[1].status === 'fulfilled' ? details[1].value : [],
        type,
        center,
      ))
    }
  }

  const unique = new Map<string, ParkingPlace>()
  groups.flat().filter((place) => place.distanceMeters <= radius).forEach((place) => unique.set(place.id, place))
  const nearby = [...unique.values()].sort((a, b) => a.distanceMeters - b.distanceMeters)
  const offStreet = nearby.filter((place) => place.type === 'off_street').slice(0, 30)
  const onStreet = nearby.filter((place) => place.type === 'on_street').slice(0, 30)
  return {
    places: [...offStreet, ...onStreet].sort((a, b) => a.distanceMeters - b.distanceMeters),
    warnings: [...new Set(warnings)],
  }
}

export function resetTokenCacheForTests() {
  tokenCache = null
}
