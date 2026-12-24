import { buildPublicContext, eligibleSocialActors, parseSocialResponse, type SocialFeedState, type SocialPost, type SocialGenerator } from './socialFeed'
import { getSocialLimits } from './socialLimits'
import { preflightSocialContexts } from './socialTokenBudget'

export interface ActivitySource {
    feed: SocialFeedState
    post: SocialPost
    personaId: string
    language: string
    identity: string
    ready: boolean
}

export function publicResponders(feed: SocialFeedState, post: SocialPost) {
    if (!feed.enabled || post.visibleToActorIds !== undefined || !post.author.characterId ||
        !feed.cast.some(actor => actor.characterId === post.author.characterId)) return []
    return eligibleSocialActors(feed, post)
}

function prepare(source: ActivitySource, actorId: string) {
    const { feed, post, language, identity, personaId } = source
    const actor = publicResponders(feed, post).find(candidate => candidate.characterId === actorId)
    if (!actor || !source.ready || !feed.posts.includes(post)) throw new Error('Activity unavailable')
    const posts = feed.posts.filter(item => item.visibleToActorIds === undefined)
    const context = buildPublicContext({ ...feed, posts }, post, actor, language)
    const limits = getSocialLimits(feed)
    const key = JSON.stringify([post.id, post.author.characterId, context, limits, language, identity, personaId])
    return { key, actor, context, limits }
}

export async function previewActivity(current: () => ActivitySource, actorId: string, generate: SocialGenerator, signal: AbortSignal) {
    const source = current()
    const { key, context, limits } = prepare(source, actorId)
    function validate() {
        const next = current()
        if (signal.aborted || source.feed !== next.feed || source.post !== next.post ||
            prepare(next, actorId).key !== key) throw new Error('Thread changed')
    }
    await preflightSocialContexts([context], limits)
    validate()
    const response = parseSocialResponse(await generate(context, signal, limits))
    validate()
    if (!response.comment && response.reaction === 'none') return undefined
    return {
        ...response,
        name: context.actor.name,
        confirm() {
            validate()
            source.post.responses.push({
                ...response, id: crypto.randomUUID(), createdAt: Date.now(), actor: context.actor,
            })
        },
    }
}
