/** The most SVG source a reply may draw, in bytes; a larger block stays code (issue 1169). */
export const SVG_MAX_BYTES = 200 * 1024

const SVG_NS = 'http://www.w3.org/2000/svg'
const WS = /\s/

function skipSpace(s: string, i: number): number {
  while (i < s.length && WS.test(s[i])) i++
  return i
}

/** The index just past the `>` that ends the markup starting at `from`, skipping quoted values and a DOCTYPE's `[...]`; -1 where it never ends. One pass, no backtracking. */
function markupEnd(s: string, from: number): number {
  let quote = ''
  let depth = 0
  for (let i = from; i < s.length; i++) {
    const c = s[i]
    if (quote) {
      if (c === quote) quote = ''
    } else if (c === '"' || c === "'") quote = c
    else if (c === '[') depth++
    else if (c === ']') depth = Math.max(0, depth - 1)
    else if (c === '>' && depth === 0) return i + 1
  }
  return -1
}

/** Where the root `<svg` tag starts and ends, after an optional XML declaration, processing instructions, comments and a DOCTYPE; null where the source does not open with an svg element. */
function rootTag(s: string): { start: number; end: number } | null {
  let i = skipSpace(s, 0)
  for (;;) {
    if (s.startsWith('<!--', i)) {
      const end = s.indexOf('-->', i + 4)
      if (end < 0) return null
      i = skipSpace(s, end + 3)
    } else if (s.startsWith('<?', i)) {
      const end = s.indexOf('?>', i + 2)
      if (end < 0) return null
      i = skipSpace(s, end + 2)
    } else if (s.startsWith('<!', i)) {
      const end = markupEnd(s, i + 2)
      if (end < 0) return null
      i = skipSpace(s, end)
    } else break
  }
  if (s.slice(i, i + 4).toLowerCase() !== '<svg' || !/[\s/>]/.test(s[i + 4] ?? '')) return null
  const end = markupEnd(s, i + 4)
  return end < 0 ? null : { start: i, end }
}

/** Whether the source ends with `</svg>`, ignoring trailing space and comments. */
function endsWithSvg(s: string): boolean {
  let end = s.length
  for (;;) {
    while (end > 0 && WS.test(s[end - 1])) end--
    if (s.startsWith('-->', end - 3)) {
      const open = s.lastIndexOf('<!--', end - 3)
      if (open < 0) return false
      end = open
    } else break
  }
  const open = s.lastIndexOf('</', end)
  return open >= 0 && /^<\/svg\s*>$/i.test(s.slice(open, end))
}

/** Whether the root start tag already declares a namespace: its attributes are read one by one, so a quoted value cannot pass for one. */
function declaresNamespace(tag: string): boolean {
  let i = 4
  while (i < tag.length) {
    i = skipSpace(tag, i)
    let j = i
    while (j < tag.length && !WS.test(tag[j]) && tag[j] !== '=' && tag[j] !== '>' && tag[j] !== '/') j++
    if (tag.slice(i, j).toLowerCase() === 'xmlns') return true
    j = skipSpace(tag, j)
    if (tag[j] === '=') {
      j = skipSpace(tag, j + 1)
      const q = tag[j]
      if (q === '"' || q === "'") {
        const close = tag.indexOf(q, j + 1)
        j = close < 0 ? tag.length : close + 1
      } else while (j < tag.length && !WS.test(tag[j]) && tag[j] !== '>') j++
    }
    i = j > i ? j : i + 1
  }
  return false
}

/**
 * Whether an SVG's source has the shape of a picture: small (in bytes, checked first), and one
 * complete root `<svg>...</svg>` after an optional XML declaration, comments and a DOCTYPE.
 *
 * This is not a content filter, on purpose. What keeps a hostile SVG harmless is that it is only
 * ever drawn in an <img> (see svgPictureUrl); a pattern list over the text was bypassable and
 * refused ordinary diagrams.
 */
export function svgIsSafe(source: string): boolean {
  if (!source || source.length > SVG_MAX_BYTES || new TextEncoder().encode(source).length > SVG_MAX_BYTES) return false
  return rootTag(source) !== null && endsWithSvg(source)
}

/**
 * The address of an SVG reply block, for an <img>. The <img> is the security boundary: an SVG
 * drawn as an image runs no script, loads nothing but data: addresses, and cannot navigate; in
 * the app the renderer is sandboxed, navigation is confined, and Copy Image copies a bitmap. The
 * markup never enters the page. Null where the block stays code: not an SVG, too big, or not
 * encodable (a lone surrogate makes encodeURIComponent throw).
 */
export function svgPictureUrl(source: string): string | null {
  const svg = source.trim()
  if (!svgIsSafe(svg)) return null
  const root = rootTag(svg)
  if (!root) return null
  const named = declaresNamespace(svg.slice(root.start, root.end)) ? svg : `${svg.slice(0, root.start + 4)} xmlns="${SVG_NS}"${svg.slice(root.start + 4)}`
  try {
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(named)}`
  } catch {
    return null
  }
}
