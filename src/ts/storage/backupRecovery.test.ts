import { describe, expect, it, vi } from 'vitest'

import { restoreNewestUsableBackup } from './backupRecovery'

describe('restoreNewestUsableBackup', () => {
    it('keeps the latest usable copy without reading or applying older copies', async () => {
        let activeBackup: number | undefined
        const restore = vi.fn(async (id: number) => { activeBackup = id })

        expect(await restoreNewestUsableBackup([300, 200, 100], restore)).toBe(true)
        expect(activeBackup).toBe(300)
        expect(restore.mock.calls).toEqual([[300]])
    })

    it('falls back from a corrupt newest copy and stops at the first recovery', async () => {
        const restore = vi.fn(async (id: number) => {
            if (id === 300) throw new Error('Corrupt fixture')
        })

        expect(await restoreNewestUsableBackup([300, 200, 100], restore)).toBe(true)
        expect(restore.mock.calls).toEqual([[300], [200]])
    })

    it('reports failure if all copies are unusable', async () => {
        const restore = vi.fn(async (_id: number) => { throw new Error('Unavailable fixture') })

        expect(await restoreNewestUsableBackup([300, 200], restore)).toBe(false)
        expect(restore.mock.calls).toEqual([[300], [200]])
    })

    it('does not attempt recovery if there are no backups', async () => {
        const restore = vi.fn(async (_id: number) => {})

        expect(await restoreNewestUsableBackup([], restore)).toBe(false)
        expect(restore).not.toHaveBeenCalled()
    })
})
