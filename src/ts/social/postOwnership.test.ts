import { describe, expect, it } from 'vitest'
import { ownsPublication } from './postOwnership'
import type { SocialAuthor } from './socialFeed'

const player = { id: 'persona-mira', name: 'Mira' }

describe('publication ownership', () => {
    it('recognizes the same stable persona after a display name or portrait change', () => {
        expect(ownsPublication({ author: { ...player, name: 'Old Mira', image: 'old-portrait' } }, player)).toBe(true)
    })

    it('denies another persona with the same display name', () => {
        expect(ownsPublication({ author: { ...player, id: 'persona-elsewhere' } }, player)).toBe(false)
    })

    it('denies a legacy snapshot even when the display name and portrait match', () => {
        const displayed = { ...player, image: 'portrait' }
        expect(ownsPublication({ author: { ...displayed, id: 'persona:0' } }, displayed)).toBe(false)
    })

    it('denies a character marker on either author even with matching IDs', () => {
        const character = { ...player, characterId: 'mira-character' }
        expect(ownsPublication({ author: character }, player)).toBe(false)
        expect(ownsPublication({ author: player }, character)).toBe(false)
    })

    it.each(['', ' ', ' persona-mira ', 'persona:0', 'persona:-1', 'Index:0', 'Character:mira'])(
        'denies an ambiguous or reserved ID %j',
        id => {
            const author = { ...player, id }
            expect(ownsPublication({ author }, author)).toBe(false)
        },
    )

    it('denies missing posts, missing current personas and unknown post authors', () => {
        expect(ownsPublication(undefined, player)).toBe(false)
        expect(ownsPublication({ author: player }, undefined)).toBe(false)
        expect(ownsPublication({ author: undefined as unknown as SocialAuthor }, player)).toBe(false)
    })
})
