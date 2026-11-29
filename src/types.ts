export type CountryFacts = {
  stateForm: string
  government: string
  area: string
  population: string
  abbr: string
  landmark: string
  literature: string
}

export type Country = {
  id: string
  name: string
  short: string
  aliases: string[]
  continent: string
  facts: CountryFacts
}

export type ProvinceFacts = {
  abbr: string
  peoples: string
  landmarks: string
}

export type Province = {
  id: string
  name: string
  short: string
  aliases: string[]
  abbr: string
  abbrAliases: string[]
  capital: string
  capitalAliases: string[]
  region: string
  kind: string
  facts: ProvinceFacts
}

export type Scope = 'world' | 'china'
export type ChinaMode = 'name' | 'both'
export type ModeKey = 'world' | 'chinaName' | 'chinaBoth'

export type ModeProgress = {
  solved: string[]
  revealed: string[]
}

export type ProgressState = Record<ModeKey, ModeProgress>

export type GeoFeature = {
  type: 'Feature'
  id: string
  properties: {
    id: string
    lon: number
    lat: number
    zoom: number
    span: number
  }
  geometry: {
    type: string
    coordinates: unknown
  }
}

export type GeoCollection = {
  type: 'FeatureCollection'
  features: GeoFeature[]
}

export type DashCollection = {
  type: 'FeatureCollection'
  features: Array<{
    type: 'Feature'
    properties: { kind: string }
    geometry: { type: string; coordinates: unknown }
  }>
}

export function modeKey(scope: Scope, chinaMode: ChinaMode): ModeKey {
  if (scope === 'world') return 'world'
  return chinaMode === 'name' ? 'chinaName' : 'chinaBoth'
}
