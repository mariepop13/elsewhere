/** Backup IDs must be ordered newest first, as returned by getDbBackups. */
export async function restoreNewestUsableBackup(
    backupIds: readonly number[],
    restore: (backupId: number) => Promise<void>,
): Promise<boolean> {
    for (const backupId of backupIds) {
        try {
            await restore(backupId)
            return true
        } catch {
            // The backup was unavailable or unusable. Try the next older copy.
        }
    }
    return false
}
