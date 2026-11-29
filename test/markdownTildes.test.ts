import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeAll, describe, expect, it } from 'vitest'

// The component through a path tsc doesn't follow, as botsHomeRender's: the tests' tsconfig has no JSX.
let Markdown: (props: { text: string }) => unknown
beforeAll(async () => {
  const path = '../src/renderer/src/components/Markdown'
  Markdown = ((await import(/* @vite-ignore */ path)) as { Markdown: typeof Markdown }).Markdown
})

const draw = (text: string) => renderToStaticMarkup(createElement(Markdown as never, { text }))

// Issue 825: in Korean and Japanese a lone ~ is a range or "about", so it never strikes text.
describe('tildes in a reply', () => {
  it('keeps two ranges in one paragraph as written', () => {
    const html = draw('Takes 10~20 minutes, about 3~5 items.')
    expect(html).toContain('Takes 10~20 minutes, about 3~5 items.')
    expect(html).not.toContain('<del>')
  })

  it('keeps CJK ranges and an approximate price', () => {
    const html = draw('10~20분 걸려요. 3~5個, ~¥500')
    expect(html).toContain('10~20분 걸려요. 3~5個, ~¥500')
    expect(html).not.toContain('<del>')
  })

  it('still strikes text between two tildes on each side', () => {
    expect(draw('was ~~wrong~~ right')).toContain('<del>wrong</del>')
  })
})
