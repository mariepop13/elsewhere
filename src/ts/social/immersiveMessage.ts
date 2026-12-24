import { v4 } from 'uuid'
import type { Message } from '../storage/database.svelte'
import { normalizedPost } from './socialFeed'
import type { initiativeTarget } from './worldInitiative'
import { stampWorldMessage } from './worldSimulation'

type InitiativeTarget = NonNullable<ReturnType<typeof initiativeTarget>>

export function captureIncomingTarget(target: InitiativeTarget | undefined) {
    if (!target) return
    return {
        target,
        chatId: target.chat.id,
        boundPersona: target.chat.bindedPersona,
        actorId: target.card.chaId,
        personaId: target.persona.id,
    }
}

export type IncomingMessageTarget = NonNullable<ReturnType<typeof captureIncomingTarget>>

export function matchesIncomingTarget(original: IncomingMessageTarget | undefined, current: InitiativeTarget | undefined) {
    return !!original && !!current &&
        original.target.db === current.db && original.target.feed === current.feed &&
        original.target.card === current.card && original.target.chat === current.chat &&
        original.target.persona === current.persona && original.chatId === current.chat.id &&
        original.boundPersona === current.chat.bindedPersona && original.actorId === current.card.chaId &&
        original.personaId === current.persona.id
}

export function canDeliverIncoming(
    original: IncomingMessageTarget | undefined,
    current: InitiativeTarget | undefined,
    text: string | undefined,
): boolean {
    if (!current || !text || !matchesIncomingTarget(original, current)) return false
    const normalized = normalizedPost(text)
    return !current.chat.message.some(message => message.role === 'char' && normalizedPost(message.data) === normalized)
}

export function deliverIncoming(
    original: IncomingMessageTarget | undefined,
    current: InitiativeTarget | undefined,
    text: string | undefined,
) {
    if (!current || !text || !canDeliverIncoming(original, current, text)) return false
    const message: Message = { role: 'char', data: text, chatId: v4(), time: Date.now(), saying: current.card.chaId }
    stampWorldMessage(current.db, message, true)
    current.chat.message.push(message)
    return true
}
