import type { StoryResult } from './eventStory'
import type { WorldEventEntry } from './worldEvents'

interface QuayChoice {
    id: string
    labels: { en: string; de: string }
    result: StoryResult
}

export interface QuayScene {
    id: string
    situation: string
    choices: readonly QuayChoice[]
}

// Frozen aliases for saves written by the original English-only prototype.
const legacyBridgeChoices = {
    'Organize a repair with the neighbors.': 'repair',
    'Mark a safe detour until morning.': 'detour',
} as const
const legacyDawnResponse = 'Share the news with the neighbors.'

export function quayChoiceLabel(choice: QuayChoice, language: string): string {
    return language === 'de' ? choice.labels.de : choice.labels.en
}

export const quayScene = {
    id: 'quay-footbridge-v1',
    situation: 'A storm has washed out the footbridge. The neighborhood is waiting to hear what happens next.',
    choices: [
        {
            id: 'repair',
            labels: { en: 'Organize a repair with the neighbors.', de: 'Die Brücke mit der Nachbarschaft reparieren.' },
            result: {
                narrative: 'The neighbors carry spare boards down to the quay.',
                post: 'We have spare boards for the bridge repair. Meet us at the quay.',
                state: 'resolve',
            },
        },
        {
            id: 'detour',
            labels: { en: 'Mark a safe detour until morning.', de: 'Bis zum Morgen einen sicheren Umweg markieren.' },
            result: {
                narrative: 'The neighbors put up signs and agree to check the bridge in the morning.',
                post: 'Follow the detour signs tonight. We will check the bridge in the morning.',
                state: 'resolve',
            },
        },
    ],
} satisfies QuayScene

const dawn = {
    id: 'quay-dawn-v1',
    situation: 'At sunrise, the neighborhood gathers to hear whether the quay can open.',
}
const gather = { id: 'share-news', labels: { en: 'Share the news with the neighbors.', de: 'Der Nachbarschaft Bescheid geben.' } }
const dawnAfterRepair = {
    ...dawn,
    choices: [{
        ...gather,
        result: {
            narrative: 'The repaired bridge passes its first inspection. Neighbors cross to reopen the market.',
            post: 'The footbridge is open again. The market is back on the quay this morning.',
            state: 'resolve',
        },
    }],
} satisfies QuayScene

const dawnAfterDetour = {
    ...dawn,
    choices: [{
        ...gather,
        result: {
            narrative: 'The bridge is still closed. Neighbors carry the market stalls along the marked detour.',
            post: 'The bridge is still closed. Follow the detour to the market in the square.',
            state: 'resolve',
        },
    }],
} satisfies QuayScene

export function quayDecisionId(scene: QuayScene, personaId: string): string {
    return JSON.stringify(['authored-scene', scene.id, personaId])
}

const quayMarket = {
    id: 'quay-market-v1',
    situation: 'At noon, the market is open and the neighbors have one last job.',
    choices: [{
        id: 'thank-neighbors',
        labels: { en: 'Thank everyone who helped.', de: 'Allen danken, die geholfen haben.' },
        result: {
            narrative: 'The neighbors gather at the market to thank everyone who kept it running.',
            post: 'Thanks to everyone who helped keep our market open today.',
            state: 'resolve',
        },
    }],
} satisfies QuayScene

function savedDecision(journal: WorldEventEntry[] | undefined, scene: QuayScene, personaId: string) {
    const id = quayDecisionId(scene, personaId)
    return journal?.find(entry => entry.id === id && entry.personaId === personaId && entry.outcome)
}

export function readQuayFollowUp(journal: WorldEventEntry[] | undefined, personaId: string): QuayScene | undefined {
    const first = savedDecision(journal, quayScene, personaId)
    const legacyChoice = Object.entries(legacyBridgeChoices).find(([text]) => text === first?.response)?.[1]
    const choiceId = first?.authoredChoiceId ?? legacyChoice
    if (choiceId === 'repair') return dawnAfterRepair
    if (choiceId === 'detour') return dawnAfterDetour
}

export function readQuayMarket(journal: WorldEventEntry[] | undefined, personaId: string, followUp?: QuayScene) {
    if (!followUp) return
    const morning = savedDecision(journal, followUp, personaId)
    if (morning?.authoredChoiceId === 'share-news' ||
        (morning?.authoredChoiceId === undefined && morning?.response === legacyDawnResponse)) return quayMarket
}
