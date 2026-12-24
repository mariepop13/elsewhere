<script lang="ts">
    import type { WorldEventEntry } from 'src/ts/social/worldEvents'
    import { MAX_EVENT_RESPONSE } from 'src/ts/social/worldEvents'
    import { followUpDue, type FollowUpAction } from 'src/ts/social/worldFollowUp'

    let { timeline, entry, now, save }: {
        entry: WorldEventEntry
        timeline: 'story' | 'real-time'
        now: number | undefined
        save: (action: FollowUpAction, note?: string) => void
    } = $props()
    let note = $state('')

    function deadline(minutes: number): string {
        const hour = Math.floor(minutes / 60) % 24
        return 'Day ' + (Math.floor(minutes / 1440) + 1) + ' · ' +
            String(hour).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0')
    }
</script>

{#if entry.followUp?.resolution}
    <p>Reminder completed · {entry.followUp.resolution}</p>
{:else if followUpDue(entry, now, timeline)}
    <strong>Reminder due</strong>
    <label>What happened next? (private)
        <textarea rows="2" bind:value={note} maxlength={MAX_EVENT_RESPONSE}></textarea>
    </label>
    <div>
        <button class="ew-button" onclick={() => save('postpone')}>Postpone 1 day</button>
        <button class="ew-button ew-primary" disabled={!note.trim()} onclick={() => save('resolve', note)}>Save and resolve</button>
    </div>
{:else if entry.followUp && Number.isSafeInteger(entry.followUp.dueMinutes)}
    <small>Private reminder · {deadline(entry.followUp.dueMinutes)} · {entry.followUp.timeline === 'real-time' ? 'Real-time' : 'Story time'}</small>
{:else if now !== undefined && !entry.followUp}
    <div>
        <span>Private reminder</span>
        <button class="ew-button" onclick={() => save('hour')}>In 1 hour</button>
        <button class="ew-button" onclick={() => save('day')}>In 1 day</button>
    </div>
{/if}

<style>
    div { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
    textarea { width: 100%; padding: 10px; background: var(--world-canvas, var(--risu-theme-bgcolor)); border: 1px solid var(--world-line, var(--risu-theme-borderc)); border-radius: 8px; }
    p { white-space: pre-wrap; overflow-wrap: anywhere; }
</style>
