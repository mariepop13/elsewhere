import type { SocialFeedState } from './socialFeed'
import { MAX_EVENT_RESPONSE, type WorldEventEntry } from './worldEvents'

import { followUpDue, validMinute, type ReminderTimeline } from './reminderClock'
export { followUpDue, worldMinutes } from './reminderClock'

export type FollowUpAction = 'hour' | 'day' | 'postpone' | 'resolve'

/** Update the existing private record, even when the journal has reached capacity. */
export function changeFollowUp(
    feed: SocialFeedState,
    personaId: string,
    entry: WorldEventEntry,
    now: number | undefined,
    action: FollowUpAction,
    note = '',
    timeline: ReminderTimeline = 'story',
): boolean {
    if (!validMinute(now) || !feed.enabled || !personaId || entry.personaId !== personaId ||
        !feed.worldEventJournal?.includes(entry)) return false

    if (action === 'resolve' || action === 'postpone') {
        if (!followUpDue(entry, now, timeline) || !entry.followUp) return false
        if (action === 'resolve') {
            const resolution = note.trim()
            if (!resolution || resolution.length > MAX_EVENT_RESPONSE) return false
            entry.followUp = { ...entry.followUp, resolution }
            return true
        }
    } else if (entry.followUp !== undefined) return false

    const dueMinutes = now + (action === 'hour' ? 60 : 1440)
    if (!validMinute(dueMinutes)) return false
    entry.followUp = { dueMinutes, timeline }
    return true
}
