// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { settle } from './hookHarness'

const hosted = vi.hoisted(() => ({ context: undefined as unknown }))
vi.mock('../src/renderer/src/state/useGroups', async importOriginal => ({
  ...(await importOriginal<object>()),
  useRoom: () => ({
    events: [],
    status: { working: false, busy: [], disbanded: false, approvals: [], context: hosted.context },
    loading: false,
    error: null,
    pending: [],
    send: async () => {},
    stop: async () => {},
    saveContext: async () => {},
    continueDiscussion: async () => {},
    approvals: [],
    answers: {},
    approve: async () => {}
  })
}))

const context = { purpose: 'Plan', notes: '', routing: 'everyone', leadMemberId: '', newerRouting: '' }
const room = { roomId: 'r1', name: 'Launch room', members: [], disbanded: false, linked: false }
let root: Root
let host: HTMLElement

beforeEach(() => {
  localStorage.clear()
  hosted.context = context
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  ;(window as unknown as { conduit: unknown }).conduit = new Proxy({ platform: 'linux' } as Record<string, unknown>, {
    get: (target, key: string) => (key in target ? target[key] : () => () => {})
  })
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

async function draw(props: Record<string, unknown>) {
  const path = '../src/renderer/src/components/RoomView.tsx'
  const { RoomView } = (await import(/* @vite-ignore */ path)) as { RoomView: unknown }
  const base = { room, people: { onChanged: () => {} }, bots: [], connected: true, canEditSettings: true }
  const render = (next: Record<string, unknown>) => act(() => root.render(createElement(RoomView as never, { ...base, ...next } as never)))
  render(props)
  await settle()
  return render
}

const settingsOpen = () => host.querySelector('input[aria-label="Purpose"]') !== null

describe('Group Settings asked for from the room list (desktop#1171)', () => {
  it('opens the room’s settings once and says it did', async () => {
    const handled = vi.fn()
    await draw({ openSettingsRequest: true, onSettingsRequestHandled: handled })
    expect(settingsOpen()).toBe(true)
    expect(handled).toHaveBeenCalledTimes(1)
  })

  it('opens nothing without a request', async () => {
    const handled = vi.fn()
    await draw({ openSettingsRequest: false, onSettingsRequestHandled: handled })
    expect(settingsOpen()).toBe(false)
    expect(handled).not.toHaveBeenCalled()
  })

  it('waits for the room’s context to be read before opening, and keeps the request until then', async () => {
    hosted.context = undefined
    const handled = vi.fn()
    const render = await draw({ openSettingsRequest: true, onSettingsRequestHandled: handled })
    expect(settingsOpen()).toBe(false)
    expect(handled).not.toHaveBeenCalled()
    hosted.context = context
    render({ openSettingsRequest: true, onSettingsRequestHandled: handled })
    await settle()
    expect(settingsOpen()).toBe(true)
    expect(handled).toHaveBeenCalledTimes(1)
  })

  it('opens nothing where the host can’t edit settings, and leaves the request to the list', async () => {
    const handled = vi.fn()
    await draw({ canEditSettings: false, openSettingsRequest: true, onSettingsRequestHandled: handled })
    expect(settingsOpen()).toBe(false)
    expect(handled).not.toHaveBeenCalled()
  })

  it('opens them when a room already open is asked again', async () => {
    const handled = vi.fn()
    const render = await draw({ openSettingsRequest: false, onSettingsRequestHandled: handled })
    expect(settingsOpen()).toBe(false)
    render({ openSettingsRequest: true, onSettingsRequestHandled: handled })
    await settle()
    expect(settingsOpen()).toBe(true)
    expect(handled).toHaveBeenCalledTimes(1)
  })
})
