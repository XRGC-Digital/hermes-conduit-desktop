// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const calls: { method: string; params: Record<string, unknown> }[] = []
vi.mock('../src/renderer/src/gateway', () => ({
  gateway: {
    http: async () => ({ ok: true }),
    rpc: async (method: string, params: Record<string, unknown> = {}) => {
      calls.push({ method, params })
      if (method === 'projects.tree')
        return {
          projects: [
            { id: 'p_site', name: 'Site', path: '/work/site', session_count: 1, is_auto: false },
            { id: 'auto', name: 'Scratch', path: '/work/scratch', session_count: 1, is_auto: true }
          ]
        }
      if (method === 'projects.project_sessions')
        return { project: { id: 'p_site', name: 'Site', repos: [{ path: '/work/site', groups: [{ id: 'g', label: 'main', sessions: [{ id: 's1', title: 'Fix header', last_active: 1 }] }] }] } }
      return {}
    }
  },
  GatewayError: class extends Error {}
}))

let root: Root | null = null
beforeEach(() => {
  calls.length = 0
  localStorage.clear()
  ;(window as unknown as { conduit: unknown }).conduit = new Proxy({ platform: 'linux' } as Record<string, unknown>, { get: (t, k: string) => (k in t ? t[k] : () => () => {}) })
})
afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

const settle = () => act(async () => void (await new Promise(r => setTimeout(r, 0))))
const rightClick = (el: Element) => act(() => void el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 40 })))
const labels = () => [...document.querySelectorAll('[role="menuitem"]')].map(b => b.textContent)

async function mount(extra: Record<string, unknown> = {}) {
  const path = '../src/renderer/src/components/ProjectsPane.tsx'
  const { ProjectsPane } = (await import(/* @vite-ignore */ path)) as { ProjectsPane: unknown }
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root!.render(
      createElement(ProjectsPane as never, {
        profile: null,
        connected: true,
        selectedId: null,
        onSelect: () => {},
        onNewChat: () => {},
        onClose: () => {},
        ...extra
      } as never)
    )
  )
  await settle()
  return host
}

describe('the Projects view right-click menus (desktop#1172)', () => {
  it('a project made in Hermes opens Rename and Delete; an automatic one has no menu, as on the phone', async () => {
    const host = await mount()
    const rows = host.querySelectorAll('.project-row')
    rightClick(rows[0]!)
    expect(labels()).toEqual(['Rename', 'Delete'])
    const automatic = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    act(() => void rows[1]!.dispatchEvent(automatic))
    expect(automatic.defaultPrevented).toBe(false)
  })

  it('a chat inside a project opens the chat menu the app supplies for it', async () => {
    const asked: string[] = []
    const host = await mount({
      menuFor: (chat: { id: string }) => {
        asked.push(chat.id)
        return [{ key: 'pin', label: 'Pin' }, { key: 'rename', label: 'Rename' }]
      }
    })
    act(() => void (host.querySelector('.project-row') as HTMLElement).click())
    await settle()
    const chat = [...host.querySelectorAll('button.row')].find(b => b.textContent?.includes('Fix header'))!
    rightClick(chat)
    expect(asked).toContain('s1')
    expect(labels()).toEqual(['Pin', 'Rename'])
  })
})
