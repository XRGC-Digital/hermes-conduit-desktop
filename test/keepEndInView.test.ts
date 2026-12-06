import { afterEach, describe, expect, it, vi } from 'vitest'
import { keepEndInView } from '../src/renderer/src/state/scrollEnd'

// The scroller of the chat under the message box: its height follows the room the box leaves.
function fakeScroller(content: number, view: number) {
  const s = {
    scrollTop: content - view,
    clientHeight: view,
    get scrollHeight() {
      return content
    }
  }
  return s as unknown as HTMLElement & typeof s
}

let resized: () => void = () => {}
let watched = 0
let stopped = 0
class FakeResizeObserver {
  constructor(cb: () => void) {
    resized = cb
  }
  observe() {
    watched++
  }
  disconnect() {
    stopped++
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
  watched = 0
  stopped = 0
})

describe('a chat at its end stays there when the message box takes more room (desktop#1341)', () => {
  it('scrolls to the end when the scroller gets shorter and the reader follows the chat', () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    const s = fakeScroller(1000, 500)
    keepEndInView(s, () => true)
    // The box grew by 200px: the scroller is shorter and its scrollTop stays, leaving 200px of rows under its edge.
    s.clientHeight = 300
    resized()
    expect(s.scrollTop).toBe(s.scrollHeight)
  })

  it('leaves a reader who scrolled up where they are', () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    const s = fakeScroller(1000, 500)
    s.scrollTop = 120
    keepEndInView(s, () => false)
    s.clientHeight = 300
    resized()
    expect(s.scrollTop).toBe(120)
  })

  it('leaves a scroller that is hidden or did not change height alone', () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    const s = fakeScroller(1000, 500)
    s.scrollTop = 100
    keepEndInView(s, () => true)
    resized()
    expect(s.scrollTop).toBe(100)
    s.clientHeight = 0
    resized()
    expect(s.scrollTop).toBe(100)
  })

  it('watches the scroller and stops when it goes away', () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    const stop = keepEndInView(fakeScroller(1000, 500), () => true)
    expect(watched).toBe(1)
    stop()
    expect(stopped).toBe(1)
  })
})
