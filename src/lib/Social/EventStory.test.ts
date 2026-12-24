import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import EventStory from './EventStory.svelte'
import { DBState } from 'src/ts/stores.svelte'
import { reconcileWorldMessages, worldUnreadCount } from 'src/ts/social/worldMessages'
import { advanceScene } from 'src/ts/social/worldSimulation'

vi.mock('src/ts/stores.svelte', () => ({ DBState: {} }))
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
let view: ReturnType<typeof mount> | undefined
afterEach(async () => {
    if (view) await unmount(view)
    view = undefined
    document.body.innerHTML = ''
})
function setup(generate: WorldEventGenerator, advanced = true) {
    const feed = { ...createSocialFeed(), enabled: true, cast: [actor] }
    const onIncoming = vi.fn()
    feed.setup = { title: 'Port', version: 1, startingSituation: '', you: { ...persona, publicProfile: 'Artist' } }
    DBState.db = {
        socialFeed: feed, language: 'en', selectedPersona: 0, personas: [persona, { id: 'another', name: 'Other' }],
        characters: [{
            chaId: 'l', type: 'character', chatPage: 0, chats: [
                { id: 'first', bindedPersona: persona.id, message: [{ role: 'char', data: 'Old private history', chatId: 'old' }] },
                { id: 'second', message: [] },
            ],
        }],
        worldWorkspace: { simulation: { nowMinutes: 480, paused: true, minutesPerTick: 15 } },
    } as typeof DBState.db
    const props = {
        advanced,
        onIncoming,
        world: DBState.db,
        feed,
        persona: { ...persona },
        active: true,
        generate,
        ready: true,
        model: 'Local',
        language: 'en',
        identity: 'fixture',
        onSaved: vi.fn(() => advanceScene(DBState.db)),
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
const incomingMessage = 'On répète ensemble demain?'
const withIncoming = JSON.stringify({ ...JSON.parse(outcome), incomingMessage })

async function reviewIncoming(advanced = false) {
    const generate = vi.fn<WorldEventGenerator>().mockResolvedValueOnce(scene).mockResolvedValueOnce(withIncoming)
    const props = setup(generate, advanced)
    const chat = props.world.characters[0].chats[0]
    const baseline = reconcileWorldMessages(props.world)
    await click('Generate event')
    await click('Chanter')
    await click('Generate consequences')
    return { ...props, generate, chat, baseline }
}

describe('Generated world events', () => {
    it('delivers a native unread message at the confirmed scene time using the same two requests', async () => {
        const { chat, world, baseline, feed, onIncoming, generate } = await reviewIncoming()
        expect(document.body.textContent).toContain(incomingMessage)
        expect(chat.message).toHaveLength(1)
        expect(generate.mock.calls[0][0][0].content).not.toContain('incomingMessage')
        expect(generate.mock.calls[1][0][0].content).toContain('incomingMessage')
        expect(JSON.stringify(generate.mock.calls)).not.toContain('Old private history')
        await click('Confirm & publish in Feed')
        expect(generate).toHaveBeenCalledTimes(2)
        expect(chat.message.at(-1)).toMatchObject({
            role: 'char', data: incomingMessage, chatId: expect.any(String), worldMinutes: 540, saying: 'l',
        })
        expect(world.worldWorkspace?.simulation?.nowMinutes).toBe(540)
        expect(worldUnreadCount(reconcileWorldMessages(world, baseline), 'l', 'first')).toBe(1)
        expect(onIncoming).toHaveBeenCalledExactlyOnceWith('Lou')
        expect(JSON.stringify(feed)).not.toContain(incomingMessage)
    })
    it('does not deliver a reviewed incoming message after cancellation', async () => {
        const { chat, feed, onIncoming } = await reviewIncoming()
        await click('Cancel')
        expect(chat.message).toHaveLength(1)
        expect(feed.posts).toHaveLength(0)
        expect(onIncoming).not.toHaveBeenCalled()
    })
    it.each(['history', 'persona', 'chat ID', 'duplicate message', 'duplicate post'])(
        'skips delivery after %s changes during review',
        async (change) => {
            const { chat, feed, world, onIncoming } = await reviewIncoming()
            if (change === 'history') world.characters[0].chatPage = 1
            if (change === 'persona') world.selectedPersona = 1
            if (change === 'chat ID') chat.id = 'renamed'
            if (change === 'duplicate message') chat.message.push({ role: 'char', data: incomingMessage })
            if (change === 'duplicate post') feed.posts.push(createSocialPost(persona, 'Quel duo au café!'))
            await click('Confirm & publish in Feed')
            expect(chat.message).toHaveLength(change === 'duplicate message' ? 2 : 1)
            expect(world.characters[0].chats[1].message).toHaveLength(0)
            expect(onIncoming).not.toHaveBeenCalled()
        },
    )
    it('does not request or deliver an automatic message in advanced mode', async () => {
        const { chat, generate, onIncoming } = await reviewIncoming(true)
        expect(generate.mock.calls[1][0][0].content).not.toContain('incomingMessage')
        expect(document.body.textContent).not.toContain(incomingMessage)
        await click('Confirm & publish in Feed')
        expect(chat.message).toHaveLength(1)
        expect(onIncoming).not.toHaveBeenCalled()
    })
    it('omits malformed private dialogue and rejects a public post that quotes it', () => {
        expect(parseResult(JSON.stringify({ ...JSON.parse(outcome), incomingMessage: '{{user}}' })).incomingMessage)
            .toBeUndefined()
        expect(() => parseResult(JSON.stringify({ ...JSON.parse(outcome), post: incomingMessage, incomingMessage })))
            .toThrow()
    })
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
