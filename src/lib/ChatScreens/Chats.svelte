<script lang="ts">
    import type { character, groupChat, Message, StreamingDisplayOptimizationMode } from 'src/ts/storage/database.svelte';
    import { mount, onDestroy, unmount } from 'svelte';
    import Chat from './Chat.svelte';
    import { getCharImage } from 'src/ts/characters';
    import { createSimpleCharacter, DBState, selectedCharID, ReloadChatPointer } from 'src/ts/stores.svelte';
    import { chatFoldedStateMessageIndex } from 'src/ts/globalApi.svelte';
    import { get } from 'svelte/store';
    import { isWorldChatAtBottom } from 'src/ts/social/worldChatViewport';
    
    const getCurrentChatRoomId = () => {
        const charId = get(selectedCharID);
        if (charId < 0) return null;
        const char = DBState.db.characters[charId];
        if (!char) return null;
        return char.chats?.[char.chatPage]?.id ?? null;
    };

    let {
        presentation = 'native',
        messages,
        worldGreetingVisible = false,
        viewportActive,
        onCharacterProfile,
        currentCharacter,
        onReroll,
        unReroll,
        currentUsername,
        userIcon,
        loadPages,
        userIconPortrait,
        hasNewUnreadMessage = $bindable(false)
    }:{
        presentation?: 'native' | 'world'
        viewportActive?: boolean
        onCharacterProfile?: () => void
        messages: Message[]
        worldGreetingVisible?: boolean
        currentCharacter: character|groupChat
        onReroll: () => void
        unReroll: () => void
        currentUsername: string
        userIcon: string
        loadPages: number
        userIconPortrait?: boolean
        hasNewUnreadMessage?: boolean
    } = $props();

    let chatBody: HTMLDivElement;
    let hashes: Set<number> = new Set();
    type ChatInstance = {
        updateWorldPresentation?: (continuation: boolean, timestamp?: number, minutes?: number) => void
        updateStreamingDisplay?: (state: {
            isOptimizedStreamingMessage: boolean
            streamingOptimizationMode: StreamingDisplayOptimizationMode
            rawStreamingText: string
        }) => void
    }
    let mountInstances: Map<number, ChatInstance> = new Map();

    //Non-cryptographic hash function to generate a unique hash for each message
    function hashCode(str:string):number {
        let hash = 0;
        for (let i = 0, len = str.length; i < len; i++) {
            let chr = str.charCodeAt(i);
            hash = (hash << 5) - hash + chr;
            hash |= 0; // Convert to 32bit integer
        }
        if(hash == 0){
            hash = 1; // Ensure hash is not zero
        }
        return hash;
    }

    function worldAuthor(message: Message | undefined): string | undefined {
        if (!message || message.isComment || message.disabled || message.otherUser) return undefined;
        if (message.role === 'user') return 'user';
        const speakerId = message.saying ?? (currentCharacter.type === 'character' ? currentCharacter.chaId : undefined);
        return speakerId ? `char:${speakerId}` : undefined;
    }

    const updateChatBody = () => {
        if(!chatBody){
            return
        }

        let nextHash = 0;
        let currentHashes: Set<number> = new Set();
        const charImage = getCharImage(currentCharacter.image, 'css')
        const userImage = getCharImage(userIcon, 'css')
        const simpleChar = createSimpleCharacter(currentCharacter);
        let loadStart = messages.length - 1
        let loadEnd = messages.length - loadPages
        const currentChat = currentCharacter.chats?.[currentCharacter.chatPage]
        const configuredPerformanceMode = DBState.db.streamingDisplayOptimizationMode ?? 'off';
        const performanceMode = currentChat?.isStreaming
            ? currentChat.activeStreamingDisplayOptimizationMode ?? configuredPerformanceMode
            : configuredPerformanceMode
        const activeStreamingIndex = performanceMode !== 'off' && currentChat?.isStreaming
            ? messages.length - 1
            : -1

        if(chatFoldedStateMessageIndex.index !== -1){
            loadStart = chatFoldedStateMessageIndex.index
            loadEnd = Math.max(0, chatFoldedStateMessageIndex.index - loadPages)
        }

        const reloadPointerMap = get(ReloadChatPointer);

        for(let i=loadStart ; i >= loadEnd; i--){
            if(i < 0) break; // Prevent out of bounds
            const message = messages[i];
            let worldContinuation = false;
            if (presentation === 'world') {
                const author = worldAuthor(message);
                // The list mounts newest first; i - 1 is the preceding bubble on screen.
                const previousAuthor = i > loadEnd && i > 0
                    ? worldAuthor(messages[i - 1])
                    : i === 0 && worldGreetingVisible ? `char:${currentCharacter.chaId}` : undefined;
                worldContinuation = author !== undefined && author === previousAuthor;
            }
            const groupSpeaker = currentCharacter.type === 'group' && message.role === 'char'
                ? DBState.db.characters.find((char): char is character => char.type === 'character' && char.chaId === message.saying)
                : undefined;
            const speakerName = groupSpeaker?.name?.trim() || (message.saying === '' ? '' : message.name?.trim()) || 'Unknown Character';
            const speakerImage = groupSpeaker
                ? getCharImage(groupSpeaker.image, 'css')
                : currentCharacter.type === 'group' ? getCharImage('', 'css') : charImage;
            const messageLargePortrait = message.role === 'user'
                ? (userIconPortrait ?? false)
                : (groupSpeaker?.largePortrait ?? (currentCharacter.type === 'character' ? currentCharacter.largePortrait ?? false : false));
            const reloadPointer = reloadPointerMap[i] ?? 0;
            const activeStreamingMessage = i === activeStreamingIndex && message.role === 'char';
            const hashMessageData = activeStreamingMessage ? '' : message.data;
            let hashd = presentation + hashMessageData + (message.chatId ?? '') + i.toString() + messageLargePortrait.toString() + message.disabled?.toString() + reloadPointer.toString()
                + (message.saying ?? '') + (message.name ?? '') + (groupSpeaker?.name ?? '') + (groupSpeaker?.image ?? '');
            const currentHash = hashCode(hashd);
            currentHashes.add(currentHash);
            if(!hashes.has(currentHash)){
                const b = document.createElement('div');
                b.setAttribute('x-hashed', currentHash.toString());
                b.dataset.worldMessageId = message.chatId ? `id:${message.chatId}` : `hash:${currentHash}`;
                b.classList.add('chat-message-container');
                const inst = mount(Chat, {
                    target: b,
                    props: {
                        presentation,
                        worldContinuation,
                        worldTimestamp: presentation === 'world' ? message.time : undefined,
                        worldMinutes: presentation === 'world' ? message.worldMinutes : undefined,
                        onCharacterProfile: currentCharacter.type !== 'group' ? onCharacterProfile : undefined,
                        message: message.data,
                        isLastMemory: false,
                        idx: i,
                        totalLength: messages.length,
                        img: message.role === 'user' ? userImage : speakerImage,
                        onReroll: onReroll,
                        unReroll: unReroll,
                        rerollIcon: 'dynamic',
                        character: simpleChar,
                        largePortrait: messageLargePortrait,
                        messageGenerationInfo: message.generationInfo,
                        role: message.role,
                        name: message.role === 'user' ? currentUsername : currentCharacter.type === 'group' ? speakerName : currentCharacter.name,
                        isComment: message.isComment ?? false,
                        disabled: message.disabled ?? false,
                        isOptimizedStreamingMessage: activeStreamingMessage,
                        streamingOptimizationMode: performanceMode,
                        rawStreamingText: message.data,
                    },

                })
                mountInstances.set(currentHash, inst);
                const nextElement = nextHash === 0 ? null : chatBody.querySelector(`[x-hashed="${nextHash}"]`);
                if(nextElement){
                    chatBody.insertBefore(b, nextElement?.nextSibling);
                }
                else{
                    chatBody.prepend(b);
                }
            }
            else{
                const instance = mountInstances.get(currentHash);
                if (presentation === 'world') instance?.updateWorldPresentation?.(worldContinuation, message.time, message.worldMinutes);
                instance?.updateStreamingDisplay?.({
                    isOptimizedStreamingMessage: activeStreamingMessage,
                    streamingOptimizationMode: performanceMode,
                    rawStreamingText: message.data,
                })
            }
            nextHash = currentHash;
            
        }

        //@ts-expect-error Set<T> requires type arg, and Set.difference needs 'esnext' lib (polyfilled by Core-js)
        const toRemove:Set = hashes.difference(currentHashes);
        toRemove.forEach((hash) => {
            const inst = mountInstances.get(hash);
            if(inst){
                unmount(inst);
                mountInstances.delete(hash);
            }
            const element = chatBody.querySelector(`[x-hashed="${hash}"]`);
            if(element){
                chatBody.removeChild(element);
            }
        });

        hashes = currentHashes;
        
    };

    let viewportRevision = 0;
    let scrollTimer: ReturnType<typeof setTimeout> | undefined;
    $effect.pre(() => { void viewportActive; viewportRevision++; });
    onDestroy(() => {
        clearTimeout(scrollTimer);
        console.log('Unmounting Chats');
        hashes.clear();
        mountInstances.forEach((inst) => {
            unmount(inst);
        });
        mountInstances.clear();
    })

    function checkIfAtBottom() {
        if (!chatBody || !chatBody.parentElement) return true;
        const sc = chatBody.parentElement;
        if (viewportActive !== undefined) return sc.clientHeight > 0 && isWorldChatAtBottom(sc.scrollTop);
        const lastEl = chatBody.firstElementChild;
        if (!lastEl) return true;
        const rect = lastEl.getBoundingClientRect();
        const scRect = sc.getBoundingClientRect();
        return rect.top <= scRect.bottom + 100;
    }

    export const scrollToLatestMessage = () => {
        if(!chatBody) return;
        hasNewUnreadMessage = false;
        const element = chatBody.firstElementChild;
        if(element){
             element.scrollIntoView({ behavior: 'instant', block: 'start' });
        }
    }

    let previousLength = 0;
    let previousChatRoomId: string | null = null;

    $effect(() => {
        console.log('Updating Chats');
        void $ReloadChatPointer; // Make $effect track ReloadChatPointer changes
        const wasAtBottom = checkIfAtBottom();
        updateChatBody()
        
        const currentChatRoomId = getCurrentChatRoomId();
        const isSameChat = currentChatRoomId === previousChatRoomId;
        
        // Only auto-scroll if it's the same chat and new messages were added
        if(isSameChat && messages.length > previousLength){
            const lastMsg = messages[messages.length - 1];
            if(lastMsg && lastMsg.role === 'char' && DBState.db.autoScrollToNewMessage){
                if (viewportActive === false) {
                    hasNewUnreadMessage = true;
                } else if(wasAtBottom || DBState.db.alwaysScrollToNewMessage){
                    const element = chatBody.firstElementChild;
                    if(element){
                        const revision = viewportRevision;
                        clearTimeout(scrollTimer);
                        scrollTimer = setTimeout(() => {
                            if (!element.isConnected) return;
                            if (viewportActive !== undefined && (!viewportActive || revision !== viewportRevision)) {
                                if (!viewportActive || !checkIfAtBottom()) hasNewUnreadMessage = true;
                                return;
                            }
                            if (viewportActive !== undefined && !DBState.db.alwaysScrollToNewMessage && !checkIfAtBottom()) {
                                hasNewUnreadMessage = true;
                                return;
                            }
                            element.scrollIntoView({ behavior: 'instant', block: 'start' });
                        }, 700);
                    }
                } else {
                    hasNewUnreadMessage = true;
                }
            }
        }
        previousLength = messages.length;
        previousChatRoomId = currentChatRoomId;
    })

</script>

<div class="flex flex-col-reverse" bind:this={chatBody}></div>
