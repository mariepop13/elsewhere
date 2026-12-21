// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { importModule } from './modules'

const mocks = vi.hoisted(() => ({
    db: { modules: [] as unknown[] },
    selectSingleFile: vi.fn(),
    alertError: vi.fn(),
    convertExternalLorebook: vi.fn(),
    importCharacterProcess: vi.fn(),
    decodeRPack: vi.fn(),
}))

vi.mock('src/lang', () => ({ language: { errors: { noData: 'No data' } } }))
vi.mock('../alert', () => ({ alertError: mocks.alertError }))
vi.mock('../storage/database.svelte', () => ({}))
vi.mock('../globalApi.svelte', () => ({}))
vi.mock('../util', () => ({ selectSingleFile: mocks.selectSingleFile }))
vi.mock('./lorebook.svelte', () => ({ convertExternalLorebook: mocks.convertExternalLorebook }))
vi.mock('../media', () => ({}))
vi.mock('../rpack/rpack_js', () => ({ decodeRPack: mocks.decodeRPack }))
vi.mock('../stores.svelte', () => ({ DBState: { db: mocks.db } }))
vi.mock('../interchangeability', () => ({}))
vi.mock('../characterCards', () => ({ importCharacterProcess: mocks.importCharacterProcess }))

const loreEntry = { key: 'phare', content: 'Le phare de Mira est bleu.' }
const externalEntry = { keys: ['phare'], content: loreEntry.content }
const nativeExport = { type: 'risu', ver: 1, data: [loreEntry] }

function select(name: string, payload: unknown) {
    mocks.selectSingleFile.mockResolvedValue({ name, data: Buffer.from(JSON.stringify(payload)) })
}

describe('Library lorebook import', () => {
    beforeEach(() => {
        vi.resetAllMocks()
        mocks.db.modules.length = 0
    })

    it.each(['mira.json', 'mira.LOREBOOK'])('imports a native lorebook from %s', async (name) => {
        select(name, nativeExport)
        await importModule('lorebook')
        expect(mocks.selectSingleFile).toHaveBeenCalledWith(['json', 'lorebook'], { handleCancel: true })
        expect(mocks.db.modules).toEqual([expect.objectContaining({
            id: expect.any(String), name: 'Imported Lorebook',
            lorebook: [expect.objectContaining({ ...loreEntry, mode: 'normal' })],
        })])
        expect(mocks.alertError).not.toHaveBeenCalled()
    })

    it.each([{ entries: { 0: externalEntry } }, { entries: [externalEntry] }])(
        'accepts the supported external entries format: %j',
        async (payload) => {
            select('mira.json', payload)
            mocks.convertExternalLorebook.mockReturnValue([loreEntry])
            await importModule('lorebook')
            expect(mocks.convertExternalLorebook).toHaveBeenCalledWith({ 0: externalEntry })
            expect(mocks.db.modules).toEqual([expect.objectContaining({ lorebook: [loreEntry] })])
            expect(mocks.alertError).not.toHaveBeenCalled()
        },
    )

    it.each(['mira.risum', 'mira.CHARX', 'mira.txt'])(
        'rejects a selected %s before any archive or character parsing',
        async (name) => {
            select(name, nativeExport)
            await importModule('lorebook')
            expect(mocks.db.modules).toHaveLength(0)
            expect(mocks.importCharacterProcess).not.toHaveBeenCalled()
            expect(mocks.decodeRPack).not.toHaveBeenCalled()
            expect(mocks.alertError).toHaveBeenCalledWith('No data')
        },
    )

    it.each([
        { type: 'risuModule', name: 'Mira', id: 'fixture', entries: { 0: externalEntry } },
        { type: 'regex', data: [], entries: { 0: externalEntry } },
        { spec: 'chara_card_v3', data: { name: 'Mira' } },
        { entries: { 0: 'not an entry' } },
        { entries: [42] },
        { entries: { 0: { keys: 'phare', content: loreEntry.content } } },
        { type: 'risu', data: [{ summary: 'not a native entry' }] },
    ])('rejects content outside the lorebook formats: %j', async (payload) => {
        select('mira.json', payload)
        await importModule('lorebook')
        expect(mocks.convertExternalLorebook).not.toHaveBeenCalled()
        expect(mocks.db.modules).toHaveLength(0)
        expect(mocks.alertError).toHaveBeenCalledWith('No data')
    })

    it('rejects malformed JSON and treats cancellation as a no-op', async () => {
        mocks.selectSingleFile.mockResolvedValueOnce({ name: 'mira.lorebook', data: Buffer.from('{') })
        await importModule('lorebook')
        expect(mocks.alertError).toHaveBeenCalledOnce()
        mocks.selectSingleFile.mockResolvedValueOnce(null)
        await importModule('lorebook')
        expect(mocks.alertError).toHaveBeenCalledOnce()
        expect(mocks.db.modules).toHaveLength(0)
    })

    it('keeps the generic importer accepting regular modules', async () => {
        select('mira.json', { type: 'risuModule', id: 'fixture', name: 'Mira', lorebook: [loreEntry] })
        await importModule()
        expect(mocks.selectSingleFile).toHaveBeenCalledWith(['json', 'lorebook', 'risum', 'charx'], { handleCancel: true })
        expect(mocks.db.modules).toEqual([expect.objectContaining({ type: 'risuModule', name: 'Mira' })])
        expect(mocks.alertError).not.toHaveBeenCalled()
    })
})
