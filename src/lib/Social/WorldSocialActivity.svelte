<script lang="ts">
    import { onDestroy } from 'svelte'
    import { previewActivity, publicResponders, type ActivitySource } from 'src/ts/social/worldSocialActivity'
    import type { SocialGenerator } from 'src/ts/social/socialFeed'
    import type { FeedGenerationGate } from 'src/ts/social/feedGenerationGate.svelte'

    let { source, generate, gate }: {
        source: ActivitySource; generate: SocialGenerator; gate: FeedGenerationGate
    } = $props()
    const candidates = $derived(publicResponders(source.feed, source.post))
    let lease = $state.raw<ReturnType<FeedGenerationGate['acquire']>>()
    let draft = $state.raw<Awaited<ReturnType<typeof previewActivity>>>()
    let pending = $state(false)
    let status = $state('')
    function reset() {
        draft = undefined
        status = ''
        if (!pending) {
            lease?.release()
            lease = undefined
        }
    }

    function cancel() {
        if (lease) lease.cancel()
        else reset()
    }
    onDestroy(cancel)
    $effect(() => {
        source.feed; source.post; source.personaId; source.identity; source.language; source.ready; source.post.visibleToActorIds
        return cancel
    })

    async function invite(actorId: string) {
        if (lease || !source.ready) return
        const request = gate.acquire('preview')
        if (!request) return
        lease = request
        pending = true
        status = ''
        request.signal.addEventListener('abort', reset, { once: true })
        try {
            const result = await previewActivity(() => source, actorId, generate, request.signal)
            if (request.signal.aborted) return
            draft = result
            if (!result) status = 'They chose not to react.'
        } catch {
            if (!request.signal.aborted) status = 'Could not prepare a reply. Check the thread and model settings.'
        } finally {
            pending = false
            if (!draft) {
                request.release()
                lease = undefined
            }
        }
    }

    function confirm() {
        try {
            draft?.confirm()
            cancel()
        } catch {
            cancel()
            status = 'The thread changed. Prepare a fresh reply.'
        }
    }
</script>

{#if candidates.length || lease}
    <details ontoggle={event => { if (!event.currentTarget.open) cancel() }}>
        <summary>How might others respond to {source.post.author.name}?</summary>
        {#if draft}
            <strong>{draft.name} · {draft.reaction === 'none' ? 'Comment' : draft.reaction}</strong>
            <p>{draft.comment}</p>
            <button class="ew-button ew-primary" onclick={confirm}>Publish in this world</button>
        {:else if pending && !lease?.signal.aborted}
            <span role="status">Preparing a response…</span>
        {:else}
            <p>One model request per preview. Only public context is shared. You decide what goes on the feed.</p>
            {#each candidates as actor (actor.characterId)}
                <button class="ew-button" disabled={!source.ready || gate.busy} onclick={() => invite(actor.characterId)}>Preview {actor.name}’s response</button>
            {/each}
        {/if}
        {#if lease && !lease.signal.aborted}<button class="ew-button" onclick={cancel}>Cancel</button>{/if}
        <span role="status">{status}</span>
    </details>
{/if}

<style>
    details { margin-block: .5rem; overflow-wrap: anywhere; }
    summary { cursor: pointer; }
    p, button { margin-block: .4rem; }
</style>
