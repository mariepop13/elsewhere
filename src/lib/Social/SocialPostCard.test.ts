import { afterEach, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount, type ComponentProps } from 'svelte'
import { fromStore, writable, type Writable } from 'svelte/store'
import { FeedGenerationGate } from '../../ts/social/feedGenerationGate.svelte'
import { createSocialFeed, createSocialPost, type SocialAuthor } from '../../ts/social/socialFeed'
import SocialPostCard from './SocialPostCard.svelte'

vi.mock('src/ts/characters', () => ({ getCharImage: vi.fn() }))
vi.mock('src/ts/social/socialTokenBudget', () => ({ preflightSocialContexts: vi.fn() }))

const player: SocialAuthor = { id: 'persona-mira', name: 'Mira' }
const anotherPlayer: SocialAuthor = { id: 'persona-noe', name: 'Noé' }
const character: SocialAuthor = { id: 'character:sam', characterId: 'sam', name: 'Sam' }

const components: ReturnType<typeof mount>[] = []
afterEach(async () => {
    await Promise.all(components.splice(0).map(component => unmount(component)))
    document.body.replaceChildren()
})

function render(author: SocialAuthor, advanced?: boolean, owner?: Writable<SocialAuthor | null>, gate = new FeedGenerationGate(), feed = createSocialFeed()) {
    const post = createSocialPost(author, 'Meet at the quay?')
    feed.enabled = true
    feed.cast = [
        { characterId: 'sam', name: 'Sam', publicProfile: 'A cook at the quay' },
        { characterId: 'alex', name: 'Alex', publicProfile: 'Musician' },
    ]
    feed.posts.push(post)
    const deletionAuthor = owner ? fromStore(owner) : undefined
    const commentText = fromStore(writable(''))
    const props: ComponentProps<typeof SocialPostCard> = {
        advanced, post, you: player, targets: [], reposted: false, repostCount: 0,
        draft: {
            get text() { return commentText.current },
            set text(text) { commentText.current = text },
        },
        busy: false, get canGenerate() { return !gate.busy }, eligible: 1,
        activity: { source: { feed, post, ready: true, language: 'en', identity: 'test', personaId: player.id }, generate: vi.fn(), gate },
        onprofile: vi.fn(), onrepost: vi.fn(), onquote: vi.fn(), oncomment: vi.fn(),
        onreact: vi.fn(), oncancel: vi.fn(), ondelete: vi.fn(),
        get deletionAuthor() { return deletionAuthor?.current },
    }
    components.push(mount(SocialPostCard, { target: document.body, props }))
    flushSync()
    return props
}

function button(text: string): HTMLButtonElement | undefined {
    return [...document.querySelectorAll('button')].find(element => element.textContent?.trim() === text)
}

function click(text: string) {
    button(text)!.click()
    flushSync()
}

it('shows Delete only for the trusted player and requires confirmation', () => {
    const { ondelete } = render(player)
    expect(document.querySelector('[aria-label="Post options"]')).not.toBeNull()
    click('Delete post')
    click('Keep post')
    expect(ondelete).not.toHaveBeenCalled()
    click('Delete post')
    click('Delete')
    expect(ondelete).toHaveBeenCalledOnce()
    expect(button('Delete')).toBeUndefined()
})

it.each([anotherPlayer, character])('hides the delete menu for $name', author => {
    render(author)
    expect(document.querySelector('[aria-label="Post options"]')).toBeNull()
    expect(button('Delete post')).toBeUndefined()
})

it('explains that ownership cannot be verified for a positional legacy author', () => {
    const legacy = { ...player, id: 'persona:0' }
    const { ondelete } = render(legacy, true, writable(legacy))
    const options = document.querySelector<HTMLElement>('[aria-label="Post options"]')
    options?.click()
    flushSync()
    expect(options?.closest('details')?.textContent).toContain('no verifiable persona ID')
    expect(button('Delete post')).toBeUndefined()
    expect(ondelete).not.toHaveBeenCalled()
})

it('dismisses confirmation after the persona stops owning the post', () => {
    const owner = writable<SocialAuthor | null>(player)
    const { ondelete } = render(player, false, owner)
    click('Delete post')
    owner.set(null)
    flushSync()
    expect(document.querySelector('[aria-label="Post options"]')).toBeNull()
    expect(button('Delete')).toBeUndefined()
    owner.set(player)
    flushSync()
    expect(ondelete).not.toHaveBeenCalled()
    expect(button('Delete')).toBeUndefined()
})

it('hides model invitation controls in the basic feed and still opens comments', () => {
    render(character, false)
    expect(button('Invite character reactions')).toBeUndefined()
    expect(document.body.textContent).not.toContain('How might others respond')
    expect(document.querySelector('[aria-label="Like"]')).not.toBeNull()
    expect(document.querySelector('[aria-label="Repost or quote"]')).not.toBeNull()
    document.querySelector<HTMLButtonElement>('[aria-label="Open comments"]')!.click()
    flushSync()
    expect(document.querySelector('[aria-label="Write a comment"]')).not.toBeNull()
})

it('defaults to the standalone advanced controls', () => {
    render(character)
    expect(button('Invite character reactions')).toBeDefined()
    expect(document.body.textContent).toContain('How might others respond')
})

it('holds the shared feed gate across cards until a preview is cancelled or published', async () => {
    const gate = new FeedGenerationGate()
    const feed = createSocialFeed()
    const first = render(character, true, undefined, gate, feed)
    const second = render(character, true, undefined, gate, feed)
    const [firstCard, secondCard] = [...document.querySelectorAll('article')]
    for (const card of [firstCard, secondCard]) card.querySelector<HTMLDetailsElement>('details:not(.ew-menu)')!.open = true
    const preview = () => button('Preview Alex’s response')!
    const secondPreview = secondCard.querySelector<HTMLButtonElement>('details:not(.ew-menu) button')!
    const legacyInvite = secondCard.querySelector<HTMLButtonElement>('.ew-generation-line button')!
    const result = JSON.stringify({ reaction: 'like', comment: 'Yes!' })
    let complete!: (value: string) => void
    const firstProvider = vi.mocked(first.activity!.generate).mockReturnValue(new Promise(resolve => complete = resolve))

    preview().click()
    secondPreview.click()
    flushSync()
    await vi.waitFor(() => expect(firstProvider).toHaveBeenCalledOnce())
    expect(second.activity!.generate).not.toHaveBeenCalled()
    expect(secondPreview.disabled).toBe(true)
    expect(legacyInvite.disabled).toBe(true)
    expect(gate.acquire('legacy')).toBeUndefined()
    expect(gate.acquire('event')).toBeUndefined()

    complete(result)
    await vi.waitFor(() => expect(button('Publish in this world')).toBeDefined())
    expect(first.post.responses).toHaveLength(0)
    expect(secondPreview.disabled).toBe(true)
    click('Cancel')
    expect(first.post.responses).toHaveLength(0)
    expect(secondPreview.disabled).toBe(false)

    const existing = gate.acquire('legacy')!
    flushSync()
    expect(secondPreview.disabled).toBe(true)
    existing.release()
    flushSync()
    vi.mocked(second.activity!.generate).mockResolvedValue(result)
    secondPreview.click()
    await vi.waitFor(() => expect(button('Publish in this world')).toBeDefined())
    click('Publish in this world')
    expect(second.post.responses).toMatchObject([{ comment: 'Yes!' }])
    expect(gate.busy).toBe(false)
})

it('keeps a cancelled request exclusive until its provider settles', async () => {
    const gate = new FeedGenerationGate()
    const { activity, post } = render(character, true, undefined, gate)
    document.querySelector<HTMLDetailsElement>('details:not(.ew-menu)')!.open = true
    let complete!: (value: string) => void
    const provider = vi.mocked(activity!.generate).mockReturnValue(new Promise(resolve => complete = resolve))
    click('Preview Alex’s response')
    await vi.waitFor(() => expect(provider).toHaveBeenCalledOnce())
    const signal = provider.mock.calls[0][1]

    click('Cancel')
    expect(signal.aborted).toBe(true)
    expect(gate.acquire('legacy')).toBeUndefined()
    complete(JSON.stringify({ reaction: 'like', comment: 'Too late' }))
    await vi.waitFor(() => expect(gate.busy).toBe(false))
    expect(post.responses).toHaveLength(0)
    expect(button('Publish in this world')).toBeUndefined()
})
