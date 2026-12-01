import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const css = readFileSync(new URL('../src/renderer/src/styles/app.css', import.meta.url), 'utf8')
const rule = (selector: string) =>
  css.match(new RegExp(`(?:^|\\n)${selector.replace(/[.()]/g, '\\$&')}\\s*\\{([^}]*)\\}`))?.[1] ?? ''

const px = (value: string) => Number(value.replace('px', ''))

it("keeps Quick Ask's field shadow inside the window's transparent margin (desktop 998)", () => {
  // The margin around the field: the pane's padding plus the composer-wrap's.
  const pane = px(rule('.quick').match(/padding:\s*(\d+px)/)![1])
  const wrap = rule('.composer-wrap').match(/padding:\s*(\d+)px var\(--composer-inline-padding\) (\d+)px/)!
  // The glass look trims the bottom padding further down the sheet.
  const glassBottom = css.match(/\n\.composer-wrap\s*\{\s*padding-bottom:\s*(\d+)px/)
  const inline = px(css.match(/--composer-inline-padding:\s*(\d+px)/)![1])
  const above = pane + Number(wrap[1])
  const below = pane + Math.min(Number(wrap[2]), Number(glassBottom?.[1] ?? wrap[2]))
  const sides = pane + inline

  const shadow = rule('.quick:not(.started) .composer').match(/box-shadow:\s*0 (\d+)px (\d+)px/)
  expect(shadow).not.toBeNull()
  const [y, blur] = [Number(shadow![1]), Number(shadow![2])]
  expect(blur + y).toBeLessThanOrEqual(below)
  expect(blur - y).toBeLessThanOrEqual(above)
  expect(blur).toBeLessThanOrEqual(sides)
})
