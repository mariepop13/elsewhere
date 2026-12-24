import type { SocialAuthor, SocialPost } from './socialFeed'

/** Older posts may have a recycled position in place of a stable persona ID. */
export function isLegacyPublication(post: Pick<SocialPost, 'author'>): boolean {
    return post.author?.characterId === undefined &&
        /^(?:index:|persona:-?\d+$)/i.test(post.author?.id ?? '')
}

/** Check a publication against the trusted player identity for the current persona. */
export function ownsPublication(
    post: Pick<SocialPost, 'author'> | null | undefined,
    author: SocialAuthor | null | undefined,
): boolean {
    if (!post?.author || !author || post.author.characterId !== undefined || author.characterId !== undefined) return false

    const id = author.id
    // Positional IDs can be reused after a persona is removed or reordered.
    return typeof id === 'string' && id.length > 0 && id === id.trim()
        && !isLegacyPublication(post) && !/^character:/i.test(id)
        && post.author.id === id
}
