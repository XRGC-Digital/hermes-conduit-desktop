// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { SVG_MAX_USE_INSTANCES, localReferenceIds, svgPicture, svgPictureUrl, svgUseInstances } from '../src/renderer/src/state/svgReply'

const NS = 'xmlns="http://www.w3.org/2000/svg"'

// The round-2 probe's sample: `use` elements ten per level, each level naming the one below.
const layered = (levels: number) => {
  let defs = '<rect id="u0" width="1" height="1"/>'
  for (let i = 1; i <= levels; i++) defs += `<g id="u${i}">${`<use href="#u${i - 1}"/>`.repeat(10)}</g>`
  return `<svg ${NS} width="100" height="50"><defs>${defs}</defs><use href="#u${levels}"/></svg>`
}

describe('the nested <use> guard on a parsed copy (issue 1169)', () => {
  // Measured in Electron 44.10.1: 5 levels 2.4 s, 6 levels 26.8 s, 9 levels no answer in 20 s.
  for (const [levels, bytes] of [[5, 1.1], [6, 1.2], [9, 1.8]] as const) {
    it(`refuses the ${levels}-level sample (about ${bytes} KB) that froze the window`, () => {
      const svg = layered(levels)
      expect(svg.length / 1024).toBeCloseTo(bytes, 0)
      expect(svgPictureUrl(svg)).toBeNull()
    })
  }

  it('refuses it written with xlink:href, and with a prefixed use element', () => {
    const xlink = layered(6).replace(/href="/g, 'xlink:href="').replace('<svg ', '<svg xmlns:xlink="http://www.w3.org/1999/xlink" ')
    expect(svgPictureUrl(xlink)).toBeNull()
    // The root stays a plain <svg>, so the shape check passes and only the instance count can refuse it.
    const prefixed = layered(6).replace('<svg ', '<svg xmlns:s="http://www.w3.org/2000/svg" ').replace(/<(\/?)(defs|g|rect|use)\b/g, '<$1s:$2')
    expect(prefixed.startsWith('<svg ')).toBe(true)
    expect(svgUseInstances(new DOMParser().parseFromString(prefixed, 'image/svg+xml'))).toBeGreaterThan(10_000)
    expect(svgPictureUrl(prefixed)).toBeNull()
  })

  for (const [name, attr] of [['a leading space', ' #'], ['a trailing space', '#']] as const) {
    for (const xlink of [false, true]) {
      it(`refuses the layered sample with ${name} in ${xlink ? 'xlink:href' : 'href'}`, () => {
        let svg = layered(6).replace(/href="#([^"]+)"/g, (_m, id) => `href="${attr}${id}${name === 'a trailing space' ? ' ' : ''}"`)
        if (xlink) svg = svg.replace(/ href="/g, ' xlink:href="').replace('<svg ', '<svg xmlns:xlink="http://www.w3.org/1999/xlink" ')
        expect(svgPictureUrl(svg)).toBeNull()
      })
    }
  }

  // Spellings Chromium resolves to the same id (each checked in Electron 44.10.1 with a <use>'s getBBox).
  const spellings: [string, (id: string) => string][] = [
    ['a line feed inside', id => `#${id.slice(0, 1)}&#10;${id.slice(1)}`],
    ['a tab inside', id => `#${id.slice(0, 1)}&#9;${id.slice(1)}`],
    ['a carriage return inside', id => `#${id.slice(0, 1)}&#13;${id.slice(1)}`],
    ['a line feed before the #', id => `&#10;#${id}`],
    ['a percent-encoded digit', id => `#${id.slice(0, 1)}%${id.charCodeAt(1).toString(16)}${id.slice(2)}`],
    ['a percent-encoded first letter', id => `#%75${id.slice(1)}`]
  ]
  for (const [name, spell] of spellings) {
    for (const xlink of [false, true]) {
      it(`refuses the layered sample with ${name} in each ${xlink ? 'xlink:href' : 'href'}`, () => {
        let svg = layered(6).replace(/href="#([^"]+)"/g, (_m, id: string) => `href="${spell(id)}"`)
        if (xlink) svg = svg.replace(/ href="/g, ' xlink:href="').replace('<svg ', '<svg xmlns:xlink="http://www.w3.org/1999/xlink" ')
        expect(svgPictureUrl(svg)).toBeNull()
      })
    }
  }

  it('reads a reference as Chromium does, and not past it', () => {
    for (const ref of ['#u3', ' #u3', '#u3 ', '#u\n3', '#u\t3', '#u\r3', '\n#u3', '#u%33', '#%753']) expect(localReferenceIds(ref)[0]).toBe('u3')
    for (const ref of ['#u 3', '\u00a0#u3', 'doc#u3', '/#u3', '?#u3', 'u3', '#U3']) expect(localReferenceIds(ref)).not.toContain('u3')
    expect(localReferenceIds('#a%zz%33')).toEqual(['a%zz3', 'a%zz%33'])
  })

  it('counts the larger of the decoded and the written id, so a small decoy under one spelling hides nothing', () => {
    // Every reference written encoded (#u%3N), with a one-rect decoy holding each id as written.
    const decoys = Array.from({ length: 6 }, (_, n) => `<rect id="u%3${n}"/>`).join('')
    const encoded = layered(6).replace(/href="#u(\d)"/g, 'href="#u%3$1"').replace('<defs>', `<defs>${decoys}`)
    expect(svgPictureUrl(encoded)).toBeNull()
    // And the other way round: the levels under the written ids, the decoys under the decoded ones.
    const plainDecoys = Array.from({ length: 6 }, (_, n) => `<rect id="u${n}"/>`).join('')
    const written = layered(6)
      .replace(/href="#u(\d)"/g, 'href="#u%3$1"')
      .replace(/id="u(\d)"/g, 'id="u%3$1"')
      .replace('<defs>', `<defs>${plainDecoys}`)
    expect(svgPictureUrl(written)).toBeNull()
  })

  it('draws an ordinary diagram that reuses icons and markers', () => {
    const uses = Array.from({ length: 40 }, (_, i) => `<use href="#icon" x="${i * 12}"/>`).join('')
    const svg = `<svg ${NS} viewBox="0 0 500 20"><defs><g id="icon"><circle r="4"/><path d="M0 0L4 4"/></g></defs>${uses}</svg>`
    expect(svgPictureUrl(svg)).not.toBeNull()
    const nested = `<svg ${NS}><defs><g id="a"><rect/></g><g id="b"><use href="#a"/><use href="#a"/></g></defs><use href="#b"/><use href="#b"/></svg>`
    expect(svgPictureUrl(nested)).not.toBeNull()
  })

  it('has headroom: the three freezing samples are far over the cap, the diagrams far under', () => {
    expect(SVG_MAX_USE_INSTANCES).toBe(10_000)
    // A wide flat fan-out well under the cap draws, one at it does not.
    const fan = (n: number) => `<svg ${NS}><defs><rect id="r"/><g id="g">${'<use href="#r"/>'.repeat(n)}</g></defs><use href="#g"/></svg>`
    expect(svgPictureUrl(fan(100))).not.toBeNull()
    expect(svgPictureUrl(fan(SVG_MAX_USE_INSTANCES))).toBeNull()
  })

  it('refuses a reference cycle, a use of itself, and handles a missing target and an external one', () => {
    expect(svgPictureUrl(`<svg ${NS}><g id="a"><use href="#b"/></g><g id="b"><use href="#a"/></g></svg>`)).toBeNull()
    expect(svgPictureUrl(`<svg ${NS}><use id="s" href="#s"/></svg>`)).toBeNull()
    expect(svgPictureUrl(`<svg ${NS}><use href="#nothing"/><use href="https://example.com/a.svg#x"/><use/></svg>`)).not.toBeNull()
  })

  it('keeps malformed XML as code', () => {
    expect(svgPictureUrl(`<svg ${NS}><rect></svg>`)).toBeNull()
    expect(svgPictureUrl(`<svg ${NS}><rect/></svg><svg ${NS}/>`)).toBeNull()
  })

  it('still draws a 200 KB flat svg, and the guard takes well under 50 ms on it', () => {
    const rect = '<rect width="1" height="1"/>'
    const flat = `<svg ${NS}>${rect.repeat(Math.floor((200 * 1024 - 100) / rect.length))}</svg>`
    expect(flat.length).toBeGreaterThan(199 * 1024)
    expect(svgPictureUrl(flat)).not.toBeNull()
    // The counting walk alone: the parse is the DOM implementation's (native in Chromium).
    const doc = new DOMParser().parseFromString(flat, 'image/svg+xml')
    svgUseInstances(doc)
    const times: number[] = []
    for (let i = 0; i < 5; i++) {
      const start = performance.now()
      expect(svgUseInstances(doc)).toBe(0)
      times.push(performance.now() - start)
    }
    expect(Math.min(...times)).toBeLessThan(50)
  })

  it('takes alt text from the root title, plain, trimmed and capped', () => {
    expect(svgPicture(`<svg ${NS}><title>  Sales\n by month </title><rect/></svg>`)?.title).toBe('Sales by month')
    expect(svgPicture(`<svg ${NS}><title>${'x'.repeat(500)}</title></svg>`)?.title).toHaveLength(120)
    expect(svgPicture(`<svg ${NS}><g><title>inner</title></g></svg>`)?.title).toBe('')
    expect(svgPicture(`<svg ${NS}><title><b>hi</b> there</title></svg>`)?.title).toBe('hi there')
  })
  it('counts a <use> with both href and xlink:href once, by href', () => {
    const XL = 'xmlns:xlink="http://www.w3.org/1999/xlink"'
    const both = `<svg ${NS} ${XL}><defs><g id="a"><rect/><rect/><rect/></g></defs><use href="#a" xlink:href="#a"/></svg>`
    const doc = new DOMParser().parseFromString(both, 'image/svg+xml')
    expect(svgUseInstances(doc)).toBe(4)
  })

  it('draws an SVG that names a parsererror element of its own, and refuses malformed XML', () => {
    expect(svgPictureUrl(`<svg ${NS} width="10" height="10"><parsererror/><rect width="10" height="10"/></svg>`)).not.toBeNull()
    expect(svgPictureUrl(`<svg ${NS} width="10" height="10"><rect width="10"></svg>`)).toBeNull()
  })
})
