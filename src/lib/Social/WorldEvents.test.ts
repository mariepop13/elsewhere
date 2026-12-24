import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import Fixture from './WorldEventsFixture.svelte'
vi.mock('src/ts/stores.svelte', () => ({ DBState: {} }))

let view: ReturnType<typeof mount>
afterEach(async () => {
    if (view) await unmount(view)
    document.body.innerHTML = ''
})

function button(label: string) {
    return [...document.querySelectorAll('button')].find((button) => button.textContent?.trim() === label)!
}
function click(label: string) {
    button(label).click()
    flushSync()
}
function draft() {
    view = mount(Fixture, { target: document.body })
    flushSync()
    click('New event')
    const fields = Array.from(document.querySelectorAll('textarea'))
    for (const [i, value] of ['A new neighbor arrives', 'Offer some tea'].entries()) {
        fields[i].value = value
        fields[i].dispatchEvent(new Event('input', { bubbles: true }))
    }
    flushSync()
    click('Review decision')
}

describe('World events drafts and journal', () => {
    it('shows a preview, then appends once only on confirmation', () => {
        draft()
        expect(document.querySelector('output')?.textContent).toBe('0')
        expect(document.querySelector('dialog')?.textContent).toContain('Only the journal changes')
        click('Confirm decision')
        expect(document.querySelector('output')?.textContent).toBe('1')
        expect(document.querySelector('details')?.textContent).toContain('Offer some tea')
        expect(document.querySelector('li small')?.textContent).toBe('Open')
        ;(view as { switchPersona: () => void }).switchPersona()
        flushSync()
        expect(document.querySelector('details')?.textContent).not.toContain('Offer some tea')
        expect(document.querySelector('summary')?.textContent).toContain('Lou')
        expect(document.querySelector('dialog')?.open).toBe(false)
    })

    it('keeps edits in the preview and discards them when closed', () => {
        draft()
        click('Back to editing')
        expect(document.querySelectorAll('textarea')[1].value).toBe('Offer some tea')
        document.querySelector<HTMLInputElement>('input[value="defer"]')!.click()
        flushSync()
        click('Review decision')
        expect(document.querySelector('dialog')?.textContent).toContain('deferred')
        click('×')
        expect(document.querySelector('output')?.textContent).toBe('0')
        click('New event')
        expect(document.querySelectorAll('textarea')[1].value).toBe('')
    })

    it('cancels without saving and invalidates a draft when the persona changes', () => {
        draft()
        ;(view as { switchPersona: () => void }).switchPersona()
        flushSync()
        expect(document.querySelector('dialog')?.open).toBe(false)
        expect(document.querySelector('output')?.textContent).toBe('0')
        expect(document.querySelector('details')?.textContent).toContain('Lou')
        click('New event')
        expect(document.querySelector('textarea')?.value).toBe('')
        document.querySelector('dialog')!.dispatchEvent(new Event('cancel', { cancelable: true }))
        flushSync()
        expect(document.querySelector('output')?.textContent).toBe('0')
    })
})
