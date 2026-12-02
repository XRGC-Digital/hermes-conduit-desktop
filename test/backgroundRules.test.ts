import { describe, expect, it } from 'vitest'
import {
  WALLPAPER_LONG_SIDE,
  WALLPAPER_MAX_BYTES,
  fitWithin,
  isWallpaperRequest,
  pictureAreas,
  wallpaperRefusal,
  wallpaperType,
  wallpaperUrl
} from '../src/shared/backgroundRules'

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13])
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16])
const WEBP = Uint8Array.from([...'RIFF'].map(c => c.charCodeAt(0)).concat([1, 2, 3, 4], [...'WEBP'].map(c => c.charCodeAt(0))))

describe('the picture behind the window: which files are taken', () => {
  it('knows a PNG, a JPEG and a WebP by their first bytes', () => {
    expect(wallpaperType(PNG)).toBe('png')
    expect(wallpaperType(JPEG)).toBe('jpeg')
    expect(wallpaperType(WEBP)).toBe('webp')
    expect(wallpaperType(Uint8Array.from([0x47, 0x49, 0x46, 0x38]))).toBeNull()
    expect(wallpaperType(new Uint8Array())).toBeNull()
  })

  it('takes the three kinds by name, at or under 20 MB', () => {
    expect(wallpaperRefusal('hills.PNG', 1000, PNG)).toBeNull()
    expect(wallpaperRefusal('hills.jpeg', WALLPAPER_MAX_BYTES, JPEG)).toBeNull()
    expect(wallpaperRefusal('hills.webp', 5, WEBP)).toBeNull()
  })

  it('turns away a file over 20 MB', () => {
    expect(wallpaperRefusal('hills.png', WALLPAPER_MAX_BYTES + 1, PNG)).toBe('size')
  })

  it('turns away another name, and a name that lies about what is inside', () => {
    expect(wallpaperRefusal('hills.gif', 10, PNG)).toBe('type')
    expect(wallpaperRefusal('hills', 10, PNG)).toBe('type')
    expect(wallpaperRefusal('notes.png', 10, new TextEncoder().encode('<svg onload=alert(1)>'))).toBe('type')
    expect(wallpaperRefusal('hills.jpg', 10, PNG)).toBeNull()
  })
})

describe('the stored copy', () => {
  it('scales a large picture down to the longest side, and never up', () => {
    expect(fitWithin(5120, 2880)).toEqual({ width: WALLPAPER_LONG_SIDE, height: 1440 })
    expect(fitWithin(2880, 5120)).toEqual({ width: 1440, height: WALLPAPER_LONG_SIDE })
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 })
    expect(fitWithin(100000, 1)).toEqual({ width: WALLPAPER_LONG_SIDE, height: 1 })
  })

  it('is served from one fixed address, new with each pick', () => {
    expect(wallpaperUrl(3)).toBe('conduit-file://background/wallpaper.png?v=3')
    expect(wallpaperUrl(-1)).toBe('conduit-file://background/wallpaper.png?v=0')
    expect(isWallpaperRequest(new URL(wallpaperUrl(3)))).toBe(true)
    expect(isWallpaperRequest(new URL('conduit-file://background/other.png'))).toBe(false)
    expect(isWallpaperRequest(new URL('conduit-file://0a1b2c/file.png'))).toBe(false)
  })
})

describe('the brightest and darkest area of a picture', () => {
  const bgra = (width: number, height: number, color: (x: number, y: number) => [number, number, number]) => {
    const out = new Uint8Array(width * height * 4)
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const [r, g, b] = color(x, y)
        out.set([b, g, r, 255], (y * width + x) * 4)
      }
    return out
  }

  it('finds the light and the dark half of a picture', () => {
    const areas = pictureAreas(bgra(48, 24, x => (x < 24 ? [250, 240, 230] : [10, 20, 30])), 48, 24)
    expect(areas).toEqual({ bright: '#faf0e6', dark: '#0a141e' })
  })

  it('does not let one bright speck stand for an area', () => {
    const areas = pictureAreas(bgra(240, 240, (x, y) => (x === 5 && y === 5 ? [255, 255, 255] : [40, 40, 40])), 240, 240)
    expect(areas.bright).not.toBe('#ffffff')
    expect(areas.bright.slice(1, 3)).toMatch(/^(28|29|2a|2b)$/)
  })

  it('answers a grey for a picture with no pixels', () => {
    expect(pictureAreas(new Uint8Array(), 0, 0)).toEqual({ bright: '#808080', dark: '#808080' })
  })
})
