import { expect, it } from 'vitest'
import { selectClockMode, advanceClock, advanceScene, clockLabel, clockMode, readClock, syncRealTime, stampWorldMessage, type WorldSimulation } from './worldSimulation'

it('keeps a new world paused and allows explicit jumps without mutating another world', () => {
    const clock = readClock()
    expect(advanceClock(clock)).toBe(clock)
    expect(clockLabel(advanceClock(clock, 1440).nowMinutes)).toBe('Day 2 · 08:00')
    expect(readClock().nowMinutes).toBe(480)
})

it('restores cadence and rolls midnight forward', () => {
    const saved = { nowMinutes: 1439, paused: false, minutesPerTick: 15 }
    expect(clockLabel(advanceClock(readClock(JSON.parse(JSON.stringify(saved)))).nowMinutes)).toBe('Day 2 · 00:14')
    expect(saved.nowMinutes).toBe(1439)
})

it.each([0, -1, 0.5, NaN, Infinity, 43201])('rejects invalid steps %s', step => {
    expect(() => advanceClock(readClock(), step)).toThrow()
})

it('rejects invalid persisted clocks', () => {
    expect(() => readClock({ ...readClock(), nowMinutes: -1 })).toThrow()
})

it('uses immersive progression for unstamped saves and never retimes a message', () => {
    const db = { worldWorkspace: { simulation: readClock() } }
    const first: {worldMinutes?: number} = {}
    expect(clockMode(db.worldWorkspace.simulation)).toBe('immersive')
    stampWorldMessage(db, first)
    stampWorldMessage(db, first)
    expect(db.worldWorkspace.simulation.nowMinutes).toBe(481)
    advanceScene(db)
    const reply = {}
    stampWorldMessage(db, reply, true)
    expect(reply).toEqual({ worldMinutes: 541 })
    expect(first.worldMinutes).toBe(481)
    expect(db.worldWorkspace.simulation.nowMinutes).toBe(541)
})

it.each(['manual'] as const)('keeps %s independent of messages and decisions', mode => {
    const db = { worldWorkspace: { simulation: { ...readClock(), mode, nowMinutes: 0 } } }
    const msg = {}
    stampWorldMessage(db, msg)
    advanceScene(db, 1440)
    expect(msg).toEqual({worldMinutes: 0})
    expect(db.worldWorkspace.simulation.nowMinutes).toBe(0)
})

it('preserves invalid saves and refuses to invent a time', () => {
    const invalid = { ...readClock(), mode: 'unsupported' } as unknown as WorldSimulation
    const db = {worldWorkspace:{simulation:invalid}}
    const msg = {}
    stampWorldMessage(db, msg)
    advanceScene(db)
    expect(msg).toEqual({})
    expect(db.worldWorkspace.simulation).toBe(invalid)
})

it('uses local device time in real-time mode, keeping the game day until midnight', () => {
    const db = { worldWorkspace: { simulation: { ...readClock(), mode: 'real-time' as const, nowMinutes: 1880 } } }
    syncRealTime(db, new Date(2026, 4, 6, 23, 59))
    expect(clockLabel(db.worldWorkspace.simulation.nowMinutes)).toBe('Day 2 · 23:59')
    const saved = db.worldWorkspace.simulation
    syncRealTime(db, new Date(2026, 4, 6, 23, 59, 59))
    expect(db.worldWorkspace.simulation).toBe(saved)
    syncRealTime(db, new Date(2026, 4, 7, 0, 0))
    expect(clockLabel(db.worldWorkspace.simulation.nowMinutes)).toBe('Day 3 · 00:00')
    advanceScene(db)
    expect(clockLabel(db.worldWorkspace.simulation.nowMinutes)).toBe('Day 3 · 00:00')
})

it('preserves both timelines through reloads, an overnight switch and story jumps', () => {
    const owner = { worldWorkspace: { simulation: { ...readClock(), nowMinutes: 2 * 1440 + 577 } } }
    selectClockMode(owner, 'real-time', new Date(2026, 5, 1, 23, 59))
    const restored = JSON.parse(JSON.stringify(owner)) as typeof owner
    const time = () => clockLabel(restored.worldWorkspace.simulation.nowMinutes)
    expect(time()).toBe('Day 3 · 23:59')
    syncRealTime(restored, new Date(2026, 5, 2, 0, 1))
    expect(time()).toBe('Day 4 · 00:01')
    selectClockMode(restored, 'immersive')
    expect(time()).toBe('Day 3 · 09:37')
    advanceScene(restored, 1440 * 4)
    selectClockMode(restored, 'real-time', new Date(2026, 5, 3, 11, 45))
    expect(time()).toBe('Day 5 · 11:45')
    selectClockMode(restored, 'manual')
    expect(time()).toBe('Day 7 · 09:37')
    restored.worldWorkspace.simulation = advanceClock(restored.worldWorkspace.simulation, 15)
    selectClockMode(restored, 'immersive')
    expect(time()).toBe('Day 7 · 09:52')
    selectClockMode(restored, 'real-time', new Date(2026, 5, 3, 11, 46))
    expect(time()).toBe('Day 5 · 11:46')
})

it('keeps midnight, legacy values and existing message timestamps intact', () => {
    const owner = { worldWorkspace: { simulation: { ...readClock(), nowMinutes: 0 } } }
    const message = { worldMinutes: 34 }
    selectClockMode(owner, 'real-time', new Date(2026, 0, 2, 12))
    stampWorldMessage(owner, message)
    selectClockMode(owner, 'immersive')
    expect(owner.worldWorkspace.simulation.nowMinutes).toBe(0)
    expect(message.worldMinutes).toBe(34)
    owner.worldWorkspace.simulation = { ...readClock(), mode: 'real-time', nowMinutes: 2034 }
    selectClockMode(owner, 'immersive')
    expect(owner.worldWorkspace.simulation.nowMinutes).toBe(2034)
    expect(() => readClock({ ...readClock(), inactiveMinutes: -1 })).toThrow()
})
