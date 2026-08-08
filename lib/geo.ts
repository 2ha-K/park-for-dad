export type Coordinate = { lat: number; lng: number }

const EARTH_RADIUS_METERS = 6_371_000

export function distanceInMeters(a: Coordinate, b: Coordinate): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180
  const dLat = radians(b.lat - a.lat)
  const dLng = radians(b.lng - a.lng)
  const lat1 = radians(a.lat)
  const lat2 = radians(b.lat)
  const value =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2
  return Math.round(2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(value)))
}

export function isTaiwanCoordinate({ lat, lng }: Coordinate): boolean {
  return lat >= 21.7 && lat <= 26.5 && lng >= 118 && lng <= 123
}

export function parseNearbyQuery(params: URLSearchParams) {
  const lat = Number(params.get('lat'))
  const lng = Number(params.get('lng'))
  const requestedRadius = Number(params.get('radius') ?? 2000)

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !isTaiwanCoordinate({ lat, lng })) {
    throw new Error('請提供台灣範圍內的有效座標。')
  }
  if (!Number.isFinite(requestedRadius) || requestedRadius < 500 || requestedRadius > 5000) {
    throw new Error('搜尋半徑必須介於 500 至 5000 公尺。')
  }
  return { lat, lng, radius: Math.round(requestedRadius) }
}
