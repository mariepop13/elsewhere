import {
    createNativeRelationships,
    loadNativeRelationships,
    nativePublicSource,
    nativeRelationshipKey,
    nativeRelationshipView,
    recordNativeRelationship,
} from './nativeRelationships'
import type { SocialFeedState, SocialPost } from './socialFeed'
import type { WorldWorkspacePreferences } from './worldNavigation.svelte'

export interface StoryWorld {
    worldWorkspace?: WorldWorkspacePreferences
    personas: { id?: string }[]
    characters: { chaId: string; type?: string; trashTime?: number }[]
}

function pair(world: StoryWorld, personaId: string, actorId: string) {
    const stable = (id: string) => !!id?.trim() && !/^persona:\d+$|^index:/i.test(id)
    if (!stable(personaId) || !stable(actorId)) return false
    return (
        world.personas.filter((p) => p.id === personaId).length === 1 &&
        world.characters.filter((card) => card.chaId === actorId && card.type !== 'group' && !card.trashTime).length ===
            1
    )
}

/** Only authorized public evidence for this specific player and actor enters generation. */
export function storyRelationship(
    world: StoryWorld | undefined,
    feed: SocialFeedState,
    personaId: string,
    actorId: string,
) {
    if (!world || !pair(world, personaId, actorId)) return
    const loaded = loadNativeRelationships(world.worldWorkspace?.relationshipWorkspace)
    if (loaded.status === 'missing') return { initialize: true }
    if (loaded.status !== 'ready') return
    const key = nativeRelationshipKey(loaded.workspace, personaId, actorId)
    const view = nativeRelationshipView(loaded, key, feed, [personaId], [actorId], true)
    return {
        initialize: false,
        description: view.description === 'Not enough interactions' ? undefined : view.description.slice(0, 400),
    }
}

/** Prepare against the staged post before touching any live slot. No inferred scores. */
export function stageRelationship(
    world: StoryWorld,
    feed: SocialFeedState,
    personaId: string,
    post: SocialPost,
    description: string,
) {
    const actorId = post.author.characterId
    if (!actorId || !pair(world, personaId, actorId)) throw new Error('Unavailable pair')
    const slot = world.worldWorkspace?.relationshipWorkspace
    const loaded = loadNativeRelationships(slot)
    if (loaded.status === 'unavailable') throw new Error('Unavailable relationship')
    const workspace =
        loaded.status === 'ready' ? loaded.workspace : createNativeRelationships(() => crypto.randomUUID())
    const relation = nativeRelationshipKey(workspace, personaId, actorId)
    return recordNativeRelationship(
        workspace,
        {
            actionType: 'relationship.noted',
            commandId: crypto.randomUUID(),
            relation,
            source: nativePublicSource(workspace, relation, post),
            scope: 'public',
            time: post.createdAt,
            knownBy: [relation.subject, relation.other],
            explanation: description,
            description,
        },
        relation,
        feed,
        [personaId],
        [actorId],
    )
}
