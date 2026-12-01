import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { containingRegionId, indexRegions, pointInGeometry } from '../src/lib/hit.ts'
import type { GeoCollection } from '../src/types.ts'

const square: GeoCollection = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      id: 'OUTER',
      properties: { id: 'OUTER', lon: 0, lat: 0, zoom: 2, span: 10 },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [0, 0],
            [10, 0],
            [10, 10],
            [0, 10],
            [0, 0],
          ],
          [
            [4, 4],
            [6, 4],
            [6, 6],
            [4, 6],
            [4, 4],
          ],
        ],
      },
    },
    {
      type: 'Feature',
      id: 'INNER',
      properties: { id: 'INNER', lon: 5, lat: 5, zoom: 6, span: 1 },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [4, 4],
            [6, 4],
            [6, 6],
            [4, 6],
            [4, 4],
          ],
        ],
      },
    },
  ],
}

describe('区域命中', () => {
  it('洞内命中更小的区域，洞外命中外环', () => {
    const index = indexRegions(square)
    assert.equal(containingRegionId(5, 5, index), 'INNER')
    assert.equal(containingRegionId(1, 1, index), 'OUTER')
    assert.equal(containingRegionId(20, 20, index), '')
    assert.equal(pointInGeometry(5, 5, square.features[0].geometry), false)
  })

  it('默认视角中心落在乍得，不落在海里', () => {
    const world = JSON.parse(readFileSync(new URL('../public/geo/world.json', import.meta.url), 'utf8')) as GeoCollection
    const index = indexRegions(world)
    assert.equal(containingRegionId(18, 16, index), 'TCD')
    assert.equal(containingRegionId(0, 0, index), '')
  })

  it('中国默认中心落在甘肃', () => {
    const china = JSON.parse(readFileSync(new URL('../public/geo/china.json', import.meta.url), 'utf8')) as GeoCollection
    const index = indexRegions(china)
    assert.equal(containingRegionId(104.2, 35.4, index), '620000')
  })
})
