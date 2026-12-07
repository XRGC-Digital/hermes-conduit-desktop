// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { settle } from './hookHarness'
import { clearComposerHistory } from '../src/renderer/src/state/composerHistory'

// Up in the message box (desktop issue 1403): it recalls what was sent while there is text in the box too, once the
// caret is at the very start, so a multi-line draft still moves through its own lines first.
const onSend = vi.fn(() => undefined)
let roots: Root[] = []
// The frame callbacks the box asked for, run by press() once React has drawn the new text, as a frame does.
let frames: Array<() => void> = []
beforeEach(() => {
  localStorage.clear()
  clearComposerHistory()
  onSend.mockClear()
  ;(window as unknown as { conduit: unknown }).conduit = { platform: 'linux' }
  frames = []
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => frames.push(run))
})
afterEach(() => {
  act(() => roots.forEach(root => root.unmount()))
  roots = []
  document.body.innerHTML = ''
  delete (window as unknown as { conduit?: unknown }).conduit
  vi.unstubAllGlobals()
})

async function draw() {
  const path = '../src/renderer/src/components/Composer'
  const { Composer } = (await import(/* @vite-ignore */ path)) as { Composer: unknown }
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  roots.push(root)
  act(() => root.render(createElement(Composer as never, { placeholder: 'Message', running: false, disabled: false, onSend, onStop: () => undefined, focusKey: 'chat-1' } as never)))
  await settle()
  return host.querySelector('textarea')!
}

async function type(area: HTMLTextAreaElement, value: string, caret = value.length) {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
  act(() => {
    setter.call(area, value)
    area.setSelectionRange(caret, caret)
    area.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await settle()
}

/** Returns whether the field's own handling was left alone (the key was not taken). */
async function press(area: HTMLTextAreaElement, key: string) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
  act(() => void area.dispatchEvent(event))
  await settle()
  act(() => frames.splice(0).forEach(run => run()))
  return !event.defaultPrevented
}

async function send(area: HTMLTextAreaElement, words: string) {
  await type(area, words)
  await press(area, 'Enter')
}

describe('Up recalls the messages sent from the box', () => {
  it('recalls the last message from an empty box, and goes on back with each Up', async () => {
    const area = await draw()
    await send(area, 'first')
    await send(area, 'second')
    expect(area.value).toBe('')
    await press(area, 'ArrowUp')
    expect(area.value).toBe('second')
    await press(area, 'ArrowUp')
    expect(area.value).toBe('first')
  })

  it('recalls from a box that has text once the caret is at its start, and Down brings the draft back', async () => {
    const area = await draw()
    await send(area, 'sent before')
    await type(area, 'half a thought', 0)
    expect(await press(area, 'ArrowUp')).toBe(false)
    expect(area.value).toBe('sent before')
    area.setSelectionRange(area.value.length, area.value.length)
    expect(await press(area, 'ArrowDown')).toBe(false)
    expect(area.value).toBe('half a thought')
  })

  it("leaves Up to the field while the caret is not at the start, so a draft's own lines still move", async () => {
    const area = await draw()
    await send(area, 'sent before')
    await type(area, 'line one\nline two', 12)
    expect(await press(area, 'ArrowUp')).toBe(true)
    expect(area.value).toBe('line one\nline two')
    await type(area, 'line one\nline two', 3)
    expect(await press(area, 'ArrowUp')).toBe(true)
    expect(area.value).toBe('line one\nline two')
  })

  it('does nothing when nothing was sent, and stops at the oldest message', async () => {
    const area = await draw()
    await type(area, 'draft', 0)
    expect(await press(area, 'ArrowUp')).toBe(true)
    expect(area.value).toBe('draft')
    await type(area, '')
    await send(area, 'only')
    await press(area, 'ArrowUp')
    expect(await press(area, 'ArrowUp')).toBe(true)
    expect(area.value).toBe('only')
  })
})
