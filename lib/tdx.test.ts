import { describe, expect, it } from 'vitest'
import { normalizeParkingSpots, normalizePlaces } from './tdx'

describe('TDX normalization', () => {
  it('merges basic, availability and rate data', () => {
    const places = normalizePlaces(
      [{ CarParkID: 'A1', CarParkName: { Zh_tw: '測試停車場' }, CarParkPosition: { PositionLat: 25.033, PositionLon: 121.5654 }, Address: '信義路' }],
      [{ CarParkID: 'A1', TotalSpaces: 50, AvailableSpaces: 12, UpdateTime: new Date().toISOString() }],
      [{ CarParkID: 'A1', FareDescription: '每小時 30 元' }],
      'off_street',
      { lat: 25.03, lng: 121.56 },
    )
    expect(places).toHaveLength(1)
    expect(places[0]).toMatchObject({ name: '測試停車場', availableSpaces: 12, totalSpaces: 50, rateDescription: '每小時 30 元', freshness: 'live' })
  })
  it('drops records without usable coordinates', () => {
    expect(normalizePlaces([{ CarParkID: 'bad' }], [], [], 'off_street', { lat: 25, lng: 121 })).toEqual([])
  })

  it('merges car parking spots with live status and segment details', () => {
    const center = { lat: 24.1417, lng: 120.659071 }
    const segments = normalizePlaces(
      [{ ParkingSegmentID: 'S1', ParkingSegmentName: { Zh_tw: '五權西路一段' }, ParkingSegmentPosition: { PositionLat: 24.14, PositionLon: 120.659 }, RoadName: '五權西路一段' }],
      [],
      [{ ParkingSegmentID: 'S1', FareDescription: '每半小時 15 元' }],
      'on_street',
      center,
    )
    const spots = normalizeParkingSpots(
      { ParkingSegmentSpots: [
        { ParkingSpotID: 'P1', ParkingSegmentID: 'S1', Position: { PositionLat: 24.1401, PositionLon: 120.659 }, SpaceType: 0 },
        { ParkingSpotID: 'P2', ParkingSegmentID: 'S1', Position: { PositionLat: 24.1402, PositionLon: 120.659 }, SpaceType: 1 },
        { ParkingSpotID: 'M1', ParkingSegmentID: 'S1', Position: { PositionLat: 24.1403, PositionLon: 120.659 }, SpaceType: 2 },
      ] },
      { CurbSpotParkingAvailabilities: [
        { ParkingSpotID: 'P1', ServiceStatus: 1, DeviceStatus: 1, SpotStatus: 2, DataCollectTime: new Date().toISOString() },
        { ParkingSpotID: 'P2', ServiceStatus: 1, DeviceStatus: 1, SpotStatus: 1, DataCollectTime: new Date().toISOString() },
      ] },
      segments,
      center,
    )

    expect(spots).toHaveLength(2)
    expect(spots[0]).toMatchObject({ entityKind: 'on_street_spot', segmentId: 'S1', spotStatus: 'available', availableSpaces: 1, rateDescription: '每半小時 15 元' })
    expect(spots[1]).toMatchObject({ spotStatus: 'occupied', availableSpaces: 0 })
  })

  it('marks missing or unreliable spot status as unknown', () => {
    const spots = normalizeParkingSpots(
      [{ ParkingSpotID: 'P1', ParkingSegmentID: 'S1', Position: { PositionLat: 24.14, PositionLon: 120.66 }, SpaceType: 0 }],
      [{ ParkingSpotID: 'P1', ServiceStatus: 1, DeviceStatus: 0, SpotStatus: 2 }],
      [],
      { lat: 24.14, lng: 120.66 },
    )
    expect(spots[0]).toMatchObject({ spotStatus: 'unknown', availableSpaces: null, freshness: 'unknown' })
  })

  it('uses a valid spot status when a city sends a nonstandard service code', () => {
    const spots = normalizeParkingSpots(
      [{ ParkingSpotID: 'P1', ParkingSegmentID: 'S1', Position: { PositionLat: 24.14, PositionLon: 120.66 }, SpaceType: 1 }],
      [{ ParkingSpotID: 'P1', ServiceStatus: 3, DeviceStatus: 1, SpotStatus: 2, DataCollectTime: new Date().toISOString() }],
      [],
      { lat: 24.14, lng: 120.66 },
    )
    expect(spots[0]).toMatchObject({ spotStatus: 'available', availableSpaces: 1, freshness: 'live' })
  })
})
