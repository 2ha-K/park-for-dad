'use client'

import { useEffect, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import type { Map as MapLibreMap, Marker as MapLibreMarker, StyleSpecification } from 'maplibre-gl'
import { HOME_LOCATION } from '@/lib/locations'
import type { ParkingPlace } from '@/types/parking'

type Center = { lat: number; lng: number }

const SEARCH_RADIUS_METERS = 1000

const BASE_MAP_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    openStreetMap: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      minzoom: 0,
      maxzoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    },
  },
  layers: [{
    id: 'open-street-map',
    type: 'raster',
    source: 'openStreetMap',
    paint: {
      'raster-fade-duration': 120,
      'raster-saturation': 0.04,
      'raster-contrast': 0.02,
    },
  }],
}

function createHomeElement() {
  const element = document.createElement('div')
  element.className = 'home-marker-shell'
  element.setAttribute('title', '家')
  element.setAttribute('aria-label', '家')
  element.innerHTML = '<span class="home-marker" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 11.2 12 4l9 7.2v8.3a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 19.5Z"/><path d="M9 21v-6h6v6"/></svg></span>'
  return element
}

function createUserElement() {
  const element = document.createElement('div')
  element.className = 'system-location-shell'
  element.setAttribute('aria-label', '我的位置')
  element.innerHTML = '<span class="system-location-marker" aria-hidden="true"><i></i></span>'
  return element
}

export default function MapView({
  center,
  userLocation,
  searchCenter,
  places,
  selected,
  onSelect,
}: {
  center: Center
  userLocation: Center | null
  searchCenter: Center | null
  places: ParkingPlace[]
  selected: ParkingPlace | null
  onSelect: (place: ParkingPlace) => void
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const searchRadiusRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const userMarkerRef = useRef<MapLibreMarker | null>(null)
  const parkingMarkersRef = useRef(new Map<string, { marker: MapLibreMarker; element: HTMLButtonElement }>())
  const onSelectRef = useRef(onSelect)
  const [mapReady, setMapReady] = useState(false)
  const [mapStatus, setMapStatus] = useState('正在展開向量地圖…')

  useEffect(() => {
    onSelectRef.current = onSelect
  }, [onSelect])

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return
    const parkingMarkers = parkingMarkersRef.current

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: BASE_MAP_STYLE,
      center: [HOME_LOCATION.lng, HOME_LOCATION.lat],
      zoom: 15,
      minZoom: 7,
      maxZoom: 19,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      renderWorldCopies: false,
      fadeDuration: 120,
      attributionControl: false,
      localIdeographFontFamily: 'Noto Sans TC, PingFang TC, Microsoft JhengHei, sans-serif',
      canvasContextAttributes: { antialias: true },
    })

    mapRef.current = map
    map.touchZoomRotate.disableRotation()
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right')

    const homeMarker = new maplibregl.Marker({ element: createHomeElement(), anchor: 'center' })
      .setLngLat([HOME_LOCATION.lng, HOME_LOCATION.lat])
      .addTo(map)

    const loadTimeout = window.setTimeout(() => {
      setMapStatus('地圖載入較久，請檢查網路後重新整理。')
    }, 12_000)

    map.on('error', (event) => {
      const message = event.error?.message ?? '未知錯誤'
      if (!map.isStyleLoaded()) {
        setMapStatus(`向量地圖載入失敗：${message}`)
      }
    })

    const handleLoad = async () => {
      try {
        if (mapRef.current !== map) return

        window.clearTimeout(loadTimeout)
        setMapStatus('')
        setMapReady(true)

      } catch {
        window.clearTimeout(loadTimeout)
        setMapStatus('地圖暫時無法載入，請重新整理再試一次。')
      }
    }

    map.on('style.load', handleLoad)

    return () => {
      window.clearTimeout(loadTimeout)
      homeMarker.remove()
      userMarkerRef.current?.remove()
      userMarkerRef.current = null
      parkingMarkers.forEach(({ marker }) => marker.remove())
      parkingMarkers.clear()
      mapRef.current = null
      map.remove()
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    const parkingMarkers = parkingMarkersRef.current

    parkingMarkers.forEach(({ marker }) => marker.remove())
    parkingMarkers.clear()

    places.forEach((place) => {
      const element = document.createElement('button')
      element.type = 'button'
      element.className = 'parking-map-marker'
      element.title = place.name
      element.setAttribute('aria-label', `${place.type === 'off_street' ? '停車場' : '路邊停車區'}：${place.name}`)

      const image = document.createElement('img')
      image.src = place.type === 'off_street'
        ? '/icons/marker-parking-lot.png'
        : '/icons/marker-on-street.png'
      image.alt = ''
      element.appendChild(image)
      element.addEventListener('click', () => onSelectRef.current(place))

      const marker = new maplibregl.Marker({ element, anchor: 'center' })
        .setLngLat([place.position.lng, place.position.lat])
        .addTo(map)
      parkingMarkers.set(place.id, { marker, element })
    })

    return () => {
      parkingMarkers.forEach(({ marker }) => marker.remove())
      parkingMarkers.clear()
    }
  }, [mapReady, places])

  useEffect(() => {
    parkingMarkersRef.current.forEach(({ element }, id) => {
      element.classList.toggle('active', id === selected?.id)
    })
  }, [selected])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return

    if (userLocation) {
      let userMarker = userMarkerRef.current
      if (!userMarker) {
        userMarker = new maplibregl.Marker({ element: createUserElement(), anchor: 'bottom' })
          .setLngLat([userLocation.lng, userLocation.lat])
          .addTo(map)
        userMarkerRef.current = userMarker
      } else {
        userMarker.setLngLat([userLocation.lng, userLocation.lat])
      }
    } else {
      userMarkerRef.current?.remove()
      userMarkerRef.current = null
    }

    const latitudeRadius = SEARCH_RADIUS_METERS / 111_320
    const longitudeRadius = SEARCH_RADIUS_METERS / (111_320 * Math.cos(center.lat * Math.PI / 180))
    map.fitBounds([
      [center.lng - longitudeRadius, center.lat - latitudeRadius],
      [center.lng + longitudeRadius, center.lat + latitudeRadius],
    ], { padding: 34, maxZoom: 15, duration: 650 })
  }, [center, mapReady, searchCenter, userLocation])

  useEffect(() => {
    const map = mapRef.current
    const radiusElement = searchRadiusRef.current
    if (!map || !mapReady || !radiusElement) return

    const updateRadius = () => {
      if (!searchCenter) {
        radiusElement.hidden = true
        return
      }

      const centerPoint = map.project([searchCenter.lng, searchCenter.lat])
      const longitudeRadius = SEARCH_RADIUS_METERS / (111_320 * Math.cos(searchCenter.lat * Math.PI / 180))
      const edgePoint = map.project([searchCenter.lng + longitudeRadius, searchCenter.lat])
      const radius = Math.abs(edgePoint.x - centerPoint.x)
      radiusElement.hidden = false
      radiusElement.style.width = `${radius * 2}px`
      radiusElement.style.height = `${radius * 2}px`
      radiusElement.style.transform = `translate(${centerPoint.x - radius}px, ${centerPoint.y - radius}px)`
    }

    updateRadius()
    map.on('move', updateRadius)
    map.on('resize', updateRadius)
    return () => {
      map.off('move', updateRadius)
      map.off('resize', updateRadius)
    }
  }, [mapReady, searchCenter])

  return (
    <>
      <div ref={containerRef} className="map-canvas maplibre-map" aria-label="停車地圖" />
      <div ref={searchRadiusRef} className="map-search-radius" hidden aria-hidden="true" />
      {mapStatus && <div className="map-runtime-status" role="status">{mapStatus}</div>}
    </>
  )
}
