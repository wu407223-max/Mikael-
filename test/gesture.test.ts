import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createClickGate } from '../src/lib/gesture.ts'

function manualGate() {
  let pending: (() => void) | null = null
  const gate = createClickGate(560, {
    set(fn) {
      pending = fn
      return 1
    },
    clear() {
      pending = null
    },
  })
  return {
    gate,
    flush() {
      const run = pending
      pending = null
      run?.()
    },
  }
}

describe('触控点击', () => {
  it('第一次点击立刻出题，第二次资料，第三次揭晓', () => {
    const calls: string[] = []
    const { gate } = manualGate()
    const handlers = {
      single: (id: string) => calls.push(`single:${id}`),
      double: (id: string) => calls.push(`double:${id}`),
      triple: (id: string) => calls.push(`triple:${id}`),
    }
    gate.click('TCD', handlers)
    gate.click('TCD', handlers)
    gate.click('TCD', handlers)
    assert.deepEqual(calls, ['single:TCD', 'double:TCD', 'triple:TCD'])
  })

  it('换一个地区会重新从单击开始', () => {
    const calls: string[] = []
    const { gate, flush } = manualGate()
    const handlers = {
      single: (id: string) => calls.push(`single:${id}`),
      double: (id: string) => calls.push(`double:${id}`),
      triple: (id: string) => calls.push(`triple:${id}`),
    }
    gate.click('CHN', handlers)
    gate.click('JPN', handlers)
    flush()
    gate.click('JPN', handlers)
    assert.deepEqual(calls, ['single:CHN', 'single:JPN', 'single:JPN'])
  })
})
