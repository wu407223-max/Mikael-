import type { GeoCollection } from '../types.ts'

type Ring = number[][]
type Polygon = Ring[]

export type RegionIndexEntry = {
  id: string
  span: number
  bbox: [number, number, number, number]
  geometry: { type: string; coordinates: unknown }
}

export function pointInRing(lon: number, lat: number, ring: Ring) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i]?.[0]
    const yi = ring[i]?.[1]
    const xj = ring[j]?.[0]
    const yj = ring[j]?.[1]
    if (xi === undefined || yi === undefined || xj === undefined || yj === undefined) continue
    const intersects = (yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi
    if (intersects) inside = !inside
  }
  return inside
}

function polygonContains(lon: number, lat: number, polygon: Polygon) {
  const outer = polygon[0]
  if (!outer || !pointInRing(lon, lat, outer)) return false
  for (let index = 1; index < polygon.length; index += 1) {
    const hole = polygon[index]
    if (hole && pointInRing(lon, lat, hole)) return false
  }
  return true
}

export function pointInGeometry(lon: number, lat: number, geometry: { type: string; coordinates: unknown }) {
  if (geometry.type === 'Polygon') return polygonContains(lon, lat, geometry.coordinates as Polygon)
  if (geometry.type === 'MultiPolygon') {
    return (geometry.coordinates as Polygon[]).some((polygon) => polygonContains(lon, lat, polygon))
  }
  return false
}

function walkCoords(coords: unknown, bbox: [number, number, number, number]) {
  if (!Array.isArray(coords)) return
  if (typeof coords[0] === 'number') {
    const lon = coords[0]
    const lat = coords[1]
    if (typeof lon !== 'number' || typeof lat !== 'number') return
    if (lon < bbox[0]) bbox[0] = lon
    if (lat < bbox[1]) bbox[1] = lat
    if (lon > bbox[2]) bbox[2] = lon
    if (lat > bbox[3]) bbox[3] = lat
    return
  }
  for (const child of coords) walkCoords(child, bbox)
}

export function indexRegions(collection: GeoCollection | null): RegionIndexEntry[] {
  if (!collection) return []
  return collection.features.map((feature) => {
    const bbox: [number, number, number, number] = [180, 90, -180, -90]
    walkCoords(feature.geometry.coordinates, bbox)
    return {
      id: feature.properties.id || feature.id,
      span: feature.properties.span,
      bbox,
      geometry: feature.geometry,
    }
  })
}

export function containingRegionId(lon: number, lat: number, regions: readonly RegionIndexEntry[]) {
  let bestId = ''
  let bestSpan = Number.POSITIVE_INFINITY
  for (const region of regions) {
    const [minLon, minLat, maxLon, maxLat] = region.bbox
    if (lon < minLon || lon > maxLon || lat < minLat || lat > maxLat) continue
    if (!pointInGeometry(lon, lat, region.geometry)) continue
    if (region.span < bestSpan) {
      bestSpan = region.span
      bestId = region.id
    }
  }
  return bestId
}
