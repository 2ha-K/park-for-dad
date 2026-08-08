import { describe, expect, it } from 'vitest'
import { normalizePlaces } from './tdx'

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
})
