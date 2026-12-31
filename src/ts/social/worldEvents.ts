import type { SocialFeedState } from './socialFeed'

export const MAX_EVENT_SITUATION = 400
export const MAX_EVENT_RESPONSE = 600
export const MAX_WORLD_EVENT_ENTRIES = 400

export type WorldEventChoice = 'pursue' | 'resolve' | 'defer'

export interface WorldEventEntry {
    id: string
    personaId: string
    createdAt: number
    situation: string
    choice: WorldEventChoice
    response: string
    authoredChoiceId?: string
    followUp?: { timeline?: 'story' | 'real-time'; dueMinutes: number; resolution?: string }
    outcome?: { narrative: string; postId: string; actorName: string; relationship?: string }
}

export const worldEventChoices = [
    { id: 'pursue', state: 'Open', label: 'Pursue it', consequence: 'Keep this situation open in the journal.' },
    {
        id: 'resolve',
        state: 'Resolved',
        label: 'Resolve it',
        consequence: 'Mark this situation resolved in the journal.',
    },
    {
        id: 'defer',
        state: 'Deferred',
        label: 'Set it aside',
        consequence: 'Mark this situation deferred in the journal.',
    },
] as const

export function readWorldEvents(feed: SocialFeedState, personaId: string): WorldEventEntry[] {
    return (feed.worldEventJournal ?? [])
        .filter((entry) => entry.personaId === personaId)
        .slice()
        .reverse()
}

export function prepareWorldEvent(
    personaId: string,
    situation: string,
    choice: WorldEventChoice,
    response: string,
): WorldEventEntry | null {
    const title = situation.trim()
    const answer = response.trim()
    if (
        !personaId ||
        !title ||
        title.length > MAX_EVENT_SITUATION ||
        answer.length > MAX_EVENT_RESPONSE ||
        !worldEventChoices.some((option) => option.id === choice)
    )
        return null
    return { id: crypto.randomUUID(), personaId, createdAt: Date.now(), situation: title, choice, response: answer }
}

/** Apply a confirmed decision once; no posts, clock, relationships, or requests are touched. */
export function confirmWorldEvent(
    feed: SocialFeedState,
    personaId: string,
    entry: WorldEventEntry,
): 'saved' | 'unavailable' | 'full' {
    if (
        !feed.enabled ||
        !personaId ||
        entry.personaId !== personaId ||
        !entry.id ||
        !entry.situation.trim() ||
        entry.situation.length > MAX_EVENT_SITUATION ||
        entry.response.length > MAX_EVENT_RESPONSE ||
        !worldEventChoices.some((option) => option.id === entry.choice)
    )
        return 'unavailable'
    const journal = feed.worldEventJournal ?? []
    if (journal.some((item) => item.id === entry.id)) return 'unavailable'
    if (journal.length >= MAX_WORLD_EVENT_ENTRIES) return 'full'
    feed.worldEventJournal = [...journal, { ...entry }]
    return 'saved'
}
