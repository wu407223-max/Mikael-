import type { Country } from '../../types.ts'
import { africa } from './africa.ts'
import { americas } from './americas.ts'
import { asia } from './asia.ts'
import { europe } from './europe.ts'
import { oceania } from './oceania.ts'

export const countries: Country[] = [...asia, ...europe, ...africa, ...americas, ...oceania]

export const countryById = new Map(countries.map((country) => [country.id, country]))
