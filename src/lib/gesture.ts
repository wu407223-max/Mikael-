type GestureHandlers = {
  single: (id: string) => void
  double: (id: string) => void
  triple: (id: string) => void
}

type Schedule = {
  set: (fn: () => void, ms: number) => number
  clear: (id: number) => void
}

function browserSchedule(): Schedule {
  return {
    set(fn, ms) {
      return globalThis.setTimeout(fn, ms) as unknown as number
    },
    clear(id) {
      globalThis.clearTimeout(id)
    },
  }
}

export function createClickGate(delay = 560, schedule: Schedule = browserSchedule()) {
  let id: string | null = null
  let count = 0
  let timer = 0
  return {
    click(next: string, handlers: GestureHandlers) {
      schedule.clear(timer)
      if (id !== next) {
        id = next
        count = 0
      }
      count += 1
      if (count === 1) {
        handlers.single(next)
      } else if (count === 2) {
        handlers.double(next)
      } else {
        const target = next
        id = null
        count = 0
        handlers.triple(target)
        return
      }
      const snapshot = count
      const target = next
      timer = schedule.set(() => {
        if (id === target && count === snapshot) {
          id = null
          count = 0
        }
      }, delay)
    },
    cancel() {
      schedule.clear(timer)
      id = null
      count = 0
    },
  }
}
