export interface WorldSimulation {
    mode?: ClockMode
    realTimeLocalDay?: number
    /** The inactive timeline. Manual and immersive share story time. */
    inactiveMinutes?: number
    nowMinutes: number
    paused: boolean
    minutesPerTick: number
}

export const minutesPerDay = 1440
export const clockSpeeds = [1, 15, 60]

export function readClock(saved?: WorldSimulation): WorldSimulation {
    if (!saved) return { nowMinutes: 480, paused: true, minutesPerTick: 15 }
    if ((saved.mode !== undefined && !clockModes.includes(saved.mode)) || !Number.isSafeInteger(saved.nowMinutes) || saved.nowMinutes < 0 ||
        (saved.realTimeLocalDay !== undefined && !Number.isSafeInteger(saved.realTimeLocalDay)) ||
        (saved.inactiveMinutes !== undefined && (!Number.isSafeInteger(saved.inactiveMinutes) || saved.inactiveMinutes < 0)) ||
        typeof saved.paused !== 'boolean' || !clockSpeeds.includes(saved.minutesPerTick)) {
        throw new Error('Invalid world clock')
    }
    return saved
}

export function advanceClock(clock: WorldSimulation, minutes?: number): WorldSimulation {
    readClock(clock)
    if (minutes === undefined && clock.paused) return clock
    const step = minutes ?? clock.minutesPerTick
    if (!Number.isInteger(step) || step < 1 || step > minutesPerDay * 30 || !Number.isSafeInteger(clock.nowMinutes + step)) {
        throw new Error('Invalid time step')
    }
    return { ...clock, nowMinutes: clock.nowMinutes + step }
}

export function clockLabel(minutes: number): string {
    const twoDigits = (value: number) => String(value).padStart(2, '0')
    return 'Day ' + (Math.floor(minutes / minutesPerDay) + 1) + ' · ' +
        twoDigits(Math.floor(minutes / 60) % 24) + ':' + twoDigits(minutes % 60)
}

export const clockModes = ['immersive', 'real-time', 'manual'] as const
export type ClockMode = typeof clockModes[number]
type ClockOwner = { worldWorkspace?: { simulation?: WorldSimulation } }

export function clockMode(clock: WorldSimulation): ClockMode {
    return clock.mode ?? 'immersive'
}

export function saveClock(owner: ClockOwner, next: WorldSimulation) {
    owner.worldWorkspace ??= {}
    owner.worldWorkspace.simulation = next
}

// Never replace a damaged save with the default start time.
export function availableClock(owner: ClockOwner) {
    try { return readClock(owner.worldWorkspace?.simulation) }
    catch { return undefined }
}

export function selectClockMode(owner: ClockOwner, mode: ClockMode, now = new Date()) {
    const clock = availableClock(owner)
    if (!clock || mode === clockMode(clock)) return
    const leavingRealTime = clockMode(clock) === 'real-time'
    const enteringRealTime = mode === 'real-time'
    const next = { ...clock, mode, paused: !enteringRealTime, minutesPerTick: 1 }
    if (leavingRealTime || enteringRealTime) {
        // On the first switch (including older saves), start from the existing day.
        next.nowMinutes = clock.inactiveMinutes ?? clock.nowMinutes
        next.inactiveMinutes = clock.nowMinutes
    }
    saveClock(owner, next)
    if (enteringRealTime) syncRealTime(owner, now)
}

export function advanceScene(owner: ClockOwner, minutes = 60) {
    const clock = availableClock(owner)
    if (!clock || clockMode(clock) !== 'immersive' || !Number.isSafeInteger(clock.nowMinutes + minutes)) return
    saveClock(owner, advanceClock(clock, minutes))
}

export function stampWorldMessage(owner: ClockOwner, message: {worldMinutes?: number}, partOfScene = false) {
    if (message.worldMinutes !== undefined) return
    const clock = syncRealTime(owner)
    if (!clock) return
    if (!partOfScene && clockMode(clock) === 'immersive' && clock.nowMinutes < Number.MAX_SAFE_INTEGER) {
        const next = advanceClock(clock, 1)
        saveClock(owner, next)
        message.worldMinutes = next.nowMinutes
    } else {
        message.worldMinutes = clock.nowMinutes
    }
}

export function syncRealTime(owner: ClockOwner, now = new Date()) {
    const clock = availableClock(owner)
    if (!clock || clockMode(clock) !== 'real-time' || !Number.isFinite(now.getTime())) return clock

    // Count local calendar days using UTC arithmetic so DST does not change the day count.
    const calendarDate = new Date(0)
    calendarDate.setUTCFullYear(now.getFullYear(), now.getMonth(), now.getDate())
    const localDay = calendarDate.getTime() / 86400000
    if (!Number.isSafeInteger(localDay)) return clock

    const previousLocalDay = clock.realTimeLocalDay ?? localDay
    const elapsedDays = Math.max(0, localDay - previousLocalDay)
    const gameDay = Math.floor(clock.nowMinutes / minutesPerDay) + elapsedDays
    const nowMinutes = gameDay * minutesPerDay + now.getHours() * 60 + now.getMinutes()
    // Keep the last reached date when the device clock rolls back to avoid counting a day twice.
    const realTimeLocalDay = Math.max(localDay, previousLocalDay)
    if (!Number.isSafeInteger(nowMinutes) ||
        (nowMinutes === clock.nowMinutes && realTimeLocalDay === clock.realTimeLocalDay)) return clock

    const next = { ...clock, nowMinutes, realTimeLocalDay }
    saveClock(owner, next)
    return next
}

export function runRealTime(owner: ClockOwner) {
    let timer: ReturnType<typeof setTimeout> | undefined

    function stopTimer() {
        clearTimeout(timer)
        timer = undefined
    }

    function sync() {
        stopTimer()
        if (document.visibilityState !== 'visible') return
        const now = new Date()
        syncRealTime(owner, now)
        timer = setTimeout(sync, 60000 - now.getSeconds() * 1000 - now.getMilliseconds())
    }

    sync()
    document.addEventListener('visibilitychange', sync)
    window.addEventListener('pagehide', stopTimer)
    window.addEventListener('pageshow', sync)
    window.addEventListener('focus', sync)
    return () => {
        stopTimer()
        document.removeEventListener('visibilitychange', sync)
        window.removeEventListener('pagehide', stopTimer)
        window.removeEventListener('pageshow', sync)
        window.removeEventListener('focus', sync)
    }
}
