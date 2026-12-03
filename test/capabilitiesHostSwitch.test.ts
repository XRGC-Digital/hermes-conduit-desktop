// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { settle } from './hookHarness'

const http = vi.fn()
vi.mock('../src/renderer/src/gateway', () => ({
  gateway: { http: (...args: unknown[]) => http(...args) },
  GatewayError: class extends Error {}
}))

const HOST_A = 'https://a.example'
const HOST_B = 'https://b.example'
const skill = (name: string) => ({ name, category: 'tools', enabled: true })
let shown = HOST_A
let writes: Array<{ host: string; path: string }> = []
let release: Array<() => void> = []

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('conduit.capabilities.tab', 'skills')
  http.mockReset()
  shown = HOST_A
  writes = []
  release = []
  ;(window as unknown as { conduit: unknown }).conduit = {}
  // The main process sends an unpinned call to the dashboard shown when it is sent.
  http.mockImplementation(async (method: string, path: string) => {
    if (method === 'GET' && path.startsWith('/api/skills')) return shown === HOST_A ? [skill('alpha'), skill('only-on-a')] : [skill('alpha'), skill('only-on-b')]
    if (method === 'PUT') {
      const sent = { host: shown, path }
      writes.push(sent)
      if (path === '/api/skills/toggle' && release.length === 0 && writes.length === 1) await new Promise<void>(resolve => release.push(resolve))
      return { ok: true }
    }
    return {}
  })
})

async function open() {
  const path = '../src/renderer/src/components/CapabilitiesPage.tsx'
  const { CapabilitiesPage } = (await import(/* @vite-ignore */ path)) as { CapabilitiesPage: unknown }
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const draw = (host: string) =>
    act(() => root.render(createElement(CapabilitiesPage as never, { bots: [], profile: 'default', host, onBack: () => undefined })))
  return { draw, root }
}

describe('Skills & tools across a shown-dashboard switch', () => {
  it('reads the lists again for the dashboard now shown', async () => {
    const { draw, root } = await open()
    draw(HOST_A)
    await settle()
    expect(http.mock.calls.filter(c => c[0] === 'GET' && c[1] === '/api/skills')).toHaveLength(1)
    shown = HOST_B
    draw(HOST_B)
    await settle()
    expect(http.mock.calls.filter(c => c[0] === 'GET' && c[1] === '/api/skills')).toHaveLength(2)
    act(() => root.unmount())
  })

  it('does not send a write queued on one dashboard to the one shown after it', async () => {
    const { draw, root } = await open()
    draw(HOST_A)
    await settle()
    const rows = [...document.querySelectorAll<HTMLInputElement>('input[role="switch"]')]
    const alpha = rows.find(input => input.getAttribute('aria-label') === 'alpha')!
    const other = rows.find(input => input.getAttribute('aria-label') === 'only-on-a')!
    // The first flip is in flight (held), the second waits behind it in the page's write chain.
    act(() => alpha.click())
    act(() => other.click())
    await settle()
    expect(writes).toHaveLength(1)
    shown = HOST_B
    draw(HOST_B)
    await settle()
    release.forEach(resolve => resolve())
    await settle()
    expect(writes.filter(write => write.host === HOST_B)).toEqual([])
    act(() => root.unmount())
  })
})
