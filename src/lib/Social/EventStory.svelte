<script lang="ts">
    import { storyRelationship, type StoryWorld } from 'src/ts/social/eventRelationship'
    import { DBState } from 'src/ts/stores.svelte'
    import {
        canDeliverIncoming,
        captureIncomingTarget,
        matchesIncomingTarget,
        deliverIncoming,
        type IncomingMessageTarget,
    } from 'src/ts/social/immersiveMessage'
    import { initiativeTarget } from 'src/ts/social/worldInitiative'
    import WorldDialog from './WorldDialog.svelte'
    import {
        commitStory,
        eventActors,
        eventContext,
        eventMessages,
        parseResult,
        parseScene,
        type StoryResult,
        type StoryScene,
        type WorldEventGenerator,
    } from 'src/ts/social/eventStory'
    import type { SocialAuthor, SocialFeedState } from 'src/ts/social/socialFeed'
    import { MAX_EVENT_RESPONSE, MAX_WORLD_EVENT_ENTRIES, worldEventChoices } from 'src/ts/social/worldEvents'
    import { getSocialLimits } from 'src/ts/social/socialLimits'
    import { SocialGenerationError } from 'src/ts/social/socialErrors'

    let {
        feed,
        persona,
        active,
        world,
        generate,
        identity,
        language,
        model,
        ready,
        onSaved,
        advanced = true,
        onIncoming,
    }: {
        feed: SocialFeedState
        persona: SocialAuthor
        active: boolean
        world?: StoryWorld
        generate: WorldEventGenerator
        identity: string
        language: string
        model: string
        ready: boolean
        onSaved: () => void
        advanced?: boolean
        onIncoming?: (name: string) => void
    } = $props()
    let selected = $state('')
    let actors = $derived(eventActors(feed))
    let actor = $derived(actors.find((item) => item.characterId === selected) ?? actors[0])
    let relationship = $derived(storyRelationship(world, feed, persona.id, actor?.characterId))
    let context = $derived(eventContext(feed, persona, actor?.characterId, language, relationship?.description))
    let applyRelationship = $state(false)
    let ownerWorld: StoryWorld | undefined
    let ownerSlot: unknown
    let ownerIncoming = $state.raw<IncomingMessageTarget>()
    let snapshot = $derived(
        JSON.stringify([context, persona.id, identity, feed.maxContext, feed.maxResponse, active, ready, advanced]),
    )
    let open = $state(false)
    let scene = $state<StoryScene>()
    let result = $state<StoryResult>()
    let answer = $state('')
    let error = $state('')
    let request = $state<AbortController>()
    let original = ''
    let owner: SocialFeedState
    let ownerId = ''
    let full = $derived((feed.worldEventJournal?.length ?? 0) >= MAX_WORLD_EVENT_ENTRIES)

    function incomingTarget() {
        if (advanced || !actor || !world || world !== DBState.db || DBState.db.socialFeed !== feed) return
        const target = initiativeTarget(DBState.db, actor.characterId)
        if (target?.persona.id === persona.id) return target
    }

    let incoming = $derived(
        result?.incomingMessage && canDeliverIncoming(ownerIncoming, incomingTarget(), result.incomingMessage)
            ? result.incomingMessage
            : undefined,
    )

    function clear() {
        ownerIncoming = undefined
        request?.abort()
        request = undefined
        scene = undefined
        answer = ''
        result = undefined
        applyRelationship = false
        error = ''
    }
    $effect(() => {
        snapshot
        feed
        world
        world?.worldWorkspace?.relationshipWorkspace
        return () => {
            open = false
            clear()
        }
    })
    $effect(() => {
        if (!open) clear()
    })

    function current() {
        return (
            ownerWorld === world &&
            ownerSlot === world?.worldWorkspace?.relationshipWorkspace &&
            open &&
            active &&
            ready &&
            owner === feed &&
            ownerId === persona.id &&
            original === snapshot
        )
    }
    async function run() {
        if (!current() || !context || request || full || (scene && !answer.trim())) return
        const controller = new AbortController()
        request = controller
        error = ''
        const decision = scene ? { situation: scene.situation, response: answer.trim() } : undefined
        try {
            const includeIncoming = matchesIncomingTarget(ownerIncoming, incomingTarget())
            const raw = await generate(
                eventMessages(context, decision, includeIncoming),
                controller.signal,
                getSocialLimits(feed),
            )
            if (!current() || controller.signal.aborted) return
            if (decision) result = parseResult(raw)
            else scene = parseScene(raw)
        } catch (cause) {
            if (!current() || controller.signal.aborted) return
            error =
                cause instanceof SocialGenerationError && cause.code === 'context_limit'
                    ? 'The public context exceeds your token budget. Check World settings.'
                    : 'No usable story returned. Nothing was saved. You can try again.'
        } finally {
            if (request === controller) request = undefined
        }
    }
    function start() {
        clear()
        original = snapshot
        ownerWorld = world
        ownerSlot = world?.worldWorkspace?.relationshipWorkspace
        owner = feed
        ownerIncoming = captureIncomingTarget(incomingTarget())
        ownerId = persona.id
        open = true
        void run()
    }
    function confirm() {
        if (!current() || !scene || !result || request) return
        const destination = ownerIncoming
        const message = incoming
        const saved = commitStory(
            feed,
            persona,
            actor.characterId,
            scene.situation,
            answer,
            result,
            applyRelationship ? world : undefined,
        )
        if (saved === 'saved') {
            open = false
            onSaved()
            if (deliverIncoming(destination, incomingTarget(), message)) onIncoming?.(actor.name)
        } else
            error =
                saved === 'duplicate'
                    ? 'This post already exists. Try a different response.'
                    : 'Could not save. No post was added.'
    }
</script>

<div class="story">
    {#if actor}
        <label
            >With <select
                aria-label="Event character"
                value={actor.characterId}
                onchange={(e) => (selected = e.currentTarget.value)}
            >
                {#each actors as item}<option value={item.characterId}>{item.name}</option>{/each}
            </select></label
        >
        <button class="ew-button ew-primary" disabled={!active || !ready || full} onclick={start}>Generate event</button
        >
        <small class="ew-muted"
            >{model} · Two separate requests may cost money. The first sends public world, relationship and feed context
            plus {persona.name}’s name. The second sends your response too. Your journal stays local.</small
        >
        {#if !ready}<small>Check model and token settings or finish the current request.</small>{/if}
        {#if full}<small>Journal full. Existing entries were kept.</small>{/if}
    {:else}
        <p class="ew-muted">Add a character with a public profile in World setup to generate events.</p>
    {/if}
</div>

<WorldDialog title={result ? 'Review consequences' : 'World event'} bind:open {active} resetKey={feed}>
    <div class="story">
        {#if scene}
            <strong>{scene.situation}</strong>
            {#if result}
                <p>{persona.name} · {answer}</p>
                <p>{result.narrative}</p>
                <small>Journal · {worldEventChoices.find((item) => item.id === result?.state)?.state}</small>
                <strong>Public post by {actor?.name}</strong>
                <p>{result.post}</p>
                <small>Everyone in this fictional world can see the post. Only your journal records the decision.</small
                >
                {#if incoming}
                    <strong>Private message from {actor?.name} to {persona.name}</strong>
                    <p>{incoming}</p>
                    <small>Added to Messages when you confirm.</small>
                {/if}
                {#if result.relationship && relationship}
                    <label class="relation">
                        <input type="checkbox" bind:checked={applyRelationship} />
                        {relationship.initialize ? 'Create relationship history and save' : 'Save'} public relationship update
                        for {persona.name} and {actor?.name}
                    </label>
                    <p>{result.relationship}</p>
                    <small>Linked to this post. Future events may use this description. Scores stay unchanged.</small>
                {:else if world}
                    <small>No relationship change available.</small>
                {/if}
                <button
                    onclick={() => {
                        applyRelationship = false
                        result = undefined
                        error = ''
                    }}>Change response</button
                >
                <button class="ew-primary" onclick={confirm}>Confirm &amp; publish in Feed</button>
            {:else}
                <p>What will {persona.name} do?</p>
                {#each scene.choices as option}
                    <button
                        class="ew-button"
                        disabled={!!request}
                        aria-pressed={answer === option}
                        onclick={() => (answer = option)}>{option}</button
                    >
                {/each}
                <label
                    >Choose above or write your own response
                    <textarea rows="3" disabled={!!request} maxlength={MAX_EVENT_RESPONSE} bind:value={answer}
                    ></textarea>
                </label>
                <button class="ew-primary" disabled={!!request || !answer.trim()} onclick={run}
                    >Generate consequences</button
                >
            {/if}
        {/if}
        {#if request}<p role="status">{scene ? 'Writing consequences…' : 'Creating a scene…'}</p>{/if}
        {#if error}
            <p role="alert">{error}</p>
            {#if !scene}<button onclick={run}>Try again</button>{/if}
        {/if}
        <button onclick={() => (open = false)}>Cancel</button>
    </div>
</WorldDialog>

<style>
    .story {
        display: grid;
        gap: 10px;
        min-width: 0;
        overflow-wrap: anywhere;
    }
    .story > * {
        min-width: 0;
        white-space: pre-wrap;
    }
    button,
    select,
    textarea {
        min-height: 44px;
        padding: 8px;
        border: 1px solid var(--world-line, var(--risu-theme-borderc));
        border-radius: 10px;
        max-width: 100%;
    }
    textarea {
        width: 100%;
        display: block;
        font-size: 16px;
    }
    button[aria-pressed='true'] {
        background: var(--risu-theme-selected);
        outline: 2px solid var(--risu-theme-focus);
    }
    .relation {
        display: flex;
        gap: 10px;
        align-items: center;
        min-height: 44px;
        cursor: pointer;
    }
    button:disabled {
        opacity: 0.55;
    }
</style>
