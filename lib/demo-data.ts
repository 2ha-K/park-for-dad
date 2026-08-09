import { distanceInMeters, type Coordinate } from './geo'
import type { ParkingPlace } from '@/types/parking'

export function createDemoPlaces(center: Coordinate): ParkingPlace[] {
  const seed = [
    { id: 'demo-lot', type: 'off_street' as const, name: '好爸爸停車場', dLat: 0.0042, dLng: 0.0031, availableSpaces: 18, totalSpaces: 72, rate: '每小時 30 元' },
    { id: 'demo-street', type: 'on_street' as const, name: '安心路路邊停車區', dLat: -0.0024, dLng: 0.0046, availableSpaces: null, totalSpaces: 24, rate: '平日每半小時 15 元' },
    { id: 'demo-lot-2', type: 'off_street' as const, name: '慢慢來地下停車場', dLat: 0.0063, dLng: -0.0041, availableSpaces: 6, totalSpaces: 40, rate: '每小時 40 元，當日最高 280 元' },
  ]
  return seed.map((item) => {
    const position = { lat: center.lat + item.dLat, lng: center.lng + item.dLng }
    return {
      id: item.id,
      type: item.type,
      entityKind: item.type === 'off_street' ? 'off_street' as const : 'on_street_segment' as const,
      segmentId: item.type === 'on_street' ? item.id : null,
      spotStatus: null,
      name: item.name,
      position,
      distanceMeters: distanceInMeters(center, position),
      address: 'TDX 金鑰設定後顯示真實地址',
      totalSpaces: item.totalSpaces,
      availableSpaces: item.availableSpaces,
      serviceHours: '24 小時營業',
      rateDescription: item.rate,
      updatedAt: new Date().toISOString(),
      spotUpdatedAt: null,
      freshness: 'live' as const,
    }
  }).sort((a, b) => a.distanceMeters - b.distanceMeters)
}
