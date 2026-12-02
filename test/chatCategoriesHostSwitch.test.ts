// @vitest-environment happy-dom
import { act, createElement, useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, describe, expect, it } from 'vitest'
import { shownHostHttp } from '../src/renderer/src/gateway'
import { pinnedHostMatches } from '../src/main/keptHosts'
import { forgetChatCategory, useChatCategories } from '../src/renderer/src/state/chatCategories'
import type { RpcOutcome } from '../src/shared/ipc'

const A = 'https://a.example'
const B = 'https://b.example'
const KEY = 'chats.categories'

/**
 * Main as the window meets it (issue 1024): every call goes through the shown dashboard's one connection, and a
 * call pinned to a host is refused once another is shown (IPC.http's pinnedHostMatches). Each host keeps the
 * last value it was sent, as the plugin's last-write-wins prefs do. A PUT can be held to widen the race.
 */
function fakeMain() {
  const state = {
    shown: A as string,
    synced: { [A]: null, [B]: { order: ['Home'], chats: { default: { z0: 'Home' } } } } as Record<string, unknown>,
    sent: [] as Array<{ to: string; value: unknown }>,
    holding: false,
    waiting: [] as Array<{ answer: () => void; fail: () => void }>
  }
  const httpOutcome = (method: string, _path: string, body?: unknown, _timeout?: number, host?: string): Promise<RpcOutcome> => {
    if (!pinnedHostMatches(host, state.shown)) return Promise.resolve({ ok: false, error: 'That Hermes is no longer shown.' })
    const to = state.shown
    if (method === 'GET') return Promise.resolve({ ok: true, result: { values: state.synced[to] ? { [KEY]: { value: state.synced[to] } } : {} } })
    const value = (body as { changes: Record<string, unknown> }).changes[KEY]
    const land = () => {
      state.sent.push({ to, value })
      state.synced[to] = value
    }
    if (!state.holding) {
      land()
      return Promise.resolve({ ok: true, result: {} })
    }
    return new Promise(resolve =>
      state.waiting.push({
        answer: () => (land(), resolve({ ok: true, result: {} })),
        fail: () => resolve({ ok: false, error: 'offline' })
      })
    )
  }
  ;(window as unknown as { conduit: unknown }).conduit = { httpOutcome }
  return state
}

/** The App's wiring: the shown host's categories, through an http pinned to it. */
async function mount(state: ReturnType<typeof fakeMain>) {
  let control: ReturnType<typeof useChatCategories> | undefined
  const Probe = ({ host, connected }: { host: string; connected: boolean }) => {
    const http = useMemo(() => shownHostHttp(host), [host])
    control = useChatCategories(host, connected, http)
    return null
  }
  const root = createRoot(document.createElement('div'))
  const flush = () => act(async () => { for (let i = 0; i < 5; i++) await new Promise(resolve => setTimeout(resolve, 0)) })
  const show = async (host: string) => {
    state.shown = host
    await act(async () => root.render(createElement(Probe, { host, connected: true })))
    await flush()
  }
  await show(A)
  return { show, flush, root, control: () => control! }
}

beforeEach(() => localStorage.clear())

describe('a chat category send queued before a dashboard switch (issue 1024)', () => {
  it.each(['answered', 'failed'] as const)('never lands on the next host when the first send is %s, and reaches its own host later', async outcome => {
    const state = fakeMain()
    const { show, flush, root, control } = await mount(state)
    state.holding = true
    await act(async () => control().file({ id: 'x1' }, 'Work'))
    await act(async () => control().file({ id: 'x2' }, 'Work'))
    await flush()
    // The first send is on its way to A, the second queued behind it.
    expect(state.waiting).toHaveLength(1)
    await show(B)
    state.holding = false
    await act(async () => (outcome === 'answered' ? state.waiting[0].answer() : state.waiting[0].fail()))
    await flush()
    // B keeps its own filing: nothing of A's reached it.
    expect(state.sent.filter(send => send.to === B)).toEqual([])
    expect(state.synced[B]).toEqual({ order: ['Home'], chats: { default: { z0: 'Home' } } })
    expect(control().categories.chats).toEqual({ default: { z0: 'Home' } })
    // A's change is still owed to A.
    expect(localStorage.getItem(`conduit.chatCategories.${A}.unsent`)).toBe('1')
    // Back on A, it goes there, with both filings.
    await show(A)
    expect(state.sent.at(-1)).toEqual({ to: A, value: expect.objectContaining({ chats: { default: { x1: 'Work', x2: 'Work' } } }) })
    expect(localStorage.getItem(`conduit.chatCategories.${A}.unsent`)).toBeNull()
    root.unmount()
  })

  it("keeps a deleted chat's category off the next host: the list's and the Archived sheet's delete", async () => {
    const state = fakeMain()
    const { show, flush, root, control } = await mount(state)
    await act(async () => control().file({ id: 'x1' }, 'Work'))
    await act(async () => control().file({ id: 'x2' }, 'Work'))
    await flush()
    state.holding = true
    // The delete goes through the same pinned http the App hands both delete paths (categoriesHttp).
    await act(async () => control().file({ id: 'x3' }, 'Work'))
    await act(async () => forgetChatCategory(A, { id: 'x1' }, shownHostHttp(A)))
    await flush()
    expect(state.waiting).toHaveLength(1)
    await show(B)
    state.holding = false
    await act(async () => state.waiting[0].answer())
    await flush()
    expect(state.sent.filter(send => send.to === B)).toEqual([])
    expect(localStorage.getItem(`conduit.chatCategories.${A}.unsent`)).toBe('1')
    await show(A)
    expect(state.sent.at(-1)).toEqual({ to: A, value: expect.objectContaining({ chats: { default: { x2: 'Work', x3: 'Work' } } }) })
    root.unmount()
  })

  it('sends both filings to the host they were made on when nothing switches', async () => {
    const state = fakeMain()
    const { flush, root, control } = await mount(state)
    state.holding = true
    await act(async () => control().file({ id: 'x1' }, 'Work'))
    await act(async () => control().file({ id: 'x2' }, 'Work'))
    await flush()
    state.holding = false
    await act(async () => state.waiting[0].answer())
    await flush()
    expect(state.sent.map(send => send.to)).toEqual([A, A])
    expect(state.synced[A]).toEqual(expect.objectContaining({ chats: { default: { x1: 'Work', x2: 'Work' } } }))
    expect(localStorage.getItem(`conduit.chatCategories.${A}.unsent`)).toBeNull()
    root.unmount()
  })
})

describe('pinnedHostMatches (issue 1024)', () => {
  it('lets an unpinned call through to wherever the window goes, and a pinned one only to its host', () => {
    expect(pinnedHostMatches(undefined, A)).toBe(true)
    expect(pinnedHostMatches(undefined, null)).toBe(true)
    expect(pinnedHostMatches(A, A)).toBe(true)
    expect(pinnedHostMatches(A, B)).toBe(false)
    expect(pinnedHostMatches(A, null)).toBe(false)
    expect(pinnedHostMatches('', null)).toBe(false)
    expect(pinnedHostMatches(42, A)).toBe(false)
  })
})
