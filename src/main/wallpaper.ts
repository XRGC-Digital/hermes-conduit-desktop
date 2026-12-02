/**
 * The picture behind the window (Settings > Appearance > Background,
 * desktop#1053). It's picked through the system's file dialog, never a path
 * the page names: the file is checked (kind, size), decoded with nativeImage,
 * and its decoded pixels are written as a PNG into Conduit's own data folder.
 * The page only ever loads that one copy, from conduit-file://background/
 * (viewFiles.ts), so no other path is served and a file that isn't really a
 * picture fails at the decode. The rules are in src/shared/backgroundRules.ts.
 */
import { app, dialog, nativeImage, type BrowserWindow } from 'electron'
import { mkdir, open, rm, stat, readFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { writeFileAtomic } from './atomicWrite'
import { t } from '../shared/i18n'
import {
  WALLPAPER_EXTENSIONS,
  WALLPAPER_FILE,
  WALLPAPER_MAX_PIXELS,
  fitWithin,
  pictureAreas,
  wallpaperRefusal,
  type BackgroundPick
} from '../shared/backgroundRules'

export const wallpaperPath = () => join(app.getPath('userData'), 'background', WALLPAPER_FILE)

/** The first bytes of a file, enough to tell which kind of picture it is. */
async function firstBytes(path: string): Promise<Uint8Array> {
  const file = await open(path, 'r')
  try {
    const head = Buffer.alloc(16)
    const { bytesRead } = await file.read(head, 0, head.length, 0)
    return head.subarray(0, bytesRead)
  } finally {
    await file.close()
  }
}

/** Asks for a picture and keeps a decoded copy of it as the background's; says why when it can't. */
export async function chooseWallpaper(owner: BrowserWindow | null): Promise<BackgroundPick> {
  const options: Electron.OpenDialogOptions = {
    properties: ['openFile'],
    filters: [{ name: t('Picture'), extensions: [...WALLPAPER_EXTENSIONS] }]
  }
  const picked = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options)
  const path = picked.canceled ? undefined : picked.filePaths[0]
  if (!path) return { ok: false, reason: 'cancelled' }
  try {
    const size = (await stat(path)).size
    const refusal = wallpaperRefusal(basename(path), size, await firstBytes(path))
    if (refusal) return { ok: false, reason: refusal }
    const decoded = nativeImage.createFromBuffer(await readFile(path))
    const whole = decoded.getSize()
    if (decoded.isEmpty() || whole.width * whole.height > WALLPAPER_MAX_PIXELS) return { ok: false, reason: 'decode' }
    const fit = fitWithin(whole.width, whole.height)
    const image = fit.width === whole.width && fit.height === whole.height ? decoded : decoded.resize({ ...fit, quality: 'best' })
    const { width, height } = image.getSize()
    const areas = pictureAreas(image.toBitmap(), width, height)
    const png = image.toPNG()
    await mkdir(dirname(wallpaperPath()), { recursive: true })
    writeFileAtomic(wallpaperPath(), png)
    return { ok: true, name: basename(path), width: whole.width, height: whole.height, ...areas, version: Date.now() }
  } catch (error) {
    console.warn('Conduit: the background picture was not kept', error)
    return { ok: false, reason: 'write' }
  }
}

export async function removeWallpaper(): Promise<void> {
  await rm(wallpaperPath(), { force: true })
}
