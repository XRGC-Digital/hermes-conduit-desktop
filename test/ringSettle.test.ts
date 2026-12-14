// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook, settle } from './hookHarness'

// A plain function, not vi.fn: vitest tracks a returned promise and reports a rejection it made itself as unhandled.
let answer: (...args: unknown[]) => Promise<unknown> = async () => ({})
const calls: unknown[][] = []
vi.mock('../src/renderer/src/gateway', () => ({
  gateway: {
    http: (...args: unknown[]) => {
      calls.push(args)
      return answer(...args)
    }
  }
}))

const rings = await import('../src/renderer/src/state/rings')
const { PRESENCE_CAPABILITY, RINGS_CAPABILITY, RINGS_PATH, useRings } = rings

beforeEach(() => {
  calls.length = 0
  answer = async () => ({ ok: true })
})

describe('the capability read', () => {
  const ask = (capabilities: string[]) =>
    (answer = (...args: unknown[]) => {
      const path = String(args[1])
      return Promise.resolve(
        path.startsWith(RINGS_PATH)
          ? { ok: true, now: 100, rings: [{ id: 'r1', at: 99, state: 'ringing' }] }
          : { version: '1', capabilities }
      )
    })

  it('puts hermes-call-presence on the ring', async () => {
    ask([RINGS_CAPABILITY, PRESENCE_CAPABILITY])
    const hook = renderHook(() => useRings(true, []), undefined)
    await settle()
    expect(hook.result().ringing.map(r => r.presence)).toEqual([true])
    hook.unmount()
  })

  it('leaves it off for a plugin that has call-rings only', async () => {
    ask([RINGS_CAPABILITY])
    const hook = renderHook(() => useRings(true, []), undefined)
    await settle()
    expect(hook.result().ringing.map(r => r.presence)).toEqual([false])
    hook.unmount()
  })
})
