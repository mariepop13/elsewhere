import type { WorldEventEntry } from './worldEvents'

export type ReminderTimeline = 'story' | 'real-time'

export function reminderTimeline(workspace: unknown): ReminderTimeline {
    const clock = (workspace as { simulation?: { mode?: unknown } } | undefined)?.simulation
    return clock?.mode === 'real-time' ? 'real-time' : 'story'
}

export function validMinute(value: unknown): value is number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

export function worldMinutes(workspace: unknown): number | undefined {
    if (!workspace || typeof workspace !== 'object' || !('simulation' in workspace)) return
    const clock = workspace.simulation
    if (clock && typeof clock === 'object' && 'nowMinutes' in clock && validMinute(clock.nowMinutes) &&
        'paused' in clock && typeof clock.paused === 'boolean' && 'minutesPerTick' in clock &&
        typeof clock.minutesPerTick === 'number' && [1, 15, 60].includes(clock.minutesPerTick)) {
        return clock.nowMinutes
    }
}

export function followUpDue(entry: WorldEventEntry, now: number | undefined, timeline: ReminderTimeline = 'story'): boolean {
    const followUp = entry.followUp
    if ((followUp?.timeline ?? 'story') !== timeline) return false
    return validMinute(now) && validMinute(followUp?.dueMinutes) &&
        followUp.resolution === undefined && followUp.dueMinutes <= now
}
