import { distanceInMeters, type Coordinate } from './geo'

type CityBounds = Coordinate & {
  code: string
  name: string
  minLat: number
  maxLat: number
  minLng: number
  maxLng: number
}

// Compact local lookup. Bounds deliberately overlap near county borders so a
// search can ask TDX for both sides and perform the precise radius filter later.
const CITIES: CityBounds[] = [
  { code: 'Taipei', name: '臺北市', lat: 25.05, lng: 121.56, minLat: 24.95, maxLat: 25.22, minLng: 121.44, maxLng: 121.67 },
  { code: 'NewTaipei', name: '新北市', lat: 25.02, lng: 121.47, minLat: 24.66, maxLat: 25.32, minLng: 121.28, maxLng: 122.02 },
  { code: 'Keelung', name: '基隆市', lat: 25.13, lng: 121.74, minLat: 25.05, maxLat: 25.22, minLng: 121.62, maxLng: 121.84 },
  { code: 'Taoyuan', name: '桃園市', lat: 24.99, lng: 121.31, minLat: 24.58, maxLat: 25.14, minLng: 120.98, maxLng: 121.48 },
  { code: 'Hsinchu', name: '新竹市', lat: 24.81, lng: 120.97, minLat: 24.72, maxLat: 24.88, minLng: 120.86, maxLng: 121.03 },
  { code: 'HsinchuCounty', name: '新竹縣', lat: 24.7, lng: 121.12, minLat: 24.38, maxLat: 24.95, minLng: 120.95, maxLng: 121.42 },
  { code: 'MiaoliCounty', name: '苗栗縣', lat: 24.56, lng: 120.82, minLat: 24.28, maxLat: 24.78, minLng: 120.61, maxLng: 121.3 },
  { code: 'Taichung', name: '臺中市', lat: 24.15, lng: 120.67, minLat: 23.98, maxLat: 24.46, minLng: 120.46, maxLng: 121.34 },
  { code: 'ChanghuaCounty', name: '彰化縣', lat: 24.08, lng: 120.54, minLat: 23.78, maxLat: 24.2, minLng: 120.25, maxLng: 120.64 },
  { code: 'NantouCounty', name: '南投縣', lat: 23.91, lng: 120.69, minLat: 23.43, maxLat: 24.25, minLng: 120.57, maxLng: 121.3 },
  { code: 'YunlinCounty', name: '雲林縣', lat: 23.71, lng: 120.43, minLat: 23.49, maxLat: 23.86, minLng: 120.12, maxLng: 120.76 },
  { code: 'Chiayi', name: '嘉義市', lat: 23.48, lng: 120.45, minLat: 23.42, maxLat: 23.54, minLng: 120.38, maxLng: 120.51 },
  { code: 'ChiayiCounty', name: '嘉義縣', lat: 23.46, lng: 120.57, minLat: 23.21, maxLat: 23.64, minLng: 120.13, maxLng: 121.02 },
  { code: 'Tainan', name: '臺南市', lat: 22.99, lng: 120.21, minLat: 22.88, maxLat: 23.42, minLng: 120.03, maxLng: 120.66 },
  { code: 'Kaohsiung', name: '高雄市', lat: 22.63, lng: 120.3, minLat: 22.47, maxLat: 23.47, minLng: 120.14, maxLng: 121.05 },
  { code: 'PingtungCounty', name: '屏東縣', lat: 22.67, lng: 120.49, minLat: 21.88, maxLat: 22.9, minLng: 120.33, maxLng: 120.92 },
  { code: 'YilanCounty', name: '宜蘭縣', lat: 24.7, lng: 121.74, minLat: 24.28, maxLat: 25.02, minLng: 121.3, maxLng: 122.03 },
  { code: 'HualienCounty', name: '花蓮縣', lat: 23.99, lng: 121.61, minLat: 23.05, maxLat: 24.67, minLng: 120.98, maxLng: 121.78 },
  { code: 'TaitungCounty', name: '臺東縣', lat: 22.76, lng: 121.15, minLat: 21.9, maxLat: 23.5, minLng: 120.75, maxLng: 121.61 },
  { code: 'PenghuCounty', name: '澎湖縣', lat: 23.57, lng: 119.58, minLat: 23.15, maxLat: 23.85, minLng: 119.28, maxLng: 119.75 },
  { code: 'KinmenCounty', name: '金門縣', lat: 24.44, lng: 118.32, minLat: 24.35, maxLat: 24.54, minLng: 118.18, maxLng: 118.5 },
  { code: 'LienchiangCounty', name: '連江縣', lat: 26.16, lng: 119.95, minLat: 25.92, maxLat: 26.4, minLng: 119.83, maxLng: 120.52 },
]

export function findCitiesNear(point: Coordinate, radiusMeters: number) {
  const latPadding = radiusMeters / 111_000
  const lngPadding = radiusMeters / (111_000 * Math.max(Math.cos((point.lat * Math.PI) / 180), 0.5))
  const matches = CITIES.filter(
    (city) =>
      point.lat + latPadding >= city.minLat &&
      point.lat - latPadding <= city.maxLat &&
      point.lng + lngPadding >= city.minLng &&
      point.lng - lngPadding <= city.maxLng,
  )
  const sorted = matches.sort((a, b) => distanceInMeters(point, a) - distanceInMeters(point, b))
  const nearestDistance = sorted[0] ? distanceInMeters(point, sorted[0]) : Infinity
  return sorted
    .filter((city) => distanceInMeters(point, city) <= nearestDistance + 20_000)
    .slice(0, 2)
}
