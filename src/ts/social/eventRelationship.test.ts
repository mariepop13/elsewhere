import { describe, expect, it } from 'vitest'
import { storyRelationship, type StoryWorld } from './eventRelationship'
import { commitStory, eventContext, parseResult } from './eventStory'
import { createSocialFeed } from './socialFeed'
import { loadNativeRelationships } from './nativeRelationships'

const player = { id: 'mira', name: 'Mira' }
const actor = { characterId: 'lou', name: 'Lou', publicProfile: 'Musician' }
const outcome = parseResult(
    JSON.stringify({
        narrative: 'A duet.',
        post: 'Our first song!',
        relationship: 'New collaborators.',
        state: 'pursue',
    }),
)
function setup() {
    const world: StoryWorld = { personas: [player, { id: 'jo' }], characters: [{ chaId: 'lou', type: 'character' }] }
    const feed = { ...createSocialFeed(), enabled: true, cast: [actor] }
    const save = (apply = true) => commitStory(feed, player, 'lou', 'Radio', 'Sing', outcome, apply ? world : undefined)
    return { world, feed, save }
}
describe('Confirmed relationship consequences', () => {
    it('persists one public note scoped to this world, actor and persona, tied to a visible source', () => {
        const { world, feed, save } = setup()
        expect(save()).toBe('saved')
        expect(save()).toBe('duplicate')
        const restored = JSON.parse(JSON.stringify(world))
        const loaded = loadNativeRelationships(restored.worldWorkspace.relationshipWorkspace)
        expect(loaded.status).toBe('ready')
        if (loaded.status !== 'ready') throw Error()
        expect(loaded.state.ledger.events).toHaveLength(1)
        expect(loaded.state.ledger.events[0].changes).toEqual({})
        expect(feed.worldEventJournal?.[0].outcome?.relationship).toBe(outcome.relationship)
        const current = () => storyRelationship(restored, feed, 'mira', 'lou')?.description
        expect(eventContext(feed, player, 'lou', 'en', current())?.publicRelationship).toBe(outcome.relationship)
        expect(storyRelationship(restored, feed, 'jo', 'lou')?.description).toBeUndefined()
        expect(storyRelationship(restored, createSocialFeed(), 'mira', 'lou')?.description).toBeUndefined()
        feed.posts[0].visibleToActorIds = ['lou']
        expect(current()).toBeUndefined()
        feed.posts = []
        expect(current()).toBeUndefined()
    })
    it('leaves the relationship slot untouched when unchecked', () => {
        const { world, feed, save } = setup()
        expect(save(false)).toBe('saved')
        expect(world.worldWorkspace).toBeUndefined()
        expect(feed.worldEventJournal?.[0].outcome?.relationship).toBeUndefined()
    })
    it('fails without a partial post or journal write for unavailable or ambiguous data', () => {
        const { world, feed, save } = setup()
        world.worldWorkspace = { relationshipWorkspace: { version: 99 } }
        expect(save()).toBe('unavailable')
        expect(world.worldWorkspace.relationshipWorkspace).toEqual({ version: 99 })
        world.worldWorkspace = {}
        world.personas.push(player)
        expect(save()).toBe('unavailable')
        expect(feed.posts).toEqual([])
        expect(feed.worldEventJournal).toBeUndefined()
    })
})
