import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

interface CoordinatePickerMapProps {
  latitude: number
  longitude: number
  entranceLatitude: number | null
  entranceLongitude: number | null
  activePinMode: 'main' | 'entrance'
  onSelectCoordinate: (lat: number, lng: number) => void
}

export function CoordinatePickerMap({
  latitude,
  longitude,
  entranceLatitude,
  entranceLongitude,
  activePinMode,
  onSelectCoordinate,
}: CoordinatePickerMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const layerRef = useRef<L.LayerGroup | null>(null)
  const callbackRef = useRef(onSelectCoordinate)

  useEffect(() => {
    callbackRef.current = onSelectCoordinate
  }, [onSelectCoordinate])

  useEffect(() => {
    const container = containerRef.current
    if (!container || typeof window === 'undefined' || mapRef.current) return

    try {
      const map = L.map(container, {
        center: [latitude, longitude],
        zoom: 14,
      })

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        maxZoom: 19,
      }).addTo(map)

      map.on('click', (e: L.LeafletMouseEvent) => {
        callbackRef.current(
          Number(e.latlng.lat.toFixed(6)),
          Number(e.latlng.lng.toFixed(6)),
        )
      })

      const layer = L.layerGroup().addTo(map)
      mapRef.current = map
      layerRef.current = layer
    } catch {
      // Gracefully skip interactive Leaflet canvas in jsdom tests
    }

    return () => {
      if (mapRef.current) {
        mapRef.current.remove()
        mapRef.current = null
        layerRef.current = null
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const map = mapRef.current
    const layer = layerRef.current
    if (!map || !layer) return

    layer.clearLayers()

    const mainIcon = L.divIcon({
      className: 'parkease-main-picker-pin',
      html: '<div style="display:inline-flex;align-items:center;padding:4px 10px;border-radius:9999px;background:#0F172A;color:#FFFFFF;font-size:11px;font-weight:700;border:2px solid #FFFFFF;box-shadow:0 4px 12px rgba(15,23,42,0.3);white-space:nowrap;">Facility</div>',
      iconSize: [70, 26],
      iconAnchor: [35, 13],
    })

    L.marker([latitude, longitude], { icon: mainIcon }).addTo(layer)

    if (entranceLatitude !== null && entranceLongitude !== null) {
      const entranceIcon = L.divIcon({
        className: 'parkease-entrance-picker-pin',
        html: '<div style="display:inline-flex;align-items:center;padding:4px 10px;border-radius:9999px;background:#F59E0B;color:#0F172A;font-size:11px;font-weight:800;border:2px solid #FFFFFF;box-shadow:0 4px 12px rgba(15,23,42,0.3);white-space:nowrap;">Entrance</div>',
        iconSize: [76, 26],
        iconAnchor: [38, 13],
      })
      L.marker([entranceLatitude, entranceLongitude], { icon: entranceIcon }).addTo(layer)
    }

    map.panTo([latitude, longitude], { animate: false })
  }, [latitude, longitude, entranceLatitude, entranceLongitude])

  return (
    <div className="space-y-2">
      <p className="text-xs font-medium text-slate-600">
        Click anywhere on the map to set the{' '}
        <strong className="text-brand-navy">
          {activePinMode === 'main' ? 'Main Parking Location' : 'Vehicle Entrance Pin'}
        </strong>
        .
      </p>
      <div
        className="relative h-[300px] w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100"
        data-testid="coordinate-picker-map"
      >
        <div ref={containerRef} className="h-full w-full z-0" />
      </div>
    </div>
  )
}
