import type { Country, Province } from '../types.ts'
import { countries } from './countries/index.ts'
import { provinces } from './provinces.ts'
import { CAPITAL_SUFFIXES, NAME_SUFFIXES, matchesAny, uniqueNames } from '../lib/match.ts'

export function countryAnswers(country: Country): string[] {
  return uniqueNames([country.name, country.short, ...country.aliases])
}

export function provinceNameAnswers(province: Province): string[] {
  return uniqueNames([province.name, province.short, ...province.aliases])
}

export function provinceAbbrAnswers(province: Province): string[] {
  return uniqueNames([province.abbr, ...province.abbrAliases])
}

export function provinceCapitalAnswers(province: Province): string[] {
  return uniqueNames([province.capital, ...province.capitalAliases])
}

export function isCountryNameCorrect(country: Country, input: string): boolean {
  return matchesAny(input, countryAnswers(country), NAME_SUFFIXES)
}

export function isProvinceNameCorrect(province: Province, input: string): boolean {
  return matchesAny(input, provinceNameAnswers(province), NAME_SUFFIXES)
}

export function judgeProvinceBoth(province: Province, abbr: string, capital: string): {
  abbrOk: boolean
  capitalOk: boolean
  ok: boolean
} {
  const abbrOk = matchesAny(abbr, provinceAbbrAnswers(province), [], 1)
  const capitalOk = matchesAny(capital, provinceCapitalAnswers(province), CAPITAL_SUFFIXES)
  return { abbrOk, capitalOk, ok: abbrOk && capitalOk }
}

export { countries, provinces }
