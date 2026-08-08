'use client'

import dynamic from 'next/dynamic'
import Image from 'next/image'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ParkingDetail } from './parking-detail'
import { HOME_LOCATION } from '@/lib/locations'
import type { NearbyParkingResponse, ParkingPlace } from '@/types/parking'

const MapView = dynamic(() => import('./map-view'), {
  ssr: false,
  loading: () => <div className="map-loading">正在攤開地圖…</div>,
})

type Center = { lat: number; lng: number }

export function ParkingFinder() {
  const [center, setCenter] = useState<Center>(HOME_LOCATION)
  const [userLocation, setUserLocation] = useState<Center | null>(null)
  const [searchCenter, setSearchCenter] = useState<Center | null>(null)
  const [places, setPlaces] = useState<ParkingPlace[]>([])
  const [selected, setSelected] = useState<ParkingPlace | null>(null)
  const [warnings, setWarnings] = useState<string[]>([])
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [searching, setSearching] = useState(false)
  const [noResults, setNoResults] = useState(false)
  const initialLocationRequested = useRef(false)

  const search = useCallback(async (point: Center) => {
    setLoading(true)
    setSearching(true)
    setMessage('')
    setNoResults(false)
    setWarnings([])
    setSelected(null)
    try {
      const response = await fetch(`/api/parking/nearby?lat=${point.lat}&lng=${point.lng}&radius=1000`, {
        signal: AbortSignal.timeout(12_000),
      })
      const payload = await response.json() as NearbyParkingResponse & { message?: string }
      if (!response.ok) throw new Error(payload.message ?? '暫時找不到停車資料。')
      setWarnings(payload.warnings)
      setSearchCenter(point)
      setCenter(point)
      if (payload.places.length > 0) {
        setPlaces(payload.places)
        setNoResults(false)
        setMessage('')
      } else if (payload.warnings.length > 0 && places.length > 0) {
        setNoResults(false)
        setMessage('資料暫時無法更新，已保留上一次的停車位置。')
      } else {
        setPlaces([])
        setNoResults(true)
        setMessage('一公里內沒有停車資料。')
      }
    } catch (error) {
      setNoResults(false)
      setMessage(error instanceof Error && error.name === 'TimeoutError'
        ? '資料回應較慢，已保留目前的停車位置，請稍後再試。'
        : error instanceof Error ? error.message : '暫時找不到停車資料。')
    } finally {
      setLoading(false)
      setSearching(false)
    }
  }, [places.length])

  const locateOnly = useCallback(() => {
    if (!navigator.geolocation) {
      setCenter(HOME_LOCATION)
      setMessage('定位未開啟，已顯示家的位置。')
      return
    }
    setLoading(true)
    setMessage('正在確認你的位置…')
    navigator.geolocation.getCurrentPosition(
      (result) => {
        const point = { lat: result.coords.latitude, lng: result.coords.longitude }
        setUserLocation(point)
        setCenter(point)
        setLoading(false)
        setNoResults(false)
        setMessage('')
      },
      () => {
        setLoading(false)
        setNoResults(false)
        setCenter(HOME_LOCATION)
        setMessage('定位未開啟，已顯示家的位置。')
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    )
  }, [])

  const findNearby = useCallback(() => {
    void search(userLocation ?? center)
  }, [center, search, userLocation])

  useEffect(() => {
    if (initialLocationRequested.current) return
    initialLocationRequested.current = true
    locateOnly()
  }, [locateOnly])

  return (
    <main className="app-shell">
      <header className="brand-bar">
        <div className="brand-mark"><Image className="brand-logo" src="/icons/logo-schnauzer.png" alt="雪納瑞" width={96} height={88} priority /></div>
        <div><p>給爸爸的停車小幫手</p><h1>爸，這裡有位</h1></div>
        <div className="header-actions">
          <span className="gift-tag">FATHER’S DAY</span>
          <button className="letter-button" type="button" aria-label="給爸爸的信（即將推出）" title="給爸爸的信（即將推出）">
            <Image src="/icons/letter-transparent.png" alt="" width={56} height={46} />
          </button>
        </div>
      </header>

      <section className="map-stage" aria-label="附近停車地圖">
        <MapView center={center} userLocation={userLocation} searchCenter={searchCenter} places={places} selected={selected} onSelect={setSelected} />
        <div className="legend" aria-label="地圖圖例">
          <span><i className="legend-segment-icon">12</i>路段概況</span>
          <span><Image src="/icons/marker-parking-lot.png" alt="" width={34} height={34} />停車場</span>
          <span><i className="legend-street-spot-icon">P</i>路邊停車</span>
        </div>
        <button
          className={`map-location-button ${loading ? 'is-loading' : ''}`}
          type="button"
          onClick={locateOnly}
          disabled={loading}
          aria-label="定位我的位置"
          title="定位我的位置"
        >
          <Image src="/icons/locate-button.png" alt="" width={38} height={34} />
        </button>
        {selected && <ParkingDetail place={selected} onClose={() => setSelected(null)} />}
      </section>

      <section className="search-panel">
        {noResults && !searching ? (
          <div className="empty-state-art" aria-hidden="true">
            <Image src="/icons/parking-empty.png" alt="" width={210} height={150} />
          </div>
        ) : (
          <div className={`parking-companion ${searching ? 'is-searching' : ''}`} aria-hidden="true">
            <Image
              key={searching ? 'searching' : 'popping'}
              src={searching ? '/gifs/searching-transparent.gif' : '/gifs/popping-transparent.gif'}
              alt=""
              width={220}
              height={180}
              unoptimized
            />
          </div>
        )}
        {message && <p className="status-message" aria-live="polite">{message}</p>}
        <button className="find-button" type="button" onClick={findNearby} disabled={loading}>
          <span>{searching ? '正在找車位' : loading ? '正在定位' : '找附近停車'}</span>
        </button>
        {warnings.length > 0 && <details className="warnings"><summary>資料提醒</summary>{warnings.map((warning) => <p key={warning}>{warning}</p>)}</details>}
      </section>
      <footer><span>資料來源 TDX 運輸資料流通服務</span><span>慢慢開，平安到。</span></footer>
    </main>
  )
}
