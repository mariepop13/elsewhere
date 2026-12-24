<script lang="ts">
    import WorldEvents from './WorldEvents.svelte'
    import { createSocialFeed } from 'src/ts/social/socialFeed'
    import type { StoryWorld } from 'src/ts/social/eventRelationship'
    let { withClock = false }: { withClock?: boolean } = $props()
    const clock = $state({ nowMinutes: 0, paused: true, minutesPerTick: 15 })
    const world: StoryWorld = { personas: [], characters: [], worldWorkspace: { defaultHome: 'world' } }
    Object.assign(world.worldWorkspace!, { simulation: clock })
    const story = {
        world,
        generate: async () => { throw new Error('Unexpected generation') },
        identity: 'test',
        model: 'test',
        ready: false,
        language: 'en',
    }
    export function advance(minutes: number) {
        clock.nowMinutes += minutes
    }
    const feed = $state({ ...createSocialFeed(), enabled: true })
    let persona = $state({ id: 'test-a', name: 'Mira' })
    export function switchPersona() {
        persona = { id: 'test-b', name: 'Lou' }
    }
</script>

<WorldEvents {feed} {persona} active={true} story={withClock ? story : undefined} />
<output>{feed.worldEventJournal?.length ?? 0}</output>
