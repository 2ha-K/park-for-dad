'use client'

import { useEffect, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import type { FeatureCollection, Point, Polygon } from 'geojson'
import type { GeoJSONSource, Map as MapLibreMap, MapLayerMouseEvent, Marker as MapLibreMarker, StyleSpecification } from 'maplibre-gl'
import { HOME_LOCATION } from '@/lib/locations'
import type { ParkingPlace } from '@/types/parking'

type Center = { lat: number; lng: number }

const PARKING_SOURCE = 'parking-places'
const PARKING_HALO_LAYER = 'parking-selected-halo'
const PARKING_LAYER = 'parking-markers'
const SEARCH_AREA_SOURCE = 'search-area'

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

function parkingCollection(places: ParkingPlace[], selectedId: string | null): FeatureCollection<Point> {
  return {
    type: 'FeatureCollection',
    features: places.map((place) => ({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [place.position.lng, place.position.lat],
      },
      properties: {
        id: place.id,
        type: place.type,
        selected: place.id === selectedId,
      },
    })),
  }
}

function searchAreaCollection(center: Center | null, radiusMeters = 3000): FeatureCollection<Polygon> {
  if (!center) return { type: 'FeatureCollection', features: [] }

  const coordinates: [number, number][] = []
  const latitudeRadius = radiusMeters / 111_320
  const longitudeRadius = radiusMeters / (111_320 * Math.cos(center.lat * Math.PI / 180))

  for (let index = 0; index <= 96; index += 1) {
    const angle = index / 96 * Math.PI * 2
    coordinates.push([
      center.lng + Math.cos(angle) * longitudeRadius,
      center.lat + Math.sin(angle) * latitudeRadius,
    ])
  }

  return {
    type: 'FeatureCollection',
    features: [{
      type: 'Feature',
      properties: {},
      geometry: { type: 'Polygon', coordinates: [coordinates] },
    }],
  }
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
  searchCenter,
  places,
  selected,
  onSelect,
}: {
  center: Center
  searchCenter: Center | null
  places: ParkingPlace[]
  selected: ParkingPlace | null
  onSelect: (place: ParkingPlace) => void
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const userMarkerRef = useRef<MapLibreMarker | null>(null)
  const placesRef = useRef(places)
  const onSelectRef = useRef(onSelect)
  const [mapReady, setMapReady] = useState(false)
  const [mapStatus, setMapStatus] = useState('正在展開向量地圖…')

  useEffect(() => {
    placesRef.current = places
  }, [places])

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
        const [parkingLotImage, onStreetImage] = await Promise.all([
          map.loadImage('/icons/marker-parking-lot.png'),
          map.loadImage('/icons/marker-on-street.png'),
        ])
        if (mapRef.current !== map) return

        map.addImage('parking-lot-icon', parkingLotImage.data)
        map.addImage('on-street-icon', onStreetImage.data)
        map.addSource(PARKING_SOURCE, {
          type: 'geojson',
          data: parkingCollection(placesRef.current, null),
        })
        map.addLayer({
          id: PARKING_HALO_LAYER,
          type: 'circle',
          source: PARKING_SOURCE,
          filter: ['==', ['get', 'selected'], true],
          paint: {
            'circle-radius': 33,
            'circle-color': 'rgba(247, 245, 239, 0.94)',
            'circle-stroke-color': '#3f4540',
            'circle-stroke-width': 2,
            'circle-blur': 0.08,
          },
        })
        map.addLayer({
          id: PARKING_LAYER,
          type: 'symbol',
          source: PARKING_SOURCE,
          layout: {
            'icon-image': ['match', ['get', 'type'], 'off_street', 'parking-lot-icon', 'on-street-icon'],
            'icon-size': ['case', ['boolean', ['get', 'selected'], false], 0.056, 0.05],
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
          },
        })
        map.addSource(SEARCH_AREA_SOURCE, {
          type: 'geojson',
          data: searchAreaCollection(null),
        })
        map.addLayer({
          id: 'search-area-fill',
          type: 'fill',
          source: SEARCH_AREA_SOURCE,
          paint: {
            'fill-color': '#7d907f',
            'fill-opacity': 0.035,
          },
        })
        map.addLayer({
          id: 'search-area-outline',
          type: 'line',
          source: SEARCH_AREA_SOURCE,
          paint: {
            'line-color': '#59645a',
            'line-width': 2,
            'line-opacity': 0.75,
            'line-dasharray': [3, 4],
          },
        })

        map.on('click', PARKING_LAYER, (event: MapLayerMouseEvent) => {
          const id = event.features?.[0]?.properties?.id
          const place = placesRef.current.find((item) => item.id === id)
          if (place) onSelectRef.current(place)
        })
        map.on('mouseenter', PARKING_LAYER, () => { map.getCanvas().style.cursor = 'pointer' })
        map.on('mouseleave', PARKING_LAYER, () => { map.getCanvas().style.cursor = '' })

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
      mapRef.current = null
      map.remove()
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    const source = map.getSource(PARKING_SOURCE) as GeoJSONSource | undefined
    void source?.setData(parkingCollection(places, selected?.id ?? null))
  }, [mapReady, places, selected])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return

    const areaSource = map.getSource(SEARCH_AREA_SOURCE) as GeoJSONSource | undefined
    void areaSource?.setData(searchAreaCollection(searchCenter))

    if (searchCenter) {
      let userMarker = userMarkerRef.current
      if (!userMarker) {
        userMarker = new maplibregl.Marker({ element: createUserElement(), anchor: 'bottom' })
          .setLngLat([searchCenter.lng, searchCenter.lat])
          .addTo(map)
        userMarkerRef.current = userMarker
      } else {
        userMarker.setLngLat([searchCenter.lng, searchCenter.lat])
      }

      const latitudeRadius = 3000 / 111_320
      const longitudeRadius = 3000 / (111_320 * Math.cos(searchCenter.lat * Math.PI / 180))
      map.fitBounds([
        [searchCenter.lng - longitudeRadius, searchCenter.lat - latitudeRadius],
        [searchCenter.lng + longitudeRadius, searchCenter.lat + latitudeRadius],
      ], { padding: 34, maxZoom: 14, duration: 750 })
      return
    }

    userMarkerRef.current?.remove()
    userMarkerRef.current = null
    map.easeTo({ center: [center.lng, center.lat], zoom: Math.max(map.getZoom(), 15), duration: 650 })
  }, [center, mapReady, searchCenter])

  return (
    <>
      <div ref={containerRef} className="map-canvas maplibre-map" aria-label="停車地圖" />
      {mapStatus && <div className="map-runtime-status" role="status">{mapStatus}</div>}
    </>
  )
}
