export type ParkingType = 'off_street' | 'on_street'

export type ParkingPlace = {
  id: string
  type: ParkingType
  name: string
  position: { lat: number; lng: number }
  distanceMeters: number
  address: string | null
  totalSpaces: number | null
  availableSpaces: number | null
  serviceHours: string | null
  rateDescription: string | null
  updatedAt: string | null
  freshness: 'live' | 'stale' | 'unknown'
}

export type NearbyParkingResponse = {
  places: ParkingPlace[]
  center: { lat: number; lng: number }
  radius: number
  fetchedAt: string
  warnings: string[]
}
