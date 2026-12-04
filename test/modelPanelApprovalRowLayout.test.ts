// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { cardOf, installConduitMock, panel } from './modelPanelHarness'

/** The css with every at-rule block (@media, @container, @supports, @keyframes) cut out, nested braces counted by depth: a regex can't match them, and a rule inside one is conditional, so it isn't an unconditional top-level rule. */
function withoutAtRules(source: string): string {
  let out = ''
  let depth = 0
  let atDepth = -1 // depth at which the at-rule's block opened, or -1 outside one
  let statement = 0 // where the current top-level statement starts in `out`
  for (const ch of source) {
    if (atDepth >= 0) {
      if (ch === '{') depth++
      else if (ch === '}' && --depth === atDepth) atDepth = -1
      continue
    }
    if (ch === '{') {
      if (depth === 0 && out.slice(statement).trimStart().startsWith('@')) {
        out = out.slice(0, statement)
        atDepth = 0
      }
      depth++
      if (atDepth < 0) out += ch
      continue
    }
    out += ch
    if (ch === '}' || (ch === ';' && depth === 0)) {
      if (ch === '}') depth--
      if (depth === 0) statement = out.length
    }
  }
  return out
}
// Comments stripped, so a commented-out rule doesn't count; at-rule blocks stripped, so only top-level rules are read.
const css = withoutAtRules(readFileSync(join(__dirname, '../src/renderer/src/styles/app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''))
const rules = [...css.matchAll(/([^{}@]+?)\s*\{([^}]*)\}/g)].map((m, order) => ({ selectors: m[1]!.trim().split(',').map(s => s.trim()), body: m[2]!, order }))
const rule = (selector: string) => rules.filter(r => r.selectors.includes(selector))
const declared = (selector: string, prop: string) => rule(selector).flatMap(r => [...r.body.matchAll(new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`, 'g'))].map(m => ({ value: m[1]!.trim(), order: r.order })))
/** The value an element with every one of these single-class selectors gets: the last declaration in source order wins at equal specificity. */
const cascaded = (classes: string[], prop: string) =>
  classes
    .flatMap(c => declared(`.${c}`, prop))
    .sort((a, b) => a.order - b.order)
    .at(-1)?.value

beforeEach(installConduitMock)

describe('the css reader', () => {
  it('skips at-rule blocks, nested ones included, and still finds the .model-switch rules', () => {
    expect(withoutAtRules('.a{x:1}@media (a){.b{y:2}@supports (c){.d{z:3}}.e{w:4}}.f{v:5}@keyframes k{from{a:1}}.g{u:6}')).toBe('.a{x:1}.f{v:5}.g{u:6}')
    expect(rule('.model-switch').length).toBeGreaterThan(0)
    expect(rules.some(r => r.selectors.includes('.model-switches'))).toBe(true)
  })
})

/** Rows a flex-wrap container packs its cards into, from each card's cascaded flex-basis (`flex: 1` means basis 0): a card starts a new row when it no longer fits beside the previous ones. */
function rowsOf(host: HTMLElement, width: number, gap: number): HTMLElement[][] {
  const rows: HTMLElement[][] = []
  let used = 0
  for (const card of host.querySelectorAll<HTMLElement>('.model-switches > .model-switch')) {
    const flex = cascaded([...card.classList], 'flex')!.split(/\s+/)
    const basis = flex.length === 1 ? '0' : flex[2]!
    const px = basis.endsWith('%') ? (parseFloat(basis) / 100) * width : parseFloat(basis)
    if (rows.length === 0 || used + gap + px > width) {
      rows.push([card])
      used = px
    } else {
      rows.at(-1)!.push(card)
      used += gap + px
    }
  }
  return rows
}
const PANEL = 434
const labels = (rows: HTMLElement[][]) => rows.map(r => r.map(c => c.querySelector('span')!.textContent))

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

  it('keeps label, chips, note and link in the card as flow items, the new rules add no position', async () => {
    const { host, unmount } = await panel({ approvalMode: 'manual', yolo: true })
    const card = cardOf(host, 'Approval mode')
    const note = cardOf(host, 'YOLO is on for this chat')
    expect(card).not.toBe(note)
    expect(note.contains(card)).toBe(false)
    expect(card.querySelector(':scope > .segmented')).not.toBeNull()
    expect(note.querySelector(':scope > button.link-button')).not.toBeNull()
    // .model-switch already sets position: relative on every card; the new rules must add no positioning of their own.
    expect(declared('.model-switch', 'position').map(d => d.value)).toEqual(['relative'])
    for (const selector of ['.model-switch-wide', '.model-switch-wide > span', '.model-switch-wide .segmented', '.model-switch-note', '.model-switch-note > span', '.model-switch-note .link-button']) {
      expect(rule(selector).length, selector).toBeGreaterThan(0)
      expect(declared(selector, 'position'), selector).toEqual([])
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

  it("gives Fast's three-speed chips a row too, and two plain switches share a row", async () => {
    const fast = await panel({ approvalMode: 'manual', speed: 'ultrafast' })
    expect(cardOf(fast.host, 'Fast mode').classList.contains('model-switch-wide')).toBe(true)
    fast.unmount()
    const plain = await panel({ speed: 'normal', yolo: false })
    for (const text of ['Fast mode', 'YOLO mode']) expect(cardOf(plain.host, text).classList.contains('model-switch-wide')).toBe(false)
    expect(labels(rowsOf(plain.host, PANEL, 8))).toEqual([['Fast mode', 'YOLO mode']])
    plain.unmount()
  })

  it('puts a plain switch beside a wide card on a row of its own, full width (Hermes with approval modes, speed normal)', async () => {
    const { host, unmount } = await panel({ approvalMode: 'manual', speed: 'normal' })
    expect(labels(rowsOf(host, PANEL, 8))).toEqual([['Fast mode'], ['Approval mode']])
    // Alone on its row, the plain switch grows to the full row, like the wide card.
    expect(cascaded([...cardOf(host, 'Fast mode').classList], 'flex')).toBe('1')
    unmount()
  })

  it('puts the YOLO switch on its own full-width row under the Ultrafast card (older Hermes)', async () => {
    const { host, unmount } = await panel({ speed: 'ultrafast', yolo: false })
    expect(labels(rowsOf(host, PANEL, 8))).toEqual([['Fast mode'], ['YOLO mode']])
    unmount()
  })
})
