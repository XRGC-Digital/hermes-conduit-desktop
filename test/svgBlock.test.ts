// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { rememberSvgBlockView, svgBlockView } from '../src/renderer/src/state/svgReply'

type Md = (props: { text: string }) => unknown
let Markdown: Md
let StreamingMarkdown: Md
beforeAll(async () => {
  // Keep the renderer import out of the Node typecheck, as in botChatPreview.test.ts.
  const path = '../src/renderer/src/components/Markdown.tsx'
  const mod = (await import(/* @vite-ignore */ path)) as { Markdown: Md; StreamingMarkdown: Md }
  Markdown = mod.Markdown
  StreamingMarkdown = mod.StreamingMarkdown
})

const svg = (n: number) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><title>Chart ${n}</title><rect width="${n}" height="10"/></svg>`
const fence = (body: string) => '```svg\n' + body + '\n```'
let unmount: (() => void) | null = null
afterEach(() => {
  unmount?.()
  unmount = null
})

function mount(component: Md, text: string) {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  act(() => root.render(createElement(component as never, { text } as never)))
  unmount = () => {
    act(() => root.unmount())
    host.remove()
  }
  return {
    host,
    render: (next: Md, nextText: string) => act(() => root.render(createElement(next as never, { text: nextText } as never))),
    button: (name: string) => [...host.querySelectorAll<HTMLButtonElement>('button.svg-toggle')].find(b => b.textContent === name) ?? null
  }
}

describe('SvgBlock views (issue 1169)', () => {
  it('toggles the picture and its source both ways', () => {
    const m = mount(Markdown, fence(svg(1)))
    expect(m.host.querySelector('img')?.getAttribute('alt')).toBe('Chart 1')
    expect(m.host.querySelector('pre')).toBeNull()
    act(() => m.button('Show Source')!.click())
    expect(m.host.querySelector('img')).toBeNull()
    expect(m.host.querySelector('pre')?.textContent).toContain('<rect')
    expect(m.button('Show Source')).toBeNull()
    act(() => m.button('Image')!.click())
    expect(m.host.querySelector('img')).not.toBeNull()
    expect(m.host.querySelector('pre')).toBeNull()
    expect(m.button('Show Source')).not.toBeNull()
  })

  it('shows a new source as its own block, not in the view the old one was left in', () => {
    const m = mount(Markdown, fence(svg(7)))
    act(() => {
      m.host.querySelector('img')!.dispatchEvent(new Event('error'))
    })
    expect(m.host.querySelector('img')).toBeNull()
    m.render(Markdown, fence(svg(8)))
    expect(m.host.querySelector('img')?.getAttribute('alt')).toBe('Chart 8')
    expect(m.button('Show Source')).not.toBeNull()
  })

  it('falls back to the code when the picture fails to load, and offers no Image button', () => {
    const m = mount(Markdown, fence(svg(2)))
    act(() => {
      m.host.querySelector('img')!.dispatchEvent(new Event('error'))
    })
    expect(m.host.querySelector('img')).toBeNull()
    expect(m.host.querySelector('pre')?.textContent).toContain('<rect')
    expect(m.button('Image')).toBeNull()
    expect(m.button('Show Source')).toBeNull()
  })

  it('keeps Show Source across the remount when a streamed reply settles', () => {
    const text = fence(svg(3))
    const m = mount(StreamingMarkdown, text)
    act(() => m.button('Show Source')!.click())
    expect(m.host.querySelector('img')).toBeNull()
    m.render(Markdown, text)
    expect(m.host.querySelector('img')).toBeNull()
    expect(m.host.querySelector('pre')?.textContent).toContain('<rect')
    act(() => m.button('Image')!.click())
    m.render(StreamingMarkdown, text)
    expect(m.host.querySelector('img')).not.toBeNull()
  })

  it('keeps a failed picture as code across the remount without trying it again', () => {
    const text = fence(svg(4))
    const m = mount(StreamingMarkdown, text)
    act(() => {
      m.host.querySelector('img')!.dispatchEvent(new Event('error'))
    })
    m.render(Markdown, text)
    expect(m.host.querySelector('img')).toBeNull()
    expect(m.host.querySelector('pre')).not.toBeNull()
  })

  it('remembers at most 200 blocks, the least recently set going first', () => {
    for (let i = 0; i < 201; i++) rememberSvgBlockView(`k${i}`, 'source')
    expect(svgBlockView('k0')).toBeUndefined()
    expect(svgBlockView('k1')).toBe('source')
    expect(svgBlockView('k200')).toBe('source')
    rememberSvgBlockView('k1', undefined)
    expect(svgBlockView('k1')).toBeUndefined()
  })
})
