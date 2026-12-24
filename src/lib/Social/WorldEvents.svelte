<script lang="ts">
    import { advanceScene } from 'src/ts/social/worldSimulation'
    import type { StoryWorld } from 'src/ts/social/eventRelationship'
    import { reminderTimeline } from 'src/ts/social/reminderClock'
    import WorldFollowUp from './WorldFollowUp.svelte'
    import { changeFollowUp, followUpDue, worldMinutes } from 'src/ts/social/worldFollowUp'
    import EventStory from './EventStory.svelte'
    import type { WorldEventGenerator } from 'src/ts/social/eventStory'
    import WorldDialog from './WorldDialog.svelte'
    import type { SocialAuthor, SocialFeedState } from 'src/ts/social/socialFeed'
    import {
        MAX_EVENT_RESPONSE,
        MAX_EVENT_SITUATION,
        confirmWorldEvent,
        prepareWorldEvent,
        readWorldEvents,
        worldEventChoices,
        type WorldEventChoice,
        type WorldEventEntry,
    } from 'src/ts/social/worldEvents'

    let {
        feed,
        persona,
        active,
        advanced,
        section,
        onIncoming,
        story,
    }: {
        advanced?: boolean
        section?: 'Events' | 'Journal'
        onIncoming?: (name: string) => void
        story?: {
            world?: StoryWorld
            generate: WorldEventGenerator
            identity: string
            language: string
            model: string
            ready: boolean
        }
        feed: SocialFeedState
        persona: SocialAuthor
        active: boolean
    } = $props()
    let open = $state(false)
    const showTools = $derived(advanced ?? !story?.ready)
    function notifyIncoming(name: string) {
        if (onIncoming) onIncoming(name)
        else status = 'New message from ' + name + '.'
    }

    let journalOpen = $state(false)
    let status = $state('')
    let situation = $state('')
    let response = $state('')
    let choice = $state<WorldEventChoice>('pursue')
    let pending = $state<WorldEventEntry>()
    let ownerFeed: SocialFeedState | undefined
    let ownerPersona = ''
    const radioName = $props.id()
    let entries = $derived(readWorldEvents(feed, persona.id))

    let timeline = $derived(reminderTimeline(story?.world?.worldWorkspace))
    let now = $derived(worldMinutes(story?.world?.worldWorkspace))
    let due = $derived(entries.filter((entry) => followUpDue(entry, now, timeline)))
    let journal = $derived(due.length ? [...due, ...entries.filter((entry) => !followUpDue(entry, now, timeline))] : entries)

    $effect(() => {
        feed
        persona.id
        active
        if (section === 'Journal') journalOpen = true
        return () => {
            open = false
            pending = undefined
            journalOpen = false
            status = ''
        }
    })

    function start() {
        ownerFeed = feed
        ownerPersona = persona.id
        pending = undefined
        situation = ''
        response = ''
        choice = 'pursue'
        status = ''
        open = true
    }

    function review(event: SubmitEvent) {
        event.preventDefault()
        if (!active || feed !== ownerFeed || persona.id !== ownerPersona) return
        pending = prepareWorldEvent(persona.id, situation, choice, response) ?? undefined
    }

    function confirm() {
        if (!active || !pending || feed !== ownerFeed || persona.id !== ownerPersona) return
        const result = confirmWorldEvent(feed, persona.id, pending)
        if (result === 'saved') {
            open = false
            pending = undefined
            journalOpen = true
            status = 'Decision saved to your journal.'
        } else {
            status =
                result === 'full'
                    ? 'Your journal is full. Existing entries were kept.'
                    : 'This decision is no longer available.'
        }
    }
</script>

<section class="ew-panel events" aria-label="World events">
    {#if section !== 'Journal'}
    <header>
        <div>
            <h2 class="ew-post-name">World events</h2>
            <p class="ew-muted">Decide what happens next, then keep a record.</p>
        </div>
        {#if showTools}<button class="ew-button" onclick={start}>{story ? 'Manual entry' : 'New event'}</button>{/if}
    </header>
    {#if story}
        <EventStory {...{ advanced: showTools, onIncoming: notifyIncoming }}
            {feed}
            {persona}
            {active}
            {...story}
            onSaved={() => {
                if (story?.world) advanceScene(story.world)
                journalOpen = true
                status = 'Decision saved and character post published.'
            }}
        />
    {/if}
    {/if}
    <p role="status" class="ew-muted">{status}</p>
    {#if section !== 'Events'}
    <details bind:open={journalOpen}>
        <summary>Decision journal · {persona.name} <span class="ew-muted">({entries.length})</span>
            {#if due.length}<strong> · Reminders due ({due.length})</strong>{/if}
        </summary>
        {#if entries.length}
            <ol>
                {#each journal as entry (entry)}
                    <li>
                        <strong>{entry.situation}</strong>
                        <small>{worldEventChoices.find((option) => option.id === entry.choice)?.state}</small>
                        {#if entry.response}<p>{entry.response}</p>{/if}
                        {#if entry.outcome}<p>{entry.outcome.narrative}</p>
                            {#if entry.outcome.relationship}<p>
                                    Relationship · {entry.outcome.relationship}
                                </p>{/if}<small>Posted by {entry.outcome.actorName} at the time of the decision</small
                            >{/if}
                        <WorldFollowUp
                            {entry}
                            {now} {timeline}
                            save={(action, note) => {
                                if (!active) return
                                status = changeFollowUp(feed, persona.id, entry, now, action, note, timeline)
                                    ? 'Private reminder saved.'
                                    : 'This reminder is no longer available.'
                            }}
                        />
                    </li>
                {/each}
            </ol>
        {:else}
            <p class="ew-muted">No decisions yet for {persona.name}.</p>
        {/if}
    </details>
    {/if}
</section>

<WorldDialog title={pending ? 'Confirm decision' : 'New world event'} bind:open {active} resetKey={feed}>
    {#if pending}
        <div class="event-fields">
            <p class="ew-muted">Decision for {persona.name}</p>
            <p><strong>{pending.situation}</strong></p>
            <p>{worldEventChoices.find((option) => option.id === pending?.choice)?.consequence}</p>
            {#if pending.response}<p>{pending.response}</p>{/if}
            <p class="ew-muted">Only the journal changes. No post, relationship update, or new day.</p>
            <p role="status">{status}</p>
            <div class="event-actions">
                <button
                    type="button"
                    onclick={() => {
                        pending = undefined
                        status = ''
                    }}>Back to editing</button
                >
                <button type="button" class="ew-primary" onclick={confirm}>Confirm decision</button>
            </div>
        </div>
    {:else}
        <form class="event-fields" onsubmit={review}>
            <label
                >What's happening?<textarea rows="2" bind:value={situation} maxlength={MAX_EVENT_SITUATION} required
                ></textarea></label
            >
            <fieldset>
                <legend>What will {persona.name} do?</legend>
                {#each worldEventChoices as option (option.id)}
                    <label class="event-option"
                        ><input type="radio" name={radioName} value={option.id} bind:group={choice} />
                        <span>{option.label}</span></label
                    >
                {/each}
            </fieldset>
            <label
                >In your own words (optional)<textarea rows="2" bind:value={response} maxlength={MAX_EVENT_RESPONSE}
                ></textarea></label
            >
            <div class="event-actions">
                <button type="submit" class="ew-primary" disabled={!situation.trim()}>Review decision</button>
            </div>
        </form>
    {/if}
</WorldDialog>

<style>
    .events {
        display: grid;
        gap: 8px;
    }
    header,
    .event-actions {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        flex-wrap: wrap;
    }
    header p {
        margin-top: 4px;
    }
    summary {
        overflow-wrap: anywhere;
        min-height: 44px;
        padding: 10px 0;
        cursor: pointer;
    }
    ol {
        display: grid;
        gap: 10px;
        margin: 4px 0 0;
        padding: 0;
        list-style: none;
    }
    li {
        display: grid;
        gap: 4px;
        padding: 10px 0;
        border-top: 1px solid var(--world-line, var(--risu-theme-borderc));
    }
    li strong,
    li p,
    .event-fields p {
        white-space: pre-wrap;
        overflow-wrap: anywhere;
    }
    li small {
        color: var(--world-muted, var(--risu-theme-textcolor2));
    }
    .event-fields {
        display: grid;
        gap: 12px;
    }
    label {
        display: grid;
        gap: 6px;
    }
    textarea {
        width: 100%;
        padding: 10px;
        resize: vertical;
        border: 1px solid var(--world-line, var(--risu-theme-borderc));
        border-radius: 8px;
        background: var(--world-canvas, var(--risu-theme-bgcolor));
    }
    fieldset {
        display: grid;
        gap: 3px;
        min-width: 0;
        overflow-wrap: anywhere;
    }
    .event-option {
        display: flex;
        align-items: center;
        min-height: 44px;
    }
    .event-actions {
        justify-content: flex-end;
    }
    textarea:focus-visible,
    summary:focus-visible {
        outline: 2px solid var(--world-mint, var(--risu-theme-selected));
        outline-offset: 2px;
    }
</style>
