import { afterEach, describe, expect, it } from 'vitest'
import { GET } from './route'

const savedId = process.env.TDX_CLIENT_ID
const savedSecret = process.env.TDX_CLIENT_SECRET

afterEach(() => {
  process.env.TDX_CLIENT_ID = savedId
  process.env.TDX_CLIENT_SECRET = savedSecret
})

describe('nearby parking API', () => {
  it('returns sorted demo data when credentials are not configured', async () => {
    delete process.env.TDX_CLIENT_ID
    delete process.env.TDX_CLIENT_SECRET
    const response = await GET(new Request('http://localhost/api/parking/nearby?lat=25.033&lng=121.5654&radius=3000'))
    const payload = await response.json()
    expect(response.status).toBe(200)
    expect(payload.places).toHaveLength(3)
    expect(payload.places.map((place: { distanceMeters: number }) => place.distanceMeters)).toEqual(
      [...payload.places.map((place: { distanceMeters: number }) => place.distanceMeters)].sort((a, b) => a - b),
    )
    expect(payload.warnings[0]).toMatch(/示範資料/)
  })

  it('rejects coordinates outside Taiwan', async () => {
    const response = await GET(new Request('http://localhost/api/parking/nearby?lat=35.68&lng=139.69'))
    expect(response.status).toBe(400)
  })

  it('rejects a search radius beyond three kilometers', async () => {
    const response = await GET(new Request('http://localhost/api/parking/nearby?lat=25.033&lng=121.5654&radius=3001'))
    expect(response.status).toBe(400)
  })
})
