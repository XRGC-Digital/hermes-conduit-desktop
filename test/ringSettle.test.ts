// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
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
const { PRESENCE_CAPABILITY, PRESENCE_PATH, RINGS_CAPABILITY, RINGS_PATH, settleOnHost, useRings } = rings
const { TEST_CALL_SESSION } = await import('../src/renderer/src/state/callSettings')

const ring = (over: Partial<ReturnType<typeof ringsFrom>['rings'][number]> = {}) => ({
  ...ringsFrom({ now: 1, rings: [{ id: 'watch_a', at: 1, session_ids: ['s1'] }] }, undefined, true).rings[0]!,
  ...over
})
function ringsFrom(...args: Parameters<typeof rings.ringsFrom>) {
  return rings.ringsFrom(...args)
}
const puts = () => calls.filter(c => c[0] === 'PUT')
const flush = async () => {
  for (let i = 0; i < 6; i++) await Promise.resolve()
}

beforeEach(() => {
  calls.length = 0
  answer = async () => ({ ok: true })
})

describe('a call answered here settles its ring on the host (desktop#1237)', () => {
  it('sends the call id, the computer and the hold to the ring\'s own profile', async () => {
        settleOnHost(ring({ profile: 'nahida' }))
    await flush()
    expect(puts()).toEqual([['PUT', `${PRESENCE_PATH}?profile=nahida`, { hold_s: 90, device: 'computer', call_id: 'watch_a' }, 10_000]])
  })

  it('sends nothing to a plugin without hermes-call-presence', async () => {
    settleOnHost(ring({ presence: false }))
    await flush()
    expect(calls).toEqual([])
  })

  it('leaves a test call alone', async () => {
    settleOnHost(ring({ sessionIds: [TEST_CALL_SESSION] }))
    await flush()
    expect(calls).toEqual([])
  })

  it('sends a scheduled ring by its raw id', async () => {
        settleOnHost(ring({ scheduled: true, id: 'watch_sched' }))
    await flush()
    expect(puts()[0]![2]).toMatchObject({ call_id: 'watch_sched', device: 'computer' })
  })

  it('tries once more after a second, and then stops', async () => {
    answer = () => Promise.reject(new Error('down'))
    const waits: number[] = []
    settleOnHost(ring(), async ms => void waits.push(ms))
    await flush()
    expect(puts()).toHaveLength(2)
    expect(waits).toEqual([1000])
  })

  it('does not retry after it went through', async () => {
        const wait = vi.fn(async () => undefined)
    settleOnHost(ring(), wait)
    await flush()
    expect(puts()).toHaveLength(1)
    expect(wait).not.toHaveBeenCalled()
  })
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

  it('does not ring an answered call again after a reconnect', async () => {
    ask([RINGS_CAPABILITY, PRESENCE_CAPABILITY])
    const hook = renderHook(({ connected }: { connected: boolean }) => useRings(connected, []), { connected: true })
    await settle()
    expect(hook.result().ringing.map(r => r.id)).toEqual(['r1'])
    hook.result().markAnswered('r1')
    hook.result().dismiss('r1')
    hook.rerender({ connected: false })
    await settle()
    hook.rerender({ connected: true })
    await settle()
    expect(hook.result().ringing).toEqual([])
    hook.unmount()
  })

  it('still rings an unanswered call again after a reconnect (control)', async () => {
    ask([RINGS_CAPABILITY, PRESENCE_CAPABILITY])
    const hook = renderHook(({ connected }: { connected: boolean }) => useRings(connected, []), { connected: true })
    await settle()
    hook.rerender({ connected: false })
    await settle()
    hook.rerender({ connected: true })
    await settle()
    expect(hook.result().ringing.map(r => r.id)).toEqual(['r1'])
    hook.unmount()
  })
})

describe('where App sends it', () => {
  const app = readFileSync(join(__dirname, '../src/renderer/src/App.tsx'), 'utf8')
  const body = app.slice(app.indexOf('const startCallHere = '), app.indexOf('/** Brings the call'))

  it('sends only once the call can start: connected and not already calling', () => {
    const guard = body.indexOf('if (!connected || chatCall.calling) return')
    expect(guard).toBeGreaterThan(-1)
    expect(body.indexOf('settleOnHost(ring)')).toBeGreaterThan(guard)
  })

  it('hands the whole ring to both ways of answering, and remembers the answer', () => {
    expect(app).toContain('answeredCall.current = { id, ring: call }')
    expect(app).toContain('startCallHere(call)')
    expect(app).toContain('startCallHere(answered.ring)')
    expect(app).toMatch(/const answerRing = [^\n]*\n\s*rings\.dismiss\(call\.id\)\n\s*rings\.markAnswered\(call\.id\)/)
  })
})
