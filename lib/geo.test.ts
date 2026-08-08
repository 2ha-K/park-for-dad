import { describe, expect, it } from 'vitest'
import { distanceInMeters, isTaiwanCoordinate, parseNearbyQuery } from './geo'

describe('geo helpers', () => {
  it('calculates a useful short distance', () => {
    expect(distanceInMeters({ lat: 25.033, lng: 121.5654 }, { lat: 25.034, lng: 121.5654 })).toBeGreaterThan(100)
  })
  it('recognizes Taiwan coordinates', () => {
    expect(isTaiwanCoordinate({ lat: 25.033, lng: 121.5654 })).toBe(true)
    expect(isTaiwanCoordinate({ lat: 35.68, lng: 139.69 })).toBe(false)
  })
  it('validates the radius', () => {
    expect(() => parseNearbyQuery(new URLSearchParams('lat=25&lng=121&radius=100'))).toThrow(/500/)
    expect(() => parseNearbyQuery(new URLSearchParams('lat=25&lng=121&radius=3001'))).toThrow(/3000/)
    expect(parseNearbyQuery(new URLSearchParams('lat=25&lng=121'))).toEqual({ lat: 25, lng: 121, radius: 3000 })
  })
})
