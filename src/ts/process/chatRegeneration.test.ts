import { describe, expect, it } from 'vitest'
import type { Message } from '../storage/database.svelte'
import { generatedMessageTiming, rerollStartIndex } from './chatRegeneration'

function worldAt(nowMinutes: number) {
    return { worldWorkspace: { simulation: { nowMinutes, paused: false, minutesPerTick: 15 } } }
}

describe('rerolling a conversation', () => {
    it('keeps a character-initiated conversation intact until the user replies', () => {
        const messages: Message[] = [
            { role: 'char', data: 'Salut Mira!', saying: 'noe', worldMinutes: 480 },
            { role: 'char', data: 'On se retrouve au café du quai?', saying: 'noe', worldMinutes: 481 },
        ]
        expect(rerollStartIndex(messages)).toBeUndefined()
        expect(rerollStartIndex(messages.slice(0, 1))).toBeUndefined()
        expect(rerollStartIndex([])).toBeUndefined()
    })

    it('keeps the initiative message, the user reply and earlier responses', () => {
        const messages: Message[] = [
            { role: 'char', data: 'An invitation', saying: 'noe' },
            { role: 'user', data: 'Yes' },
            { role: 'char', data: 'Earlier reply', saying: 'noe' },
            { role: 'char', data: 'Latest reply', saying: 'noe' },
        ]
        expect(rerollStartIndex(messages)).toBe(3)
        expect(rerollStartIndex(messages.slice(0, 3))).toBe(2)
        expect(rerollStartIndex(messages.slice(0, 2))).toBe(2)
    })
})

describe('generated World reply timing', () => {
    it('keeps the original wall and World timestamps without advancing the clock', () => {
        const world = worldAt(501)
        const timing = generatedMessageTiming('reroll', [{ time: 100, worldMinutes: 0 }])
        const message: Message = { role: 'char', data: 'New version', ...timing.initial() }

        timing.finalize(world, message)

        expect(message).toMatchObject({ time: 100, worldMinutes: 0 })
        expect(world.worldWorkspace.simulation.nowMinutes).toBe(501)
    })

    it('leaves a regenerated legacy message without a World timestamp', () => {
        const world = worldAt(501)
        const timing = generatedMessageTiming('reroll', [{ time: 100 }])
        const message: Message = { role: 'char', data: 'New version', ...timing.initial() }

        timing.finalize(world, message)

        expect(message.worldMinutes).toBeUndefined()
        expect(world.worldWorkspace.simulation.nowMinutes).toBe(501)
    })

    it('matches the original timestamp by speaker for a group reply', () => {
        const timestamps = [
            { saying: 'noe', time: 100, worldMinutes: 480 },
            { saying: 'mira', time: 200, worldMinutes: 481 },
        ]
        expect(generatedMessageTiming('reroll', timestamps, 'noe').initial()).toEqual({ time: 100, worldMinutes: 480 })
        expect(generatedMessageTiming('reroll', timestamps, 'mira').initial()).toEqual({ time: 200, worldMinutes: 481 })
        expect(generatedMessageTiming('reroll', timestamps, 'other').initial().worldMinutes).toBeUndefined()
    })

    it('advances only once for a genuinely new nonempty reply', () => {
        const world = worldAt(501)
        const timing = generatedMessageTiming('new')
        const message: Message = { role: 'char', data: '', ...timing.initial() }

        timing.finalize(world, message)
        expect(world.worldWorkspace.simulation.nowMinutes).toBe(501)
        message.data = 'New reply'
        timing.finalize(world, message)
        timing.finalize(world, message)

        expect(message.worldMinutes).toBe(502)
        expect(world.worldWorkspace.simulation.nowMinutes).toBe(502)
    })
})
