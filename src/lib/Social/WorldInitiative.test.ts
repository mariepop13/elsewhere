import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import { createSocialFeed, createSocialPost } from 'src/ts/social/socialFeed'
import { reconcileWorldMessages, worldUnreadCount } from 'src/ts/social/worldMessages'
import { initiativeTarget, prepareInitiative } from 'src/ts/social/worldInitiative'
import { DBState } from 'src/ts/stores.svelte'
import { generateWorldEvent } from 'src/ts/social/socialProvider'
import { worldNavigation } from 'src/ts/social/worldNavigation.svelte'
import WorldMessages from './WorldMessages.svelte'
import WorldInitiative from './WorldInitiative.svelte'

vi.mock('src/ts/characters', () => ({ getCharImage: vi.fn() }))
vi.mock('src/ts/stores.svelte', () => ({ DBState: {} }))
vi.mock('src/ts/process/index.svelte', async () => ({ doingChat: (await import('svelte/store')).writable(false) }))
vi.mock('src/ts/social/socialProvider', () => ({
    generateWorldEvent: vi.fn(), socialModelIdentity: () => 'fixture', socialModelSupported: () => true,
}))
const text = 'On se voit au quai?'
const raw = JSON.stringify({ text })
const generate = vi.mocked(generateWorldEvent)
let view: ReturnType<typeof mount> | undefined

function fixture() {
    const feed = createSocialFeed()
    feed.enabled = true
    feed.cast = [{ characterId: 'a', name: 'Lou', publicProfile: 'Pianist', startingFacts: 'SECRET', startingFactsVisibility: 'private' }]
    const player = { id: 'm', name: 'Mira', publicProfile: 'Artist' }
    feed.setup = { title: 'Port', version: 1, startingSituation: '', you: player }
    feed.posts.push(createSocialPost(player, 'Concert'), { ...createSocialPost(player, 'SECRET'), visibleToActorIds: ['a'] })
    DBState.db = {
        socialFeed: feed, language: 'en', aiModel: 'fixture', selectedPersona: 0, personas: [player, { id: 'b', name: 'Bob' }],
        characters: [{ chaId: 'a', name: 'Lou', chatPage: 0, chats: [
            { id: 'one', name: 'Story', bindedPersona: 'm', message: [{ chatId: 'old', role: 'char', data: 'SECRET' }] },
            { id: 'two', name: 'Other', message: [] },
        ] }],
    } as typeof DBState.db
    return DBState.db
}
afterEach(async () => {
    if (view) await unmount(view)
    view = undefined
    document.body.replaceChildren()
    worldNavigation.page = 'Feed'
    generate.mockReset()
})
async function click(label: string) {
    const button = [...document.querySelectorAll('button')].find(item => item.textContent?.trim() === label)
    expect(button?.disabled, label).toBe(false)
    button!.click()
    await new Promise(resolve => setTimeout(resolve, 0))
    flushSync()
}
function setup() {
    const db = fixture()
    const close = vi.fn()
    view = mount(WorldInitiative, { target: document.body, props: { characterId: 'a', close } })
    flushSync()
    return { db, close, chat: db.characters[0].chats[0] }
}
describe('Private initiatives', () => {
    it('opts in from Messages and discards the draft on navigation', async () => {
        const db = fixture()
        worldNavigation.page = 'Messages'
        view = mount(WorldMessages, {
            target: document.body,
            props: { onOpenConversation: vi.fn(), readState: reconcileWorldMessages(db) },
        })
        flushSync()
        await click('Invite a private message from Lou')
        expect(generate).not.toHaveBeenCalled()
        generate.mockResolvedValue(raw)
        await click('Generate draft')
        expect(document.body.textContent).toContain(text)
        worldNavigation.page = 'Feed'
        flushSync()
        expect(document.body.textContent).not.toContain(text)
        expect(db.characters[0].chats[0].message).toHaveLength(1)
    })
    it('uses only public information and confirms one native unread arrival', async () => {
        const { db, chat, close } = setup()
        const initial = reconcileWorldMessages(db)
        const feed = JSON.stringify(db.socialFeed)
        expect(generate).not.toHaveBeenCalled()
        generate.mockResolvedValue(raw)
        await click('Generate draft')
        const prompt = JSON.stringify(generate.mock.calls[0][0])
        expect(prompt).toContain('Concert')
        expect(prompt).not.toContain('SECRET')
        expect(document.body.textContent).toContain(text)
        expect(chat.message).toHaveLength(1)
        await click('Add to conversation')
        expect(close).toHaveBeenCalledOnce()
        expect(chat.message.at(-1)).toMatchObject({ role: 'char', data: text, chatId: expect.any(String) })
        expect(worldUnreadCount(reconcileWorldMessages(db, initial), 'a', 'one')).toBe(1)
        expect(JSON.stringify(db.socialFeed)).toBe(feed)
    })
    it('aborts a pending request and ignores a late answer', async () => {
        const { chat } = setup()
        let finish!: (value: string) => void
        generate.mockImplementation(() => new Promise(resolve => { finish = resolve }))
        await click('Generate draft')
        await click('Cancel')
        expect(generate.mock.calls[0][1].aborted).toBe(true)
        finish(raw)
        await new Promise(resolve => setTimeout(resolve, 0))
        expect(chat.message).toHaveLength(1)
        expect(document.body.textContent).not.toContain(text)
    })
    it('discards the reviewed draft when cancelled', async () => {
        const { chat } = setup()
        generate.mockResolvedValue(raw)
        await click('Generate draft')
        await click('Cancel')
        expect(chat.message).toHaveLength(1)
    })
    it.each(['story', 'persona', 'binding', 'feed', 'stream', 'edit', 'model', 'duplicate id'])('rejects stale %s', async change => {
        const db = fixture()
        const card = db.characters[0]
        const chat = card.chats[0]
        const request = prepareInitiative(initiativeTarget(db, 'a')!, 'fixture')
        await request.generate(async () => raw)
        if (change === 'story') card.chatPage++
        if (change === 'persona') db.selectedPersona++
        if (change === 'binding') chat.bindedPersona = 'b'
        if (change === 'feed') db.socialFeed!.publicWorld = 'Another world'
        if (change === 'stream') chat.isStreaming = true
        if (change === 'edit') chat.message[0].data = 'Edited'
        if (change === 'duplicate id') card.chats.push({ ...chat })
        expect(request.confirm(initiativeTarget(db, 'a'), change === 'model' ? 'new' : 'fixture')).toBe(false)
        expect(chat.message).toHaveLength(1)
    })
    it('rejects double confirmation, duplicate drafts and unsafe native markup', async () => {
        const db = fixture()
        const target = initiativeTarget(db, 'a')!
        const request = prepareInitiative(target, 'fixture')
        await request.generate(async () => raw)
        expect(request.confirm(target, 'fixture')).toBe(true)
        expect(request.confirm(target, 'fixture')).toBe(false)
        for (const value of [raw, '{"text":"{{user}}"}', 'bad']) {
            await expect(prepareInitiative(target, 'fixture').generate(async () => value)).rejects.toThrow()
        }
        expect(target.chat.message).toHaveLength(2)
    })
})
