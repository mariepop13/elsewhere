import { describe, expect, it } from 'vitest'
import { createSocialFeed } from './socialFeed'
import { MAX_WORLD_EVENT_ENTRIES, prepareWorldEvent, readWorldEvents } from './worldEvents'
import { changeFollowUp, followUpDue, worldMinutes } from './worldFollowUp'

import { reminderTimeline } from './reminderClock'

function fixture(count = 1) {
    const entry = prepareWorldEvent('mira', 'Rehearsal', 'defer', 'Wait')!
    const worldEventJournal = Array.from({ length: count }, (_, i) => ({ ...entry, id: String(i) }))
    return { ...createSocialFeed(), enabled: true, worldEventJournal }
}

describe('Private decision follow-ups', () => {
    it('never substitutes wall time for a missing or invalid simulation', () => {
        expect(worldMinutes(undefined)).toBeUndefined()
        expect(worldMinutes({})).toBeUndefined()
        for (const nowMinutes of [null, -1, 0.5, '23', Infinity]) {
            expect(worldMinutes({ simulation: { nowMinutes, paused: true, minutesPerTick: 15 } })).toBeUndefined()
        }
        expect(worldMinutes({ simulation: { nowMinutes: 0, paused: true, minutesPerTick: 15 } })).toBe(0)
        expect(worldMinutes({ simulation: { nowMinutes: 0, paused: true, minutesPerTick: -1 } })).toBeUndefined()
    })

    it('keeps the original choice, survives reload, and requires action even after a large time jump', () => {
        const feed = fixture(MAX_WORLD_EVENT_ENTRIES)
        const [entry] = readWorldEvents(feed, 'mira')
        expect(followUpDue(entry, 500)).toBe(false)
        expect(changeFollowUp(feed, 'mira', entry, 30, 'hour')).toBe(true)
        expect(changeFollowUp(feed, 'mira', entry, 30, 'day')).toBe(false)
        const restored = JSON.parse(JSON.stringify(feed))
        const [saved] = readWorldEvents(restored, 'mira')
        expect(followUpDue(saved, 89)).toBe(false)
        expect(changeFollowUp(restored, 'mira', saved, 89, 'resolve', 'Too soon')).toBe(false)
        expect(followUpDue(saved, 90)).toBe(true)
        expect(followUpDue(saved, 3000)).toBe(true)
        expect(changeFollowUp(restored, 'mira', saved, 3000, 'postpone')).toBe(true)
        expect(saved.followUp?.dueMinutes).toBe(4440)
        expect(changeFollowUp(restored, 'mira', saved, 4440, 'resolve', ' ')).toBe(false)
        expect(changeFollowUp(restored, 'mira', saved, 4440, 'resolve', 'Concert confirmed')).toBe(true)
        expect(changeFollowUp(restored, 'mira', saved, 4440, 'resolve', 'Again')).toBe(false)
        expect(followUpDue(saved, 5000)).toBe(false)
        expect(saved).toMatchObject({ choice: 'defer', followUp: { resolution: 'Concert confirmed' } })
        expect(restored.worldEventJournal).toHaveLength(MAX_WORLD_EVENT_ENTRIES)
        expect(restored.posts).toEqual(feed.posts)
    })

    it('rejects stale worlds, other personas, disabled feeds, missing clocks and overflowing deadlines', () => {
        const feed = fixture()
        const [entry] = readWorldEvents(feed, 'mira')
        expect(changeFollowUp(fixture(), 'mira', entry, 0, 'hour')).toBe(false)
        expect(changeFollowUp(feed, 'lou', entry, 0, 'hour')).toBe(false)
        expect(changeFollowUp(feed, 'mira', entry, undefined, 'hour')).toBe(false)
        expect(changeFollowUp(feed, 'mira', entry, Number.MAX_SAFE_INTEGER, 'hour')).toBe(false)
        feed.enabled = false
        expect(changeFollowUp(feed, 'mira', entry, 0, 'hour')).toBe(false)
        expect(entry.followUp).toBeUndefined()
    })

    it('keeps reminders on their original clock across mode changes, postponement and reload', () => {
        const feed = fixture(2)
        const [story, real] = readWorldEvents(feed, 'mira')
        const timeline = reminderTimeline({ simulation: { mode: 'real-time' } })
        expect(changeFollowUp(feed, 'mira', story, 570, 'hour')).toBe(true)
        expect(followUpDue(story, 1020, timeline)).toBe(false)
        expect(changeFollowUp(feed, 'mira', story, 1020, 'resolve', 'Too early', timeline)).toBe(false)
        expect(followUpDue(story, 630, reminderTimeline({ simulation: { mode: 'manual' } }))).toBe(true)
        expect(changeFollowUp(feed, 'mira', real, 20, 'hour', '', timeline)).toBe(true)
        expect(followUpDue(real, 570)).toBe(false)
        expect(changeFollowUp(feed, 'mira', real, 80, 'postpone', '', timeline)).toBe(true)
        const restored = JSON.parse(JSON.stringify(real))
        expect(followUpDue(restored, 1520, timeline)).toBe(true)
        expect(followUpDue(restored, 1520)).toBe(false)
        story.followUp = { dueMinutes: 10 }
        expect(followUpDue(story, 10, timeline)).toBe(false)
        expect(followUpDue(story, 10)).toBe(true)
    })
})
