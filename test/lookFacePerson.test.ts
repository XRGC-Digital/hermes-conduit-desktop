import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { LookFace } from '../src/renderer/src/components/BotsHome'

describe('LookFace', () => {
  it('is a person (round) only when told so; an agent\'s look is a squircle like a bot', () => {
    const person = renderToStaticMarkup(createElement(LookFace, { name: 'Ana', size: 30, person: true }))
    const agent = renderToStaticMarkup(createElement(LookFace, { name: 'Ana', size: 30 }))
    expect(person).toContain('bot-avatar look-face person')
    expect(agent).toContain('bot-avatar look-face')
    expect(agent).not.toContain('person')
  })
})
