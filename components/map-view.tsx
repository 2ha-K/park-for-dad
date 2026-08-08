'use client'

import { useEffect, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import type { GeoJSONSource, Map as MapLibreMap, Marker as MapLibreMarker, StyleSpecification } from 'maplibre-gl'
import type { FeatureCollection, Point } from 'geojson'
import { HOME_LOCATION } from '@/lib/locations'
import type { ParkingPlace } from '@/types/parking'

// Next.js emits MapLibre's worker without its shared ESM chunk, leaving every
// GeoJSON source permanently pending. MapLibre supports a cross-origin module
// worker and launders it through a same-origin Blob URL; pin it to our version.
maplibregl.setWorkerUrl(
  'https://unpkg.com/maplibre-gl@6.2.0/dist/maplibre-gl-worker.mjs',
)

type Center = { lat: number; lng: number }

const SEARCH_RADIUS_METERS = 1000
const STREET_SPOT_MIN_ZOOM = 16
const PARKING_SOURCE_ID = 'parking-places-source'
const LOT_LAYER_ID = 'parking-lots-layer'
const LOT_LABEL_LAYER_ID = 'parking-lots-label-layer'
const SEGMENT_LAYER_ID = 'parking-segments-layer'
const SEGMENT_LABEL_LAYER_ID = 'parking-segments-label-layer'
const SPOT_LAYER_ID = 'parking-spots-layer'
const SELECTED_LAYER_ID = 'selected-parking-place-layer'

const BASE_MAP_STYLE: StyleSpecification = {
  version: 8,
  glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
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
  const placesByIdRef = useRef(new Map<string, ParkingPlace>())
  const parkingLayersReadyRef = useRef(false)
  const onSelectRef = useRef(onSelect)
  const [mapReady, setMapReady] = useState(false)
  const [mapStatus, setMapStatus] = useState('正在展開向量地圖…')

  useEffect(() => {
    onSelectRef.current = onSelect
  }, [onSelect])

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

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
      parkingLayersReadyRef.current = false
      mapRef.current = null
      map.remove()
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady || places.length === 0) return

    placesByIdRef.current = new Map(places.map((place) => [place.id, place]))
    const features: FeatureCollection<Point> = {
      type: 'FeatureCollection',
      features: places.map((place) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [place.position.lng, place.position.lat] },
        properties: {
          id: place.id,
          kind: place.entityKind,
          count: place.totalSpaces,
          status: place.spotStatus ?? 'unknown',
        },
      })),
    }

    const existingSource = map.getSource(PARKING_SOURCE_ID) as GeoJSONSource | undefined
    if (existingSource) {
      existingSource.setData(features)
      return
    }

    map.addSource(PARKING_SOURCE_ID, { type: 'geojson', data: features })
    map.addLayer({
      id: LOT_LAYER_ID,
      type: 'circle',
      source: PARKING_SOURCE_ID,
      filter: ['==', ['get', 'kind'], 'off_street'],
      paint: {
        'circle-radius': 13,
        'circle-color': '#2f78c5',
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 3,
      },
    })
    map.addLayer({
      id: LOT_LABEL_LAYER_ID,
      type: 'symbol',
      source: PARKING_SOURCE_ID,
      filter: ['==', ['get', 'kind'], 'off_street'],
      layout: { 'text-field': 'P', 'text-size': 14, 'text-font': ['Open Sans Bold'], 'text-allow-overlap': true },
      paint: { 'text-color': '#ffffff' },
    })
    map.addLayer({
      id: SEGMENT_LAYER_ID,
      type: 'circle',
      source: PARKING_SOURCE_ID,
      maxzoom: STREET_SPOT_MIN_ZOOM,
      filter: ['==', ['get', 'kind'], 'on_street_segment'],
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['coalesce', ['get', 'count'], 0], 0, 12, 25, 14, 100, 17],
        'circle-color': '#555d57',
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 3,
      },
    })
    map.addLayer({
      id: SEGMENT_LABEL_LAYER_ID,
      type: 'symbol',
      source: PARKING_SOURCE_ID,
      maxzoom: STREET_SPOT_MIN_ZOOM,
      filter: ['==', ['get', 'kind'], 'on_street_segment'],
      layout: {
        'text-field': ['to-string', ['coalesce', ['get', 'count'], '?']],
        'text-size': 11,
        'text-font': ['Open Sans Bold'],
        'text-allow-overlap': true,
      },
      paint: { 'text-color': '#ffffff' },
    })
    map.addLayer({
      id: SPOT_LAYER_ID,
      type: 'circle',
      source: PARKING_SOURCE_ID,
      minzoom: STREET_SPOT_MIN_ZOOM,
      filter: ['==', ['get', 'kind'], 'on_street_spot'],
      paint: {
        'circle-radius': 8,
        'circle-color': '#ef8b2f',
        'circle-stroke-color': ['match', ['get', 'status'], 'available', '#41965e', 'occupied', '#6e736f', '#d2aa5d'],
        'circle-stroke-width': 3,
      },
    })
    map.addLayer({
      id: SELECTED_LAYER_ID,
      type: 'circle',
      source: PARKING_SOURCE_ID,
      filter: ['==', ['get', 'id'], ''],
      paint: {
        'circle-radius': ['match', ['get', 'kind'], 'on_street_spot', 14, 21],
        'circle-color': 'rgba(255,255,255,0)',
        'circle-stroke-color': '#28312b',
        'circle-stroke-width': 3,
      },
    })

    if (!parkingLayersReadyRef.current) {
      parkingLayersReadyRef.current = true
      ;[LOT_LAYER_ID, SEGMENT_LAYER_ID, SPOT_LAYER_ID].forEach((layerId) => {
        map.on('click', layerId, (event) => {
          const id = String(event.features?.[0]?.properties?.id ?? '')
          const place = placesByIdRef.current.get(id)
          if (place) onSelectRef.current(place)
        })
        map.on('mouseenter', layerId, () => { map.getCanvas().style.cursor = 'pointer' })
        map.on('mouseleave', layerId, () => { map.getCanvas().style.cursor = '' })
      })
    }
  }, [mapReady, places])

  useEffect(() => {
    const map = mapRef.current
    if (map && mapReady && map.getLayer(SELECTED_LAYER_ID)) {
      map.setFilter(SELECTED_LAYER_ID, ['==', ['get', 'id'], selected?.id ?? ''])
    }
  }, [mapReady, selected])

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
