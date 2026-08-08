import { NextResponse } from 'next/server'
import { createDemoPlaces } from '@/lib/demo-data'
import { parseNearbyQuery } from '@/lib/geo'
import { fetchNearbyParking } from '@/lib/tdx'
import type { NearbyParkingResponse } from '@/types/parking'

export async function GET(request: Request) {
  let query: ReturnType<typeof parseNearbyQuery>
  try {
    query = parseNearbyQuery(new URL(request.url).searchParams)
  } catch (error) {
    return NextResponse.json({ message: error instanceof Error ? error.message : '查詢參數錯誤。' }, { status: 400 })
  }

  const center = { lat: query.lat, lng: query.lng }
  let places
  let warnings: string[] = []

  if (!process.env.TDX_CLIENT_ID || !process.env.TDX_CLIENT_SECRET) {
    places = createDemoPlaces(center).filter((place) => place.distanceMeters <= query.radius)
    warnings = ['目前使用示範資料；請設定 TDX_CLIENT_ID 與 TDX_CLIENT_SECRET 以取得真實停車資訊。']
  } else {
    try {
      const result = await fetchNearbyParking(center, query.radius)
      places = result.places
      warnings = result.warnings
    } catch {
      return NextResponse.json({ message: '停車資料服務暫時忙碌，請稍後再試。' }, { status: 502 })
    }
  }

  const response: NearbyParkingResponse = {
    places,
    center,
    radius: query.radius,
    fetchedAt: new Date().toISOString(),
    warnings,
  }
  return NextResponse.json(response, { headers: { 'Cache-Control': 'private, max-age=30' } })
}
