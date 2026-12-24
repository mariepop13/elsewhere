import { stampWorldMessage } from '../social/worldSimulation'
import type { Message } from '../storage/database.svelte'

type MessageTimestamp = Pick<Message, 'time' | 'worldMinutes'>
export type RerollMessageTimestamp = MessageTimestamp & Pick<Message, 'saying'>

export function rerollStartIndex(messages: readonly Pick<Message, 'role' | 'saying'>[]): number | undefined {
    const lastUser = messages.findLastIndex(message => message.role === 'user')
    if (lastUser < 0) return undefined

    let startIndex = messages.length
    const lastSpeaker = messages[startIndex - 1].saying
    let sameSpeakerReplies = 0
    while (startIndex > lastUser + 1) {
        if (messages[startIndex - 1].saying === lastSpeaker) {
            sameSpeakerReplies += 1
            if (sameSpeakerReplies === 2) break
        }
        startIndex -= 1
    }
    return startIndex
}

export function generatedMessageTiming(
    mode?: 'new' | 'reroll',
    timestamps?: readonly RerollMessageTimestamp[],
    speaker?: string,
) {
    const replaced = mode === 'reroll'
        ? timestamps?.findLast(message => speaker === undefined || message.saying === speaker)
        : undefined
    return {
        initial(): MessageTimestamp {
            return replaced ? { time: replaced.time, worldMinutes: replaced.worldMinutes } : { time: Date.now() }
        },
        finalize(owner: Parameters<typeof stampWorldMessage>[0], message: Message): void {
            if (mode === 'new' && message.data.trim()) stampWorldMessage(owner, message)
        },
    }
}
