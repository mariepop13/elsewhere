import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import EventStory from './EventStory.svelte'
import { createSocialFeed, createSocialPost } from 'src/ts/social/socialFeed'
import { eventContext, parseScene, parseResult, type WorldEventGenerator } from 'src/ts/social/eventStory'

const scene = JSON.stringify({ situation: 'La radio joue.', choices: ['Écouter', 'Partir', 'Chanter'] })
const outcome = JSON.stringify({ narrative: 'Lou se joint au refrain.', post: 'Quel duo au café!', state: 'resolve' })
const persona = { id: 'm', name: 'Mira' }
const actor = {
    characterId: 'l',
    name: 'Lou',
    publicProfile: 'Musicienne',
    image: 'secret',
    startingFacts: 'secret',
    startingFactsVisibility: 'private' as const,
}
let view: ReturnType<typeof mount>
afterEach(async () => {
    if (view) await unmount(view)
    document.body.innerHTML = ''
})
function setup(generate: WorldEventGenerator) {
    const feed = { ...createSocialFeed(), enabled: true, cast: [actor] }
    const props = {
        feed,
        persona: { ...persona },
        active: true,
        generate,
        ready: true,
        model: 'Local',
        language: 'en',
        identity: 'fixture',
        onSaved: vi.fn(),
    }
    view = mount(EventStory, { target: document.body, props })
    flushSync()
    return props
}
async function click(label: string) {
    const button = [...document.querySelectorAll('button')].find((item) => item.textContent?.trim() === label)!
    expect(button?.disabled, label).toBe(false)
    button.click()
    flushSync()
    await new Promise((resolve) => setTimeout(resolve, 0))
    flushSync()
}
describe('Generated world events', () => {
    it('sends the chosen action and only commits after explicit review', async () => {
        const generate = vi.fn<WorldEventGenerator>().mockResolvedValueOnce(scene).mockResolvedValueOnce(outcome)
        const { feed, onSaved } = setup(generate)
        await click('Generate event')
        await click('Chanter')
        await click('Generate consequences')
        expect(JSON.parse(generate.mock.calls[1][0][1].content).decision.response).toBe('Chanter')
        expect(feed.posts).toHaveLength(0)
        expect(feed.worldEventJournal).toBeUndefined()
        await click('Confirm & publish in Feed')
        expect(onSaved).toHaveBeenCalledOnce()
        expect(feed.posts[0]).toMatchObject({ text: 'Quel duo au café!', author: { characterId: 'l' } })
        expect(feed.worldEventJournal?.[0]).toMatchObject({
            response: 'Chanter',
            choice: 'resolve',
            outcome: { postId: feed.posts[0].id },
        })
        expect(eventContext(feed, persona, 'l', 'en')?.recentPosts[0].text).toBe('Quel duo au café!')
    })
    it('keeps a custom response editable and cancels at review without side effects', async () => {
        const generate = vi.fn<WorldEventGenerator>().mockResolvedValueOnce(scene).mockResolvedValueOnce(outcome)
        const { feed } = setup(generate)
        await click('Generate event')
        const field = document.querySelector('textarea')!
        field.value = 'Je débranche la radio.'
        field.dispatchEvent(new Event('input', { bubbles: true }))
        flushSync()
        await click('Generate consequences')
        expect(JSON.parse(generate.mock.calls[1][0][1].content).decision.response).toBe(field.value)
        await click('Change response')
        expect(document.querySelector('textarea')?.value).toBe('Je débranche la radio.')
        await click('Cancel')
        expect(feed.posts).toHaveLength(0)
        expect(feed.worldEventJournal).toBeUndefined()
    })
    it('rejects a stale decision after a persona switch', async () => {
        const generate = vi.fn<WorldEventGenerator>().mockResolvedValueOnce(scene).mockResolvedValueOnce(outcome)
        const { feed, persona: player } = setup(generate)
        await click('Generate event')
        await click('Chanter')
        await click('Generate consequences')
        player.id = 'someone-else'
        await click('Confirm & publish in Feed')
        expect(feed.posts).toHaveLength(0)
        expect(feed.worldEventJournal).toBeUndefined()
    })
    it('ignores a late response after cancel', async () => {
        let finish!: (value: string) => void
        const generate = vi.fn<WorldEventGenerator>(() => new Promise((resolve) => (finish = resolve)))
        const { feed } = setup(generate)
        await click('Generate event')
        await click('Cancel')
        expect(generate.mock.calls[0][1].aborted).toBe(true)
        finish(scene)
        await new Promise((resolve) => setTimeout(resolve, 0))
        flushSync()
        expect(document.body.textContent).not.toContain('La radio joue.')
        expect(feed.posts).toHaveLength(0)
    })
    it('rejects repeated actions, unknown states, and thinking tags', () => {
        expect(() => parseScene(scene.replace('Partir', 'chanter'))).toThrow()
        expect(() => parseResult(outcome.replace('resolve', 'delete'))).toThrow()
        expect(() => parseResult(outcome.replace('Lou', '<think>'))).toThrow()
    })
    it('keeps restricted posts, drafts, journal and private profile facts out of both requests', () => {
        const feed = {
            ...createSocialFeed(),
            enabled: true,
            cast: [actor],
            draft: 'secret',
            posts: [{ ...createSocialPost(persona, 'secret'), visibleToActorIds: ['l'] }],
            worldEventJournal: [
                {
                    id: '1',
                    personaId: 'm',
                    situation: 'secret',
                    response: 'secret',
                    choice: 'resolve' as const,
                    createdAt: 1,
                },
            ],
        }
        expect(JSON.stringify(eventContext(feed, persona, 'l', 'en'))).not.toContain('secret')
    })
})
