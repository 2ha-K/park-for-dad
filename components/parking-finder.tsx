'use client'

import dynamic from 'next/dynamic'
import { useCallback, useState } from 'react'
import { ParkingDetail } from './parking-detail'
import { SchnauzerMark } from './schnauzer-mark'
import type { NearbyParkingResponse, ParkingPlace } from '@/types/parking'

const MapView = dynamic(() => import('./map-view').then((module) => module.MapView), {
  ssr: false,
  loading: () => <div className="map-loading">正在攤開地圖…</div>,
})

type Center = { lat: number; lng: number }
const TAIWAN_CENTER = { lat: 23.75, lng: 120.95 }

export function ParkingFinder() {
  const [center, setCenter] = useState<Center>(TAIWAN_CENTER)
  const [mapCenter, setMapCenter] = useState<Center>(TAIWAN_CENTER)
  const [searchCenter, setSearchCenter] = useState<Center | null>(null)
  const [places, setPlaces] = useState<ParkingPlace[]>([])
  const [selected, setSelected] = useState<ParkingPlace | null>(null)
  const [warnings, setWarnings] = useState<string[]>([])
  const [message, setMessage] = useState('按一下，就幫你看看附近哪裡能停。')
  const [loading, setLoading] = useState(false)
  const [hasSearched, setHasSearched] = useState(false)

  const search = useCallback(async (point: Center) => {
    setLoading(true)
    setMessage('雪納瑞正在聞一聞附近的車位…')
    setWarnings([])
    setSelected(null)
    try {
      const response = await fetch(`/api/parking/nearby?lat=${point.lat}&lng=${point.lng}&radius=3000`)
      const payload = await response.json() as NearbyParkingResponse & { message?: string }
      if (!response.ok) throw new Error(payload.message ?? '暫時找不到停車資料。')
      setPlaces(payload.places)
      setWarnings(payload.warnings)
      setSearchCenter(point)
      setCenter(point)
      setHasSearched(true)
      setMessage(payload.places.length ? '找到附近的停車點，點一下就能看詳情。' : '三公里內暫時沒有停車資料，移動地圖再找找看。')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '暫時找不到停車資料。')
    } finally {
      setLoading(false)
    }
  }, [])

  function locateAndSearch() {
    if (!navigator.geolocation) {
      setHasSearched(true)
      setMessage('這個瀏覽器不支援定位，請移動地圖後搜尋。')
      return
    }
    setLoading(true)
    setMessage('正在確認你的位置…')
    navigator.geolocation.getCurrentPosition(
      (result) => search({ lat: result.coords.latitude, lng: result.coords.longitude }),
      () => {
        setLoading(false)
        setHasSearched(true)
        setMessage('沒有取得定位。你可以移動地圖，再搜尋畫面中央。')
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    )
  }

  return (
    <main className="app-shell">
      <header className="brand-bar">
        <div className="brand-mark"><SchnauzerMark /></div>
        <div><p>給爸爸的停車小幫手</p><h1>爸，這裡有位</h1></div>
        <span className="gift-tag">FATHER’S DAY</span>
      </header>

      <section className="map-stage" aria-label="附近停車地圖">
        <MapView center={center} searchCenter={searchCenter} places={places} selected={selected} onSelect={setSelected} onCenterChange={setMapCenter} />
        <div className="legend" aria-label="地圖圖例"><span><i className="legend-lot">P</i>停車場</span><span><i className="legend-street">▥</i>路邊停車區</span></div>
        {hasSearched && <button className="map-search-button" type="button" onClick={() => search(mapCenter)} disabled={loading}>搜尋這個區域</button>}
        <button
          className={`map-location-button ${loading ? 'is-loading' : ''}`}
          type="button"
          onClick={locateAndSearch}
          disabled={loading}
          aria-label="定位我的位置"
          title="定位我的位置"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="3" />
            <circle cx="12" cy="12" r="7" />
            <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
          </svg>
        </button>
        {selected && <ParkingDetail place={selected} onClose={() => setSelected(null)} />}
      </section>

      <section className="search-panel">
        <div className="search-copy"><span className="eyebrow">PARKING, FOUND.</span><p aria-live="polite">{message}</p></div>
        <button className="find-button" type="button" onClick={locateAndSearch} disabled={loading}>
          <span className="button-icon">{loading ? '···' : '⌖'}</span>
          <span>{loading ? '正在找車位' : '找附近停車'}</span>
        </button>
        {warnings.length > 0 && <details className="warnings"><summary>資料提醒</summary>{warnings.map((warning) => <p key={warning}>{warning}</p>)}</details>}
      </section>
      <footer><span>資料來源 TDX 運輸資料流通服務</span><span>慢慢開，平安到。</span></footer>
    </main>
  )
}
