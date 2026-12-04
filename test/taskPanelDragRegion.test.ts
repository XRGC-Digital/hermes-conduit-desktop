import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Comments stripped, so a commented-out rule doesn't count.
const css = readFileSync(new URL('../src/renderer/src/styles/app.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const bodies = (selector: string) => [...css.matchAll(new RegExp(`(?:^|\\n)${selector.replace(/[.[\]():>~]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'g'))].map(m => m[1])

describe('a chat task panel under the open window’s title bar band', () => {
  it('has the premise: the band is a drag region and the chat rises into it', () => {
    expect(bodies('.titlebar').join('\n')).toMatch(/-webkit-app-region:\s*drag/)
    expect(css).toMatch(/> \.chats-section > \.chat \{\s*margin-top:\s*calc\(var\(--shell-gap\) - 44px\)/)
  })

  it('declares no-drag on the panel, so its header buttons (Open in Tasks, more, Close) take clicks', () => {
    // The panel is absolute at the chat's top, which sits inside the 44 px drag band; the OS eats clicks there unless the panel is no-drag.
    expect(bodies('.task-panel').join('\n')).toMatch(/-webkit-app-region:\s*no-drag/)
  })
})
