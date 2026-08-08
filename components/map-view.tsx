'use client'

import { useEffect, useMemo } from 'react'
import L from 'leaflet'
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet'
import type { ParkingPlace } from '@/types/parking'

type Center = { lat: number; lng: number }

function icon(type: ParkingPlace['type'], active: boolean) {
  const label = type === 'off_street' ? 'P' : '▥'
  return L.divIcon({
    className: '',
    html: `<span class="parking-pin ${type} ${active ? 'active' : ''}" aria-hidden="true"><b>${label}</b></span>`,
    iconSize: [42, 48],
    iconAnchor: [21, 44],
  })
}

function userIcon() {
  return L.divIcon({ className: '', html: '<span class="user-pin"><i></i></span>', iconSize: [30, 30], iconAnchor: [15, 15] })
}

function MapController({ center, onCenterChange }: { center: Center; onCenterChange: (center: Center) => void }) {
  const map = useMap()
  useEffect(() => { map.flyTo(center, Math.max(map.getZoom(), 15), { duration: 0.8 }) }, [center, map])
  useMapEvents({ moveend: () => { const next = map.getCenter(); onCenterChange({ lat: next.lat, lng: next.lng }) } })
  return null
}

export function MapView({
  center,
  searchCenter,
  places,
  selected,
  onSelect,
  onCenterChange,
}: {
  center: Center
  searchCenter: Center | null
  places: ParkingPlace[]
  selected: ParkingPlace | null
  onSelect: (place: ParkingPlace) => void
  onCenterChange: (center: Center) => void
}) {
  const markerIcons = useMemo(() => ({
    off: icon('off_street', false), street: icon('on_street', false),
    activeOff: icon('off_street', true), activeStreet: icon('on_street', true), user: userIcon(),
  }), [])
  return (
    <MapContainer center={center} zoom={15} minZoom={7} scrollWheelZoom className="map-canvas" zoomControl={false}>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <MapController center={center} onCenterChange={onCenterChange} />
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
