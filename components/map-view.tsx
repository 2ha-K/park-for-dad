'use client'

import { useEffect, useMemo } from 'react'
import L from 'leaflet'
import { Circle, MapContainer, Marker, TileLayer, useMap } from 'react-leaflet'
import { HOME_LOCATION } from '@/lib/locations'
import type { ParkingPlace } from '@/types/parking'

type Center = { lat: number; lng: number }

function icon(type: ParkingPlace['type'], active: boolean) {
  const size = 72
  return L.icon({
    iconUrl: type === 'off_street' ? '/icons/marker-parking-lot.png' : '/icons/marker-on-street.png',
    className: `parking-image-marker ${active ? 'active' : ''}`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  })
}

function homeIcon() {
  return L.divIcon({
    className: 'home-marker-shell',
    html: '<span class="home-marker" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 11.2 12 4l9 7.2v8.3a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 19.5Z"/><path d="M9 21v-6h6v6"/></svg></span>',
    iconSize: [50, 50],
    iconAnchor: [25, 25],
  })
}

function userIcon() {
  return L.divIcon({
    className: 'system-location-shell',
    html: '<span class="system-location-marker" aria-hidden="true"><i></i></span>',
    iconSize: [78, 84],
    iconAnchor: [39, 63],
  })
}

function MapController({ center, searchCenter }: { center: Center; searchCenter: Center | null }) {
  const map = useMap()
  useEffect(() => {
    if (searchCenter) {
      map.fitBounds(L.latLng(searchCenter).toBounds(6000), {
        padding: [34, 34],
        maxZoom: 14,
        animate: true,
        duration: 0.8,
      })
      return
    }
    map.flyTo(center, Math.max(map.getZoom(), 15), { duration: 0.8 })
  }, [center, map, searchCenter])
  return null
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
  const markerIcons = useMemo(() => ({
    off: icon('off_street', false), street: icon('on_street', false),
    activeOff: icon('off_street', true), activeStreet: icon('on_street', true), user: userIcon(), home: homeIcon(),
  }), [])
  return (
    <MapContainer
      center={center}
      zoom={15}
      minZoom={7}
      scrollWheelZoom
      zoomSnap={0.25}
      zoomDelta={0.25}
      wheelDebounceTime={24}
      wheelPxPerZoomLevel={320}
      zoomAnimation
      fadeAnimation
      markerZoomAnimation
      className="map-canvas"
      zoomControl={false}
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        updateWhenZooming={false}
        updateWhenIdle
        keepBuffer={4}
      />
      <MapController center={center} searchCenter={searchCenter} />
      <Marker position={HOME_LOCATION} icon={markerIcons.home} keyboard={false} title="家" zIndexOffset={300} />
      {searchCenter && (
        <Circle
          center={searchCenter}
          radius={3000}
          interactive={false}
          pathOptions={{
            color: '#59645a',
            weight: 2,
            opacity: 0.75,
            dashArray: '8 10',
            fillColor: '#7d907f',
            fillOpacity: 0.035,
          }}
        />
      )}
      {searchCenter && <Marker position={searchCenter} icon={markerIcons.user} keyboard={false} />}
      {places.map((place) => (
        <Marker
          key={place.id}
          position={place.position}
          icon={place.id === selected?.id
            ? (place.type === 'off_street' ? markerIcons.activeOff : markerIcons.activeStreet)
            : (place.type === 'off_street' ? markerIcons.off : markerIcons.street)}
          eventHandlers={{ click: () => onSelect(place) }}
          title={place.name}
        />
      ))}
    </MapContainer>
  )
}
