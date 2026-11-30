// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import { settle } from './hookHarness'
import { drag, hold, letGo, place } from './pointerDrag'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const now = Date.now()
const pin = (id: string, at: number) => ({ id, title: `Chat ${id}`, activeAt: now - at, pinned: true, profile: 'coder' })
const loose = { id: 'x', title: 'Chat x', activeAt: now - 9, pinned: false, profile: 'coder' }

describe('dragging a pinned chat', () => {
  it('moves it among the pins, the others sliding aside, and opens nothing', async () => {
    localStorage.clear()
    ;(window as unknown as { conduit: unknown }).conduit = { platform: 'linux', httpOutcome: async () => ({ ok: true, result: {} }) }
    const path = '../src/renderer/src/components/ChatList.tsx'
    const { ChatList } = (await import(/* @vite-ignore */ path)) as { ChatList: unknown }
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const onSelect = vi.fn()
    act(() =>
      root.render(
        createElement(ChatList as never, {
          rows: [pin('a', 0), pin('b', 1), pin('c', 2), loose],
          error: null,
          selectedId: null,
          runningIds: new Set(),
          onSelect,
          onNewChat: () => {}
        } as never)
      )
    )
    await settle()
    const titles = () => [...host.querySelectorAll('.row-wrap .row-title')].map(el => el.textContent)
    expect(titles()).toEqual(['Chat a', 'Chat b', 'Chat c', 'Chat x'])
    const rows = [...host.querySelectorAll<HTMLElement>('.row-wrap')]
    rows.forEach((row, at) => place(row, { left: 0, top: at * 50, width: 260, height: 48 }))
    // c, dragged up over a, goes first.
    await drag(rows[2]!, 130, 10)
    await settle()
    expect(titles()).toEqual(['Chat c', 'Chat a', 'Chat b', 'Chat x'])
    expect(onSelect).not.toHaveBeenCalled()
    // An unpinned chat doesn't lift.
    const loosely = [...host.querySelectorAll<HTMLElement>('.row-wrap')][3]!
    place(loosely, { left: 0, top: 150, width: 260, height: 48 })
    await drag(loosely, 130, 10)
    await settle()
    expect(titles()).toEqual(['Chat c', 'Chat a', 'Chat b', 'Chat x'])
    act(() => root.unmount())
    host.remove()
  })

  it('keeps scrolling the list while a pin is held still at its edge, and stops on the drop', async () => {
    localStorage.clear()
    ;(window as unknown as { conduit: unknown }).conduit = { platform: 'linux', httpOutcome: async () => ({ ok: true, result: {} }) }
    const path = '../src/renderer/src/components/ChatList.tsx'
    const { ChatList } = (await import(/* @vite-ignore */ path)) as { ChatList: unknown }
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    act(() =>
      root.render(
        createElement(ChatList as never, {
          rows: [pin('a', 0), pin('b', 1), pin('c', 2), loose],
          error: null,
          selectedId: null,
          runningIds: new Set(),
          onSelect: () => {},
          onNewChat: () => {}
        } as never)
      )
    )
    await settle()
    const list = host.querySelector<HTMLElement>('.chatlist-scroll')!
    place(list, { left: 0, top: 0, width: 260, height: 200 })
    const rows = [...host.querySelectorAll<HTMLElement>('.row-wrap')]
    rows.forEach((row, at) => place(row, { left: 0, top: at * 50, width: 260, height: 48 }))
    const wait = (ms: number) => act(() => new Promise(done => setTimeout(done, ms)))
    // Held at the bottom edge with no further moves, past the 400 ms a dragover-fed loop used to give up after.
    await hold(rows[0]!, 130, 198)
    await wait(500)
    const after = list.scrollTop
    await wait(150)
    expect(after).toBeGreaterThan(0)
    expect(list.scrollTop).toBeGreaterThan(after)
    await letGo(rows[0]!, 130, 198)
    const dropped = list.scrollTop
    await wait(100)
    expect(list.scrollTop).toBe(dropped)
    act(() => root.unmount())
    host.remove()
  })
})
