import { distanceInMeters, type Coordinate } from './geo'
import { findCitiesNear } from './city-lookup'
import type { ParkingPlace, ParkingSpotStatus, ParkingType } from '@/types/parking'

const API_ROOT = 'https://tdx.transportdata.tw/api/basic/v1/Parking'
const TOKEN_URL = 'https://tdx.transportdata.tw/auth/realms/TDXConnect/protocol/openid-connect/token'

type UnknownRecord = Record<string, unknown>
type TokenCache = { value: string; expiresAt: number }
type JsonCache = { value: unknown; expiresAt: number }
let tokenCache: TokenCache | null = null
let tokenRequest: Promise<string> | null = null
const jsonCache = new Map<string, JsonCache>()
const pendingJson = new Map<string, Promise<unknown>>()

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

function payloadUpdateTime(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null
  const record = payload as UnknownRecord
  return text(record.DataCollectTime ?? record.UpdateTime ?? record.SrcUpdateTime)
}

function getId(record: UnknownRecord, type: ParkingType) {
  const raw = type === 'off_street'
    ? record.CarParkID ?? record.CarParkCode
    : record.ParkingSegmentID ?? record.SegmentID
  return String(raw ?? '')
}

function spotId(record: UnknownRecord) {
  return String(record.ParkingSpotID ?? '')
}

function carSpaceCount(value: unknown): number | null {
  if (!Array.isArray(value)) return number(value)
  const counts = value
    .filter((item): item is UnknownRecord => Boolean(item) && typeof item === 'object')
    .filter((item) => Number(item.SpaceType) === 0 || Number(item.SpaceType) === 1)
    .map((item) => number(item.NumberOfSpaces ?? item.TotalSpaces))
    .filter((item): item is number => item !== null)
  return counts.length ? counts.reduce((sum, item) => sum + item, 0) : null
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
  const batchUpdatedAt = payloadUpdateTime(availabilityPayload) ?? payloadUpdateTime(basicPayload)

  return basics.flatMap((basic) => {
    const id = getId(basic, type)
    const coordinates = position(basic, type)
    if (!id || !coordinates) return []
    const available = availabilities.get(id) ?? {}
    const rate = rates.get(id) ?? {}
    const updatedAt = text(available.DataCollectTime ?? available.UpdateTime ?? available.SrcUpdateTime)
      ?? text(basic.DataCollectTime ?? basic.UpdateTime ?? basic.SrcUpdateTime)
      ?? batchUpdatedAt
    const name = text(basic.CarParkName ?? basic.ParkingSegmentName) ?? (type === 'off_street' ? '未命名停車場' : '路邊停車區')
    return [{
      id: `${type}:${id}`,
      type,
      entityKind: type === 'off_street' ? 'off_street' : 'on_street_segment',
      segmentId: type === 'on_street' ? id : null,
      spotStatus: null,
      name,
      position: coordinates,
      distanceMeters: distanceInMeters(center, coordinates),
      address: text(basic.Address) ?? text(basic.RoadName),
      totalSpaces: number(available.TotalSpaces) ?? number(basic.TotalSpaces) ?? carSpaceCount(basic.ParkingSpaces),
      availableSpaces: number(available.AvailableSpaces ?? available.AvailableCarSpaces),
      serviceHours: text(basic.ServiceTime ?? basic.OperationTime),
      rateDescription: formatRate(rate.Rates ?? rate.FareDescription ?? basic.FareDescription),
      updatedAt,
      spotUpdatedAt: null,
      freshness: freshness(updatedAt),
    } satisfies ParkingPlace]
  })
}

function normalizedSpotStatus(record: UnknownRecord): ParkingSpotStatus {
  const serviceStatus = Number(record.ServiceStatus)
  if (serviceStatus === 0 || serviceStatus === 2 || Number(record.DeviceStatus) !== 1) return 'unknown'
  if (Number(record.SpotStatus) === 2) return 'available'
  if (Number(record.SpotStatus) === 1) return 'occupied'
  return 'unknown'
}

export function normalizeParkingSpots(
  staticPayload: unknown,
  availabilityPayload: unknown,
  segments: ParkingPlace[],
  center: Coordinate,
): ParkingPlace[] {
  const statics = list(staticPayload, ['ParkingSegmentSpots'])
  const liveRows = list(availabilityPayload, ['CurbSpotParkingAvailabilities'])
  const liveById = new Map(liveRows.map((row) => [spotId(row), row]))
  const batchUpdatedAt = payloadUpdateTime(availabilityPayload) ?? payloadUpdateTime(staticPayload)
  const segmentById = new Map(
    segments
      .filter((segment) => segment.entityKind === 'on_street_segment' && segment.segmentId)
      .map((segment) => [segment.segmentId as string, segment]),
  )

  return statics.flatMap((spot) => {
    const id = spotId(spot)
    const segmentId = String(spot.ParkingSegmentID ?? '')
    const spaceType = Number(spot.SpaceType)
    if (!id || !segmentId || (spaceType !== 0 && spaceType !== 1)) return []
    const spotPosition = position({ ParkingSegmentPosition: spot.Position }, 'on_street')
    if (!spotPosition) return []

    const segment = segmentById.get(segmentId)
    const live = liveById.get(id)
    const status = live ? normalizedSpotStatus(live) : 'unknown'
    const spotUpdatedAt = live
      ? text(live.DataCollectTime ?? live.UpdateTime ?? live.SrcUpdateTime)
      : null
    const updatedAt = batchUpdatedAt
    const segmentName = segment?.name ?? '路邊停車區'
    return [{
      id: `on_street_spot:${id}`,
      type: 'on_street',
      entityKind: 'on_street_spot',
      segmentId,
      spotStatus: status,
      name: `${segmentName}・路邊車格`,
      position: spotPosition,
      distanceMeters: distanceInMeters(center, spotPosition),
      address: segment?.address ?? segmentName,
      totalSpaces: 1,
      availableSpaces: status === 'available' ? 1 : status === 'occupied' ? 0 : null,
      serviceHours: segment?.serviceHours ?? null,
      rateDescription: segment?.rateDescription ?? null,
      updatedAt,
      spotUpdatedAt,
      freshness: freshness(spotUpdatedAt ?? updatedAt),
    } satisfies ParkingPlace]
  })
}

export function onlyAvailableParkingSpots(spots: ParkingPlace[]) {
  return spots.filter((spot) => spot.entityKind === 'on_street_spot' && spot.spotStatus === 'available')
}

async function getToken() {
  if (tokenCache && tokenCache.expiresAt > Date.now() + 30_000) return tokenCache.value
  if (tokenRequest) return tokenRequest
  tokenRequest = requestToken()
  try {
    return await tokenRequest
  } finally {
    tokenRequest = null
  }
}

async function requestToken() {
  const clientId = process.env.TDX_CLIENT_ID
  const clientSecret = process.env.TDX_CLIENT_SECRET
  if (!clientId || !clientSecret) throw new Error('TDX_NOT_CONFIGURED')
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: clientId, client_secret: clientSecret }),
    cache: 'no-store',
    signal: AbortSignal.timeout(6_000),
  })
  if (!response.ok) throw new Error(`TDX_AUTH_${response.status}`)
  const payload = await response.json() as { access_token: string; expires_in?: number }
  tokenCache = { value: payload.access_token, expiresAt: Date.now() + (payload.expires_in ?? 900) * 1000 }
  return payload.access_token
}

async function getJson(path: string, revalidate: number) {
  const cached = jsonCache.get(path)
  if (cached && cached.expiresAt > Date.now()) return cached.value
  const pending = pendingJson.get(path)
  if (pending) return pending

  const request = fetchJson(path, revalidate)
  pendingJson.set(path, request)
  try {
    return await request
  } catch (error) {
    if (cached) return cached.value
    throw error
  } finally {
    pendingJson.delete(path)
  }
}

async function fetchJson(path: string, revalidate: number) {
  let token = await getToken()
  for (let attempt = 0; attempt < 3; attempt += 1) {
    let response: Response
    try {
      response = await fetch(`${API_ROOT}${path}?%24format=JSON`, {
        headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
        cache: 'no-store',
        signal: AbortSignal.timeout(10_000),
      })
    } catch (error) {
      if (attempt === 2) throw error
      await new Promise((resolve) => setTimeout(resolve, 1_000 * (attempt + 1)))
      continue
    }
    if (response.ok) {
      const value = await response.json()
      jsonCache.set(path, { value, expiresAt: Date.now() + revalidate * 1000 })
      return value
    }
    if (response.status === 401 && attempt < 2) {
      tokenCache = null
      token = await getToken()
      continue
    }
    const retryable = response.status === 429 || response.status >= 500
    if (!retryable || attempt === 2) throw new Error(`TDX_${response.status}`)
    const retryAfter = Number(response.headers.get('retry-after'))
    const requestedDelay = Number.isFinite(retryAfter) && retryAfter > 0
      ? retryAfter * 1000
      : 1_500 * (attempt + 1)
    const delay = Math.min(requestedDelay, 8_000)
    await new Promise((resolve) => setTimeout(resolve, delay))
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
    spot: (city: string) => `/OnStreet/ParkingSpot/City/${city}`,
    spotAvailability: (city: string) => `/OnStreet/ParkingSpotAvailability/City/${city}`,
  },
} as const

export async function settleInBatches(tasks: Array<() => Promise<unknown>>, batchSize = 4) {
  const results: PromiseSettledResult<unknown>[] = []
  for (let index = 0; index < tasks.length; index += batchSize) {
    results.push(...await Promise.allSettled(tasks.slice(index, index + batchSize).map((task) => task())))
  }
  return results
}

export async function fetchNearbyParking(center: Coordinate, radius: number) {
  const cities = findCitiesNear(center, radius)
  const warnings: string[] = []
  if (!cities.length) return { places: [], warnings: ['目前位置找不到對應的縣市資料。'] }

  const groups: ParkingPlace[][] = []
  for (const city of cities) {
    const results = await settleInBatches([
      () => getJson(paths.off_street.basic(city.code), 21_600),
      () => getJson(paths.off_street.availability(city.code), 60),
      () => getJson(paths.off_street.rate(city.code), 21_600),
      () => getJson(paths.on_street.basic(city.code), 21_600),
      () => getJson(paths.on_street.availability(city.code), 60),
      () => getJson(paths.on_street.rate(city.code), 21_600),
      () => getJson(paths.on_street.spot(city.code), 21_600),
      () => getJson(paths.on_street.spotAvailability(city.code), 60),
    ])
    const value = (index: number) => results[index].status === 'fulfilled' ? results[index].value : []

    if (results[0].status === 'rejected') warnings.push(`${city.name}的停車場資料暫時無法取得。`)
    if (results[1].status === 'rejected') warnings.push(`${city.name}的停車場即時空位暫時未提供。`)
    if (results[2].status === 'rejected') warnings.push(`${city.name}的停車場收費資料暫時未提供。`)
    const offStreet = results[0].status === 'fulfilled'
      ? normalizePlaces(value(0), value(1), value(2), 'off_street', center)
      : []
    groups.push(offStreet)

    if (results[3].status === 'rejected') warnings.push(`${city.name}的路邊停車資料暫時無法取得。`)
    if (results[4].status === 'rejected') warnings.push(`${city.name}的路段即時空位暫時未提供。`)
    if (results[5].status === 'rejected') warnings.push(`${city.name}的路段收費資料暫時未提供。`)
    const segments = results[3].status === 'fulfilled'
      ? normalizePlaces(value(3), value(4), value(5), 'on_street', center)
      : []
    groups.push(segments)

    if (results[6].status === 'rejected') warnings.push(`${city.name}的路邊停車格座標暫時未提供。`)
    if (results[7].status === 'rejected') warnings.push(`${city.name}的路邊停車格狀態暫時未提供。`)
    if (results[6].status === 'fulfilled') {
      const spots = onlyAvailableParkingSpots(normalizeParkingSpots(value(6), value(7), segments, center))
      const spotsBySegment = new Map<string, ParkingPlace[]>()
      spots.forEach((spot) => {
        if (!spot.segmentId) return
        const group = spotsBySegment.get(spot.segmentId) ?? []
        group.push(spot)
        spotsBySegment.set(spot.segmentId, group)
      })
      const knownSegmentIds = new Set(segments.map((segment) => segment.segmentId).filter(Boolean))
      spotsBySegment.forEach((segmentSpots, segmentId) => {
        if (knownSegmentIds.has(segmentId)) return
        const updatedAt = segmentSpots
          .map((spot) => spot.updatedAt)
          .filter((time): time is string => Boolean(time))
          .sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null
        const spotUpdatedAt = segmentSpots
          .map((spot) => spot.spotUpdatedAt)
          .filter((time): time is string => Boolean(time))
          .sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null
        const position = {
          lat: segmentSpots.reduce((sum, spot) => sum + spot.position.lat, 0) / segmentSpots.length,
          lng: segmentSpots.reduce((sum, spot) => sum + spot.position.lng, 0) / segmentSpots.length,
        }
        segments.push({
          id: `on_street:${segmentId}`,
          type: 'on_street',
          entityKind: 'on_street_segment',
          segmentId,
          spotStatus: null,
          name: '路段概況',
          position,
          distanceMeters: distanceInMeters(center, position),
          address: null,
          totalSpaces: segmentSpots.length,
          availableSpaces: segmentSpots.length,
          serviceHours: null,
          rateDescription: null,
          updatedAt,
          spotUpdatedAt,
          freshness: freshness(spotUpdatedAt ?? updatedAt),
        })
      })
      const countBySegment = new Map<string, number>()
      spots.forEach((spot) => {
        if (spot.segmentId) countBySegment.set(spot.segmentId, (countBySegment.get(spot.segmentId) ?? 0) + 1)
      })
      if (results[7].status === 'fulfilled') {
        segments.forEach((segment) => {
          const availableCount = segment.segmentId ? countBySegment.get(segment.segmentId) ?? 0 : 0
          const segmentSpots = segment.segmentId ? spotsBySegment.get(segment.segmentId) ?? [] : []
          const spotUpdatedAt = segmentSpots
            .map((spot) => spot.spotUpdatedAt)
            .filter((time): time is string => Boolean(time))
            .sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null
          segment.availableSpaces = availableCount
          segment.spotUpdatedAt = spotUpdatedAt
          segment.freshness = freshness(spotUpdatedAt ?? segment.updatedAt)
        })
      }
      groups.push(spots)
    }
  }

  const unique = new Map<string, ParkingPlace>()
  groups.flat().filter((place) => place.distanceMeters <= radius).forEach((place) => unique.set(place.id, place))
  const nearby = [...unique.values()].sort((a, b) => a.distanceMeters - b.distanceMeters)
  const offStreet = nearby.filter((place) => place.entityKind === 'off_street').slice(0, 30)
  const onStreetSegments = nearby
    .filter((place) => place.entityKind === 'on_street_segment')
    .slice(0, 60)
  const onStreetSpots = nearby
    .filter((place) => place.entityKind === 'on_street_spot' && place.spotStatus === 'available')
  return {
    places: [...offStreet, ...onStreetSegments, ...onStreetSpots].sort((a, b) => a.distanceMeters - b.distanceMeters),
    warnings: [...new Set(warnings)],
  }
}

export function resetTokenCacheForTests() {
  tokenCache = null
  tokenRequest = null
  jsonCache.clear()
  pendingJson.clear()
}
