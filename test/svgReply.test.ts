import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeAll, describe, expect, it } from 'vitest'
import { SVG_MAX_BYTES, svgPictureUrl } from '../src/renderer/src/state/svgReply'

const good = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="red"/></svg>'
let Markdown: (props: { text: string }) => unknown
beforeAll(async () => {
  const path = '../src/renderer/src/components/Markdown'
  Markdown = ((await import(/* @vite-ignore */ path)) as { Markdown: typeof Markdown }).Markdown
})

const draw = (text: string) => renderToStaticMarkup(createElement(Markdown as never, { text }))
const fence = (svg: string, lang = 'svg') => '```' + lang + '\n' + svg + '\n```'
const decode = (url: string) => decodeURIComponent(url.slice(url.indexOf(',') + 1))

describe('a fenced svg block in a reply (issue 1169)', () => {
  it('draws as a picture from a data address, with Show Source and no live svg in the page', () => {
    const html = draw(fence(good))
    expect(html).toContain('<img src="data:image/svg+xml;charset=utf-8,')
    expect(html).toContain('Show Source')
    expect(html).not.toContain('<svg')
    expect(html).not.toContain('<rect')
    expect(html).not.toContain('<pre')
  })

  it('adds the svg namespace a picture needs when the reply left it out', () => {
    const url = svgPictureUrl('<svg viewBox="0 0 1 1"><circle r="1"/></svg>')
    expect(decode(url!)).toContain('xmlns="http://www.w3.org/2000/svg"')
  })

  it('keeps other languages, and mermaid, as code', () => {
    expect(draw(fence(good, 'xml'))).not.toContain('<img')
    const html = draw(fence('graph TD; A-->B', 'mermaid'))
    expect(html).toContain('<pre')
    expect(html).not.toContain('<img')
  })

  it('keeps an open block, an oversized one and a non-svg one as code', () => {
    expect(draw('```svg\n<svg xmlns="http://www.w3.org/2000/svg"><rect/>\n')).not.toContain('<img')
    const big = good.replace('<rect', `<!--${'x'.repeat(SVG_MAX_BYTES)}--><rect`)
    expect(svgPictureUrl(big)).toBeNull()
    expect(draw(fence('<div>hello</div>'))).not.toContain('<img')
  })

  const hostile: Record<string, string> = {
    'a script tag': '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    'an onload attribute': '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><rect/></svg>',
    'an onclick on a child': '<svg xmlns="http://www.w3.org/2000/svg"><rect onclick = "alert(1)"/></svg>',
    'a javascript: link': '<svg xmlns="http://www.w3.org/2000/svg"><a href="javascript:alert(1)"><rect/></a></svg>',
    'an entity-hidden javascript: link': '<svg xmlns="http://www.w3.org/2000/svg"><a xlink:href="&#106;avascript:alert(1)"><rect/></a></svg>',
    'a foreignObject holding HTML': '<svg xmlns="http://www.w3.org/2000/svg"><foreignObject><iframe src="https://example.com"></iframe><img src=x onerror=alert(1)></foreignObject></svg>',
    'an external image': '<svg xmlns="http://www.w3.org/2000/svg"><image href="https://example.com/track.png"/></svg>',
    'an external xlink:href image': '<svg xmlns="http://www.w3.org/2000/svg"><image xlink:href="http://example.com/track.png"/></svg>',
    'an external use': '<svg xmlns="http://www.w3.org/2000/svg"><use href="https://example.com/a.svg#x"/></svg>',
    'an unquoted href': '<svg xmlns="http://www.w3.org/2000/svg"><image href=https://example.com/a.png /></svg>',
    'a CSS url()': '<svg xmlns="http://www.w3.org/2000/svg"><rect style="fill:url(https://example.com/a.png)"/></svg>',
    'a CSS @import': '<svg xmlns="http://www.w3.org/2000/svg"><style>@import "https://example.com/a.css";</style></svg>',
    'an animate that sets href': '<svg xmlns="http://www.w3.org/2000/svg"><a><animate attributeName="href" values="javascript:alert(1)"/></a></svg>',
    'a doctype with an entity': '<svg xmlns="http://www.w3.org/2000/svg"><!DOCTYPE x [<!ENTITY a "b">]><text>&a;</text></svg>',
    'an html data link': '<svg xmlns="http://www.w3.org/2000/svg"><a href="data:text/html,<script>alert(1)</script>"/></svg>'
  }
  for (const [name, svg] of Object.entries(hostile)) {
    it(`refuses ${name}: nothing is drawn, the source shows as code`, () => {
      expect(svgPictureUrl(svg)).toBeNull()
      const html = draw(fence(svg))
      expect(html).not.toContain('<img')
      expect(html).not.toContain('data:image/svg+xml')
      expect(html).toContain('<pre')
      // The source is text in the page, never markup.
      expect(html.replace(/<svg class="ico".*?<\/svg>/s, '')).not.toMatch(/<(script|foreignObject|iframe|svg|image|use)\b/i)
    })
  }

  it('still draws a picture whose links stay inside it', () => {
    const inside = '<svg xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="g"/></defs><rect fill="url(#g)"/><use href="#g"/></svg>'
    expect(svgPictureUrl(inside)).not.toBeNull()
  })
})
