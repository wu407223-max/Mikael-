import type { ModeProgress, ProgressState } from '@/types'

const PROGRESS_KEY = 'huanyu-shitu-progress-v1'
export const HELP_KEY = 'huanyu-shitu-help-seen'

export const emptyProgress = (): ProgressState => ({
  world: { solved: [], revealed: [] },
  chinaName: { solved: [], revealed: [] },
  chinaBoth: { solved: [], revealed: [] },
})

function cleanList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return [...new Set(value.filter((item) => typeof item === 'string' && item.length > 0))]
}

function cleanMode(value: unknown): ModeProgress {
  const record = value && typeof value === 'object' ? (value as { solved?: unknown; revealed?: unknown }) : {}
  const solved = cleanList(record.solved)
  const solvedSet = new Set(solved)
  return {
    solved,
    revealed: cleanList(record.revealed).filter((id) => !solvedSet.has(id)),
  }
}

export function loadProgress(): ProgressState {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY)
    if (!raw) return emptyProgress()
    const parsed = JSON.parse(raw) as Partial<ProgressState>
    return {
      world: cleanMode(parsed.world),
      chinaName: cleanMode(parsed.chinaName),
      chinaBoth: cleanMode(parsed.chinaBoth),
    }
  } catch {
    return emptyProgress()
  }
}

export function saveProgress(progress: ProgressState) {
  localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress))
}
