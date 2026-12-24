<script lang="ts">
    import { untrack } from 'svelte'
    import { advanceClock, availableClock, clockLabel, clockMode, clockModes, minutesPerDay, runRealTime, saveClock, selectClockMode, type ClockMode } from 'src/ts/social/worldSimulation'
    import type { WorldWorkspacePreferences } from 'src/ts/social/worldNavigation.svelte'

    let { world, active, quick = false }: { quick?: boolean; active: boolean; world: { worldWorkspace?: WorldWorkspacePreferences } } = $props()
    let custom = $state(30)
    let error = $state('')
    const clock = $derived(availableClock(world))
    const mode = $derived(clock && clockMode(clock))
    const names = { immersive: 'Immersive', 'real-time': 'Real-time', manual: 'Manual' }

    function select(next: ClockMode) {
        if (!clock || next === mode) return
        selectClockMode(world, next)
        error = ''
    }

    function advance(step: number) {
        if (!clock || mode !== 'manual') return
        try {
            saveClock(world, advanceClock(clock, step))
            error = ''
        } catch { error = 'Choose a whole number of minutes, from 1 to 43,200.' }
    }

    $effect(() => {
        const owner = world
        if (active && mode === 'real-time') return untrack(() => runRealTime(owner))
    })
</script>

<section class:ew-panel={!quick} class:quick aria-label={quick ? 'Clock controls' : 'World clock'}>
    {#if !quick}<h2>World clock</h2>{/if}
    {#if clock && mode}
        <p>{clockLabel(clock.nowMinutes)}</p>
        <div class="ew-actions" role="group" aria-label="Clock mode">
            {#each clockModes as option}
                <button class="ew-button" class:ew-primary={mode === option} aria-pressed={mode === option}
                    onclick={() => select(option)}>{names[option]}</button>
            {/each}
        </div>
        {#if mode === 'manual'}
            <p>Adjust story time here. Immersive resumes from this time.</p>
            <div class="ew-actions">
                <button class="ew-button" onclick={() => advance(60)}>+1 hour</button>
                <button class="ew-button" onclick={() => advance(minutesPerDay)}>+1 day</button>
                <label>Minutes <input type="number" min="1" max="43200" bind:value={custom} /></label>
                <button class="ew-button" disabled={!custom} onclick={() => advance(custom)}>Advance</button>
            </div>
        {:else if mode === 'real-time'}
            <p>This clock follows your device. Immersive and Manual resume at {clockLabel(clock.inactiveMinutes ?? clock.nowMinutes)}.</p>
        {:else}
            <p>Each new message takes a minute. Confirmed scenes move the story forward. Time stands still while you’re away.</p>
        {/if}
        {#if error}<p role="status">{error}</p>{/if}
    {:else}
        <p role="status">Saved world clock unavailable. No changes made.</p>
    {/if}
</section>

<style>
    .quick { display: grid; gap: 12px; }
    .quick > p:first-child { font-size: 1.25rem; font-weight: 600; font-variant-numeric: tabular-nums; }
    .quick .ew-actions { margin: 0; }
    .quick button { flex: 1 1 auto; justify-content: center; }
    .quick input { min-height: 44px; font-size: 16px; }
    .quick label { display: flex; align-items: center; gap: 8px; }

    input { width: 6rem; background: transparent; color: inherit; border: 1px solid currentColor; padding: .3rem; border-radius: .4rem; }
    .ew-actions { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; margin-block: .6rem; }
    button { min-height: 44px; }
    p { font-size: .9rem; line-height: 1.45; }
</style>
