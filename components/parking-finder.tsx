'use client'

import dynamic from 'next/dynamic'
import Image from 'next/image'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ParkingDetail } from './parking-detail'
import { FatherLetter } from './father-letter'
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
  const [locating, setLocating] = useState(false)
  const [searching, setSearching] = useState(false)
  const [noResults, setNoResults] = useState(false)
  const [letterOpen, setLetterOpen] = useState(false)
  const initialLocationRequested = useRef(false)
  const locateIconRef = useRef<HTMLSpanElement>(null)
  const locateAnimationRef = useRef<Animation | null>(null)
  const locateRunRef = useRef(0)

  const beginLocateRotation = useCallback(() => {
    setLocating(true)
    const icon = locateIconRef.current
    if (!icon) return
    const run = ++locateRunRef.current
    locateAnimationRef.current?.cancel()
    const acceleration = icon.animate(
      [{ transform: 'rotate(0deg)' }, { transform: 'rotate(220deg)' }],
      { duration: 720, easing: 'cubic-bezier(.55,.05,.9,.45)', fill: 'forwards' },
    )
    locateAnimationRef.current = acceleration
    void acceleration.finished.then(() => {
      if (run !== locateRunRef.current) return
      const cruise = icon.animate(
        [{ transform: 'rotate(220deg)' }, { transform: 'rotate(580deg)' }],
        { duration: 680, iterations: Infinity, easing: 'linear' },
      )
      locateAnimationRef.current = cruise
    }).catch(() => undefined)
  }, [])

  const finishLocateRotation = useCallback(() => {
    const icon = locateIconRef.current
    const animation = locateAnimationRef.current
    ++locateRunRef.current
    if (!icon) {
      setLocating(false)
      return
    }
    const transform = getComputedStyle(icon).transform
    const matrix = transform === 'none' ? null : new DOMMatrixReadOnly(transform)
    const currentAngle = matrix ? Math.atan2(matrix.b, matrix.a) * (180 / Math.PI) : 0
    animation?.cancel()
    const slowdown = icon.animate(
      [
        { transform: `rotate(${currentAngle}deg)` },
        { transform: `rotate(${currentAngle + 300}deg)` },
      ],
      { duration: 950, easing: 'cubic-bezier(.12,.72,.24,1)', fill: 'forwards' },
    )
    locateAnimationRef.current = slowdown
    void slowdown.finished.then(() => {
      slowdown.cancel()
      icon.style.transform = ''
      locateAnimationRef.current = null
      setLocating(false)
    }).catch(() => setLocating(false))
  }, [])

  const search = useCallback(async (point: Center) => {
    setLoading(true)
    setSearching(true)
    setMessage('')
    setNoResults(false)
    setWarnings([])
    setSelected(null)
    try {
      const response = await fetch(`/api/parking/nearby?lat=${point.lat}&lng=${point.lng}&radius=1000`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(30_000),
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
        setMessage('500 公尺內沒有停車資料。')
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
    if (locating || loading) return
    setMessage('')
    beginLocateRotation()
    if (!navigator.geolocation) {
      setCenter(HOME_LOCATION)
      finishLocateRotation()
      return
    }
    navigator.geolocation.getCurrentPosition(
      (result) => {
        const point = { lat: result.coords.latitude, lng: result.coords.longitude }
        setUserLocation(point)
        setCenter(point)
        setNoResults(false)
        finishLocateRotation()
      },
      () => {
        setNoResults(false)
        setCenter(HOME_LOCATION)
        finishLocateRotation()
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    )
  }, [beginLocateRotation, finishLocateRotation, loading, locating])

  const findNearby = useCallback(() => {
    void search(userLocation ?? center)
  }, [center, search, userLocation])

  useEffect(() => {
    if (initialLocationRequested.current) return
    initialLocationRequested.current = true
    locateOnly()
  }, [locateOnly])

  useEffect(() => () => locateAnimationRef.current?.cancel(), [])

  return (
    <main className="app-shell">
      <header className="brand-bar">
        <div className="brand-mark"><Image className="brand-logo" src="/icons/logo-schnauzer.png" alt="雪納瑞" width={96} height={88} priority /></div>
        <div><p>給爸爸的停車小幫手</p><h1>荳荳車位</h1></div>
        <div className="header-actions">
          <span className="gift-tag">FATHER’S DAY</span>
          <button
            className="letter-button"
            type="button"
            onClick={() => setLetterOpen(true)}
            aria-label="打開給爸爸的信"
            aria-haspopup="dialog"
            aria-expanded={letterOpen}
            title="給爸爸的信"
          >
            <Image src="/icons/letter-transparent.png" alt="" width={56} height={46} />
          </button>
        </div>
      </header>

      <section className="map-stage" aria-label="附近停車地圖">
        <MapView center={center} userLocation={userLocation} searchCenter={searchCenter} places={places} selected={selected} onSelect={setSelected} onClearSelection={() => setSelected(null)} />
        <div className="legend" aria-label="地圖圖例">
          <span><i className="legend-segment-icon">12</i>路段概況</span>
          <span><Image src="/icons/marker-parking-lot.png" alt="" width={34} height={34} />停車場</span>
          <span><Image src="/icons/marker-on-street.png" alt="" width={34} height={34} />路邊停車</span>
        </div>
        <button
          className={`map-location-button ${locating ? 'is-locating' : ''}`}
          type="button"
          onClick={locateOnly}
          disabled={loading || locating}
          aria-label="定位我的位置"
          title="定位我的位置"
        >
          <span ref={locateIconRef} className="locate-icon"><Image src="/icons/locate-button.png" alt="" width={38} height={34} /></span>
        </button>
        {selected && <ParkingDetail place={selected} />}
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
        <button className="find-button" type="button" onClick={findNearby} disabled={loading || locating}>
          <span>{searching ? '正在找車位' : '找附近停車'}</span>
        </button>
        {warnings.length > 0 && <details className="warnings"><summary>資料提醒</summary>{warnings.map((warning) => <p key={warning}>{warning}</p>)}</details>}
      </section>
      <footer><span>資料來源 TDX 運輸資料流通服務</span><span>慢慢開，平安到。</span></footer>
      <FatherLetter open={letterOpen} onClose={() => setLetterOpen(false)} />
    </main>
  )
}
