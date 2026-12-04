// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, describe, expect, it } from 'vitest'
import { settle } from './hookHarness'

// Comments stripped, so a commented-out rule doesn't count.
const css = readFileSync(join(__dirname, '../src/renderer/src/styles/app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const rules = [...css.matchAll(/([^{}@]+?)\s*\{([^}]*)\}/g)].map((m, order) => ({ selectors: m[1]!.trim().split(',').map(s => s.trim()), body: m[2]!, order }))
const rule = (selector: string) => rules.filter(r => r.selectors.includes(selector))
const declared = (selector: string, prop: string) => rule(selector).flatMap(r => [...r.body.matchAll(new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`, 'g'))].map(m => ({ value: m[1]!.trim(), order: r.order })))
/** The value an element with every one of these single-class selectors gets: the last declaration in source order wins at equal specificity. */
const cascaded = (classes: string[], prop: string) =>
  classes
    .flatMap(c => declared(`.${c}`, prop))
    .sort((a, b) => a.order - b.order)
    .at(-1)?.value

beforeEach(() => {
  localStorage.clear()
  ;(window as unknown as { conduit: unknown }).conduit = {
    rpcOutcome: async () => ({ ok: true, result: { providers: [] } }),
    httpOutcome: async () => ({ ok: false, error: 'none', code: 404 })
  }
})

async function panel(chat: Record<string, unknown>) {
  const path = '../src/renderer/src/components/ModelPicker'
  const { ModelPicker } = (await import(/* @vite-ignore */ path)) as { ModelPicker: unknown }
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  act(() =>
    root.render(
      createElement(ModelPicker as never, {
        chat: { messages: [], model: 'm', provider: 'p', ...chat },
        onClose: () => undefined,
        setModel: async () => ({ ok: true }),
        setReasoning: async () => undefined,
        setSpeed: async () => undefined,
        setYolo: async () => undefined,
        setApprovalMode: async () => undefined
      } as never)
    )
  )
  await settle()
  return { host, unmount: () => act(() => root.unmount()) }
}

const cardOf = (host: HTMLElement, text: string) => [...host.querySelectorAll<HTMLElement>('.model-switches > .model-switch')].find(c => c.textContent?.includes(text))!

describe("the model panel's approval row layout", () => {
  it('puts the approval card and the YOLO note on rows of their own, the basis beating .model-switch', async () => {
    const { host, unmount } = await panel({ approvalMode: 'manual', yolo: true })
    for (const text of ['Approval mode', 'YOLO is on for this chat']) {
      const classes = [...cardOf(host, text).classList]
      expect(classes).toContain('model-switch')
      // The shared `.model-switch { flex: 1 }` resets the basis; the card's own rule must come after it and ask for a whole row.
      expect(cascaded(classes, 'flex')).toMatch(/^1 1 100%$/)
    }
    unmount()
  })

  it('keeps label, chips, note and link in the card as flow items, none of them positioned', async () => {
    const { host, unmount } = await panel({ approvalMode: 'manual', yolo: true })
    const card = cardOf(host, 'Approval mode')
    const note = cardOf(host, 'YOLO is on for this chat')
    expect(card).not.toBe(note)
    expect(note.contains(card)).toBe(false)
    expect(card.querySelector(':scope > .segmented')).not.toBeNull()
    expect(note.querySelector(':scope > button.link-button')).not.toBeNull()
    for (const selector of ['.model-switch-wide', '.model-switch-wide > span', '.model-switch-wide .segmented', '.model-switch-note', '.model-switch-note > span', '.model-switch-note .link-button']) {
      for (const { value } of declared(selector, 'position')) expect(value, selector).not.toMatch(/absolute|fixed/)
    }
    unmount()
  })

  it('wraps the chips and the card instead of running them past the edge', async () => {
    const { host, unmount } = await panel({ approvalMode: 'manual', yolo: false })
    const card = cardOf(host, 'Approval mode')
    expect(card.classList.contains('model-switch-wide')).toBe(true)
    expect(cascaded(['model-switch-wide'], 'flex-wrap')).toBe('wrap')
    expect(declared('.model-switch-wide .segmented', 'flex-wrap').at(-1)?.value).toBe('wrap')
    unmount()
  })

  it("gives Fast's three-speed chips a row too, and leaves a plain switch half width beside another", async () => {
    const fast = await panel({ approvalMode: 'manual', speed: 'ultrafast' })
    expect(cardOf(fast.host, 'Fast mode').classList.contains('model-switch-wide')).toBe(true)
    fast.unmount()
    const plain = await panel({ speed: 'normal', yolo: false })
    for (const text of ['Fast mode', 'YOLO mode']) expect(cardOf(plain.host, text).classList.contains('model-switch-wide')).toBe(false)
    plain.unmount()
  })
})
