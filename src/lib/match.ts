import * as OpenCC from 'opencc-js'

const toCn = OpenCC.Converter({ from: 'tw', to: 'cn' })

const PUNCT =
  /[\s·・•‧.．。,，、;；:：!！?？'"“”‘’`~～\-—–_/\\()（）[\]【】{}「」『』《》<>+＋&＆]/g

/** 由长到短，只从用户输入末尾剥离，避免把“刚果”同时判给两个刚果。 */
export const NAME_SUFFIXES = [
  '维吾尔自治区',
  '壮族自治区',
  '回族自治区',
  '特别行政区',
  '民主主义人民共和国',
  '人民民主共和国',
  '伊斯兰共和国',
  '联邦民主共和国',
  '玻利瓦尔共和国',
  '民主人民共和国',
  '联邦共和国',
  '民主共和国',
  '人民共和国',
  '联合共和国',
  '联合酋长国',
  '合众国',
  '联合王国',
  '自治区',
  '共和国',
  '大公国',
  '酋长国',
  '苏丹国',
  '独立国',
  '王国',
  '公国',
  '联邦',
  '省',
  '市',
]

export const CAPITAL_SUFFIXES = ['市']

export function normalize(raw: string): string {
  return toCn(raw.normalize('NFKC')).replace(PUNCT, '').toLowerCase()
}

export function inputVariants(raw: string, suffixes: readonly string[], minStem = 2): string[] {
  const base = normalize(raw)
  if (!base) return []
  const out = [base]
  let current = base
  const ordered = [...suffixes].sort((a, b) => b.length - a.length)
  for (let i = 0; i < 4; i += 1) {
    const suffix = ordered.find((item) => current.endsWith(item) && current.length - item.length >= minStem)
    if (!suffix) break
    current = current.slice(0, -suffix.length)
    out.push(current)
  }
  return out
}

export function matchesAny(
  raw: string,
  accepted: readonly string[],
  suffixes: readonly string[],
  minStem = 2,
): boolean {
  const variants = inputVariants(raw, suffixes, minStem)
  if (variants.length === 0) return false
  const allowed = new Set(accepted.map((item) => normalize(item)).filter((item) => item.length > 0))
  return variants.some((item) => allowed.has(item))
}

export function uniqueNames(parts: readonly string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const part of parts) {
    const key = normalize(part)
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push(part)
  }
  return out
}
