/** The most SVG source a reply may draw; a larger block stays code (issue 1169). */
export const SVG_MAX_BYTES = 200 * 1024

// What a drawn picture must never hold. A block with any of it stays a code block:
// refused whole, not cleaned up, as stripping a tag at a time misses a way in.
const HOSTILE: RegExp[] = [
  /<\s*(script|foreignobject|iframe|object|embed|audio|video|canvas|link|meta|base|handler|listener)\b/i,
  /<\s*!\s*(doctype|entity)/i,
  /<\s*\?\s*xml-stylesheet/i,
  /\son[a-z]+\s*=/i,
  /(javascript|vbscript)\s*:|data\s*:\s*text\/html/i,
  /@import/i,
  /attributeName\s*=\s*["']?\s*(xlink:)?href/i,
  /href\s*=\s*[^"'\s]/i
]

/** Whether an SVG's source is safe to draw: one `<svg>`, small, and nothing that runs or loads from elsewhere. */
export function svgIsSafe(source: string): boolean {
  if (!source || source.length > SVG_MAX_BYTES || !/^\s*(<\?xml[^>]*\?>\s*)?<svg[\s>]/i.test(source) || !/<\/svg\s*>\s*$/i.test(source)) return false
  if (HOSTILE.some(rule => rule.test(source))) return false
  // A link inside the picture may point only within it.
  for (const m of source.matchAll(/href\s*=\s*(["'])(.*?)\1/gis)) if (!m[2].trim().startsWith('#')) return false
  // A style's url() may point only within the picture too.
  for (const m of source.matchAll(/url\s*\(\s*(["']?)\s*([^)]*)/gi)) if (!m[2].startsWith('#')) return false
  return true
}

/**
 * The address of an SVG reply block, for an <img>: a picture there runs no script and loads
 * nothing from outside, whatever the markup holds (svgIsSafe refuses the markup that tries).
 * Null where the block stays code.
 */
export function svgPictureUrl(source: string): string | null {
  const svg = source.trim()
  if (!svgIsSafe(svg)) return null
  const sized = /<svg[^>]*\sxmlns\s*=/i.test(svg) ? svg : svg.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"')
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sized)}`
}
