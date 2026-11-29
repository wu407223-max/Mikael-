type GestureHandlers = {
  single: (id: string) => void
  double: (id: string) => void
  triple: (id: string) => void
}

export function createClickGate(delay = 380) {
  let id: string | null = null
  let count = 0
  let timer = 0
  return {
    click(next: string, handlers: GestureHandlers) {
      window.clearTimeout(timer)
      if (id !== next) {
        id = next
        count = 0
      }
      count += 1
      if (count >= 3) {
        const target = next
        id = null
        count = 0
        handlers.triple(target)
        return
      }
      const snapshot = count
      const target = next
      timer = window.setTimeout(() => {
        id = null
        count = 0
        if (snapshot === 1) handlers.single(target)
        else handlers.double(target)
      }, delay)
    },
    cancel() {
      window.clearTimeout(timer)
      id = null
      count = 0
    },
  }
}
