import { describe, expect, it } from 'vitest'
import { quayDecisionId, quayScene, readQuayFollowUp, readQuayMarket } from './quayScene'
import type { WorldEventEntry } from './worldEvents'

const persona = 'fixture-persona'
const legacy: WorldEventEntry = Object.freeze({
    id: quayDecisionId(quayScene, persona), personaId: persona, createdAt: 1,
    situation: 'A fictional bridge', choice: 'resolve', response: 'Organize a repair with the neighbors.',
    outcome: { narrative: 'Repair', postId: 'fixture-post', actorName: 'Neighbor' },
})
const followUp = (entries: WorldEventEntry[]) => readQuayFollowUp(entries, persona)

describe('authored quay continuity', () => {
    it('reads frozen legacy entries even if the current language differs and leaves them intact', () => {
        const dawn = followUp([legacy])!
        expect(dawn.choices[0].result.narrative).toContain('passes its first inspection')
        const morning = Object.freeze({
            ...legacy, id: quayDecisionId(dawn, persona), response: 'Share the news with the neighbors.',
        })
        expect(readQuayMarket([legacy, morning], persona, dawn)?.id).toBe('quay-market-v1')
        expect(legacy.authoredChoiceId).toBeUndefined()
        expect(morning.authoredChoiceId).toBeUndefined()
    })

    it('prefers the stable id to contradictory or translated display text', () => {
        expect(followUp([{ ...legacy, authoredChoiceId: 'detour' }])?.choices[0].result.narrative)
            .toContain('still closed')
        expect(followUp([{ ...legacy, authoredChoiceId: 'repair', response: 'Die Brücke reparieren.' }]))
            .toBe(followUp([legacy]))
    })

    it('rejects unknown ids, unrecognized legacy text, wrong persona and unfinished entries', () => {
        expect(followUp([{ ...legacy, authoredChoiceId: 'unknown' }])).toBeUndefined()
        expect(followUp([{ ...legacy, response: 'Unknown choice' }])).toBeUndefined()
        expect(followUp([{ ...legacy, personaId: 'another' }])).toBeUndefined()
        expect(followUp([{ ...legacy, outcome: undefined }])).toBeUndefined()
        const dawn = followUp([legacy])!
        expect(readQuayMarket([legacy, { ...legacy, id: quayDecisionId(dawn, persona), authoredChoiceId: 'unknown' }], persona, dawn)).toBeUndefined()
    })
})
