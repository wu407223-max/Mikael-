import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const polygonClipping = require('polygon-clipping')

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const rawDir = '/tmp/georaw'
const outDir = path.join(root, 'public/geo')

const ID_FIX = {
  PSX: 'PSE',
  SDS: 'SSD',
  TWN: 'CHN',
  HKG: 'CHN',
  MAC: 'CHN',
  CYN: 'CYP',
  SOL: 'SOM',
  KOS: 'SRB',
}

function readIds(file, pattern) {
  const text = fs.readFileSync(path.join(root, file), 'utf8')
  return [...text.matchAll(pattern)].map((match) => match[1])
}

function readCountryIds() {
  const dir = path.join(root, 'src/data/countries')
  const ids = []
  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith('.ts')) continue
    ids.push(...readIds(path.join('src/data/countries', file), /id:\s*'([A-Z]{3})'/g))
  }
  return new Set(ids)
}

const countryIds = readCountryIds()
const provinceIds = new Set(readIds('src/data/provinces.ts', /id:\s*'(\d{6})'/g))

if (countryIds.size < 190) {
  console.error(`country ids parsed: ${countryIds.size}`)
  process.exit(1)
}

const PI = Math.PI
const A = 6378245
const EE = 0.006693421622965943

function outOfChina(lon, lat) {
  return lon < 72.004 || lon > 137.8347 || lat < 0.8293 || lat > 55.8271
}

function transformLat(x, y) {
  let ret = -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x))
  ret += ((20 * Math.sin(6 * x * PI) + 20 * Math.sin(2 * x * PI)) * 2) / 3
  ret += ((20 * Math.sin(y * PI) + 40 * Math.sin((y / 3) * PI)) * 2) / 3
  ret += ((160 * Math.sin((y / 12) * PI) + 320 * Math.sin((y * PI) / 30)) * 2) / 3
  return ret
}

function transformLon(x, y) {
  let ret = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x))
  ret += ((20 * Math.sin(6 * x * PI) + 20 * Math.sin(2 * x * PI)) * 2) / 3
  ret += ((20 * Math.sin(x * PI) + 40 * Math.sin((x / 3) * PI)) * 2) / 3
  ret += ((150 * Math.sin((x / 12) * PI) + 300 * Math.sin((x / 30) * PI)) * 2) / 3
  return ret
}

function gcj02ToWgs84(lon, lat) {
  if (outOfChina(lon, lat)) return [lon, lat]
  let dLat = transformLat(lon - 105, lat - 35)
  let dLon = transformLon(lon - 105, lat - 35)
  const radLat = (lat / 180) * PI
  let magic = Math.sin(radLat)
  magic = 1 - EE * magic * magic
  const sqrtMagic = Math.sqrt(magic)
  dLat = (dLat * 180) / (((A * (1 - EE)) / (magic * sqrtMagic)) * PI)
  dLon = (dLon * 180) / ((A / sqrtMagic) * Math.cos(radLat) * PI)
  return [lon * 2 - (lon + dLon), lat * 2 - (lat + dLat)]
}

function mapCoords(coords, fn) {
  if (typeof coords[0] === 'number') return fn(coords)
  return coords.map((item) => mapCoords(item, fn))
}

function roundPoint(point, digits) {
  const factor = 10 ** digits
  return [Math.round(point[0] * factor) / factor, Math.round(point[1] * factor) / factor]
}

function dedupeRing(ring) {
  const out = []
  for (const point of ring) {
    const prev = out[out.length - 1]
    if (!prev || prev[0] !== point[0] || prev[1] !== point[1]) out.push(point)
  }
  if (out.length > 1 && (out[0][0] !== out[out.length - 1][0] || out[0][1] !== out[out.length - 1][1])) {
    out.push(out[0])
  }
  return out
}

function distToSeg2(p, a, b) {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len = dx * dx + dy * dy
  if (len === 0) {
    const ex = p[0] - a[0]
    const ey = p[1] - a[1]
    return ex * ex + ey * ey
  }
  let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len
  t = Math.max(0, Math.min(1, t))
  const x = p[0] - (a[0] + t * dx)
  const y = p[1] - (a[1] + t * dy)
  return x * x + y * y
}

function simplifyRing(ring, tolerance) {
  if (ring.length <= 8) return ring
  const closed = ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]
  const points = closed ? ring.slice(0, -1) : ring.slice()
  if (points.length <= 4) return ring
  const keep = new Uint8Array(points.length)
  keep[0] = 1
  keep[points.length - 1] = 1
  const stack = [[0, points.length - 1]]
  const limit = tolerance * tolerance
  while (stack.length) {
    const [start, end] = stack.pop()
    let max = 0
    let index = -1
    for (let i = start + 1; i < end; i += 1) {
      const distance = distToSeg2(points[i], points[start], points[end])
      if (distance > max) {
        max = distance
        index = i
      }
    }
    if (index !== -1 && max > limit) {
      keep[index] = 1
      stack.push([start, index], [index, end])
    }
  }
  const simplified = points.filter((_, index) => keep[index])
  if (closed) simplified.push(simplified[0])
  return simplified.length >= 4 ? simplified : ring
}

function ringBBox(ring) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const [x, y] of ring) {
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }
  return [minX, minY, maxX, maxY]
}

function ringArea(ring) {
  let sum = 0
  for (let i = 0; i < ring.length - 1; i += 1) {
    sum += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1]
  }
  return Math.abs(sum / 2)
}

function crossesAntimeridian(ring) {
  for (let i = 1; i < ring.length; i += 1) {
    if (Math.abs(ring[i][0] - ring[i - 1][0]) > 180) return true
  }
  return false
}

function cleanPolygon(polygon, tolerance, digits) {
  return polygon
    .map((ring, index) => {
      const rounded = dedupeRing(ring.map((point) => roundPoint(point, digits)))
      if (crossesAntimeridian(rounded)) return rounded
      const box = ringBBox(rounded)
      const span = Math.max(box[2] - box[0], box[3] - box[1])
      const localTolerance = span < 0.4 ? Math.min(tolerance, 0.004) : tolerance
      const simplified = index === 0 || rounded.length > 12 ? simplifyRing(rounded, localTolerance) : rounded
      return dedupeRing(simplified)
    })
    .filter((ring) => ring.length >= 4)
}

function asPolygons(geometry) {
  if (!geometry) return []
  if (geometry.type === 'Polygon') return [geometry.coordinates]
  if (geometry.type === 'MultiPolygon') return geometry.coordinates
  return []
}

function polygonSpan(polygon) {
  const box = ringBBox(polygon[0])
  return Math.max(box[2] - box[0], box[3] - box[1])
}

function collectionSpan(polygons) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const polygon of polygons) {
    const box = ringBBox(polygon[0])
    minX = Math.min(minX, box[0])
    minY = Math.min(minY, box[1])
    maxX = Math.max(maxX, box[2])
    maxY = Math.max(maxY, box[3])
  }
  return Math.max(maxX - minX, maxY - minY)
}

function recommendZoom(span) {
  if (span > 50) return 2.1
  if (span > 25) return 2.8
  if (span > 12) return 3.6
  if (span > 6) return 4.4
  if (span > 3) return 5.2
  if (span > 1.2) return 6.2
  if (span > 0.45) return 7.6
  if (span > 0.18) return 9
  return 11.4
}

function quizIdOf(properties) {
  const admin = properties.ADM0_A3
  if (ID_FIX[admin]) return ID_FIX[admin]
  if (countryIds.has(admin)) return admin
  return null
}

function unionPolygons(groups) {
  let accumulated = null
  for (const geometry of groups) {
    const polygons = asPolygons(geometry).filter((polygon) => polygon[0]?.length >= 4 && !crossesAntimeridian(polygon[0]))
    const antimeridian = asPolygons(geometry).filter((polygon) => polygon[0]?.length >= 4 && crossesAntimeridian(polygon[0]))
    if (!accumulated) {
      accumulated = polygons
    } else if (polygons.length) {
      try {
        accumulated = polygonClipping.union(accumulated, polygons)
      } catch (error) {
        console.warn('union failed, concatenating', error.message)
        accumulated = accumulated.concat(polygons)
      }
    }
    if (antimeridian.length) accumulated = (accumulated || []).concat(antimeridian)
  }
  return accumulated || []
}

function featureCollection(features) {
  return { type: 'FeatureCollection', features }
}

function buildWorld() {
  const source = JSON.parse(fs.readFileSync(path.join(rawDir, 'ne_50m.geojson'), 'utf8'))
  const grouped = new Map()
  for (const feature of source.features) {
    const id = quizIdOf(feature.properties)
    if (!id) continue
    if (!grouped.has(id)) grouped.set(id, [])
    grouped.get(id).push(feature)
  }

  const features = []
  const micro = []
  const missing = [...countryIds].filter((id) => !grouped.has(id))
  if (missing.length) {
    console.error('missing geometries', missing.join(','))
    process.exit(1)
  }

  for (const [id, parts] of grouped) {
    const primary = parts.find((feature) => feature.properties.ADM0_A3 === id) || parts[0]
    const polygons = unionPolygons(parts.map((feature) => feature.geometry))
      .map((polygon) => cleanPolygon(polygon, 0.025, 3))
      .filter((polygon) => polygon.length && polygon[0].length >= 4)
    if (!polygons.length) {
      console.error('empty geometry', id)
      process.exit(1)
    }
    const largest = polygons.reduce((best, polygon) => (ringArea(polygon[0]) > ringArea(best[0]) ? polygon : best))
    const span = collectionSpan(polygons)
    const largestSpan = polygonSpan(largest)
    const lon = Number(primary.properties.LABEL_X)
    const lat = Number(primary.properties.LABEL_Y)
    const properties = {
      id,
      lon,
      lat,
      zoom: recommendZoom(span),
      span: Number(span.toFixed(3)),
    }
    features.push({
      type: 'Feature',
      id,
      properties,
      geometry: polygons.length === 1 ? { type: 'Polygon', coordinates: polygons[0] } : { type: 'MultiPolygon', coordinates: polygons },
    })
    if (largestSpan < 0.55) {
      micro.push({
        type: 'Feature',
        id,
        properties,
        geometry: { type: 'Point', coordinates: [lon, lat] },
      })
    }
  }

  features.sort((a, b) => a.id.localeCompare(b.id))
  return {
    world: featureCollection(features),
    micro: featureCollection(micro),
  }
}

function buildChina() {
  const source = JSON.parse(fs.readFileSync(path.join(rawDir, 'china_datav.json'), 'utf8'))
  const features = []
  const dashPolygons = []
  for (const feature of source.features) {
    const adcode = String(feature.properties.adcode ?? '')
    if (adcode === '100000_JD') {
      dashPolygons.push(
        ...asPolygons(feature.geometry).map((polygon) =>
          polygon.map((ring) => dedupeRing(ring.map((point) => roundPoint(gcj02ToWgs84(point[0], point[1]), 4)))),
        ),
      )
      continue
    }
    if (!provinceIds.has(adcode)) {
      console.error('unexpected province', adcode, feature.properties.name)
      process.exit(1)
    }
    const converted = mapCoords(feature.geometry.coordinates, (point) => roundPoint(gcj02ToWgs84(point[0], point[1]), 4))
    const geometry = { type: feature.geometry.type, coordinates: converted }
    const polygons = asPolygons(geometry)
      .map((polygon) => cleanPolygon(polygon, 0.012, 4))
      .filter((polygon) => polygon[0]?.length >= 4)
    const anchor = feature.properties.centroid || feature.properties.center
    const [lon, lat] = gcj02ToWgs84(anchor[0], anchor[1]).map((value) => Math.round(value * 10000) / 10000)
    const span = collectionSpan(polygons)
    features.push({
      type: 'Feature',
      id: adcode,
      properties: { id: adcode, lon, lat, zoom: recommendZoom(span), span: Number(span.toFixed(3)) },
      geometry: polygons.length === 1 ? { type: 'Polygon', coordinates: polygons[0] } : { type: 'MultiPolygon', coordinates: polygons },
    })
  }
  const present = new Set(features.map((feature) => feature.id))
  const missing = [...provinceIds].filter((id) => !present.has(id))
  if (missing.length || features.length !== 34) {
    console.error('province geometry mismatch', missing)
    process.exit(1)
  }
  features.sort((a, b) => a.id.localeCompare(b.id))
  const micro = features
    .filter((feature) => feature.properties.span < 0.8)
    .map((feature) => ({
      type: 'Feature',
      id: feature.id,
      properties: feature.properties,
      geometry: { type: 'Point', coordinates: [feature.properties.lon, feature.properties.lat] },
    }))
  return {
    china: featureCollection(features),
    micro: featureCollection(micro),
    dash: featureCollection([
      {
        type: 'Feature',
        properties: { kind: 'dash' },
        geometry: { type: 'MultiPolygon', coordinates: dashPolygons.filter((polygon) => polygon[0]?.length >= 4) },
      },
    ]),
  }
}

fs.mkdirSync(outDir, { recursive: true })
const world = buildWorld()
const china = buildChina()
fs.writeFileSync(path.join(outDir, 'world.json'), JSON.stringify(world.world))
fs.writeFileSync(path.join(outDir, 'micro.json'), JSON.stringify(world.micro))
fs.writeFileSync(path.join(outDir, 'china.json'), JSON.stringify(china.china))
fs.writeFileSync(path.join(outDir, 'china-micro.json'), JSON.stringify(china.micro))
fs.writeFileSync(path.join(outDir, 'china-dash.json'), JSON.stringify(china.dash))
const size = (name) => `${name} ${(fs.statSync(path.join(outDir, name)).size / 1024).toFixed(0)}KB`
console.log(size('world.json'), size('micro.json'), size('china.json'), size('china-micro.json'), size('china-dash.json'))
console.log(
  'countries',
  world.world.features.length,
  'micro',
  world.micro.features.length,
  'provinces',
  china.china.features.length,
  'china-micro',
  china.micro.features.length,
)
