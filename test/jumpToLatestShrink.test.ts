// @vitest-environment happy-dom
import { act, createElement, createRef } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { JumpToLatest } from '../src/renderer/src/components/JumpToLatest'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// Reports a size change only to the observers of the element that changed, as the browser does.
const observers = new Set<FakeResizeObserver>()
class FakeResizeObserver {
  watched = new Set<Element>()
  constructor(readonly changed: () => void) { observers.add(this) }
  observe(el: Element) { this.watched.add(el) }
  unobserve(el: Element) { this.watched.delete(el) }
  disconnect() { observers.delete(this) }
}
const resize = (el: Element) => act(() => observers.forEach(o => { if (o.watched.has(el)) o.changed() }))

let root: Root
let scroller: HTMLDivElement
let inner: HTMLDivElement
let height = 0

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  scroller = document.createElement('div')
  inner = document.createElement('div')
  inner.className = 'transcript-inner'
  const host = document.createElement('div')
  scroller.append(inner, host)
  document.body.append(scroller)
  height = 2000
  Object.defineProperties(scroller, { scrollHeight: { get: () => height }, clientHeight: { get: () => 300 } })
  const ref = createRef<HTMLDivElement>() as { current: HTMLDivElement | null }
  ref.current = scroller
  root = createRoot(host)
  act(() => root.render(createElement(JumpToLatest, { scroller: ref, onJump: () => {} })))
})

afterEach(() => {
  act(() => root.unmount())
  scroller.remove()
  observers.clear()
  vi.unstubAllGlobals()
})

describe('jump to latest', () => {
  it('goes when the chat empties under a reader at its top', () => {
    expect(scroller.querySelector('.jump-latest')).not.toBeNull()
    // A revert from the first message: the rows go, the scroller keeps its size and scrollTop stays 0, so nothing scrolls.
    height = 300
    resize(inner)
    expect(scroller.querySelector('.jump-latest')).toBeNull()
  })
})
