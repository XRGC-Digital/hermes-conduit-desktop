/**
 * The model panel (`ModelPicker`) mounted in a real React root, for a test
 * file that runs under `// @vitest-environment happy-dom`. Call
 * `installConduitMock()` from a `beforeEach`; `panel(chat)` returns the host,
 * what the approval buttons and YOLO switch wrote, and `unmount`.
 */
import { act, createElement } from 'react'
import { vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { settle } from './hookHarness'

export function installConduitMock(): void {
  localStorage.clear()
  // Fresh module state: visibilityFor, picksFor and modelCatalog's `kept` keep caches that clearing localStorage doesn't reach, and panel() imports ModelPicker anew after this.
  vi.resetModules()
  ;(window as unknown as { conduit: unknown }).conduit = {
    rpcOutcome: async () => ({ ok: true, result: { providers: [] } }),
    httpOutcome: async () => ({ ok: false, error: 'none', code: 404 })
  }
}

export async function panel(chat: Record<string, unknown>) {
  const path = '../src/renderer/src/components/ModelPicker'
  const { ModelPicker } = (await import(/* @vite-ignore */ path)) as { ModelPicker: unknown }
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const picked: string[] = []
  const yolo: boolean[] = []
  act(() =>
    root.render(
      createElement(ModelPicker as never, {
        chat: { messages: [], model: 'm', provider: 'p', ...chat },
        onClose: () => undefined,
        setModel: async () => ({ ok: true }),
        setReasoning: async () => undefined,
        setSpeed: async () => undefined,
        setYolo: async (on: boolean) => void yolo.push(on),
        setApprovalMode: async (mode: string) => void picked.push(mode)
      } as never)
    )
  )
  await settle()
  return { host, picked, yolo, unmount: () => act(() => root.unmount()) }
}

/** The card in the panel's switches row whose text includes `text`. */
export const cardOf = (host: HTMLElement, text: string) =>
  [...host.querySelectorAll<HTMLElement>('.model-switches > .model-switch')].find(c => c.textContent?.includes(text))!
