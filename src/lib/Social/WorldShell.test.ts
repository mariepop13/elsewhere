import { afterEach, expect, it, vi } from 'vitest'
import { createRawSnippet, flushSync, mount, unmount } from 'svelte'
import Shell from './WorldShell.svelte'
vi.mock('src/ts/characters', () => ({ getCharImage: vi.fn(async () => '') }))
let component: ReturnType<typeof mount> | undefined
afterEach(async () => { if (component) await unmount(component); component = undefined; document.body.innerHTML = ''; vi.restoreAllMocks() })
it('shows the six main destinations and keeps world setup distinct from own profile', () => {
    const onSetup = vi.fn(), onProfile = vi.fn(), onNavigate = vi.fn()
    component = mount(Shell, { target: document.body, props: { page: 'Feed', worldName: 'Fixture world', you: { id: 'player', name: 'Fixture player' }, appearance: 'Dark', onSetup, onProfile, onNavigate, onTheme: vi.fn(), children: createRawSnippet(() => ({ render: () => '<p>Fixture feed</p>' })) } }); flushSync()
    const expectedDestinations = ['World', 'Messages', 'Events', 'Journal', 'Profile', 'Settings']
    const worldNavigation = document.querySelectorAll('nav[aria-label$="world navigation" i]')
    expect(worldNavigation).toHaveLength(2)
    for (const navigation of worldNavigation) {
        const buttons = [...navigation.querySelectorAll('button')]
        expect(buttons.map(button => button.textContent?.trim())).toEqual(expectedDestinations)
        expect(navigation.querySelector('[aria-current="page"]')).toBe(buttons[0])
    }
    const setup = document.querySelector<HTMLButtonElement>('.world-shell-mobile-setup')!
    expect(setup.textContent).toBe('World'); expect(setup.getAttribute('aria-label')).toBe('Edit world setup'); setup.click()
    document.querySelector<HTMLButtonElement>('.world-shell-mobile-action[aria-label="View profile for Fixture player"]')!.click()
    expect(onSetup).toHaveBeenCalledOnce(); expect(onProfile).toHaveBeenCalledOnce(); expect(onNavigate).not.toHaveBeenCalled()
})

it('keeps the accessible navigation usable while the side menu is collapsed', () => {
    const onNavigate = vi.fn()
    component = mount(Shell, {
        target: document.body,
        props: {
            page: 'Messages',
            worldName: 'Fixture world',
            you: { id: 'player', name: 'Fixture player' },
            appearance: 'Dark',
            unreadConversations: 2,
            onSetup: vi.fn(),
            onProfile: vi.fn(),
            onNavigate,
            onTheme: vi.fn(),
            children: createRawSnippet(() => ({ render: () => '<p>Fixture messages</p>' })),
        },
    })
    flushSync()

    const top = document.querySelector('.world-shell-sidebar-top')!
    const [picker, toggle] = [...top.querySelectorAll<HTMLButtonElement>('button')]
    expect(picker.getAttribute('aria-label')).toContain('Edit world setup')
    expect(picker.getAttribute('aria-label')).toContain(picker.textContent!.trim())
    expect(document.querySelector('.world-shell-setup')).toBeNull()
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    toggle.click()
    flushSync()

    expect(toggle.getAttribute('aria-label')).toBe('Expand side menu')
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    const nav = document.getElementById(toggle.getAttribute('aria-controls')!)!
    nav.querySelector<HTMLButtonElement>('[aria-label="Events"]')!.click()
    nav.querySelector<HTMLButtonElement>('[aria-label="Journal"]')!.click()
    nav.querySelector<HTMLButtonElement>('[aria-label="Profile"]')!.click()
    nav.querySelector<HTMLButtonElement>('[aria-label="Messages, 2 unread conversations"]')!.click()
    expect(onNavigate.mock.calls).toEqual([['Events'], ['Journal'], ['Profile'], ['Messages']])
    expect(toggle.getAttribute('aria-expanded')).toBe('false')

    toggle.click()
    flushSync()
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
})

it('labels the Library breadcrumb and opens the world clock from the header', () => {
    const onTime = vi.fn()
    component = mount(Shell, {
        target: document.body,
        props: {
            page: 'Library',
            worldName: 'Fixture world',
            you: { id: 'player', name: 'Fixture player' },
            appearance: 'Dark',
            timeLabel: 'Day 3 · 09:15',
            onTime,
            onSetup: vi.fn(),
            onProfile: vi.fn(),
            onNavigate: vi.fn(),
            onTheme: vi.fn(),
            children: createRawSnippet(() => ({ render: () => '<p>Fixture library</p>' })),
        },
    })
    flushSync()

    expect(document.querySelector('.world-shell-breadcrumbs [aria-current]')?.textContent).toBe('Library')
    const clock = document.querySelector<HTMLButtonElement>('.world-shell-header [aria-label="World clock, Day 3 · 09:15"]')!
    expect(clock.textContent?.trim()).toBe('Day 3 · 09:15')
    clock.click()
    expect(onTime).toHaveBeenCalledOnce()
})

it('keeps private navigation and hides world controls when social mode is off', () => {
    component = mount(Shell, {
        target: document.body,
        props: {
            socialEnabled: false, page: 'Settings', worldName: 'Fixture world',
            you: { id: 'player', name: 'Fixture player' }, appearance: 'Dark',
            onSetup: vi.fn(), onProfile: vi.fn(), onNavigate: vi.fn(), onTheme: vi.fn(),
            timeLabel: 'Day 1 · 08:00', onTime: vi.fn(),
            children: createRawSnippet(() => ({ render: () => '<p>Settings</p>' })),
        },
    })
    flushSync()
    const menus = document.querySelectorAll('nav[aria-label$="world navigation" i]')
    expect(menus).toHaveLength(2)
    for (const menu of menus) {
        expect([...menu.querySelectorAll('button')].map(button => button.textContent?.trim()))
            .toEqual(['Messages', 'Profile', 'Settings'])
    }
    expect(document.querySelector('.world-shell-clock, [aria-label="Edit world setup"]')).toBeNull()
    expect(document.body.textContent).not.toContain('Fixture world')
})
