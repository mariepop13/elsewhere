import { expect, it, vi } from 'vitest'
import { pullToRefresh } from 'src/ts/social/pullToRefresh'

function setup() {
    const root = document.createElement('div')
    root.innerHTML = '<div class="world-page-scroll"><p></p><textarea></textarea></div>'
    const panel = root.firstElementChild as HTMLElement
    const refresh = vi.fn()
    const show = vi.fn()
    const gesture = pullToRefresh(root, { refresh, show })
    function send(type: string, y = 0, x = 0, target: Element = panel, count = 1) {
        const event = new Event('touch' + type, { bubbles: true, cancelable: true })
        Object.defineProperty(event, 'touches', { value: Array(count).fill({ clientX: x, clientY: y }) })
        target.dispatchEvent(event)
        return event.defaultPrevented
    }
    return { panel, refresh, show, send, gesture }
}

it('refreshes once on release and removes listeners on destroy', () => {
    const { send, show, refresh, gesture } = setup()
    send('start')
    expect(send('move', 90)).toBe(true)
    expect(show).toHaveBeenCalledWith('Release to refresh')
    expect(refresh).not.toHaveBeenCalled()
    send('end')
    send('end')
    gesture.destroy()
    send('start')
    send('move', 100)
    send('end')
    expect(refresh).toHaveBeenCalledOnce()
})

it('leaves typing, scrolling, horizontal movement and multitouch alone', () => {
    const { send, panel, refresh } = setup()
    panel.scrollTop = 20
    send('start')
    panel.scrollTop = 0
    expect(send('move', 100)).toBe(false)
    send('end')
    send('start', 0, 0, panel.querySelector('textarea')!)
    expect(send('move', 100)).toBe(false)
    send('end')
    for (const [y, x, count] of [[-30, 0, 1], [80, 110, 1], [100, 0, 2]]) {
        send('start')
        expect(send('move', y, x, panel, count)).toBe(false)
        send('end')
    }
    expect(refresh).not.toHaveBeenCalled()
})

it('cancels on interruption, short pull or reversal', () => {
    const { send, refresh } = setup()
    send('start')
    send('move', 90)
    send('cancel')
    send('end')
    for (const y of [30, 120]) {
        send('start')
        send('move', y)
        send('move', 24)
        send('end')
    }
    expect(refresh).not.toHaveBeenCalled()
})
