// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { closeAndRefocus, closesTab } from '../src/renderer/src/state/tabClose'

function strip(count: number) {
  const list = document.createElement('div')
  list.setAttribute('role', 'tablist')
  list.setAttribute('aria-label', 'Tabs')
  for (let i = 0; i < count; i++) {
    const tab = document.createElement('button')
    tab.setAttribute('role', 'tab')
    tab.textContent = `Tab ${i}`
    list.append(tab)
  }
  document.body.append(list)
  return { list, tabs: () => [...list.querySelectorAll<HTMLElement>('[role="tab"]')] }
}

describe('closing a tab from the keyboard', () => {
  it('answers to Delete and to Backspace, which a Mac’s Delete key sends', () => {
    expect([closesTab({ key: 'Delete' }), closesTab({ key: 'Backspace' }), closesTab({ key: 'x' })]).toEqual([true, true, false])
  })

  it('focuses the tab that takes its place, or the one before at the end', async () => {
    const { list, tabs } = strip(3)
    const second = tabs()[1]!
    await closeAndRefocus(second, () => second.remove())
    expect(document.activeElement?.textContent).toBe('Tab 2')
    const last = tabs()[1]!
    await closeAndRefocus(last, () => last.remove())
    expect(document.activeElement?.textContent).toBe('Tab 0')
    list.remove()
  })

  it('waits for a close that asks first, and leaves focus alone when it is cancelled', async () => {
    const { list, tabs } = strip(2)
    const first = tabs()[0]!
    // Removed a frame later, as React may commit after a prompt.
    await closeAndRefocus(first, async () => void requestAnimationFrame(() => first.remove()))
    expect(document.activeElement?.textContent).toBe('Tab 1')
    const kept = tabs()[0]!
    kept.focus()
    await closeAndRefocus(kept, async () => undefined)
    expect(document.activeElement).toBe(kept)
    list.remove()
  })
})
