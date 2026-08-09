export type ParkingType = 'off_street' | 'on_street'
export type ParkingEntityKind = 'off_street' | 'on_street_segment' | 'on_street_spot'
export type ParkingSpotStatus = 'available' | 'occupied' | 'unknown'

export type ParkingPlace = {
  id: string
  type: ParkingType
  entityKind: ParkingEntityKind
  segmentId: string | null
  spotStatus: ParkingSpotStatus | null
  name: string
  position: { lat: number; lng: number }
  distanceMeters: number
  address: string | null
  totalSpaces: number | null
  availableSpaces: number | null
  serviceHours: string | null
  rateDescription: string | null
  updatedAt: string | null
  spotUpdatedAt: string | null
  freshness: 'live' | 'stale' | 'unknown'
}

export type NearbyParkingResponse = {
  places: ParkingPlace[]
  center: { lat: number; lng: number }
  radius: number
  fetchedAt: string
  warnings: string[]
}
