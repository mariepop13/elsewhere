<script lang="ts">
    import { v4 } from 'uuid'
    import { onDestroy, tick, untrack } from 'svelte'
    import { ArrowLeft, ArrowRight, Home, MessageCircle, Settings, X, ChevronDown, Sparkles, Sun, Moon, Plus } from '@lucide/svelte'
    import { get } from 'svelte/store'
    import { FeedGenerationGate } from 'src/ts/social/feedGenerationGate.svelte'
    import type { WorldEventGenerator } from 'src/ts/social/eventStory'
    import { ownsPublication } from 'src/ts/social/postOwnership'
    import { pullToRefresh } from 'src/ts/social/pullToRefresh'
    import { readWorldEvents } from 'src/ts/social/worldEvents'
    import { followUpDue, reminderTimeline, worldMinutes } from 'src/ts/social/reminderClock'
    import { availableClock, clockLabel, syncRealTime } from 'src/ts/social/worldSimulation'
    import WorldShell from './WorldShell.svelte'
    import WorldMessages from './WorldMessages.svelte'
    import { advanceScene } from 'src/ts/social/worldSimulation'
    import WorldSimulation from './WorldSimulation.svelte'
    import WorldEvents from './WorldEvents.svelte'
    import WorldKnowledge from './WorldKnowledge.svelte'
    import WorldDialog from './WorldDialog.svelte'
    import WorldGroupDetails from './WorldGroupDetails.svelte'
    import NativeSettings from '../Setting/Settings.svelte'
    import CharConfig from '../SideBars/CharConfig.svelte'
    import { importCharacter, exportChar } from 'src/ts/characterCards'
    import { importModule } from 'src/ts/process/modules'
    import { createNewGroup, createNewCharacter } from 'src/ts/characters'
    import { worldMemoryEngine } from 'src/ts/social/worldKnowledge'
    import { createWorldMessageReadState, worldUnreadConversationCount } from 'src/ts/social/worldMessages'
    import { CharConfigSubMenu, hypaV3ModalOpen } from 'src/ts/stores.svelte'
    import { showHypaV2Alert } from 'src/ts/alert'
    import type { NativeWorldTool } from 'src/ts/social/worldNavigation.svelte'
    import WorldPrivateConversation from './WorldPrivateConversation.svelte'
    import { worldNavigation, type WorldPage } from 'src/ts/social/worldNavigation.svelte'
    import { doingChat } from 'src/ts/process/index.svelte'
    import { changeChatTo } from 'src/ts/globalApi.svelte'
    import { changeChar } from 'src/ts/characters'
    import './socialWorld.css'
    import TokenBudgetControl from '../Setting/TokenBudgetControl.svelte'
    import SocialBrand from './SocialBrand.svelte'
    import SocialMentionInput from './SocialMentionInput.svelte'
    import SocialPostCard from './SocialPostCard.svelte'
    import SocialProfileDialog from './SocialProfileDialog.svelte'
    import { resolveCharacterProfile, resolveProfilePersona } from 'src/ts/social/characterProfile'
    import { addSocialComment, createSocialQuote, toggleSocialRepost, socialTimeline, ensureSocialHandles, socialTargets, type SocialTarget } from 'src/ts/social/socialInteractions'
    import { language } from 'src/lang'
    import { DBState, settingsOpen, SettingsMenuIndex, MobileGUI, MobileGUIStack, MobileSideBar, selectedCharID } from 'src/ts/stores.svelte'
    import { createSocialFeed, createSocialPost, socialPersonaAuthor, MAX_CAST, MAX_POST_LENGTH, MAX_PROFILE_LENGTH, SocialGeneration, eligibleSocialActors } from 'src/ts/social/socialFeed'
    import { generateWorldEvent, generateSocialPublication, generateSocialResponse, socialModelIdentity, socialModelSupported } from 'src/ts/social/socialProvider'
    import SocialAvatar from './SocialAvatar.svelte'
    import SocialWorldSetup from './SocialWorldSetup.svelte'
    import { applySocialSetup, type SocialSetupDraft } from 'src/ts/social/socialSetup'
    import { saveAsset } from 'src/ts/globalApi.svelte'
    import { alertRequestLogs } from 'src/ts/alert'
    import { SocialGenerationError } from 'src/ts/social/socialErrors'
    import { getSocialLimits, initializeSocialLimits, SOCIAL_CONTEXT_MIN, SOCIAL_CONTEXT_MAX, SOCIAL_RESPONSE_MIN, SOCIAL_RESPONSE_MAX } from 'src/ts/social/socialLimits'
    import { getModelInfo } from 'src/ts/model/modellist'

    if (!DBState.db.socialFeed) DBState.db.socialFeed = createSocialFeed()
    initializeSocialLimits(DBState.db.socialFeed)
    const emptyFeed = createSocialFeed()
    $effect(() => {
        if (!DBState.db.socialFeed) DBState.db.socialFeed = createSocialFeed()
        untrack(() => initializeSocialLimits(DBState.db.socialFeed))
    })
    let feed = $derived(DBState.db.socialFeed ?? emptyFeed)
    let copy = $derived(language.social)
    let limits = $derived.by(() => { try { return getSocialLimits(feed) } catch { return undefined } })
    let characters = $derived(DBState.db.characters.filter(character => character.type !== 'group'))
    let clockOpen = $state(false)
    let setupOpen = $state(false)
    let setupVersion = 0
    function openSetup() { closeProfile(); cancel(); setupVersion++; setupOpen = true }
    function closeSetup() { setupVersion++; setupOpen = false }
    async function saveSetup(draft: SocialSetupDraft, photo?: Uint8Array) {
        const current = feed
        const version = setupVersion
        const snapshot = JSON.stringify({ setup: current.setup, world: current.publicWorld, cast: current.cast })
        const image = photo ? await saveAsset(photo, '', 'png') : draft.you.image
        if (DBState.db.socialFeed !== current || version !== setupVersion || !setupOpen || snapshot !== JSON.stringify({ setup: current.setup, world: current.publicWorld, cast: current.cast })) throw new Error('Setup changed')
        cancel()
        applySocialSetup(current, { ...draft, you: { ...draft.you, image } })
        draft.you.image = image
        status = ''
    }
    onDestroy(() => setupVersion++)
    let composerInput = $state<HTMLTextAreaElement>()
    let page = $derived(worldNavigation.page)
    $effect(() => {
        if (DBState.db.socialFeed && !feed.enabled && (page === 'Feed' || page === 'Events' || page === 'Journal')) {
            worldNavigation.page = 'Messages'
            worldNavigation.conversationOpen = false
        }
    })

    function toggleSocialMode() {
        cancel()
        feed.enabled = !feed.enabled
        status = feed.enabled ? 'Social mode enabled.' : 'Social mode off. Your posts and journal are saved.'
    }
    let conversationOpen = $derived(worldNavigation.conversationOpen)
    let conversation = $derived(worldNavigation.conversation)
    let conversationCard = $derived(conversation ? DBState.db.characters.find(card => card.chaId === conversation?.characterId) : undefined)
    $effect(() => {
        const card = DBState.db.characters[$selectedCharID], chat = card?.chats[card.chatPage]
        if (conversation && card?.chaId === conversation.characterId && chat?.id && chat.id !== conversation.chatId) {
            worldNavigation.conversation = { characterId: card.chaId, chatId: chat.id }
            knowledgeOpen = false; groupOpen = false
        }
    })
    let conversationHeading = $derived(conversationOpen && page === 'Messages' && conversationCard ? { characterId: conversationCard.chaId, name: conversationCard.name, image: conversationCard.image } : undefined)
    let knowledgeOpen = $state(false)
    let groupOpen = $state(false)
    $effect(() => {
        DBState.db; conversation?.characterId; conversation?.chatId; page; conversationOpen
        return () => { knowledgeOpen = false; groupOpen = false }
    })
    let nativePanel = $state<'settings' | 'character' | undefined>()
    let nativeCharacterOwner: { db: typeof DBState.db; card: typeof DBState.db.characters[number] } | undefined = $state()
    $effect.pre(() => {
        if (nativePanel !== 'character') return
        const card = DBState.db.characters[$selectedCharID]
        if (!nativeCharacterOwner || DBState.db !== nativeCharacterOwner.db || card !== nativeCharacterOwner.card || card?.trashTime) {
            nativePanel = undefined
            nativeCharacterOwner = undefined
        }
    })
    const emptyReadState = createWorldMessageReadState()
    const readState = $derived(DBState.db.worldWorkspace?.messageReadState ?? emptyReadState)
    const unreadConversations = $derived(worldUnreadConversationCount(readState))
    $effect(() => { worldNavigation.conversationObscured = !!profileId || clockOpen || setupOpen || !!nativePanel || $settingsOpen || knowledgeOpen || groupOpen })
    function openSettings(index = -1) { if (get(doingChat)) { status = 'Finish or stop the current chat request before changing settings.'; return }; cancel(); SettingsMenuIndex.set(index); nativePanel = 'settings' }
    async function openNativeTool(kind: NativeWorldTool, characterId: string, chatId?: string) {
        if (get(doingChat)) { status = 'Finish or stop the current request before opening native editors.'; return }
        if (!await openMessage(characterId, chatId)) return
        if (worldNavigation.conversation?.characterId !== characterId || (chatId && worldNavigation.conversation.chatId !== chatId)) return
        const card = DBState.db.characters[get(selectedCharID)], chat = card?.chats[card.chatPage]
        if (!chat) return
        if (kind === 'settings') { openSettings(8); return }
        const memoryEngine = worldMemoryEngine(DBState.db)
        if (kind === 'memory' && memoryEngine === 'Hanurai') { openSettings(2); return }
        if (kind === 'memory' && memoryEngine === 'Hypa V3') {
            if (!chat.hypaV3Data) { status = 'No Hypa V3 summaries saved in this story yet.'; return }
            hypaV3ModalOpen.set(true); return
        }
        if (kind === 'memory' && memoryEngine === 'Hypa V2') {
            chat.hypaV2Data ??= { lastMainChunkID: 0, mainChunks: [], chunks: [] }
            showHypaV2Alert(); return
        }
        CharConfigSubMenu.set(kind === 'lorebook' ? 3 : kind === 'memory' ? 2 : 0)
        nativeCharacterOwner = { db: DBState.db, card }
        nativePanel = 'character'
    }
    let recent = $state(false)
    let audience = $state<'Public' | 'My circle'>('Public')
    let profileId = $state('')
    let profileChatId = $state<string | undefined>()
    let profileOwner = $state<typeof DBState.db | undefined>()
    let profileFeedOwner = $state<typeof feed | undefined>()
    let quoteOpen = $state(false)
    let quoteDialog = $state<HTMLDialogElement>()
    let systemLight = $state(false)
    let authorChoice = $state(-1)
    let personaAuthor = $derived(socialPersonaAuthor(DBState.db.personas, DBState.db.selectedPersona, authorChoice, { name: DBState.db.username, image: DBState.db.userIcon }))
    let author = $derived(authorChoice === -1 && feed.setup ? feed.setup.you : personaAuthor)
    const advanced = $derived(feed.preferences?.immersive === false)
    const clock = $derived(availableClock(DBState.db))
    const deletionAuthor = $derived.by(() => {
        const matches = DBState.db.personas.filter(persona => persona.id === author.id)
        return matches.length === 1 || (!matches.length && author === feed.setup?.you) ? author : null
    })
    let incoming = $state('')
    $effect(() => {
        feed
        author.id
        page
        incoming = ''
    })
    let targets = $derived(socialTargets(feed, author))
    let profile = $derived(profileOwner === DBState.db ? (profileId.startsWith('character:') ? resolveCharacterProfile(feed, DBState.db.characters, profileId.slice('character:'.length)) ?? targets.find(target => target.id === profileId) : targets.find(target => target.id === profileId)) : undefined)
    let profilePersona = $derived(resolveProfilePersona(DBState.db, profile?.characterId, profileChatId))
    $effect(() => {
        if (profileOwner && (profileOwner !== DBState.db || profileFeedOwner !== feed || (profileChatId && (page !== 'Messages' || !conversationOpen || conversation?.chatId !== profileChatId || `character:${conversation?.characterId}` !== profileId)))) closeProfile()
    })
    let refreshVersion = $state(0)
    let refreshLabel = $state('')
    let refreshTimer: ReturnType<typeof setTimeout> | undefined
    const canRefresh = $derived(!worldNavigation.conversationObscured && (
        (page === 'Messages' && !conversationOpen) ||
        (feed.enabled && (page === 'Feed' || page === 'Events' || page === 'Journal'))
    ))
    let timeline = $derived.by(() => {
        refreshVersion
        return socialTimeline(feed, recent ? 'public' : 'circle')
    })

    function showRefresh(label: string) {
        clearTimeout(refreshTimer)
        refreshLabel = label
    }

    function refreshLocal() {
        if (!canRefresh || document.querySelector('dialog[open]')) return
        if (feed.enabled) syncRealTime(DBState.db)
        refreshVersion++
        const now = worldMinutes(DBState.db.worldWorkspace)
        const due = feed.enabled ? readWorldEvents(feed, author.id).filter(entry => followUpDue(entry, now, reminderTimeline(DBState.db.worldWorkspace))).length : 0
        const summary = [
            page === 'Feed' ? `${timeline.length} in feed` : '',
            unreadConversations ? `${unreadConversations} unread chats` : '',
            due ? `${due} reminders due` : '',
        ].filter(Boolean)
        showRefresh(['Up to date', ...summary].join(' · '))
        refreshTimer = setTimeout(() => showRefresh(''), 2000)
    }

    function enablePull(node: HTMLElement) {
        $effect(() => {
            page
            feed
            author.id
            showRefresh('')
            if (!canRefresh) return
            const gesture = pullToRefresh(node, { show: showRefresh, refresh: refreshLocal })
            return () => {
                clearTimeout(refreshTimer)
                gesture.destroy()
            }
        })
    }
    let light = $derived(feed.preferences?.appearance === 'Light' || (feed.preferences?.appearance === 'System' && systemLight))
    $effect(() => {
        const authors = targets
        const current = feed
        untrack(() => {
            ensureSocialHandles(current, authors)
            current.preferences ??= { appearance: 'Dark', compact: false }
            current.commentDrafts ??= {}
            for (const post of current.posts) current.commentDrafts[post.id] ??= { text: '' }
        })
    })
    $effect(() => {
        const query = window.matchMedia('(prefers-color-scheme: light)')
        const update = () => systemLight = query.matches
        update(); query.addEventListener('change', update)
        return () => query.removeEventListener('change', update)
    })
    $effect(() => { if (quoteOpen) { if (!quoteDialog?.open) quoteDialog?.showModal() } else if (quoteDialog?.open) quoteDialog.close() })
    function closeNativePanel() {
        nativePanel = undefined
        nativeCharacterOwner = undefined
        settingsOpen.set(false)
    }
    function navigate(next: WorldPage) {
        // Native settings bind directly to the database. Leaving this panel
        // preserves those values and the separately persisted world/chat drafts.
        if (nativePanel === 'settings' || get(settingsOpen)) closeNativePanel()
        cancel()
        closeProfile()
        worldNavigation.page = next
        if (next === 'Messages') worldNavigation.conversationOpen = get(doingChat) && !!conversation
        status = ''
    }

    function showProfile(target: SocialTarget) { openProfile(target.id) }
    function openProfile(id: string, chatId?: string) { profileOwner = DBState.db; profileFeedOwner = feed; profileChatId = chatId; profileId = id }
    function closeProfile() { profileId = ''; profileChatId = undefined; profileOwner = undefined; profileFeedOwner = undefined }
    async function openMessage(id: string, chatId?: string) {
        const index = DBState.db.characters.findIndex(character => character.chaId === id)
        if (index < 0) { status = 'This character is no longer in your library.'; return }
        if (get(doingChat)) {
            const active = DBState.db.characters[get(selectedCharID)], activeChat = active?.chats[active.chatPage]
            if (active?.chaId === id && activeChat?.id && (!chatId || chatId === activeChat.id)) {
                worldNavigation.conversation = { characterId: id, chatId: activeChat.id }
                worldNavigation.page = 'Messages'; worldNavigation.conversationOpen = true; profileId = ''
                return true
            }
            status = 'Finish or stop the current chat request before switching conversations.'; return
        }
        cancel()
        const database = DBState.db, cards = database.characters, version = generationVersion
        try { await changeChar(index) } catch { status = 'Could not restore this conversation. Your existing conversation was kept.'; return }
        if (DBState.db !== database || database.characters !== cards || version !== generationVersion || database.characters[index]?.chaId !== id) return
        if (get(selectedCharID) !== index) { status = 'Finish the current chat request before opening this conversation.'; return }
        if (chatId) { if (!cards[index].chats.some(chat => chat.id === chatId)) { status = 'This conversation version is no longer available.'; return }; changeChatTo(chatId) }
        const selectedChat = cards[index].chats[cards[index].chatPage]
        if (!selectedChat) { status = 'This conversation is not available yet.'; return }
        selectedChat.id ??= v4()
        profileId = ''
        worldNavigation.conversation = { characterId: id, chatId: selectedChat.id }
        worldNavigation.page = 'Messages'
        worldNavigation.conversationOpen = true
        knowledgeOpen = false; groupOpen = false
        return true
    }
    async function createConversationVersion(characterId: string) {
        if (get(doingChat)) { status = 'Finish or stop the current chat request before creating a conversation version.'; return }
        cancel()
        const db = DBState.db, version = generationVersion
        const index = db.characters.findIndex(card => card.chaId === characterId)
        if (index < 0) return
        try { await changeChar(index) } catch { status = 'Could not restore this conversation. Your existing conversation was kept.'; return }
        if (DBState.db !== db || generationVersion !== version || get(selectedCharID) !== index) return
        const card = db.characters[index]
        if (card?.chaId !== characterId) return
        const id = v4()
        card.chats.push({ id, name: `Version ${card.chats.length + 1}`, message: [], localLore: [], note: '', fmIndex: -1 })
        await openMessage(characterId, id)
    }
    function beginQuote(id: string) {
        if (feed.quoteDraft?.postId !== id) feed.quoteDraft = { postId: id, text: '' }
        quoteOpen = true
    }
    function publishQuote(event: SubmitEvent) {
        event.preventDefault()
        const draft = feed.quoteDraft, source = feed.posts.find(post => post.id === draft?.postId)
        if (!source || !draft?.text.trim()) { status = 'The original post is no longer available.'; return }
        try { cancel(); feed.posts.unshift(createSocialQuote(author, draft.text, source, audience === 'My circle' ? feed.cast.map(actor => actor.characterId) : undefined)); feed.quoteDraft = undefined; quoteOpen = false; status = 'Quote posted.' } catch { status = 'Choose a valid post and at least one character for a circle audience.' }
    }
    function comment(id: string, text: string, parentId?: string): boolean {
        const post = feed.posts.find(post => post.id === id)
        if (!post) return false
        try { cancel(); addSocialComment(post, author, text, parentId); status = 'Comment added.'; return true } catch { status = ''; return false }
    }
    function removePost(id: string) {
        const matches = feed.posts.filter(post => post.id === id)
        if (matches.length !== 1 || !ownsPublication(matches[0], deletionAuthor)) return
        cancel(); feed.posts = feed.posts.filter(post => post.id !== id)
        if (feed.commentDrafts) delete feed.commentDrafts[id]
        status = 'Post deleted.'
    }
    async function sourcePost(id: string) { navigate('Feed'); recent = true; await tick(); document.getElementById(`social-post-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }
    let publisherId = $state('')
    let busyPost = $state('')
    let status = $state('')
    const generation = new SocialGeneration()
    const feedGeneration = new FeedGenerationGate()
    let generationVersion = 0
    let supported = $derived(socialModelSupported())
    let modelName = $derived(DBState.db.aiModel === 'openrouter' ? DBState.db.openrouterRequestModel || getModelInfo(DBState.db.aiModel).name : DBState.db.aiModel === 'reverse_proxy' ? DBState.db.customProxyRequestModel || getModelInfo(DBState.db.aiModel).name : getModelInfo(DBState.db.aiModel).name)

    function openModelSettings() { openSettings(1) }
    let libraryImportStatus = $state('')
    let libraryImportBusy = $state(false)
    async function importLibraryResource(kind?: 'lorebook') {
        if (libraryImportBusy) return
        libraryImportBusy = true
        libraryImportStatus = ''
        const known = new Set(DBState.db.modules.map(module => module?.id))
        try {
            await importModule(kind)
            const added = DBState.db.modules.find(module => module && !known.has(module.id))
            if (added) libraryImportStatus = `${added.name} added to Modules. It was not enabled automatically.`
        } catch (error) {
            console.error('Could not read the selected Library file', error)
            libraryImportStatus = 'Could not read the selected file.'
        } finally {
            libraryImportBusy = false
        }
    }
    let selectedPublisher = $derived(feed.cast.find(actor => actor.characterId === publisherId))
    let selectionIdentity = $derived(socialModelIdentity())
    let profilesReady = $derived(feed.cast.length > 0 && feed.cast.every(actor => actor.publicProfile.trim()))

    const eventModelReady = $derived(feed.enabled && supported && !!limits &&
        !$doingChat && !$settingsOpen && !setupOpen && !nativePanel)

    const feedModelReady = $derived(page === 'Feed' && eventModelReady)
    // Keep the story prop stable while the event owns the generation slot.
    const eventReady = $derived(eventModelReady && !feedGeneration.blockedFor('event'))
    const generateFeedEvent: WorldEventGenerator = async (messages, signal, budgets) => {
        const lease = eventModelReady && !signal.aborted && feedGeneration.acquire('event')
        if (!lease) throw new Error('Feed generation unavailable')
        try {
            const requestSignal = AbortSignal.any([signal, lease.signal])
            const result = await generateWorldEvent(messages, requestSignal, budgets)
            requestSignal.throwIfAborted()
            return result
        } finally {
            lease.release()
        }
    }

    function cancel() {
        feedGeneration.cancel()
        generationVersion++
        generation.cancel()
        busyPost = ''
    }
    onDestroy(cancel)

    function publish(event: SubmitEvent) {
        event.preventDefault()
        if (!feed.draft.trim() || feed.draft.trim().length > MAX_POST_LENGTH) return
        if (audience === 'My circle' && !feed.cast.length) { status = 'Add at least one character to your circle first.'; return }
        cancel()
        const post = createSocialPost(author, feed.draft)
        if (audience === 'My circle') post.visibleToActorIds = feed.cast.map(actor => actor.characterId)
        feed.posts.unshift(post)
        advanceScene(DBState.db, 10)
        feed.draft = ''
        status = 'Your post is in the world.'
    }

    async function react(postId: string) {
        if (!feedModelReady || !profilesReady) return
        const lease = feedGeneration.acquire('legacy')
        if (!lease) return
        const current = feed
        const personaId = author.id
        const modelSelection = selectionIdentity
        const interfaceLanguage = DBState.db.language
        const version = ++generationVersion
        busyPost = postId
        status = ''
        try {
            const result = await generation.generate(current, postId, generateSocialResponse,
                () => !lease.signal.aborted && feedModelReady && author.id === personaId &&
                    DBState.db.socialFeed === current && selectionIdentity === modelSelection && DBState.db.language === interfaceLanguage, undefined, interfaceLanguage)
            if (version === generationVersion) status = result === 'cancelled' ? copy.cancelled : result === 'saved' ? copy.done : ''
        } catch (error) {
            if (version === generationVersion) {
                if (error instanceof SocialGenerationError) {
                    const messages = { request_error: copy.requestFailed, invalid_response: copy.invalidResponse, incomplete_response: copy.incompleteResponse, empty_response: copy.emptyResponse, invalid_limits: copy.invalidLimits, context_limit: copy.contextExceeded }
                    status = `${messages[error.code]}${error.reason ? ` ${copy.validationReasons[error.reason]}` : ''}${error.status ? ` (${copy.requestStatus} ${error.status})` : ''} ${copy.postKept}`
                } else status = copy.failed
            }
        } finally {
            lease.release()
            if (version === generationVersion) busyPost = ''
        }
    }

    async function publishCharacter() {
        if (!feedModelReady || !selectedPublisher?.publicProfile.trim()) return
        const lease = feedGeneration.acquire('legacy')
        if (!lease) return
        const current = feed
        const personaId = author.id
        const modelSelection = selectionIdentity
        const interfaceLanguage = DBState.db.language
        const actorId = publisherId
        const version = ++generationVersion
        busyPost = 'publication'
        status = ''
        try {
            const result = await generation.publish(current, actorId, generateSocialPublication,
                () => !lease.signal.aborted && feedModelReady && author.id === personaId &&
                    DBState.db.socialFeed === current && selectionIdentity === modelSelection && publisherId === actorId && DBState.db.language === interfaceLanguage, undefined, interfaceLanguage)
            if (version === generationVersion) status = result === 'saved' ? copy.postPublished : result === 'cancelled' ? copy.cancelled : ''
        } catch (error) {
            if (version === generationVersion) {
                if (error instanceof SocialGenerationError) {
                    const messages = { request_error: copy.requestFailed, invalid_response: copy.invalidResponse, incomplete_response: copy.incompleteResponse, empty_response: copy.emptyResponse, invalid_limits: copy.invalidLimits, context_limit: copy.contextExceeded }
                    status = `${messages[error.code]}${error.reason ? ` ${copy.validationReasons[error.reason]}` : ''}${error.status ? ` (${copy.requestStatus} ${error.status})` : ''} ${copy.postKept}`
                } else status = copy.failed
            }
        } finally {
            lease.release()
            if (version === generationVersion) busyPost = ''
        }
    }

</script>

<section class="social-world" class:ew-light={light} class:ew-compact={feed.preferences?.compact} aria-label="Elsewhere social world">
    <SocialWorldSetup open={setupOpen} {feed} author={personaAuthor}
        personas={DBState.db.personas.map((persona, index) => ({ id: persona.id ?? `persona:${index}`, name: persona.name, image: persona.icon }))}
        characters={characters.map(card => ({ id: card.chaId, name: card.name, image: card.image }))}
        onclose={closeSetup} onsave={saveSetup} />
    <div class="world-workspace" class:world-hidden={setupOpen}>
        <WorldShell socialEnabled={feed.enabled} {page} timeLabel={clock ? clockLabel(clock.nowMinutes) : undefined} onTime={() => clockOpen = true} worldName={feed.setup?.title || 'Your world'} you={author}
            appearance={feed.preferences?.appearance ?? 'Dark'} compact={feed.preferences?.compact}
            activeConversation={conversationHeading} {unreadConversations} onNavigate={navigate} onSetup={openSetup}
            onTheme={appearance => { (feed.preferences ??= {}).appearance = appearance }}
            onProfile={() => openProfile(author.id)}>
            <WorldDialog title="World clock" bind:open={clockOpen}
                active={feed.enabled && !setupOpen && !nativePanel && !$settingsOpen} resetKey={DBState.db}>
                {#if clockOpen}
                    <WorldSimulation world={DBState.db} active={false} quick />
                {/if}
            </WorldDialog>
            <div class="world-page-layout" use:enablePull class:pull-enabled={canRefresh}>
                {#if canRefresh}
                    <button type="button" class="refresh-command" onclick={refreshLocal}>Refresh local updates</button>
                    <div role="status" class="refresh-label" aria-atomic="true">{refreshLabel}</div>
                {/if}
                <div class="world-status-slot" class:has-status={Boolean(status || incoming)}>
                    <p role="status" class="ew-status world-status">{#if incoming}<button class="ew-button" onclick={() => navigate('Messages')}>New message from {incoming}</button>{:else}{status}{/if}</p>
                </div>
            <div class="world-page-scroll" class:world-hidden={page !== 'Feed'}><div class="ew-page">
                {#if feed.enabled}
                    <div class="ew-columns"><div class="ew-feed-column">
                        <div class="ew-tabs" aria-label="Feed order"><button aria-pressed={!recent} onclick={() => recent = false}>For you</button><button aria-pressed={recent} onclick={() => recent = true}>Recent</button><small>{recent ? 'All public history' : 'Life around your current circle'}</small></div>
                        <form class="ew-composer" onsubmit={publish}><div class="ew-composer-body"><button class="ew-avatar-button" aria-label="Your profile" onclick={() => openProfile(author.id)}><SocialAvatar name={author.name} image={author.image} size={42} /></button><SocialMentionInput bind:value={feed.draft} bind:input={composerInput} {targets} label="Write a post" placeholder={`What's new in your world, ${author.name}? Try @someone`} maxlength={MAX_POST_LENGTH} rows={2} /></div><div class="ew-composer-footer"><select aria-label="Post audience" bind:value={audience}><option>Public</option><option>My circle</option></select><select aria-label="Post as" bind:value={authorChoice}><option value={-1}>{feed.setup?.you.name ?? DBState.db.username}</option>{#each DBState.db.personas as persona, index}<option value={index}>{persona.name}</option>{/each}</select><small>{feed.draft.length}/{MAX_POST_LENGTH}</small><button class="ew-button ew-primary" type="submit" disabled={!feed.draft.trim()}>Post <ArrowRight size={15} /></button></div></form>
                        {#if feed.quoteDraft}<button class="ew-button" onclick={() => quoteOpen = true}>Resume quote draft</button>{/if}
                        {#if !timeline.length}<div class="ew-empty"><h2>A story waiting to happen.</h2><p>Share a first moment, or invite a character to publish. Your world starts with your choices.</p><button class="ew-button" onclick={openSetup}>{feed.setup ? 'Edit world setup' : 'Set up your world'}</button></div>{/if}
                        {#each timeline as entry (entry.id)}
                            {#if entry.post}
                                <SocialPostCard {advanced} {deletionAuthor} post={entry.post} repost={entry.repost} {targets} you={author} reposted={!!feed.reposts?.some(repost => repost.postId === entry.post?.id && repost.author.id === author.id)} repostCount={feed.reposts?.filter(repost => repost.postId === entry.post?.id).length ?? 0}
                                    activity={{ source: { feed, post: entry.post, personaId: author.id, language: DBState.db.language, identity: selectionIdentity, ready: feedModelReady }, generate: generateSocialResponse, gate: feedGeneration }}
                                    draft={feed.commentDrafts?.[entry.post.id] ?? { text: '' }} busy={busyPost === entry.post.id} canGenerate={!feedGeneration.busy && feedModelReady && profilesReady} eligible={eligibleSocialActors(feed, entry.post).length} maxResponse={limits?.maxResponse}
                                    onprofile={showProfile} onrepost={() => { if (entry.post) status = toggleSocialRepost(feed, entry.post.id, author) ? 'Reposted to your feed.' : 'Repost removed.' }} onquote={() => entry.post && beginQuote(entry.post.id)}
                                    oncomment={(text, parentId) => entry.post ? comment(entry.post.id, text, parentId) : false} onreact={() => entry.post && react(entry.post.id)} oncancel={() => { cancel(); status = copy.cancelled }} ondelete={() => entry.post && removePost(entry.post.id)} />
                            {:else}<article class="ew-post"><p class="ew-repost-note">{entry.repost?.author.name} reposted</p><p class="ew-muted">The original post is no longer available.</p><button class="ew-button" onclick={() => feed.reposts = feed.reposts?.filter(repost => repost.id !== entry.repost?.id)}>Remove repost</button></article>{/if}
                        {/each}
                        {#if advanced}<div class="ew-panel"><h2 class="ew-post-name">Invite a character post</h2><p class="ew-muted" style="font-size:12px;margin:8px 0">On your request only, using the public world and visible feed.</p><div class="ew-actions"><select aria-label="Publication author" bind:value={publisherId} onchange={cancel}><option value="">Choose a character</option>{#each feed.cast as actor (actor.characterId)}<option value={actor.characterId}>{actor.name}</option>{/each}</select>{#if busyPost === 'publication'}<button class="ew-button" onclick={() => { cancel(); status = copy.cancelled }}>Cancel</button>{:else}<button class="ew-button" disabled={feedGeneration.busy || !feedModelReady || !selectedPublisher?.publicProfile.trim()} onclick={publishCharacter}><Sparkles size={15} />Invite a post</button>{/if}</div><p class="ew-context-note">Up to {limits?.maxResponse ?? '—'} tokens. {copy.budgetCost}</p>{#if !profilesReady}<button class="ew-neighbor-link" onclick={openSetup}>Add public character profiles <ArrowRight size={15} /></button>{/if}{#if !supported}<p class="ew-context-note">{copy.unsupported}</p>{/if}</div>
                    {/if}</div><aside class="ew-context-column" aria-label="Your world">
                        <div class="ew-world-card"><span class="ew-eyebrow">YOUR LITTLE CORNER OF THE WORLD</span><svg viewBox="0 0 260 130" role="img" aria-label="An imaginary neighborhood"><path d="M0 112 Q65 94 130 107 T260 109 V127 H0Z" fill="currentColor" opacity=".2"/><path d="M100 113 V63 L127 43 L153 63 V113Z" fill="currentColor" opacity=".25"/><path d="M77 113 V79 H102 V113 M151 113 V76 H181 V113" fill="currentColor" opacity=".35"/><path d="M117 111 V92 H135 V111 M113 65 H122 V76 H113Z M133 65 H142 V76 H133Z M33 109 V79 M221 109 V78" fill="currentColor" opacity=".65"/><circle cx="33" cy="65" r="20" fill="currentColor" opacity=".15"/><circle cx="221" cy="61" r="22" fill="currentColor" opacity=".15"/><path d="M189 18 L192 26 L200 29 L192 32 L189 40 L186 32 L178 29 L186 26Z" fill="currentColor" opacity=".6"/></svg><h2>{feed.setup?.title || 'Your social world'}</h2><p>{feed.publicWorld ? feed.publicWorld.slice(0, 160) : 'Ordinary days make the best stories.'}</p><footer>● {feed.cast.length} {feed.cast.length === 1 ? 'neighbor' : 'neighbors'} in your circle</footer></div>
                        <div class="ew-panel ew-neighbors"><h2>Familiar faces</h2>{#each feed.cast as actor (actor.characterId)}<button class="ew-neighbor" onclick={() => openProfile(`character:${actor.characterId}`)}><SocialAvatar name={actor.name} image={actor.image} size={36} /><span><strong>{actor.name}</strong><small>{actor.publicProfile || 'Add a public profile'}</small></span><ArrowRight size={14} /></button>{/each}{#if !feed.cast.length}<p class="ew-muted">Choose a few familiar faces to begin.</p>{/if}</div><p class="ew-context-note">A fictional world. A story that feels like you.<br />Private chats stay private.</p>
                    </aside></div>
                {/if}
            </div></div>
            {#if page === 'Events' || page === 'Journal'}
                <div class="world-page-scroll"><div class="ew-page">
                    {#if feed.enabled}
                        {#key page}
                            <WorldEvents {advanced} section={page} onIncoming={name => incoming = name} {feed} persona={author} story={{ world: DBState.db, generate: generateFeedEvent, identity: selectionIdentity, language: DBState.db.language, model: modelName, ready: eventReady }} active={!setupOpen && !nativePanel} />
                        {/key}
                    {:else}
                        <button class="ew-button" onclick={() => navigate('Feed')}>Enable social mode in World</button>
                    {/if}
                </div></div>
            {:else if page === 'Profile'}
                {@const postCount = feed.posts.filter(post => post.author.id === author.id).length}
                <div class="world-page-scroll"><div class="ew-page">
                    <div class="ew-panel">
                        <SocialAvatar name={author.name} image={author.image} size={60} />
                        <h2>{author.name}</h2>
                        <p>{postCount} {postCount === 1 ? 'post' : 'posts'}</p>
                        <button class="ew-button" onclick={() => openProfile(author.id)}>View profile</button>
                    </div>
                    <div class="ew-panel ew-neighbors">
                        <h2>Your circle</h2>
                        {#each feed.cast as actor (actor.characterId)}
                            <button class="ew-neighbor" onclick={() => openProfile('character:' + actor.characterId)}>{actor.name}</button>
                        {/each}
                    </div>
                </div></div>
            {/if}
            <div class="world-page-scroll" class:world-hidden={page !== 'Messages' || conversationOpen}>
                <WorldMessages {refreshVersion} advanced={feed.enabled && advanced} onOpenConversation={openMessage} activeConversation={conversation} {readState} />
            </div>
            {#if conversation}
                {#key `${conversation.characterId}:${conversation.chatId}`}
                    <div class="world-private-page" class:world-hidden={page !== 'Messages' || !conversationOpen}>
                        <WorldPrivateConversation {conversation} {readState} visible={!setupOpen && page === 'Messages' && conversationOpen} onBack={() => worldNavigation.conversationOpen = false}
                            onProfile={DBState.db.characters.find(card => card.chaId === conversation?.characterId)?.type !== 'group' ? () => { if (conversation) openProfile(`character:${conversation.characterId}`, conversation.chatId) } : undefined}
                            onKnowledge={() => knowledgeOpen = !knowledgeOpen} onGroup={() => groupOpen = !groupOpen}
                            onOpenVariant={chatId => { if (conversation) return openMessage(conversation.characterId, chatId) }} onNewVariant={() => { if (conversation) return createConversationVersion(conversation.characterId) }} />
                        <WorldDialog bind:open={knowledgeOpen} title="Memory & knowledge" active={!setupOpen && page === 'Messages' && conversationOpen} resetKey={DBState.db}>
                            {#if knowledgeOpen}<WorldKnowledge scope="private" characterId={conversation.characterId} chatId={conversation.chatId} onOpenNativeTool={(kind, characterId, chatId) => { knowledgeOpen = false; return openNativeTool(kind, characterId, chatId) }} onOpenModelSettings={() => { knowledgeOpen = false; openSettings(2) }} />{/if}
                        </WorldDialog>
                        <WorldDialog bind:open={groupOpen} title="Group details" active={!setupOpen && page === 'Messages' && conversationOpen} resetKey={DBState.db}>
                            {#if groupOpen}<WorldGroupDetails characterId={conversation.characterId}/>{/if}
                        </WorldDialog>
                    </div>
                {/key}
            {/if}
            <div class="world-page-scroll" class:world-hidden={page !== 'Library'}><div class="ew-page ew-settings">
                <div class="ew-panel"><h1>Your library</h1><p>Your native character cards, groups and personas.</p><div class="ew-actions"><button class="ew-button" disabled={$doingChat} onclick={importCharacter}>Import character cards</button><button class="ew-button" disabled={$doingChat || libraryImportBusy} onclick={() => importLibraryResource()}>Import module</button><button class="ew-button" disabled={$doingChat || libraryImportBusy} onclick={() => importLibraryResource('lorebook')}>Import lorebook</button><button class="ew-button" disabled={$doingChat} onclick={createNewCharacter}>New character</button><button class="ew-button" disabled={$doingChat} onclick={createNewGroup}>New group</button><button class="ew-button" onclick={() => openSettings(12)}>Manage personas</button></div>{#if libraryImportStatus}<p role="status">{libraryImportStatus}</p>{/if}</div>
                {#each DBState.db.characters.filter(card => !card.trashTime) as card (card.chaId)}<div class="ew-panel"><div class="ew-neighbor"><SocialAvatar name={card.name} image={card.image} size={42}/><strong>{card.name}</strong><small>{card.type === 'group' ? 'Group' : 'Character card'}</small></div><div class="ew-actions"><button class="ew-button" onclick={() => openMessage(card.chaId)}>Messages</button><button class="ew-button" disabled={$doingChat} onclick={() => openNativeTool('character', card.chaId, card.chats[card.chatPage]?.id)}>Edit native card</button>{#if card.type !== 'group'}<button class="ew-button" onclick={() => exportChar(DBState.db.characters.findIndex(candidate => candidate.chaId === card.chaId))}>Export card</button>{/if}</div></div>{/each}
            </div></div>
            <div class="world-page-scroll" class:world-hidden={page !== 'Settings'}><div class="ew-page ew-preferences">
                <div class="ew-panel">
                    <h2>Experience</h2>
                    <div class="ew-actions">
                        <button class="ew-button" onclick={() => navigate('Library')}>Library</button>
                        <button class="ew-button" onclick={toggleSocialMode}>
                            {feed.enabled ? 'Disable social mode' : 'Enable social mode'}
                        </button>
                    </div>
                    {#if feed.enabled}
                    <div class="ew-immersion">
                        <label class="ew-switch"><input type="checkbox" checked={!advanced}
                        onchange={event => { (feed.preferences ??= {}).immersive = event.currentTarget.checked }} />Immersive mode</label>
                        <p>Characters can message you after a confirmed event. Turn off immersion for manual story and relationship tools.</p>
                    </div>
                    {/if}
                </div>
                {#if feed.enabled}<WorldSimulation world={DBState.db} active={true} />{/if}

                    <div class="ew-settings">{#if feed.enabled}<div class="ew-panel"><h2>Your world</h2><p>Your conversations, characters and tools in one place. World setup uses your existing personas and character cards.</p><button class="ew-button" onclick={openSetup}>{feed.setup ? 'Edit world setup' : 'Set up a world'}</button></div>{/if}<div class="ew-panel"><h2>All settings</h2><p>Open the full settings list, or manage local backups in Account &amp; Files.</p><div class="ew-actions"><button class="ew-button" onclick={() => openSettings()}>Open all settings</button><button class="ew-button" onclick={() => openSettings(0)}>Backups &amp; files</button></div></div><div class="ew-panel"><h2>Appearance</h2><label>Theme<select value={feed.preferences?.appearance ?? 'Dark'} onchange={event => { (feed.preferences ??= {}).appearance = event.currentTarget.value as 'Dark' | 'Light' | 'System' }}><option>Dark</option><option>Light</option><option>System</option></select></label><label class="ew-switch"><input type="checkbox" checked={!!feed.preferences?.compact} onchange={event => { (feed.preferences ??= {}).compact = event.currentTarget.checked }} />Compact feed</label></div>
                    <div class="ew-panel"><h2>Generation, at your pace</h2><p>{copy.cost} {copy.automaticLanguage}</p><p>{copy.model}: {modelName}</p><button class="ew-button" onclick={openModelSettings}>Model settings</button><h3>Maximum context size</h3><TokenBudgetControl bind:value={() => feed.maxContext ?? SOCIAL_CONTEXT_MIN, value => { cancel(); feed.maxContext = value }} minimum={SOCIAL_CONTEXT_MIN} maximum={SOCIAL_CONTEXT_MAX} label="Maximum context size" tokensText="tokens" unknownText="" invalidText="Enter a whole number within these limits." fixedText="" disabledText="Disabled" /><h3>Maximum response size</h3><TokenBudgetControl bind:value={() => feed.maxResponse ?? SOCIAL_RESPONSE_MIN, value => { cancel(); feed.maxResponse = value }} minimum={SOCIAL_RESPONSE_MIN} maximum={SOCIAL_RESPONSE_MAX} label="Maximum response size" tokensText="tokens" unknownText="" invalidText="Enter a whole number within these limits." fixedText="" disabledText="Disabled" /><p>{copy.contextEstimate} {copy.reasoningBudget}</p>{#if !limits}<p role="status">{copy.invalidLimits}</p>{/if}<p>You review event consequences before saving.</p></div>
                    <div class="ew-panel"><h2>Public and private</h2><p>{copy.privacy}</p><p>{copy.providerStorage}</p><button class="ew-button" onclick={alertRequestLogs}>{copy.requestLogs}</button><p>{copy.draftKept}</p></div></div>
            </div></div>
            </div>
            {#if nativePanel || $settingsOpen}<div class="world-native-panel" role="dialog" aria-modal={nativePanel === 'character' && !$settingsOpen} aria-label="Native Elsewhere tools"><header><button class="ew-button" onclick={closeNativePanel}>Back to your world</button>{#if nativePanel === 'settings' || $settingsOpen}<button class="ew-button" onclick={() => SettingsMenuIndex.set(-1)}>All settings</button>{/if}</header><div class="world-native-panel-body">{#if nativePanel === 'settings' || $settingsOpen}<NativeSettings/>{:else if DBState.db.characters[$selectedCharID] && !DBState.db.characters[$selectedCharID].trashTime}<CharConfig/>{/if}</div></div>{/if}
        </WorldShell>
        <SocialProfileDialog advanced={feed.enabled && advanced} target={profile} {feed} personaId={profilePersona?.id} onclose={closeProfile} onmessage={openMessage} onpost={sourcePost} />
        <dialog class="ew-profile-dialog" aria-labelledby="social-quote-heading" bind:this={quoteDialog} oncancel={() => quoteOpen = false} onclose={() => quoteOpen = false} onkeydown={event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); quoteOpen = false } }}><div class="ew-profile-content"><div class="ew-actions"><h2 id="social-quote-heading" class="ew-grow">Quote a moment.</h2><button class="ew-icon" aria-label="Close quote composer" onclick={() => quoteOpen = false}><X size={20} /></button></div>{#if feed.quoteDraft}<form onsubmit={publishQuote}><p role="status" class="ew-status">{status}</p><p class="ew-context-note">Closing keeps your draft. Restricted posts keep their original audience.</p><SocialMentionInput bind:value={feed.quoteDraft.text} {targets} label="Write a quote post" placeholder="Add your own words…" maxlength={MAX_POST_LENGTH} /><div class="ew-quote-card"><p>{feed.posts.find(post => post.id === feed.quoteDraft?.postId)?.text ?? 'Original post unavailable'}</p></div><button class="ew-button ew-primary" type="submit" disabled={!feed.quoteDraft.text.trim()}>Post quote <ArrowRight size={15} /></button></form>{/if}</div></dialog>
    </div>
</section>

<style>
    .world-workspace{height:100%;width:100%;min-height:0}.world-hidden{display:none!important}.world-page-scroll{height:100%;overflow:auto;min-width:0}.world-private-page{height:100%;min-height:0;position:relative}.world-native-panel{position:absolute;z-index:40;inset:0;display:flex;flex-direction:column;background:var(--world-canvas);color:var(--world-text)}.world-native-panel header{padding:12px;display:flex;gap:12px;border-bottom:1px solid var(--world-line)}.world-native-panel-body{min-height:0;flex:1;overflow:auto}.world-native-panel-body :global(.char-config){width:100%}
    .world-page-layout { display: flex; flex-direction: column; height: 100%; min-height: 0; min-width: 0; }
    .world-page-layout > .world-page-scroll, .world-page-layout > .world-private-page { flex: 1 1 auto; height: auto; min-height: 0; }
    .world-status-slot { flex: 0 0 auto; min-width: 0; }
    .world-status-slot.has-status { padding: .5rem clamp(1rem, 6vw, 3rem); border-bottom: 1px solid var(--world-line); }
    .world-status { margin: 0; overflow-wrap: anywhere; }
    .pull-enabled { position: relative; }
    .pull-enabled > .world-page-scroll { overscroll-behavior-y: contain; }
    .refresh-label, .refresh-command {
        position: absolute;
        z-index: 12;
        top: 8px;
        left: 50%;
        transform: translateX(-50%);
        width: max-content;
        max-width: 94%;
        text-align: center;
        background: var(--world-panel);
        color: var(--world-text);
        border: 1px solid var(--ew-control-line);
        box-shadow: 0 4px 14px #0003;
        border-radius: 18px;
        padding: 8px 16px;
        font-size: 13px;
    }
    .refresh-label { pointer-events: none; }
    .refresh-label:empty, .refresh-command:not(:focus) { clip-path: inset(50%); width: 1px; height: 1px; padding: 0; }
    .refresh-command:focus { top: 60px; min-height: 44px; }
</style>
