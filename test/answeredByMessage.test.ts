// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PendingRequest } from '../src/shared/ipc'

vi.mock('../src/renderer/src/gateway', () => ({ gateway: { http: vi.fn(), rpc: vi.fn() } }))
const { gateway } = await import('../src/renderer/src/gateway')
const { sendAnswering } = await import('../src/renderer/src/state/answeredByMessage')
const { expiredFor, markExpired, resetExpiredQuestions } = await import('../src/renderer/src/state/expiredQuestions')
const { askedInChat, rowSettled, waitingFromResponse } = await import('../src/renderer/src/state/needsYou')
const { WAITING_CHANGED } = await import('../src/renderer/src/state/lockAnswer')

const http = gateway.http as unknown as ReturnType<typeof vi.fn>

/** A kept card (a batch of two) in a live chat. */
const kept = (id: string, sessionId: string): PendingRequest => ({
  id,
  method: 'clarify',
  sessionId,
  params: { questions: [{ qid: 'q1', question: 'Run the fix?', choices: ['Yes', 'No'] }, { qid: 'q2', question: 'Which branch?' }] },
  receivedAt: 1
})

/** The plugin's list as it reads: Work questions (`questions`) and a relayed card (`decision`) for the same words. */
/** The settled relayed cards are kept across tests, so each test asks about its own wait. */
let wait = 0
const body = () => ({
  card_answers: true,
  waiting: [
    {
      id: 'w1',
      kind: 'question',
      session_ids: ['live-1', 'stored-1'],
      title: 'Chat',
      summary: 'Run the fix?',
      questions: 1,
      at: 1700000000,
      decision: { kind: 'clarify', request_id: `r${wait}`, question: 'Run the fix?', choices: ['Yes', 'No'] }
    }
  ],
  questions: [
    { id: 'P7', kind: 'proposal', status: 'open', refs: ['W3'], title: 'Fix', text: 'Run the fix?', at: 1, actions: ['answer', 'dismiss'], choices: ['Yes', 'No'], session_ids: ['live-1', 'stored-1'] },
    { id: 'P8', kind: 'proposal', status: 'open', refs: ['W3'], title: 'Fix', text: 'Run the fix?', at: 1, actions: ['answer', 'dismiss'], choices: ['Yes', 'No'], session_ids: ['live-2', 'stored-2'] },
    { id: 'P9', kind: 'proposal', status: 'open', refs: ['W3'], title: 'Fix', text: 'Something else?', at: 1, actions: ['answer', 'dismiss'], choices: [], session_ids: ['live-1', 'stored-1'] }
  ]
})
const rows = () => waitingFromResponse(body())
const chat = (liveId: string, storedId: string) => ({ liveId, ids: [liveId, storedId], profile: undefined, rows: rows() })
const settleSoon = () => new Promise(resolve => setTimeout(resolve, 0))
const dismissed = () => http.mock.calls.map(call => String(call[1]).match(/\/(P\d+)\/dismiss/)?.[1]).filter(Boolean)

describe('answering a question Hermes stopped waiting for, in a message', () => {
  beforeEach(() => {
    wait++
    http.mockReset()
    http.mockResolvedValue({ ok: true })
    resetExpiredQuestions()
  })

  it('takes its chat\'s kept card, Work question and relayed card away, as Dismiss question does, and no other chat\'s', async () => {
    markExpired(kept('a', 'live-1'))
    markExpired(kept('b', 'live-2'))
    const events = vi.fn()
    window.addEventListener(WAITING_CHANGED, events)
    const send = vi.fn(async () => true)
    expect(await sendAnswering(chat('live-1', 'stored-1'), send)).toBe(true)
    await settleSoon()

    expect(expiredFor('live-1')).toEqual([])
    expect(expiredFor('live-2')).toHaveLength(1)
    // Only the Work question of this chat with the words asked is dismissed.
    expect(dismissed()).toEqual(['P7'])
    expect(http.mock.calls[0]![0]).toBe('POST')
    // The relayed card's row is settled (its second question, "Which branch?", is on no row).
    expect(rowSettled(rows().find(r => r.decision)!)).toBe(true)
    expect(events).toHaveBeenCalledTimes(1)
    window.removeEventListener(WAITING_CHANGED, events)
  })

  it('keeps all of it when the send fails', async () => {
    markExpired(kept('a', 'live-1'))
    expect(await sendAnswering(chat('live-1', 'stored-1'), async () => false)).toBe(false)
    await expect(sendAnswering(chat('live-1', 'stored-1'), async () => Promise.reject(new Error('offline')))).rejects.toThrow('offline')
    await settleSoon()
    expect(expiredFor('live-1')).toHaveLength(1)
    expect(http).not.toHaveBeenCalled()
    expect(rowSettled(rows().find(r => r.decision)!)).toBe(false)
  })

  it('settles the chat the send began in when another is on screen as it lands', async () => {
    markExpired(kept('a', 'live-1'))
    markExpired(kept('b', 'live-2'))
    let land: (sent: boolean) => void = () => undefined
    const pending = sendAnswering(chat('live-1', 'stored-1'), () => new Promise<boolean>(resolve => (land = resolve)))
    // The window moves to the other chat before the send lands.
    land(true)
    await pending
    await settleSoon()
    expect(expiredFor('live-1')).toEqual([])
    expect(expiredFor('live-2')).toHaveLength(1)
    expect(dismissed()).toEqual(['P7'])
  })

  it('leaves a question that Hermes still waits on to its own card', async () => {
    // No kept card: the message is not an answer to any of the plugin\'s rows.
    expect(await sendAnswering(chat('live-1', 'stored-1'), async () => 'created-id')).toBe('created-id')
    await settleSoon()
    expect(http).not.toHaveBeenCalled()
    expect(rowSettled(rows().find(r => r.decision)!)).toBe(false)
    expect(askedInChat(rows(), undefined, ['live-1'])).toHaveLength(2)
  })

  it('keeps a Work question whose wording the kept card did not ask', async () => {
    markExpired(kept('a', 'live-1'))
    await sendAnswering(chat('live-1', 'stored-1'), async () => true)
    await settleSoon()
    expect(dismissed()).not.toContain('P9')
  })

  it('still clears the kept card when the plugin refuses the dismissal', async () => {
    http.mockRejectedValue(new Error('not now'))
    markExpired(kept('a', 'live-1'))
    await sendAnswering(chat('live-1', 'stored-1'), async () => true)
    await settleSoon()
    expect(expiredFor('live-1')).toEqual([])
    expect(dismissed()).toEqual(['P7'])
  })
})
