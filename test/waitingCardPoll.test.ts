// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { renderHook, settle } from './hookHarness'

const http = vi.fn()
vi.mock('../src/renderer/src/gateway', () => ({ gateway: { http: (...args: unknown[]) => http(...args) } }))

import { WAITING_CARD_POLL_MS, WAITING_POLL_MS, waitingFromResponse, waitingPollDelay } from '../src/renderer/src/state/needsYou'
import { useWaiting } from '../src/renderer/src/state/useNeedsYou'

const decision = { kind: 'clarify', request_id: 'conduit-push-p', question: 'Ship it?', questions: [{ qid: 'q0', question: 'Ship it?', choices: ['Yes', 'No'] }] }
const withCard = { card_answers: true, waiting: [{ id: 'w1', kind: 'question', session_ids: ['live-1'], title: 'Release', summary: 'Ship it?', questions: 1, at: 10, decision }] }
const without = { card_answers: true, waiting: [{ ...withCard.waiting[0], decision: undefined }] }

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  http.mockReset()
  ;(window as unknown as { conduit: unknown }).conduit = { onEvent: () => () => {} }
})
afterEach(() => vi.useRealTimers())

describe("the waiting list's pace while a relayed question's card shows (issue 1011)", () => {
  it('is short with a card, longer after failed reads, and the usual poll with none', () => {
    const rows = waitingFromResponse(withCard, 'furina')
    expect(waitingPollDelay(rows, 0)).toBe(WAITING_CARD_POLL_MS)
    expect(waitingPollDelay(rows, 1)).toBe(2 * WAITING_CARD_POLL_MS)
    expect(waitingPollDelay(rows, 20)).toBe(WAITING_POLL_MS)
    expect(waitingPollDelay(waitingFromResponse(without, 'furina'), 0)).toBe(WAITING_POLL_MS)
    expect(waitingPollDelay([], 0)).toBe(WAITING_POLL_MS)
  })

  it('reads again every few seconds while the card shows, and drops back once the phone answered and the row left', async () => {
    http.mockResolvedValue(withCard)
    const hook = renderHook(() => useWaiting(true, ['furina']), undefined)
    await settle()
    expect(http).toHaveBeenCalledTimes(1)
    await advance(WAITING_CARD_POLL_MS)
    expect(http).toHaveBeenCalledTimes(2)
    expect(hook.result().rows.map(r => r.decision?.requestId)).toEqual(['conduit-push-p'])
    // Answered on the phone: the plugin's list no longer has the row, and the card goes with the next read.
    http.mockResolvedValue({ card_answers: true, waiting: [] })
    await advance(WAITING_CARD_POLL_MS)
    expect(http).toHaveBeenCalledTimes(3)
    expect(hook.result().rows).toEqual([])
    await advance(WAITING_CARD_POLL_MS * 3)
    expect(http).toHaveBeenCalledTimes(3)
    await advance(WAITING_POLL_MS)
    expect(http).toHaveBeenCalledTimes(4)
    hook.unmount()
  })

  it('stays at the usual poll when no row carries a card, backs off when reads fail, and stops with the window', async () => {
    http.mockResolvedValue(without)
    const hook = renderHook(() => useWaiting(true, ['furina']), undefined)
    await settle()
    await advance(WAITING_POLL_MS - 1)
    expect(http).toHaveBeenCalledTimes(1)
    await advance(1)
    expect(http).toHaveBeenCalledTimes(2)
    hook.unmount()
    await advance(WAITING_POLL_MS * 2)
    expect(http).toHaveBeenCalledTimes(2)

    http.mockReset()
    http.mockResolvedValueOnce(withCard).mockRejectedValue(new Error('503'))
    const failing = renderHook(() => useWaiting(true, ['furina']), undefined)
    await settle()
    await advance(WAITING_CARD_POLL_MS) // 2nd read fails
    await advance(WAITING_CARD_POLL_MS)
    expect(http).toHaveBeenCalledTimes(2)
    await advance(WAITING_CARD_POLL_MS)
    expect(http).toHaveBeenCalledTimes(3)
    failing.unmount()
  })
})
