import { expect, it, vi } from 'vitest'
import { createSocialFeed, createSocialPost } from './socialFeed'
import { previewActivity, type ActivitySource } from './worldSocialActivity'

vi.mock('./socialTokenBudget', () => ({ preflightSocialContexts: async () => {} }))

function fixture(): ActivitySource {
    const feed = createSocialFeed()
    feed.enabled = true
    feed.cast = ['Ada', 'Sam'].map(name => ({ name, characterId: name, publicProfile: 'Musician' }))
    const post = createSocialPost({ id: 'character:Ada', name: 'Ada', characterId: 'Ada' }, 'Tonight?')
    feed.posts = [post]
    return { post, feed, ready: true, language: 'en', identity: 'test', personaId: 'Mira' }
}

const reply = async () => JSON.stringify({ reaction: 'like', comment: 'Yes!' })

it('shares only public data and saves once after confirmation', async () => {
    const source = fixture()
    source.feed.posts.push({ ...source.post, id: 'circle', text: 'private party', visibleToActorIds: ['Sam'] })
    Object.assign(source.feed.cast[1], { startingFacts: 'private chat', startingFactsVisibility: 'private' })
    const draft = await previewActivity(() => source, 'Sam', async context => {
        expect(JSON.stringify(context)).not.toContain('private')
        return reply()
    }, new AbortController().signal)
    expect(source.post.responses).toHaveLength(0)
    draft?.confirm()
    expect(source.post.responses[0].actor.name).toBe('Sam')
    expect(() => draft?.confirm()).toThrow()
    expect(source.post.responses).toHaveLength(1)
})

it.each(['circle', 'persona', 'cancel', 'removed', 'model'])('rejects a stale preview after %s', async change => {
    const source = fixture()
    const request = new AbortController()
    const draft = await previewActivity(() => ({ ...source }), 'Sam', reply, request.signal)
    if (change === 'circle') source.post.visibleToActorIds = ['Sam']
    if (change === 'persona') source.personaId = 'Noe'
    if (change === 'cancel') request.abort()
    if (change === 'removed') source.feed.posts = []
    if (change === 'model') source.identity = 'other'
    expect(() => draft?.confirm()).toThrow()
    expect(source.post.responses).toHaveLength(0)
})

it('never requests a model for a restricted post', async () => {
    const source = fixture()
    source.post.visibleToActorIds = ['Sam']
    const generate = vi.fn(reply)
    await expect(previewActivity(() => source, 'Sam', generate, new AbortController().signal)).rejects.toThrow()
    expect(generate).not.toHaveBeenCalled()
})

it('respects declined engagement', async () => {
    const source = fixture()
    expect(await previewActivity(() => source, 'Sam', async () => '{"reaction":"none","comment":""}', new AbortController().signal)).toBeUndefined()
    expect(source.post.responses).toHaveLength(0)
})
