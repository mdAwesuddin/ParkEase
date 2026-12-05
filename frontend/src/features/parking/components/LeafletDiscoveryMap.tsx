import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { formatPrice } from '../parkingTypes'

export interface MapMarkerItem {
  id: string
  title: string
  latitude: number
  longitude: number
  entranceLatitude?: number | null
  entranceLongitude?: number | null
  priceLabel?: string
  startingHourlyRate?: number | null
  currency?: string
  address?: string
}

interface LeafletDiscoveryMapProps {
  markers: MapMarkerItem[]
  selectedId?: string | null
  onSelectMarker?: (id: string) => void
  center?: { latitude: number; longitude: number } | null
  showEntrancePin?: boolean
  className?: string
  heightClassName?: string
}

const DEFAULT_CENTER: [number, number] = [47.6062, -122.3321]

export function LeafletDiscoveryMap({
  markers,
  selectedId = null,
  onSelectMarker,
  center = null,
  showEntrancePin = false,
  className = '',
  heightClassName = 'h-[420px]',
}: LeafletDiscoveryMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const layerGroupRef = useRef<L.LayerGroup | null>(null)

  useEffect(() => {
    const container = containerRef.current
    if (!container || typeof window === 'undefined') return
    if (mapRef.current) return

    try {
      const initialCenter: [number, number] = center
        ? [center.latitude, center.longitude]
        : markers[0]
          ? [markers[0].latitude, markers[0].longitude]
          : DEFAULT_CENTER

      const map = L.map(container, {
        center: initialCenter,
        zoom: markers.length === 1 ? 15 : 13,
        scrollWheelZoom: true,
      })

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        maxZoom: 19,
      }).addTo(map)

      const layerGroup = L.layerGroup().addTo(map)
      mapRef.current = map
      layerGroupRef.current = layerGroup
    } catch {
      // jsdom test environments without full SVG/canvas layout skip map rendering gracefully
    }

    return () => {
      if (mapRef.current) {
        mapRef.current.remove()
        mapRef.current = null
        layerGroupRef.current = null
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const map = mapRef.current
    const layerGroup = layerGroupRef.current
    if (!map || !layerGroup) return

    layerGroup.clearLayers()

    const boundsPoints: L.LatLngExpression[] = []

    if (center) {
      const centerIcon = L.divIcon({
        className: 'parkease-search-center-pin',
        html: '<div style="width:14px;height:14px;border-radius:9999px;background:#0D9488;border:3px solid #ffffff;box-shadow:0 0 0 4px rgba(13,148,136,0.28);"></div>',
        iconSize: [14, 14],
        iconAnchor: [7, 7],
      })
      L.marker([center.latitude, center.longitude], { icon: centerIcon })
        .bindTooltip('Search Center', { direction: 'top' })
        .addTo(layerGroup)
      boundsPoints.push([center.latitude, center.longitude])
    }

    for (const item of markers) {
      const isSelected = item.id === selectedId
      const label =
        item.priceLabel ??
        (item.startingHourlyRate !== null && item.startingHourlyRate !== undefined
          ? `${formatPrice(item.startingHourlyRate, item.currency)}/hr`
          : 'P')

      const bg = isSelected ? '#0D9488' : '#0F172A'
      const border = isSelected ? '#FFFFFF' : '#CBD5E1'
      const scale = isSelected ? 'scale(1.12)' : 'scale(1)'

      const icon = L.divIcon({
        className: 'parkease-price-pin',
        html: `<div style="display:inline-flex;align-items:center;justify-content:center;padding:4px 10px;border-radius:9999px;background:${bg};color:#FFFFFF;font-size:12px;font-weight:700;border:2px solid ${border};box-shadow:0 6px 18px rgba(15,23,42,0.26);white-space:nowrap;transform:${scale};transition:transform 150ms ease;">${label}</div>`,
        iconSize: [68, 28],
        iconAnchor: [34, 14],
      })

      const marker = L.marker([item.latitude, item.longitude], {
        icon,
        zIndexOffset: isSelected ? 1000 : 0,
      })

      marker.bindTooltip(`${item.title}${item.address ? ` · ${item.address}` : ''}`, {
        direction: 'top',
        offset: [0, -14],
      })

      if (onSelectMarker) {
        marker.on('click', () => onSelectMarker(item.id))
      }

      marker.addTo(layerGroup)
      boundsPoints.push([item.latitude, item.longitude])

      if (
        showEntrancePin &&
        item.entranceLatitude !== null &&
        item.entranceLatitude !== undefined &&
        item.entranceLongitude !== null &&
        item.entranceLongitude !== undefined
      ) {
        const entranceIcon = L.divIcon({
          className: 'parkease-entrance-pin',
          html: '<div style="display:inline-flex;align-items:center;padding:3px 8px;border-radius:9999px;background:#F59E0B;color:#0F172A;font-size:11px;font-weight:800;border:2px solid #FFFFFF;box-shadow:0 4px 12px rgba(15,23,42,0.25);white-space:nowrap;">Entrance</div>',
          iconSize: [74, 24],
          iconAnchor: [37, 12],
        })
        L.marker([item.entranceLatitude, item.entranceLongitude], { icon: entranceIcon })
          .bindTooltip('Vehicle Entrance', { direction: 'top' })
          .addTo(layerGroup)
        boundsPoints.push([item.entranceLatitude, item.entranceLongitude])
      }
    }

    if (boundsPoints.length === 1) {
      map.setView(boundsPoints[0]!, 15, { animate: false })
    } else if (boundsPoints.length > 1) {
      map.fitBounds(L.latLngBounds(boundsPoints), { padding: [42, 42], maxZoom: 15 })
    }
  }, [markers, selectedId, center, showEntrancePin, onSelectMarker])

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 ${heightClassName} ${className}`}
      data-testid="leaflet-discovery-map"
    >
      <div ref={containerRef} className="h-full w-full z-0" />
    </div>
  )
}
