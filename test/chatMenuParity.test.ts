// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Desktop issue 1244: the open chat's ⋯ menu has the chat list row's lines, in its order.
const testGlobals = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }
testGlobals.IS_REACT_ACT_ENVIRONMENT = true

const http = vi.fn()
const rpc = vi.fn()
vi.mock('../src/renderer/src/gateway', () => ({
  gateway: { http: (...args: unknown[]) => http(...args), rpc: (...args: unknown[]) => rpc(...args) },
  shownHostHttp: () => async (...args: unknown[]) => http(...args)
}))

interface Item {
  key: string
  label: string
  onClick?: () => void
}
type Row = { id: string; title: string; profile?: string; pinned: boolean; activeAt: number }
const row: Row = { id: '20261204_101500_ab12cd', title: 'Trip plan', profile: 'writer', pinned: false, activeAt: Date.now() }
const noop = () => {}
let host: HTMLDivElement
let root: Root | undefined
let copies: string[]
let slow: boolean
let release: (() => void) | null

const load = async <T>(file: string) => (await import(/* @vite-ignore */ `../src/renderer/src/${file}`)) as T
const more = () => host.querySelector<HTMLButtonElement>('button[aria-label="More"]')
const labels = () => [...host.querySelectorAll<HTMLElement>('[role="menuitem"]')].map(el => el.textContent?.trim() ?? '')
const item = (label: string) => [...host.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find(el => el.textContent?.trim() === label)
const click = (el: Element | null | undefined) => act(() => el!.dispatchEvent(new MouseEvent('click', { bubbles: true })))
const settle = () => act(async () => void (await Promise.resolve().then(() => Promise.resolve()).then(() => Promise.resolve())))
const withoutArrow = (list: string[]) => list.map(label => label.replace(/ ›$/, ''))

beforeEach(() => {
  copies = []
  slow = false
  release = null
  localStorage.clear()
  http.mockReset()
  rpc.mockReset()
  http.mockImplementation(async (method: string, path: string) => (method === 'GET' && path.includes('done') ? { done: [] } : method === 'GET' && path.includes('mute') ? { chats: [] } : {}))
  rpc.mockResolvedValue({})
  ;(window as unknown as { conduit: unknown }).conduit = { platform: 'linux', httpOutcome: async () => ({ ok: true, result: {} }) }
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: async (text: string) => {
        if (slow) await new Promise<void>(resolve => (release = resolve))
        copies.push(text)
      }
    }
  })
  host = document.createElement('div')
  document.body.append(host)
})

afterEach(() => {
  if (root) act(() => root!.unmount())
  root = undefined
  host.remove()
})

async function mount(component: unknown, props: Record<string, unknown> = {}) {
  root = createRoot(host)
  act(() => root!.render(createElement(component as never, props as never)))
  await settle()
}

/** A chat header drawing `menu`, the way the open chat's header does. */
async function header(menu: Item[] | undefined) {
  const { ChatHeader } = await load<{ ChatHeader: unknown }>('components/ChatHeader.tsx')
  await mount(ChatHeader, { title: row.title, menu })
}

/** The pop-up window's menu: the hook the chat window calls, drawn in its header. */
async function popup(extra: Record<string, unknown> = {}) {
  const { useWindowChatMenu } = await load<{ useWindowChatMenu: (chat: Record<string, unknown>) => Item[] | undefined }>('state/useWindowChatMenu.ts')
  const { ChatHeader } = await load<{ ChatHeader: unknown }>('components/ChatHeader.tsx')
  const Popup = (props: Record<string, unknown>) =>
    createElement(ChatHeader as never, { title: row.title, menu: useWindowChatMenu({ id: row.id, profile: row.profile, title: row.title, host: 'h', connected: true, sessionAuthority: false, on: true, onRenamed: noop, ...props }) } as never)
  await mount(Popup, extra)
}

describe('the open chat’s menu and the chat list row’s menu (main window)', () => {
  it('list the same lines in the same order for the same chat', async () => {
    const { ChatList } = await load<{ ChatList: unknown }>('components/ChatList.tsx')
    const { chatMenuItems } = await load<{ chatMenuItems: (row: Row, steps: Record<string, unknown>) => Item[] }>('state/chatMenu.ts')
    const marks = { stars: [], seen: {}, baseline: Date.now() + 60_000, unread: [] }
    const listSteps = {
      rows: [row],
      error: null,
      selectedId: null,
      runningIds: new Set(),
      onSelect: noop,
      onNewChat: noop,
      onOpenBeside: noop,
      canOpenBeside: () => true,
      onOpenInTab: noop,
      onOpenInWindow: noop,
      onArchive: async () => true,
      onPin: async () => true,
      marks,
      onStar: noop,
      isDone: () => false,
      onDone: noop,
      muteOf: () => null,
      onMute: noop,
      categories: { categories: { order: [], chats: {} }, file: noop },
      onToggleRead: noop,
      onRename: noop,
      moveTargets: async () => [],
      onMove: noop,
      onExport: noop,
      onDelete: noop
    }
    await mount(ChatList, listSteps)
    act(() => host.querySelector<HTMLButtonElement>('.row-more')!.click())
    const fromList = withoutArrow(labels())
    act(() => root!.unmount())
    root = undefined
    // Every step a caller can pass, as the main window passes them for the open chat's row.
    const full = chatMenuItems(row, {
      openBeside: noop,
      openInTab: noop,
      openInWindow: { shown: false, open: noop },
      archive: noop,
      pin: noop,
      star: { on: false, toggle: noop },
      done: { on: false, toggle: noop },
      mute: { now: null, set: noop },
      category: { names: [], current: null, file: noop, create: noop },
      read: { unread: false, toggle: noop },
      rename: noop,
      move: { targets: async () => [], to: noop },
      copy: async () => true,
      exportChat: noop,
      remove: noop
    })
    await header(full)
    click(more())
    expect(withoutArrow(labels())).toEqual(fromList)
    expect(fromList).toHaveLength(16)
    expect(fromList.slice(-4)).toEqual(['Copy Session ID', 'Copy Session Reference', 'Export Chat…', 'Delete'])
  })
})

describe('Category from the open chat’s header', () => {
  it('files the chat under a category and takes it out again', async () => {
    localStorage.setItem('conduit.chatCategories.h', JSON.stringify({ order: ['Work'], chats: { default: { other: 'Work' } } }))
    const { useChatCategories } = await load<{ useChatCategories: (host: string, connected: boolean, http: unknown) => { categories: unknown; file: unknown } }>('state/chatCategories.ts')
    const { categoryStep, chatMenuItems } = await load<{
      categoryStep: (control: unknown, row: Row, ask: () => Promise<string>) => unknown
      chatMenuItems: (row: Row, steps: Record<string, unknown>) => Item[]
    }>('state/chatMenu.ts')
    const { ChatHeader } = await load<{ ChatHeader: unknown }>('components/ChatHeader.tsx')
    const Main = () => {
      const control = useChatCategories('h', false, http)
      return createElement(ChatHeader as never, { title: row.title, menu: chatMenuItems(row, { category: categoryStep(control, row, async () => '') }) } as never)
    }
    await mount(Main)
    click(more())
    click(item('Category ›'))
    await settle()
    expect(labels()).toEqual(['‹ Category', 'Work', 'New Category…'])
    click(item('Work'))
    expect(JSON.parse(localStorage.getItem('conduit.chatCategories.h')!).chats.writer).toEqual({ [row.id]: 'Work' })
    click(more())
    click(item('Category ›'))
    await settle()
    expect(labels()).toEqual(['‹ Category', '✓ Work', 'New Category…', 'Remove from Category'])
    click(item('Remove from Category'))
    expect(JSON.parse(localStorage.getItem('conduit.chatCategories.h')!).chats.writer).toBeUndefined()
  })
})

describe('the menu of a chat in a window of its own', () => {
  it('has the row’s lines the window can act on, in the list’s order', async () => {
    await popup()
    click(more())
    // Open Beside, Open in New Tab, Open in New Window, Archive, Pin, Star and Mark as unread are left out here.
    expect(withoutArrow(labels())).toEqual(['Mark as Done', 'Mute Notifications', 'Category', 'Rename', 'Move to Project', 'Copy Session ID', 'Copy Session Reference', 'Export Chat…', 'Delete'])
  })

  it('files the chat under a category from the window’s header', async () => {
    localStorage.setItem('conduit.chatCategories.h', JSON.stringify({ order: ['Work'], chats: { default: { other: 'Work' } } }))
    await popup()
    click(more())
    click(item('Category ›'))
    await settle()
    click(item('Work'))
    expect(JSON.parse(localStorage.getItem('conduit.chatCategories.h')!).chats.writer).toEqual({ [row.id]: 'Work' })
  })

  it('moves the chat to one of its profile’s projects', async () => {
    rpc.mockResolvedValue({ projects: [{ id: 'p1', title: 'Garden', path: '/garden' }] })
    await popup()
    click(more())
    click(item('Move to Project ›'))
    await settle()
    expect(rpc).toHaveBeenCalledWith('projects.tree', { preview_limit: 0, profile: 'writer' })
  })

  it('offers no menu where the chat isn’t one it can act on', async () => {
    await popup({ on: false })
    expect(more()).toBeNull()
  })
})

describe('Copy Session ID and Reference from the open chat’s header', () => {
  it('copies the id, and the profile’s reference, and says Copied', async () => {
    await popup()
    click(more())
    click(item('Copy Session ID'))
    await settle()
    expect(copies).toEqual([row.id])
    expect(item('Copied')).toBeDefined()
    act(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })))
    click(more())
    click(item('Copy Session Reference'))
    await settle()
    expect(copies).toEqual([row.id, `@session:writer/${row.id}`])
  })

  it('says when the clipboard refuses', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('denied')) } })
    await popup()
    click(more())
    click(item('Copy Session ID'))
    await settle()
    expect(item("Couldn't copy")).toBeDefined()
  })

  it('closes itself after saying so', async () => {
    vi.useFakeTimers()
    try {
      await popup()
      click(more())
      click(item('Copy Session ID'))
      await act(async () => void (await vi.advanceTimersByTimeAsync(0)))
      expect(item('Copied')).toBeDefined()
      await act(async () => void (await vi.advanceTimersByTimeAsync(1000)))
      expect(labels()).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })

  it('does not say Copied on, or close, a menu opened after a slow copy was asked', async () => {
    vi.useFakeTimers()
    try {
      slow = true
      await popup()
      click(more())
      click(item('Copy Session ID'))
      // The write is still pending: the menu is closed and opened again.
      click(document.body)
      click(more())
      expect(item('Copy Session ID')).toBeDefined()
      await act(async () => {
        release!()
        await Promise.resolve()
      })
      await act(async () => void (await vi.advanceTimersByTimeAsync(2000)))
      expect(copies).toEqual([row.id])
      expect(item('Copied')).toBeUndefined()
      expect(item('Copy Session ID')).toBeDefined()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('Mark as unread from the open chat’s header', () => {
  it('keeps the dot while the chat is open', async () => {
    const { useOpenChatRead } = await load<{ useOpenChatRead: (...args: unknown[]) => (row: Row) => void }>('state/openChatRead.ts')
    const marksModule = await load<{ markRead: unknown; isUnread: (marks: unknown, row: Row) => boolean; showsUnread: (marks: unknown, row: Row, open: boolean) => boolean }>('state/chatMarks.ts')
    const { chatMenuItems } = await load<{ chatMenuItems: (row: Row, steps: Record<string, unknown>) => Item[] }>('state/chatMenu.ts')
    const { ChatHeader } = await load<{ ChatHeader: unknown }>('components/ChatHeader.tsx')
    const { useState, useCallback } = await import('react')
    let shown = false
    const Main = () => {
      const [marks, setMarks] = useState({ stars: [], seen: {}, baseline: 0, unread: [] as string[] })
      const updateMarks = useCallback((change: (current: typeof marks) => typeof marks) => setMarks(change), [])
      const toggle = useOpenChatRead(row.id, row, marks, updateMarks, () => Promise.resolve(true), true)
      shown = marksModule.showsUnread(marks, row, true)
      return createElement(ChatHeader as never, { title: row.title, menu: chatMenuItems(row, { read: { unread: marksModule.isUnread(marks, row), toggle: () => toggle(row) } }) } as never)
    }
    await mount(Main)
    click(more())
    click(item('Mark as unread'))
    await settle()
    expect(shown).toBe(true)
    click(more())
    expect(labels()).toEqual(['Mark as read'])
  })
})
