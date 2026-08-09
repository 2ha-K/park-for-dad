import Image from 'next/image'
import type { ParkingPlace } from '@/types/parking'

const value = (content: string | number | null) => content === null || content === '' ? '資料未提供' : content
const formatTime = (time: string | null) => time
  ? new Intl.DateTimeFormat('zh-TW', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(time))
  : '資料未提供'

export function ParkingDetail({ place }: { place: ParkingPlace }) {
  const directions = `https://www.google.com/maps/dir/?api=1&destination=${place.position.lat},${place.position.lng}&travelmode=driving`
  const isSpot = place.entityKind === 'on_street_spot'
  const spotLabel = place.spotStatus === 'available' ? '目前有空位' : place.spotStatus === 'occupied' ? '目前已占用' : '狀態未知'
  const updatedTime = formatTime(place.updatedAt)
  const spotUpdatedTime = formatTime(place.spotUpdatedAt)
  const latestUpdatedTime = isSpot ? formatTime(place.spotUpdatedAt ?? place.updatedAt) : updatedTime
  return (
    <aside className="detail-sheet" aria-label={`${place.name}詳情`}>
      <span className={`type-chip ${place.type}`}>{place.type === 'off_street' ? '停車場' : isSpot ? '路邊停車格' : '路邊停車區'}</span>
      <h2>{place.name}</h2>
      <p className="detail-address">{value(place.address)} · {place.distanceMeters < 1000 ? `${place.distanceMeters} 公尺` : `${(place.distanceMeters / 1000).toFixed(1)} 公里`}</p>
      <div className={`availability-card ${isSpot ? `spot-${place.spotStatus}` : ''}`}>
        <span>{isSpot ? '單格狀態' : '目前空位'}</span>
        <strong>{isSpot ? spotLabel : place.availableSpaces ?? '—'}</strong>
        <small>{isSpot
          ? `TDX 此車格最近更新：${latestUpdatedTime}`
          : `總車位 ${value(place.totalSpaces)} · TDX 最近更新：${updatedTime}`}</small>
      </div>
      <dl className="detail-list">
        <div><dt>收費標準</dt><dd>{value(place.rateDescription)}</dd></div>
        <div><dt>資料狀態</dt><dd>{place.freshness === 'live' ? '近期更新' : place.freshness === 'stale' ? '可能非即時' : '更新時間未提供'}</dd></div>
        <div><dt>{place.type === 'on_street' ? '路段／整批更新時間' : '更新時間'}</dt><dd>{updatedTime}</dd></div>
        {place.type === 'on_street' && (
          <div><dt>{isSpot ? '此車格更新時間' : '個別車格最新更新時間'}</dt><dd>{spotUpdatedTime}</dd></div>
        )}
      </dl>
      <a className="directions-button" href={directions} target="_blank" rel="noreferrer">
        <Image src="/icons/navigation.png" alt="" width={30} height={30} />
        <span>用 Google Maps 導航</span>
        <b aria-hidden="true">↗</b>
      </a>
    </aside>
  )
}
