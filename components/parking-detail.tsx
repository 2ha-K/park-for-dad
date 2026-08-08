import Image from 'next/image'
import type { ParkingPlace } from '@/types/parking'

const value = (content: string | number | null) => content === null || content === '' ? '資料未提供' : content

export function ParkingDetail({ place, onClose }: { place: ParkingPlace; onClose: () => void }) {
  const directions = `https://www.google.com/maps/dir/?api=1&destination=${place.position.lat},${place.position.lng}&travelmode=driving`
  return (
    <aside className="detail-sheet" aria-label={`${place.name}詳情`}>
      <button className="sheet-close" type="button" onClick={onClose} aria-label="關閉詳情">×</button>
      <span className={`type-chip ${place.type}`}>{place.type === 'off_street' ? '停車場' : '路邊停車區'}</span>
      <h2>{place.name}</h2>
      <p className="detail-address">{value(place.address)} · {place.distanceMeters < 1000 ? `${place.distanceMeters} 公尺` : `${(place.distanceMeters / 1000).toFixed(1)} 公里`}</p>
      <div className="availability-card">
        <span>目前空位</span>
        <strong>{place.availableSpaces ?? '—'}</strong>
        <small>總車位 {value(place.totalSpaces)}</small>
      </div>
      <dl className="detail-list">
        <div><dt>開放時間</dt><dd>{value(place.serviceHours)}</dd></div>
        <div><dt>收費標準</dt><dd>{value(place.rateDescription)}</dd></div>
        <div><dt>資料狀態</dt><dd>{place.freshness === 'live' ? '近期更新' : place.freshness === 'stale' ? '可能非即時' : '更新時間未提供'}</dd></div>
        <div><dt>更新時間</dt><dd>{place.updatedAt ? new Intl.DateTimeFormat('zh-TW', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(place.updatedAt)) : '資料未提供'}</dd></div>
      </dl>
      <a className="directions-button" href={directions} target="_blank" rel="noreferrer">
        <Image src="/icons/navigation.png" alt="" width={30} height={30} />
        <span>用 Google Maps 導航</span>
        <b aria-hidden="true">↗</b>
      </a>
    </aside>
  )
}
