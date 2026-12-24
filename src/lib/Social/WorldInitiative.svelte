<script lang="ts">
    import { onDestroy } from 'svelte'
    import { DBState } from 'src/ts/stores.svelte'
    import { doingChat } from 'src/ts/process/index.svelte'
    import { generateWorldEvent, socialModelIdentity, socialModelSupported } from 'src/ts/social/socialProvider'
    import { initiativeTarget, prepareInitiative } from 'src/ts/social/worldInitiative'

    let { characterId, close }: { characterId: string; close: () => void } = $props()
    let target = $derived($doingChat ? undefined : initiativeTarget(DBState.db, characterId))
    let supported = $derived(socialModelSupported())
    let request = $state.raw<ReturnType<typeof prepareInitiative>>()
    let draft = $state('')
    let status = $state('')

    function reset(message = '') {
        request?.cancel()
        request = undefined
        draft = ''
        status = message
    }
    onDestroy(() => request?.cancel())
    $effect(() => {
        if (request && (!supported || !request.current(target, socialModelIdentity()))) {
            reset('Conversation or world changed. Start again.')
        }
    })

    async function generate() {
        if (request || !target || !supported) return
        status = ''
        let pending: typeof request
        try {
            pending = prepareInitiative(target, socialModelIdentity())
            request = pending
            const text = await pending.generate(generateWorldEvent)
            if (pending !== request) return
            if (!pending.current(target, socialModelIdentity())) return reset('Conversation changed. Start again.')
            draft = text
        } catch {
            if (pending !== request) return
            reset('Unable to draft a new message. Check your model and token limits or try again.')
        }
    }

    function confirm() {
        if (supported && request?.confirm(target, socialModelIdentity())) close()
        else reset('Conversation changed. Start again.')
    }
</script>

<div class="space-y-3 border-t border-borderc p-4 text-sm">
    {#if target && supported}
        <p>From {target.context.actor.name} to {target.context.player} · {target.chat.name || 'Current conversation'}</p>
        {#if draft}
            <p class="whitespace-pre-wrap break-words rounded-xl bg-darkbg p-3" aria-live="polite">{draft}</p>
            <p>Confirm to add this incoming message to your private conversation only.</p>
            <button class="rounded-xl bg-selected px-4 py-3" onclick={confirm}>Add to conversation</button>
        {:else if request}
            <p role="status">Drafting a private message…</p>
        {:else}
            <p>One request to {DBState.db.aiModel} using public world details and posts only. Your model provider may charge for it. Review before saving.</p>
            <button class="rounded-xl bg-selected px-4 py-3" onclick={generate}>Generate draft</button>
        {/if}
    {:else}
        <p>Finish any active chat, select the persona matching this world and conversation, and choose a supported model.</p>
    {/if}
    <button class="rounded-xl border border-borderc px-4 py-3" onclick={() => { reset(); close() }}>Cancel</button>
    {#if status}<p role="status">{status}</p>{/if}
</div>
