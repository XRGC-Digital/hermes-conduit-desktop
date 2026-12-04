// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook, settle } from './hookHarness'
import { useChatBrowser } from '../src/renderer/src/state/sharedBrowser'
import { browserKey, emptyBrowser, type BrowserBot, type BrowserState } from '../src/shared/sharedBrowser'

// A bot's browser tool call reaches the chat as a reveal. With the Browser popped out it raises that
// window and leaves the side panel as it was; a user's own opening of the tab is the panel's, not this hook's.
const bot: BrowserBot = { host: 'http://dashboard.test', profile: 'bot-a', botName: 'Bot A' }
const key = browserKey(bot.host, bot.profile)

let reveal: (key: string) => void = () => {}
let pushState: (state: BrowserState) => void = () => {}
let fresh: () => Promise<BrowserState> = async () => emptyBrowser(key)
let openWindow = vi.fn()
let onReveal = vi.fn()

const popped = (inWindow: boolean): BrowserState => ({ ...emptyBrowser(key), inWindow })

const mount = () =>
  renderHook(useChatBrowser, { bot, sessionId: 'sess-1', panelShown: false, onReveal, onAsk: () => {} })

beforeEach(() => {
  openWindow = vi.fn()
  onReveal = vi.fn()
  fresh = async () => popped(false)
  localStorage.clear()
  ;(window as unknown as { conduit: unknown }).conduit = {
    rpcOutcome: () => new Promise(() => undefined),
    browser: {
      onState: (l: (s: BrowserState) => void) => ((pushState = l), () => {}),
      state: () => fresh(),
      onReveal: (l: (k: string) => void) => ((reveal = l), () => {}),
      onAsk: () => () => {},
      onGoAhead: () => () => {},
      onClosed: () => () => {},
      noteChat: () => {},
      openWindow
    }
  }
})
afterEach(() => localStorage.clear())

describe('a bot’s browser call while the Browser is popped out', () => {
  it('raises the window and leaves the side panel alone', async () => {
    fresh = async () => popped(true)
    const hook = mount()
    await settle()
    reveal(key)
    await settle()
    expect(openWindow).toHaveBeenCalledWith(bot)
    expect(onReveal).not.toHaveBeenCalled()
    hook.unmount()
  })

  it('does the same when only the setting says own window and none is open yet', async () => {
    localStorage.setItem('conduit.browserButtonOpens', 'window')
    const hook = mount()
    await settle()
    reveal(key)
    expect(openWindow).toHaveBeenCalledWith(bot)
    expect(onReveal).not.toHaveBeenCalled()
    hook.unmount()
  })

  it('opens the side panel as before when the Browser is beside the chat', async () => {
    const hook = mount()
    await settle()
    reveal(key)
    expect(onReveal).toHaveBeenCalledTimes(1)
    expect(openWindow).not.toHaveBeenCalled()
    hook.unmount()
  })

  it('falls back to the side panel when the window was closed after the state was drawn', async () => {
    const hook = mount()
    await settle()
    act(() => pushState(popped(true)))
    fresh = async () => popped(false)
    reveal(key)
    await settle()
    expect(onReveal).toHaveBeenCalledTimes(1)
    expect(openWindow).not.toHaveBeenCalled()
    hook.unmount()
  })

  it('does nothing late when the chat’s bot changed while it asked', async () => {
    let answer: (s: BrowserState) => void = () => {}
    const hook = mount()
    await settle()
    act(() => pushState(popped(true)))
    fresh = () => new Promise<BrowserState>(r => (answer = r))
    reveal(key)
    hook.rerender({ bot: { ...bot, profile: 'bot-b' }, sessionId: 'sess-1', panelShown: false, onReveal, onAsk: () => {} })
    answer(popped(true))
    await settle()
    expect(openWindow).not.toHaveBeenCalled()
    expect(onReveal).not.toHaveBeenCalled()
    hook.unmount()
  })
})
