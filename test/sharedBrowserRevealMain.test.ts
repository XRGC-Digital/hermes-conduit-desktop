import { beforeEach, describe, expect, it, vi } from 'vitest'
import { IPC } from '../src/shared/ipc'
import { browserKey } from '../src/shared/sharedBrowser'

// A bot's browser call raises a popped-out Browser without taking focus and leaves the side panel alone;
// with no window of its own the chat's page is told to bring its panel up, as before. A link the user opens
// still focuses the window.

const fake = vi.hoisted(() => ({ browser: null as null | Record<string, ReturnType<typeof vi.fn>> }))
const handlers = new Map<string, (...args: never[]) => unknown>()
const sent: { to: number; channel: string; payload: unknown }[] = []
const win = vi.hoisted(() => ({
  isDestroyed: vi.fn(() => false),
  isMinimized: vi.fn(() => false),
  restore: vi.fn(),
  showInactive: vi.fn(),
  moveTop: vi.fn(),
  focus: vi.fn()
}))

vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => [], fromWebContents: () => null },
  Menu: { buildFromTemplate: () => ({ popup: () => undefined }) },
  WebContentsView: class {},
  app: { getPath: () => '/tmp/conduit-popout', getName: () => 'Conduit', on: vi.fn() },
  clipboard: {},
  ipcMain: {
    handle: (channel: string, handler: (...args: never[]) => unknown) => handlers.set(channel, handler),
    on: (channel: string, handler: (...args: never[]) => unknown) => handlers.set(channel, handler)
  },
  session: { fromPartition: () => ({}) },
  shell: {},
  webContents: {
    fromId: (id: number) => (id === 1 ? { isDestroyed: () => false, send: (channel: string, payload: unknown) => sent.push({ to: id, channel, payload }) } : null)
  }
}))

vi.mock('../src/main/sharedBrowserWindows', () => ({ createBrowserWindow: vi.fn(() => win) }))

vi.mock('../src/main/sharedBrowser', () => ({
  SharedBrowser: class {
    state = vi.fn()
    hasPanel = vi.fn()
    presents = vi.fn()
    openForBot = vi.fn(() => ({ tabId: 't', url: 'https://example.com/' }))
    openForUser = vi.fn(() => ({ tabId: 't', url: 'https://example.com/' }))
    botName = vi.fn()
    active = vi.fn()
    hands = vi.fn()
    paused = vi.fn(() => false)
    marking = vi.fn(() => false)
    setCanMark = vi.fn()
    setWorking = vi.fn()
    setAsking = vi.fn()
    closeAll = vi.fn()
    focusRequests: unknown
    constructor() {
      fake.browser = this as unknown as Record<string, ReturnType<typeof vi.fn>>
    }
  }
}))

import { installSharedBrowser } from '../src/main/sharedBrowserApp'

const HOST = 'https://hermes.example.com'
const key = browserKey(HOST, 'default')
const page = { sender: { id: 1, once: vi.fn() } }
let app: ReturnType<typeof installSharedBrowser>

const popOut = () => handlers.get(IPC.browserOpenWindow)!(page as never, { host: HOST, profile: 'default' } as never)
const botOpens = () => app.event(HOST, { type: 'preview.open', session_id: 's1', payload: { url: 'https://example.com/' } } as never)
const reveals = () => sent.filter(s => s.channel === IPC.browserReveal)

beforeEach(() => {
  sent.length = 0
  for (const fn of Object.values(win)) fn.mockClear()
  win.isDestroyed.mockReturnValue(false)
  win.isMinimized.mockReturnValue(false)
  app = installSharedBrowser()
  handlers.get(IPC.browserChat)!(page as never, { sessionId: 's1', key } as never)
  sent.length = 0
  win.focus.mockClear()
})

describe('a bot opens a page while the Browser is popped out', () => {
  it('raises the window without focus and sends the panel no reveal', () => {
    popOut()
    win.focus.mockClear()
    botOpens()
    expect(win.showInactive).toHaveBeenCalled()
    expect(win.moveTop).toHaveBeenCalled()
    expect(win.focus).not.toHaveBeenCalled()
    expect(reveals()).toEqual([])
  })

  it('restores a minimized window first', () => {
    popOut()
    win.isMinimized.mockReturnValue(true)
    botOpens()
    expect(win.restore).toHaveBeenCalled()
    expect(win.restore.mock.invocationCallOrder[0]).toBeLessThan(win.showInactive.mock.invocationCallOrder[0])
  })

  it('tells the chat’s page to bring its panel up when the Browser has no window', () => {
    botOpens()
    expect(reveals()).toEqual([{ to: 1, channel: IPC.browserReveal, payload: key }])
    expect(win.moveTop).not.toHaveBeenCalled()
  })

  it('treats a destroyed window as none', () => {
    popOut()
    win.isDestroyed.mockReturnValue(true)
    botOpens()
    expect(reveals()).toHaveLength(1)
    expect(win.moveTop).not.toHaveBeenCalled()
  })
})

describe('a link the user opens while the Browser is popped out', () => {
  it('focuses the window, as before, and sends no reveal', () => {
    popOut()
    win.focus.mockClear()
    expect(app.openLink(1, 'https://example.com/')).toBe(true)
    expect(win.focus).toHaveBeenCalledTimes(1)
    expect(win.moveTop).not.toHaveBeenCalled()
    expect(reveals()).toEqual([])
  })
})
