// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { act } from 'react'
import { settle } from './hookHarness'
import { installConduitMock, panel } from './modelPanelHarness'

beforeEach(installConduitMock)

describe("the model panel's approval mode (desktop#1185)", () => {
  it('offers Manual, Smart and Off when the chat says a mode, and writes the one picked', async () => {
    const { host, picked, unmount } = await panel({ approvalMode: 'smart', yolo: false })
    const group = host.querySelector('[role="radiogroup"][aria-label="Approval mode"]')!
    const buttons = [...group.querySelectorAll<HTMLButtonElement>('button')]
    expect(buttons.map(b => b.textContent)).toEqual(['Manual', 'Smart', 'Off'])
    expect(buttons[1]!.getAttribute('aria-checked')).toBe('true')
    expect(host.querySelector('input[role="switch"]')?.closest('label')?.textContent).not.toContain('YOLO mode')
    await act(async () => buttons[1]!.click())
    expect(picked).toEqual([])
    await act(async () => buttons[0]!.click())
    await settle()
    expect(picked).toEqual(['manual'])
    expect(host.textContent).not.toContain('YOLO is on for this chat')
    unmount()
  })

  it("says when the chat's own YOLO is on, with Turn off", async () => {
    const { host, yolo, unmount } = await panel({ approvalMode: 'manual', yolo: true })
    expect(host.textContent).toContain('YOLO is on for this chat, so it runs without asking.')
    const off = [...host.querySelectorAll<HTMLButtonElement>('button')].find(b => b.textContent === 'Turn off')!
    await act(async () => off.click())
    await settle()
    expect(yolo).toEqual([false])
    unmount()
  })

  it('keeps the YOLO switch when the chat says no mode', async () => {
    const { host, unmount } = await panel({ yolo: false })
    expect(host.querySelector('[aria-label="Approval mode"]')).toBeNull()
    expect(host.textContent).toContain('YOLO mode')
    unmount()
  })
})
