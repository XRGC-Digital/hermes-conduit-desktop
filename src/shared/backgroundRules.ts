/**
 * The rules for the picture behind the window (Settings > Appearance >
 * Background, desktop#1053): which files are taken, how big the stored copy
 * is, where it's served from, and how its brightest and darkest areas are
 * found for the readability check. Kept free of Electron so they're tested on
 * their own and the renderer asks them too; main's wallpaper.ts applies them.
 */
import { FILE_SCHEME } from './viewFileRules'

/** The largest file taken, as the issue asks. */
export const WALLPAPER_MAX_BYTES = 20 * 1024 * 1024
/** The stored copy's longest side; a larger picture is scaled down so the copy stays a sensible size. */
export const WALLPAPER_LONG_SIDE = 2560
/** A decoded picture past this many pixels is refused rather than held in memory to be scaled. */
export const WALLPAPER_MAX_PIXELS = 100_000_000
/** The one fixed address of the stored copy: `conduit-file://background/wallpaper.png`. */
export const BACKGROUND_HOST = 'background'
export const WALLPAPER_FILE = 'wallpaper.png'
export const WALLPAPER_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp'] as const

export type WallpaperType = 'png' | 'jpeg' | 'webp'
export type WallpaperRefusal = 'type' | 'size' | 'decode'

/** The picture's kind from its first bytes, not its name; null when it's none of the three. */
export function wallpaperType(head: Uint8Array): WallpaperType | null {
  const at = (i: number) => head[i] ?? -1
  if (at(0) === 0x89 && at(1) === 0x50 && at(2) === 0x4e && at(3) === 0x47 && at(4) === 0x0d && at(5) === 0x0a && at(6) === 0x1a && at(7) === 0x0a) return 'png'
  if (at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return 'jpeg'
  const word = (from: number) => String.fromCharCode(at(from), at(from + 1), at(from + 2), at(from + 3))
  if (word(0) === 'RIFF' && word(8) === 'WEBP') return 'webp'
  return null
}

/** Why a picked file is turned away before it's decoded: its name's extension, its size, or what its first bytes say it is. */
export function wallpaperRefusal(name: string, size: number, head: Uint8Array): WallpaperRefusal | null {
  const extension = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : ''
  if (!(WALLPAPER_EXTENSIONS as readonly string[]).includes(extension)) return 'type'
  if (size > WALLPAPER_MAX_BYTES) return 'size'
  return wallpaperType(head) ? null : 'type'
}

/** `width` by `height` scaled down so the longer side is at most `longSide`; never scaled up. */
export function fitWithin(width: number, height: number, longSide = WALLPAPER_LONG_SIDE): { width: number; height: number } {
  const longest = Math.max(width, height)
  if (longest <= longSide) return { width, height }
  const scale = longSide / longest
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/** What the stored copy is called in the page: the version changes with each pick, so a new picture isn't served from the old one's cache. */
export const wallpaperUrl = (version: number) => `${FILE_SCHEME}://${BACKGROUND_HOST}/${WALLPAPER_FILE}?v=${Math.max(0, Math.floor(version))}`

/** Whether a conduit-file request is for the stored copy. */
export const isWallpaperRequest = (url: URL) => url.hostname === BACKGROUND_HOST && url.pathname === `/${WALLPAPER_FILE}`

const AREAS = 12

/**
 * The brightest and the darkest area of a picture, as "#RRGGBB": the picture
 * is cut into a 12 by 12 grid and each cell averaged, so one speck doesn't
 * stand for an area. `bitmap` is Electron's BGRA bytes. The readability check
 * reads the brightest area under light text and the darkest under dark text.
 */
export function pictureAreas(bitmap: Uint8Array, width: number, height: number): { bright: string; dark: string } {
  const sums = Array.from({ length: AREAS * AREAS }, () => [0, 0, 0, 0])
  for (let y = 0; y < height; y++) {
    const row = Math.min(AREAS - 1, Math.floor((y * AREAS) / height))
    for (let x = 0; x < width; x++) {
      const cell = sums[row * AREAS + Math.min(AREAS - 1, Math.floor((x * AREAS) / width))]!
      const i = (y * width + x) * 4
      cell[0]! += bitmap[i + 2] ?? 0
      cell[1]! += bitmap[i + 1] ?? 0
      cell[2]! += bitmap[i] ?? 0
      cell[3]!++
    }
  }
  const linear = (v: number) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  const averages = sums
    .filter(cell => cell[3]! > 0)
    .map(cell => {
      const [r, g, b] = [cell[0]! / cell[3]!, cell[1]! / cell[3]!, cell[2]! / cell[3]!]
      return { rgb: [r, g, b] as const, light: 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b) }
    })
  if (averages.length === 0) return { bright: '#808080', dark: '#808080' }
  const hex = ([r, g, b]: readonly [number, number, number]) =>
    `#${[r, g, b].map(v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`
  const brightest = averages.reduce((a, b) => (b.light > a.light ? b : a))
  const darkest = averages.reduce((a, b) => (b.light < a.light ? b : a))
  return { bright: hex(brightest.rgb), dark: hex(darkest.rgb) }
}

/** What picking a picture answers: the stored copy's facts, or why there isn't one. */
export type BackgroundPick =
  | { ok: true; name: string; width: number; height: number; bright: string; dark: string; version: number }
  | { ok: false; reason: 'cancelled' | WallpaperRefusal | 'write' }
