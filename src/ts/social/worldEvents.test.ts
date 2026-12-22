import { describe, expect, it } from 'vitest'
import { createSocialFeed } from './socialFeed'
import { MAX_WORLD_EVENT_ENTRIES, confirmWorldEvent, prepareWorldEvent, readWorldEvents } from './worldEvents'

describe('World event decisions', () => {
    it('does not publish or mutate anything before confirmation', () => {
        const feed = { ...createSocialFeed(), enabled: true }
        const before = structuredClone(feed)
        const decision = prepareWorldEvent('persona:a', 'A guest arrives', 'pursue', 'Ask their name')!
        expect(feed).toEqual(before)
        expect(confirmWorldEvent(feed, 'persona:a', decision)).toBe('saved')
        const { worldEventJournal, ...unchanged } = feed as ReturnType<typeof createSocialFeed>
        expect(unchanged).toEqual(before)
        expect(worldEventJournal).toEqual([decision])
        expect(confirmWorldEvent(feed, 'persona:a', decision)).toBe('unavailable')
    })

    it('keeps decisions private to the current world and persona through serialization', () => {
        const feed = { ...createSocialFeed(), enabled: true }
        const decision = prepareWorldEvent('persona:a', 'An invitation', 'resolve', 'Decline')!
        expect(confirmWorldEvent(feed, 'persona:b', decision)).toBe('unavailable')
        expect(confirmWorldEvent(feed, 'persona:a', decision)).toBe('saved')
        const restored = JSON.parse(JSON.stringify(feed))
        expect(readWorldEvents(restored, 'persona:a')).toEqual([decision])
        expect(readWorldEvents(restored, 'persona:b')).toEqual([])
        expect(readWorldEvents(createSocialFeed(), 'persona:a')).toEqual([])
    })

    it('rejects blank input and does not discard old entries when full', () => {
        expect(prepareWorldEvent('persona:a', '  ', 'resolve', '')).toBeNull()
        const entry = prepareWorldEvent('persona:a', 'An invitation', 'defer', '')!
        const journal = Array.from({ length: MAX_WORLD_EVENT_ENTRIES }, (_, i) => ({ ...entry, id: String(i) }))
        const feed = { ...createSocialFeed(), enabled: true, worldEventJournal: journal }
        expect(confirmWorldEvent(feed, 'persona:a', entry)).toBe('full')
        expect(feed.worldEventJournal).toBe(journal)
    })
})
