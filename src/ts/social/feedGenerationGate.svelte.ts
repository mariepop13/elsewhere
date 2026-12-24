type FeedGenerationKind = 'preview' | 'legacy' | 'event'

interface FeedGenerationLease {
    signal: AbortSignal
    cancel: () => void
    release: () => void
}

/** Serialize feed requests and hold the preview slot until its draft is dismissed. */
export class FeedGenerationGate {
    private active = $state.raw<{ kind: FeedGenerationKind; lease: FeedGenerationLease }>()

    get busy(): boolean {
        return !!this.active
    }

    blockedFor(kind: FeedGenerationKind): boolean {
        return !!this.active && this.active.kind !== kind
    }

    acquire(kind: FeedGenerationKind): FeedGenerationLease | undefined {
        if (this.active) return
        const controller = new AbortController()
        const lease: FeedGenerationLease = {
            signal: controller.signal,
            cancel: () => controller.abort(),
            release: () => {
                if (this.active?.lease === lease) this.active = undefined
            },
        }
        this.active = { kind, lease }
        return lease
    }

    cancel(): void {
        this.active?.lease.cancel()
    }
}
