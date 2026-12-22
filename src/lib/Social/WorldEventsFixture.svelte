<script lang="ts">
    import WorldEvents from './WorldEvents.svelte'
    import { createSocialFeed } from 'src/ts/social/socialFeed'
    const feed = $state({ ...createSocialFeed(), enabled: true })
    let persona = $state({ id: 'test-a', name: 'Mira' })
    export function switchPersona() {
        persona = { id: 'test-b', name: 'Lou' }
    }
</script>

<WorldEvents {feed} {persona} active={true} />
<output>{feed.worldEventJournal?.length ?? 0}</output>
