<script lang="ts">
    import { onMount, type Snippet } from 'svelte'
    import { CalendarDays, ChevronDown, ChevronRight, Clock, Globe, LockKeyhole, MessageCircle, Moon, NotebookPen, PanelLeftClose, PanelLeftOpen, Settings, Sparkles, Sun, UserRound } from '@lucide/svelte'
    import type { SocialAuthor } from 'src/ts/social/socialFeed'
    import type { WorldPage, WorldConversationHeading } from 'src/ts/social/worldNavigation.svelte'
    import SocialAvatar from './SocialAvatar.svelte'
    import SocialBrand from './SocialBrand.svelte'
    import './worldShell.css'

    type Appearance = 'Dark' | 'Light' | 'System'
    interface Props {
        socialEnabled?: boolean
        page: WorldPage
        worldName: string
        you: SocialAuthor
        appearance: Appearance
        compact?: boolean
        unreadConversations?: number
        activeConversation?: WorldConversationHeading
        timeLabel?: string
        onTime?: () => void
        children: Snippet
        onNavigate: (page: WorldPage) => void
        onSetup: () => void
        onTheme: (appearance: Appearance) => void
        onProfile: () => void
    }

    let { socialEnabled = true, page, worldName, you, appearance, compact = false, unreadConversations = 0, activeConversation, timeLabel, onTime, children,
        onNavigate, onSetup, onTheme, onProfile }: Props = $props()
    let systemLight = $state(false)
    let sidebarCollapsed = $state(false)
    let light = $derived(appearance === 'Light' || (appearance === 'System' && systemLight))
    let privateConversation = $derived(page === 'Messages' && !!activeConversation)
    const destinations = [
        { page: 'Feed', label: 'World', icon: Globe },
        { page: 'Messages', label: 'Messages', icon: MessageCircle },
        { page: 'Events', label: 'Events', icon: CalendarDays },
        { page: 'Journal', label: 'Journal', icon: NotebookPen },
        { page: 'Profile', label: 'Profile', icon: UserRound },
        { page: 'Settings', label: 'Settings', icon: Settings },
    ] as const
    const navigation = $derived(socialEnabled ? destinations : destinations.filter(item =>
        item.page === 'Messages' || item.page === 'Profile' || item.page === 'Settings'
    ))
    let pageLabel = $derived(navigation.find(item => item.page === page)?.label ?? page)

    onMount(() => {
        const query = window.matchMedia('(prefers-color-scheme: light)')
        const update = () => systemLight = query.matches
        update()
        query.addEventListener('change', update)
        return () => query.removeEventListener('change', update)
    })
</script>

{#snippet navigationButtons()}
    {#each navigation as item}
        <button type="button" aria-current={page === item.page ? 'page' : undefined}
            aria-label={item.page === 'Messages' && unreadConversations ? `Messages, ${unreadConversations} unread conversations` : item.label}
            title={item.label} onclick={() => onNavigate(item.page)}>
            <item.icon size={20} aria-hidden="true" />
            <span class="world-shell-nav-label">{item.label}</span>
            {#if item.page === 'Messages' && unreadConversations}
                <span class="world-unread" aria-hidden="true">{unreadConversations}</span>
            {/if}
        </button>
    {/each}
{/snippet}

<section class="world-shell" class:world-shell-light={light} class:world-shell-compact={compact} class:world-shell-sidebar-collapsed={sidebarCollapsed} aria-label="Elsewhere world">
    <header class="world-shell-header">
        <div class="world-shell-brand"><SocialBrand /></div>
        <nav class="world-shell-breadcrumbs" aria-label="Breadcrumb">
            {#if socialEnabled}
            <button onclick={() => onNavigate('Feed')}>{worldName || 'Your world'}</button>
            <ChevronRight size={13} aria-hidden="true" />
            {/if}
            {#if privateConversation}
                <button onclick={() => onNavigate('Messages')}>Messages</button>
                <ChevronRight size={13} aria-hidden="true" />
                <span aria-current="page">{activeConversation?.name}</span>
            {:else}
                <span aria-current="page">{pageLabel}</span>
            {/if}
            {#if socialEnabled}<button class="world-shell-mobile-action world-shell-mobile-setup" onclick={onSetup} aria-label="Edit world setup"><Settings size={16} /><span>World</span></button>{/if}
            <button class="world-shell-mobile-action" onclick={onProfile} aria-label={`View profile for ${you.name}`}><SocialAvatar name={you.name} image={you.image} size={28} /></button>
        </nav>
        <div class="world-shell-header-actions">
            {#if socialEnabled && timeLabel}
                <button type="button" class="world-shell-clock" aria-haspopup="dialog" aria-label={`World clock, ${timeLabel}`}
                    onclick={onTime} disabled={!onTime}>
                    <Clock size={16} aria-hidden="true" />
                    <span>{timeLabel}</span>
                </button>
            {/if}
            {#if privateConversation}
                <span class="world-shell-private"><LockKeyhole size={13} aria-hidden="true" />Private conversation</span>
            {/if}
            <button class="world-shell-icon" aria-label={light ? 'Switch to dark appearance' : 'Switch to light appearance'} onclick={() => onTheme(light ? 'Dark' : 'Light')}>
                {#if light}<Moon size={18} />{:else}<Sun size={18} />{/if}
            </button>
        </div>
    </header>
    <div class="world-shell-body">
        <aside class="world-shell-sidebar" aria-label="Your world">
            <div class="world-shell-sidebar-top">
                {#if socialEnabled}<button type="button" class="world-shell-world-picker" onclick={onSetup}
                    title="Edit world setup" aria-label={`${worldName || 'Your world'} · Edit world setup`}><span class="world-shell-dot" aria-hidden="true"></span><span>{worldName || 'Your world'}</span><ChevronDown size={15} /></button>{/if}
                <button type="button" class="world-shell-sidebar-toggle" aria-controls="world-desktop-navigation" aria-expanded={!sidebarCollapsed}
                    aria-label={sidebarCollapsed ? 'Expand side menu' : 'Collapse side menu'} title={sidebarCollapsed ? 'Expand side menu' : 'Collapse side menu'}
                    onclick={() => sidebarCollapsed = !sidebarCollapsed}>
                    {#if sidebarCollapsed}<PanelLeftOpen size={20} aria-hidden="true" />{:else}<PanelLeftClose size={20} aria-hidden="true" />{/if}
                </button>
            </div>
            <nav id="world-desktop-navigation" class="world-shell-navigation" aria-label="World navigation">
                {@render navigationButtons()}
            </nav>
            {#if socialEnabled}<div class="world-shell-note"><Sparkles size={22} aria-hidden="true" /><p>Another life.<br />Little moments that feel real.</p><small>Your story unfolds here.</small></div>{/if}
            <button class="world-shell-person" onclick={onProfile} aria-label={`View profile for ${you.name}`}><SocialAvatar name={you.name} image={you.image} size={40} /><span><strong>{you.name}</strong><small>Your place in the world</small></span></button>
        </aside>
        <div class="world-shell-content">
            {@render children()}
        </div>
    </div>
    <nav class="world-shell-bottomnav" aria-label="Mobile world navigation">
        {@render navigationButtons()}
    </nav>
</section>

<style>
    .world-shell-clock {
        display: flex;
        align-items: center;
        gap: 6px;
        max-width: 240px;
        min-height: 40px;
        padding-inline: 10px;
        border: 1px solid var(--ew-native-line);
        border-radius: 10px;
        color: var(--risu-theme-textcolor);
        font-size: 12px;
    }
    .world-shell-clock :global(svg) { flex: none; }
    .world-shell-clock span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .world-shell-clock:enabled:hover { background: var(--risu-theme-selected); }
    @media (max-width: 860px) {
        .world-shell-clock { max-width: 128px; min-height: 44px; padding-inline: 7px; font-size: 11px; }
        .world-shell-nav-label { white-space: nowrap; }
    }
</style>
