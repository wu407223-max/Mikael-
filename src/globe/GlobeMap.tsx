import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'
import { AttributionControl, GeoJSONSource, Map as MapLibreMap, Marker, setWorkerUrl } from 'maplibre-gl'
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { containingRegionId, indexRegions, type RegionIndexEntry } from '@/lib/hit.ts'
import type { DashCollection, GeoCollection, Scope } from '@/types.ts'

setWorkerUrl(maplibreWorkerUrl)

export type MapLabel = {
  id: string
  text: string
  lon: number
  lat: number
  kind: 'solved' | 'revealed'
  span: number
}

export type GlobeHandle = {
  flyTo: (lon: number, lat: number, zoom: number) => void
  frame: (scope: Scope) => void
  zoomBy: (delta: number) => void
  resetBearing: () => void
}

type GlobeMapProps = {
  ref?: Ref<GlobeHandle>
  scope: Scope
  regions: GeoCollection | null
  micro: GeoCollection | null
  dash: DashCollection | null
  solvedIds: string[]
  revealedIds: string[]
  activeId: string | null
  labels: MapLabel[]
  onRegionClick: (id: string) => void
  onEmptyClick: () => void
  onBearing: (bearing: number) => void
  onImageryFallback: () => void
}

const EMPTY: GeoCollection = { type: 'FeatureCollection', features: [] }
const EMPTY_DASH: DashCollection = { type: 'FeatureCollection', features: [] }
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
const EOX = 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/g/{z}/{y}/{x}.jpg'

const VIEWS = {
  world: { center: [18, 16] as [number, number], zoom: 1.55, pitch: 32, bearing: -18 },
  china: { center: [104.2, 35.4] as [number, number], zoom: 3.15, pitch: 38, bearing: 8 },
}

function featureId(feature: { id?: string | number; properties?: { id?: string } | null }) {
  return String(feature.id ?? feature.properties?.id ?? '')
}

function onVisibleGlobe(map: MapLibreMap, lon: number, lat: number) {
  const projected = map.project([lon, lat])
  if (!Number.isFinite(projected.x) || !Number.isFinite(projected.y)) return false
  const canvas = map.getCanvas()
  const margin = 36
  if (
    projected.x < -margin ||
    projected.y < -margin ||
    projected.x > canvas.width + margin ||
    projected.y > canvas.height + margin
  ) {
    return false
  }
  const back = map.unproject(projected)
  let deltaLon = Math.abs(back.lng - lon)
  if (deltaLon > 180) deltaLon = 360 - deltaLon
  return deltaLon < 3 && Math.abs(back.lat - lat) < 3
}

export function GlobeMap({
  ref,
  scope,
  regions,
  micro,
  dash,
  solvedIds,
  revealedIds,
  activeId,
  labels,
  onRegionClick,
  onEmptyClick,
  onBearing,
  onImageryFallback,
}: GlobeMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const markersRef = useRef<Marker[]>([])
  const hoverRef = useRef<string | null>(null)
  const indexRef = useRef<RegionIndexEntry[]>([])
  const microRef = useRef<GeoCollection | null>(null)
  const [ready, setReady] = useState(false)
  const stateRef = useRef({ solvedIds, revealedIds, activeId, onRegionClick, onEmptyClick, onBearing, onImageryFallback })
  useEffect(() => {
    stateRef.current = { solvedIds, revealedIds, activeId, onRegionClick, onEmptyClick, onBearing, onImageryFallback }
  })

  useImperativeHandle(ref, () => ({
    flyTo(lon, lat, zoom) {
      const map = mapRef.current
      if (!map) return
      const narrow = map.getContainer().clientWidth < 760
      map.flyTo({
        center: [lon, lat],
        zoom,
        speed: 0.85,
        curve: 1.35,
        essential: true,
        padding: narrow
          ? { top: 168, bottom: 300, left: 12, right: 68 }
          : { top: 88, bottom: 48, left: 36, right: 84 },
      })
    },
    frame(next) {
      mapRef.current?.flyTo({ ...VIEWS[next], speed: 0.72, curve: 1.4, essential: true })
    },
    zoomBy(delta) {
      const map = mapRef.current
      if (!map) return
      map.easeTo({ zoom: map.getZoom() + delta, duration: 220 })
    },
    resetBearing() {
      const map = mapRef.current
      if (!map) return
      map.easeTo({ bearing: 0, pitch: VIEWS[scope].pitch, duration: 450 })
    },
  }))

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const map = new MapLibreMap({
      container,
      style: {
        version: 8,
        glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
        sources: {
          satellite: {
            type: 'raster',
            tiles: [ESRI],
            tileSize: 256,
            maxzoom: 18,
            attribution: '影像 © Esri、Maxar、Earthstar Geographics',
          },
        },
        layers: [{ id: 'satellite', type: 'raster', source: 'satellite' }],
      },
      center: VIEWS.world.center,
      zoom: VIEWS.world.zoom,
      pitch: VIEWS.world.pitch,
      bearing: VIEWS.world.bearing,
      minZoom: 0.85,
      maxZoom: 12.5,
      maxPitch: 70,
      attributionControl: false,
      dragRotate: true,
      pitchWithRotate: true,
      touchPitch: true,
      clickTolerance: 28,
      renderWorldCopies: false,
      fadeDuration: 180,
    })
    map.addControl(new AttributionControl({ compact: true }), 'bottom-right')
    map.doubleClickZoom.disable()
    mapRef.current = map

    let tileErrors = 0
    let swapped = false
    const paintStates = () => {
      const current = stateRef.current
      const solved = new Set(current.solvedIds)
      const revealed = new Set(current.revealedIds)
      const regionSource = map.getSource('regions')
      if (!regionSource) return
      const data = (regionSource as GeoJSONSource).serialize().data
      const features = data && typeof data === 'object' && 'features' in data ? data.features : []
      for (const feature of features) {
        const id = featureId(feature)
        if (!id) continue
        const next = {
          solved: solved.has(id),
          revealed: revealed.has(id) && !solved.has(id),
          active: current.activeId === id,
          hover: hoverRef.current === id,
        }
        map.setFeatureState({ source: 'regions', id }, next)
        if (map.getSource('micro')) map.setFeatureState({ source: 'micro', id }, next)
      }
    }

    map.on('load', () => {
      map.setProjection({ type: 'globe' })
      map.setSky({
        'sky-color': '#020713',
        'horizon-color': '#1d6f8d',
        'fog-color': '#020713',
        'sky-horizon-blend': 0.62,
        'horizon-fog-blend': 0.42,
        'atmosphere-blend': 0.85,
        'fog-ground-blend': 0.2,
      })
      map.addSource('dash', { type: 'geojson', data: EMPTY_DASH })
      map.addSource('regions', { type: 'geojson', data: EMPTY, promoteId: 'id' })
      map.addSource('micro', { type: 'geojson', data: EMPTY, promoteId: 'id' })
      map.addLayer({
        id: 'dash-fill',
        type: 'fill',
        source: 'dash',
        paint: { 'fill-color': '#ffd27a', 'fill-opacity': 0.9 },
      })
      map.addLayer({
        id: 'regions-glow',
        type: 'line',
        source: 'regions',
        paint: {
          'line-color': [
            'case',
            ['boolean', ['feature-state', 'active'], false],
            '#ffffff',
            ['boolean', ['feature-state', 'solved'], false],
            '#46ffc8',
            ['boolean', ['feature-state', 'revealed'], false],
            '#ffbf5c',
            'rgba(0,0,0,0)',
          ],
          'line-width': [
            'case',
            ['boolean', ['feature-state', 'active'], false],
            10,
            0,
          ],
          'line-blur': 3,
          'line-opacity': 0.95,
        },
      })
      map.addLayer({
        id: 'regions-casing',
        type: 'line',
        source: 'regions',
        paint: {
          'line-color': 'rgba(1, 6, 12, 0.94)',
          'line-width': ['case', ['boolean', ['feature-state', 'active'], false], 8, 6],
        },
      })
      map.addLayer({
        id: 'regions-fill',
        type: 'fill',
        source: 'regions',
        paint: {
          'fill-color': [
            'case',
            ['boolean', ['feature-state', 'active'], false],
            '#ffffff',
            ['boolean', ['feature-state', 'solved'], false],
            '#3dffc2',
            ['boolean', ['feature-state', 'revealed'], false],
            '#ffc46b',
            ['boolean', ['feature-state', 'hover'], false],
            '#d8fbff',
            '#8eecff',
          ],
          'fill-opacity': [
            'case',
            ['boolean', ['feature-state', 'active'], false],
            0.55,
            ['boolean', ['feature-state', 'solved'], false],
            0.42,
            ['boolean', ['feature-state', 'revealed'], false],
            0.4,
            ['boolean', ['feature-state', 'hover'], false],
            0.34,
            0.26,
          ],
        },
      })
      map.addLayer({
        id: 'regions-line',
        type: 'line',
        source: 'regions',
        paint: {
          'line-color': [
            'case',
            ['boolean', ['feature-state', 'active'], false],
            '#ffffff',
            ['boolean', ['feature-state', 'solved'], false],
            '#e9fff8',
            ['boolean', ['feature-state', 'revealed'], false],
            '#ffe7b8',
            '#f7feff',
          ],
          'line-width': ['case', ['boolean', ['feature-state', 'active'], false], 4.5, 3],
        },
      })
      map.addLayer({
        id: 'micro-dot',
        type: 'circle',
        source: 'micro',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 1, 5, 5, 7, 10, 4],
          'circle-color': [
            'case',
            ['boolean', ['feature-state', 'solved'], false],
            '#3dffc2',
            ['boolean', ['feature-state', 'revealed'], false],
            '#ffc46b',
            '#d8fbff',
          ],
          'circle-stroke-color': '#041018',
          'circle-stroke-width': 1.2,
          'circle-opacity': 0.92,
        },
      })
      stateRef.current.onBearing(map.getBearing())
      setReady(true)
    })

    map.on('error', (event) => {
      const message = String(event.error?.message || event.error || '')
      if (swapped || !/tile|ajax|fetch|image|failed|network/i.test(message)) return
      tileErrors += 1
      if (tileErrors < 4) return
      swapped = true
      if (map.getLayer('satellite')) map.removeLayer('satellite')
      if (map.getSource('satellite')) map.removeSource('satellite')
      map.addSource('satellite', {
        type: 'raster',
        tiles: [EOX],
        tileSize: 256,
        maxzoom: 14,
        attribution: '影像 © EOX / Sentinel-2 cloudless',
      })
      map.addLayer({ id: 'satellite', type: 'raster', source: 'satellite' }, 'dash-fill')
      stateRef.current.onImageryFallback()
    })

    map.on('rotate', () => stateRef.current.onBearing(map.getBearing()))

    const pick = (point: { x: number; y: number }, sloppy: boolean) => {
      const scores = new Map<string, number>()
      const samples = sloppy
        ? ([
            [0, 0],
            [12, 0],
            [-12, 0],
            [0, 12],
            [0, -12],
          ] as const)
        : ([[0, 0]] as const)
      for (const [dx, dy] of samples) {
        const lngLat = map.unproject([point.x + dx, point.y + dy])
        if (!onVisibleGlobe(map, lngLat.lng, lngLat.lat)) continue
        const id = containingRegionId(lngLat.lng, lngLat.lat, indexRef.current)
        if (!id) continue
        scores.set(id, (scores.get(id) ?? 0) + (dx === 0 && dy === 0 ? 8 : 1))
      }
      const microData = microRef.current
      if (microData) {
        for (const feature of microData.features) {
          if (!onVisibleGlobe(map, feature.properties.lon, feature.properties.lat)) continue
          const projected = map.project([feature.properties.lon, feature.properties.lat])
          const distance = Math.hypot(projected.x - point.x, projected.y - point.y)
          if (distance > 18) continue
          const id = feature.properties.id
          if (!scores.has(id)) scores.set(id, 5)
        }
      }
      let best = ''
      let bestScore = 0
      for (const [id, score] of scores) {
        if (score > bestScore) {
          best = id
          bestScore = score
        }
      }
      return best
    }

    let hoverFrame = 0
    let hoverPoint = { x: 0, y: 0 }
    map.on('mousemove', (event) => {
      hoverPoint = event.point
      if (hoverFrame) return
      hoverFrame = window.requestAnimationFrame(() => {
        hoverFrame = 0
        const id = pick(hoverPoint, false)
        map.getCanvas().style.cursor = id ? 'pointer' : ''
        if (id === hoverRef.current) return
        const previous = hoverRef.current
        hoverRef.current = id || null
        if (previous) {
          map.setFeatureState({ source: 'regions', id: previous }, { hover: false })
          map.setFeatureState({ source: 'micro', id: previous }, { hover: false })
        }
        if (id) {
          map.setFeatureState({ source: 'regions', id }, { hover: true })
          map.setFeatureState({ source: 'micro', id }, { hover: true })
        }
      })
    })

    map.on('click', (event) => {
      const id = pick(event.point, true)
      if (id) stateRef.current.onRegionClick(id)
      else stateRef.current.onEmptyClick()
    })

    map.on('sourcedata', (event) => {
      if (event.sourceId === 'regions' && event.isSourceLoaded) paintStates()
    })

    const resize = () => map.resize()
    const observer = new ResizeObserver(resize)
    observer.observe(container)
    window.addEventListener('resize', resize)

    return () => {
      window.cancelAnimationFrame(hoverFrame)
      window.removeEventListener('resize', resize)
      observer.disconnect()
      markersRef.current.forEach((marker) => marker.remove())
      markersRef.current = []
      map.remove()
      mapRef.current = null
      setReady(false)
    }
  }, [])

  useEffect(() => {
    indexRef.current = indexRegions(regions)
    microRef.current = micro
    const map = mapRef.current
    if (!ready || !map || !map.getSource('regions')) return
    ;(map.getSource('regions') as GeoJSONSource).setData(regions ?? EMPTY)
    ;(map.getSource('micro') as GeoJSONSource).setData(micro ?? EMPTY)
    ;(map.getSource('dash') as GeoJSONSource).setData(scope === 'china' ? (dash ?? EMPTY_DASH) : EMPTY_DASH)
  }, [ready, regions, micro, dash, scope])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !map.getSource('regions')) return
    const solved = new Set(solvedIds)
    const revealed = new Set(revealedIds)
    const data = regions ?? EMPTY
    for (const feature of data.features) {
      const id = featureId(feature)
      const next = {
        solved: solved.has(id),
        revealed: revealed.has(id) && !solved.has(id),
        active: activeId === id,
        hover: hoverRef.current === id,
      }
      map.setFeatureState({ source: 'regions', id }, next)
      map.setFeatureState({ source: 'micro', id }, next)
    }
  }, [ready, regions, solvedIds, revealedIds, activeId])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    markersRef.current.forEach((marker) => marker.remove())
    markersRef.current = []
    if (!map) return
    for (const label of labels) {
      const element = document.createElement('div')
      element.className = `map-label ${label.kind}`
      element.textContent = label.text
      element.dataset.span = String(label.span)
      const marker = new Marker({ element, anchor: 'center' }).setLngLat([label.lon, label.lat]).addTo(map)
      markersRef.current.push(marker)
    }
    const layout = () => {
      const zoom = map.getZoom()
      const fontSize = `${Math.round(Math.min(16, Math.max(11, 9 + zoom)))}px`
      const placed: Array<{ left: number; top: number; right: number; bottom: number }> = []
      const items = markersRef.current
        .map((marker) => {
          const element = marker.getElement()
          element.style.fontSize = fontSize
          const lngLat = marker.getLngLat()
          const visible = onVisibleGlobe(map, lngLat.lng, lngLat.lat)
          return { element, visible, span: Number(element.dataset.span || 0) }
        })
        .sort((a, b) => b.span - a.span)
      for (const item of items) item.element.classList.remove('is-hidden')
      for (const item of items) {
        if (!item.visible) {
          item.element.classList.add('is-hidden')
          continue
        }
        const rect = item.element.getBoundingClientRect()
        const box = { left: rect.left - 4, top: rect.top - 2, right: rect.right + 4, bottom: rect.bottom + 2 }
        const collides = placed.some(
          (other) => !(box.left > other.right || box.right < other.left || box.top > other.bottom || box.bottom < other.top),
        )
        if (collides) item.element.classList.add('is-hidden')
        else placed.push(box)
      }
    }
    layout()
    map.on('render', layout)
    return () => {
      map.off('render', layout)
    }
  }, [labels, ready])

  return <div ref={containerRef} className="globe-root" />
}
