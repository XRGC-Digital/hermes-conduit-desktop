// @vitest-environment happy-dom
import { act, createElement, type ComponentType } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PendingRequest } from '../src/shared/ipc'
import { settle } from './hookHarness'

vi.mock('../src/renderer/src/gateway', () => ({ gateway: { http: vi.fn(), rpc: vi.fn() } }))
const { gateway } = await import('../src/renderer/src/gateway')
const { parseQuestion } = await import('../src/renderer/src/state/work')
const { expiredFor, markExpired, noteChatSession, resetExpiredQuestions } = await import('../src/renderer/src/state/expiredQuestions')
const { rowCards, waitingFromResponse, resetNeedsYou } = await import('../src/renderer/src/state/needsYou')
type AskedIn = import('../src/renderer/src/state/expiredQuestions').AskedIn
type WorkQuestion = import('../src/renderer/src/state/work').WorkQuestion

const http = gateway.http as unknown as ReturnType<typeof vi.fn>
type CardProps = { question: WorkQuestion; profile?: string; onChanged: () => void; askedIn?: AskedIn; inChat?: boolean }
let QuestionCard: ComponentType<CardProps>

beforeAll(async () => {
  Object.assign(window, {
    conduit: new Proxy({ platform: 'linux' } as Record<string, unknown>, { get: (t, k: string) => (k in t ? t[k] : () => () => {}) })
  })
  const path = '../src/renderer/src/components/WorkPanel.tsx'
  ;({ QuestionCard } = (await import(/* @vite-ignore */ path)) as { QuestionCard: ComponentType<CardProps> })
})

const choiceRow = { id: 'P7', kind: 'proposal', status: 'open', refs: ['W3'], title: 'Fix', text: 'Run the fix?', at: 1, actions: ['answer', 'dismiss'], choices: ['Yes', 'No'], chat: 'stored-1' }
const approveRow = { ...choiceRow, id: 'P8', actions: ['approve', 'decline', 'dismiss'], choices: [] }
const batch = (id: string, sessionId: string, texts: string[]): PendingRequest => ({
  id,
  method: 'clarify',
  sessionId,
  params: { questions: texts.map((question, i) => ({ qid: `q${i}`, question, choices: ['Yes', 'No'] })) },
  receivedAt: 1
})
/** The plugin's waiting list with a relayed card for these wordings, in chat live-1 / stored-1. */
const relayed = (texts: string[]) =>
  waitingFromResponse(
    {
      waiting: [
        {
          id: 'w1',
          kind: 'question',
          session_ids: ['live-1', 'stored-1'],
          title: 'Release',
          summary: '',
          questions: texts.length,
          at: 10,
          decision: { kind: 'clarify', request_id: 'req-1', questions: texts.map((question, i) => ({ qid: `q${i}`, question, choices: ['Yes', 'No'] })) }
        }
      ],
      card_answers: true
    },
    'furina'
  )
const drawn = (rows: ReturnType<typeof relayed>) => rowCards(rows, [], 'furina', ['live-1', 'stored-1']).map(c => c.id)

function mount(question: WorkQuestion, inChat = false, askedIn: AskedIn | null = { live: 'live-1' }) {
  const host = document.createElement('div')
  const root = createRoot(host)
  act(() => root.render(createElement(QuestionCard, { question, profile: 'furina', onChanged: () => undefined, askedIn: askedIn ?? undefined, inChat })))
  return { host, root }
}
const click = async (el: Element | undefined) => {
  act(() => (el as HTMLButtonElement).click())
  await settle()
}
const button = (host: HTMLElement, label: string) => [...host.querySelectorAll('button')].find(b => b.textContent === label)

describe('answering in the asked-question bar clears the chat\'s kept card', () => {
  beforeEach(() => {
    http.mockReset()
    resetExpiredQuestions()
    resetNeedsYou()
  })

  it('a choice drops the kept card and settles the relayed card for that question', async () => {
    markExpired(batch('a', 'live-1', ['Run the fix?']))
    markExpired(batch('b', 'live-2', ['Run the fix?']))
    const rows = relayed(['Run the fix?'])
    expect(drawn(rows)).toEqual(['relay-req-1'])
    http.mockResolvedValue({ ok: true })
    const { host, root } = mount(parseQuestion(choiceRow)!, true)
    await click(button(host, 'Yes'))
    expect(http.mock.calls[0]![1]).toContain('/P7/answer')
    expect(expiredFor('live-1')).toEqual([])
    expect(expiredFor('live-2')).toHaveLength(1)
    expect(drawn(rows)).toEqual([])
    act(() => root.unmount())
  })

  it('Approve does the same', async () => {
    markExpired(batch('a', 'live-1', ['Run the fix?']))
    const rows = relayed(['Run the fix?'])
    http.mockResolvedValue({ ok: true })
    const { host, root } = mount(parseQuestion(approveRow)!)
    await click(button(host, 'Approve'))
    expect(http.mock.calls[0]![1]).toContain('/P8/approve')
    expect(expiredFor('live-1')).toEqual([])
    expect(drawn(rows)).toEqual([])
    act(() => root.unmount())
  })

  it('a refused answer keeps the kept card and the relayed card', async () => {
    markExpired(batch('a', 'live-1', ['Run the fix?']))
    const rows = relayed(['Run the fix?'])
    http.mockRejectedValue(new Error('not now'))
    const { host, root } = mount(parseQuestion({ ...choiceRow, text: 'Run the fix?' })!)
    await click(button(host, 'Yes'))
    expect(expiredFor('live-1')).toHaveLength(1)
    expect(expiredFor('live-1')[0]!.dismissed).toBeUndefined()
    expect(drawn(rows)).toEqual(['relay-req-1'])
    act(() => root.unmount())
  })

  it('in a batch of three, answering one leaves the other two on the kept card and the relayed card', async () => {
    const texts = ['Run the fix?', 'Which branch?', 'Tag it?']
    markExpired(batch('a', 'live-1', texts))
    const rows = relayed(texts)
    http.mockResolvedValue({ ok: true })
    const { host, root } = mount(parseQuestion(choiceRow)!)
    await click(button(host, 'Yes'))
    const left = expiredFor('live-1')
    expect(left).toHaveLength(1)
    expect(left[0]!.dismissed).toEqual(['Run the fix?'])
    expect(drawn(rows)).toEqual(['relay-req-1'])
    act(() => root.unmount())
  })

  it('a question over 500 characters still matches the relayed card the plugin cut', async () => {
    const long = 'x'.repeat(498) + '😀😀 tail'
    markExpired(batch('a', 'live-1', [long]))
    const rows = relayed([Array.from(long).slice(0, 500).join('')])
    http.mockResolvedValue({ ok: true })
    const { host, root } = mount(parseQuestion({ ...choiceRow, text: long })!)
    await click(button(host, 'Yes'))
    expect(expiredFor('live-1')).toEqual([])
    expect(drawn(rows)).toEqual([])
    act(() => root.unmount())
  })

  it('from the Work panel beside another chat, only the asking chat\'s card loses the question', async () => {
    markExpired(batch('a', 'live-1', ['Run the fix?']))
    markExpired(batch('b', 'live-2', ['Run the fix?']))
    markExpired(batch('c', 'live-3', ['Run the fix?']))
    noteChatSession('stored-1', 'live-1')
    http.mockResolvedValue({ ok: true })
    // live-3 is on screen; the question was asked in stored-1 (live-1).
    const { host, root } = mount(parseQuestion(choiceRow)!, false, { notLive: 'live-3', stored: 'stored-1' })
    await click(button(host, 'Yes'))
    expect(expiredFor('live-1')).toEqual([])
    expect(expiredFor('live-2')).toHaveLength(1)
    expect(expiredFor('live-3')).toHaveLength(1)
    act(() => root.unmount())
  })

  it('an asking chat this window never resumed clears no other chat\'s card', async () => {
    markExpired(batch('b', 'live-2', ['Run the fix?']))
    markExpired(batch('c', 'live-3', ['Run the fix?']))
    http.mockResolvedValue({ ok: true })
    const { host, root } = mount(parseQuestion(choiceRow)!, false, { notLive: 'live-3', stored: 'stored-1' })
    await click(button(host, 'Yes'))
    expect(expiredFor('live-2')).toHaveLength(1)
    expect(expiredFor('live-3')).toHaveLength(1)
    act(() => root.unmount())
  })

  it('a chat with no live session yet (askedIn undefined) clears no other chat\'s kept card, on answer or dismiss', async () => {
    markExpired(batch('b', 'live-2', ['Run the fix?']))
    http.mockResolvedValue({ ok: true })
    const first = mount(parseQuestion(choiceRow)!, true, null)
    await click(button(first.host, 'Yes'))
    expect(expiredFor('live-2')).toHaveLength(1)
    act(() => first.root.unmount())
    const second = mount(parseQuestion(choiceRow)!, true, null)
    await click(second.host.querySelector('.work-question-dismiss') ?? undefined)
    expect(expiredFor('live-2')).toHaveLength(1)
    act(() => second.root.unmount())
  })

  it('with no live session but a mapped saved id, only that chat\'s card is cleared', async () => {
    markExpired(batch('a', 'live-1', ['Run the fix?']))
    markExpired(batch('b', 'live-2', ['Run the fix?']))
    noteChatSession('stored-1', 'live-1')
    http.mockResolvedValue({ ok: true })
    const { host, root } = mount(parseQuestion(choiceRow)!, true, null)
    await click(button(host, 'Yes'))
    expect(expiredFor('live-1')).toEqual([])
    expect(expiredFor('live-2')).toHaveLength(1)
    act(() => root.unmount())
  })

  it('Dismiss question still clears both', async () => {
    markExpired(batch('a', 'live-1', ['Run the fix?']))
    const rows = relayed(['Run the fix?'])
    http.mockResolvedValue({ ok: true })
    const { host, root } = mount(parseQuestion(choiceRow)!)
    await click(host.querySelector('.work-question-dismiss') ?? undefined)
    expect(http.mock.calls[0]![1]).toContain('/P7/dismiss')
    expect(expiredFor('live-1')).toEqual([])
    expect(drawn(rows)).toEqual([])
    act(() => root.unmount())
  })
})
