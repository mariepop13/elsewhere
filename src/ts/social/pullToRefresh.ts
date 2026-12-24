type PullOptions = {
    show: (text: string) => void
    refresh: () => void
}

export function pullToRefresh(root: HTMLElement, options: PullOptions) {
    let origin: { x: number; y: number; panel: HTMLElement } | undefined
    let armed = false
    let dragging = false

    function cancel() {
        if (dragging) options.show('')
        origin = undefined
        dragging = armed = false
    }

    function start(event: TouchEvent) {
        cancel()
        const target = event.target
        if (event.touches.length !== 1 || !(target instanceof Element) ||
            target.closest('input,textarea,select,[contenteditable],dialog,details[open],[role="dialog"]') ||
            document.querySelector('dialog[open]') || window.getSelection()?.isCollapsed === false) return
        const panel = target.closest<HTMLElement>('.world-page-scroll')
        if (!panel || panel.parentElement !== root || panel.scrollTop > 0) return
        for (let el = target; el && el !== panel; el = el.parentElement) {
            if (el.scrollHeight > el.clientHeight && /auto|scroll/.test(getComputedStyle(el).overflowY)) return
        }
        const touch = event.touches[0]
        origin = { x: touch.clientX, y: touch.clientY, panel }
    }

    function move(event: TouchEvent) {
        if (!origin) return
        if (event.touches.length !== 1 || origin.panel.scrollTop > 0) return cancel()
        const dx = Math.abs(event.touches[0].clientX - origin.x)
        const dy = event.touches[0].clientY - origin.y
        if (!dragging && Math.max(dx, Math.abs(dy)) < 6) return
        if (dy <= 0 || dx >= dy) return cancel()
        if (event.cancelable) event.preventDefault()
        dragging = true
        armed = dy >= 76
        options.show(armed ? 'Release to refresh' : 'Pull to refresh')
    }

    function end() {
        const ready = armed && origin?.panel.scrollTop === 0
        cancel()
        if (ready) options.refresh()
    }

    root.addEventListener('touchstart', start, { passive: true })
    root.addEventListener('touchmove', move, { passive: false })
    root.addEventListener('touchend', end)
    root.addEventListener('touchcancel', cancel)
    return {
        destroy() {
            root.removeEventListener('touchstart', start)
            root.removeEventListener('touchmove', move)
            root.removeEventListener('touchend', end)
            root.removeEventListener('touchcancel', cancel)
        },
    }
}
