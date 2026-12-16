import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { nextRole, roleOf, termCrab } from './art'
import { applyPlan, leftInPlan, signalsMore } from './progress'

const NOW = 1_800_000_000_000

const PANE = {
  plugin: 'crab-crew',
  component: 'Pane',
  requestId: 'crab-crew',
  props: {
    title: 'Crab crew',
    isFocused: false,
    bodyColumns: 48,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

type Backing = Map<string, { value: unknown; version: number }>

// A store the test can look into: versioned, like the engine's.
function memoryStore(on: On, entries: Record<string, unknown>, map: Backing) {
  for (const [key, value] of Object.entries(entries)) map.set(key, { value, version: 1 })
  on('store.get', (_, e) => {
    const held = map.get((e as { key: string }).key)
    return { value: held?.value, version: held?.version ?? 0 } as never
  })
  on('store.set', (_, e) => {
    const { key, value, ifVersion } = e as { key: string; value: unknown; ifVersion?: number }
    const held = map.get(key)
    if (ifVersion !== undefined && ifVersion !== (held?.version ?? 0)) return { value: { isSet: false, version: held?.version ?? 0 } } as never
    const version = (held?.version ?? 0) + 1
    map.set(key, { value, version })
    return { value: { isSet: true, version } } as never
  })
  on('store.delete', (_, e) => (map.delete((e as { key: string }).key), { value: { isDeleted: true } }) as never)
  on('store.keys', () => ({ value: [...map.keys()] }) as never)
}

function engine(on: On, opened: string[], seed: Record<string, unknown> = {}, hasLimits = true, backing?: Backing, cacheMs = 45 * 60_000, live: { tokens?: number; estimate: number } = { tokens: 84_000, estimate: 0 }) {
  const clock = mock.clock(on, { now: NOW })
  ;(backing ? (o: On, entries: Record<string, unknown>) => memoryStore(o, entries, backing) : mock.store)(on, {
    ...seed,
    'crew:other': {
      sid: 'other',
      title: 'Lab report',
      updatedAt: NOW,
      agents: [
        {
          id: 'b1', title: 'Reading sources', type: 'web-fetch', model: 'sonnet-5-5', status: 'running',
          tools: 3, lastTool: 'WebFetch', contextTokens: 20_000, startedAt: NOW - 65_000, endedAt: 0,
        },
      ],
    },
  })
  on('session.id', () => ({ value: 'me' }))
  on('session.usage', (_, e) => ({
    value: {
      startedAt: NOW,
      context: {
        window: 200_000,
        ...(live.tokens === undefined ? {} : { tokens: live.tokens, percent: Math.round(live.tokens / 2000) }),
        ...((e as { breakdown?: string }).breakdown ? { breakdown: { rawMaxTokens: 160_000, totalTokens: live.estimate } } : {}),
      },
      rateLimits: hasLimits
        ? [
            { kind: 'five_hour', percentUsed: 37, resetsAt: new Date(NOW + 2 * 3_600_000 + 15 * 60_000).toISOString() },
            { kind: 'seven_day', percentUsed: 12, resetsAt: new Date(NOW + 3 * 86_400_000).toISOString() },
          ]
        : [],
      promptCache: { ttl: '1h', expiresAt: NOW + cacheMs },
    },
  }) as never)
  on('command.register', () => ({ value: { command: 'crew' } }))
  on('ui.open', (_, e) => {
    opened.push(e.id)
    return { value: { isPlaced: true } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  let spawned = 0
  on('agent.spawn', () => ({ agentId: `a${++spawned}`, model: 'claude-haiku-4-5-20251001' }))
  return clock
}

test('a new agent pops the pane with its crab, beside other chats', async ($, on) => {
  const opened: string[] = []
  engine(on, opened)
  await $.session.start({ cwd: 'C:/work/Project Fire', surface: 'desktop', isInteractive: true })
  await $.agent.spawn({ prompt: 'find it', description: 'Searching files', subagentType: 'Explore', tool_use_id: 'toolu_1', parentModel: 'claude-opus-5-5' } as never)

  expect(opened).toContain('crab-crew')

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ type: 'Text', text: /Searching files/ }))?.text).toBe('Searching files')
    expect((await ui.find({ type: 'Text', text: /Lab report/ }))?.text).toBe('Lab report')
    expect((await ui.find({ type: 'Text', text: /2 agents working in 2 chats/ }))).toBeTruthy()
    expect((await ui.find({ type: 'Text', text: /Explore · haiku-4-5/ }))).toBeTruthy()
    await ui.unmount()
  }
})

test('the meter strip shows the 5-hour limit and its reset', async ($, on) => {
  engine(on, [])
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const ui = await $.ui.mount({ plugin: 'crab-crew', component: 'AbovePrompt', surface: 'terminal', props: {} } as never)
  expect(await ui.find({ type: 'Text', text: /37%/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /45:00/ })).toBeTruthy()
  await ui.unmount()
})

test('the compact button runs /compact on this chat', async ($, on) => {
  engine(on, [])
  const ran: string[] = []
  on('command.run', (_, e) => (ran.push(e.command), { text: '' }))
  on('ui.toast', () => ({ value: undefined }) as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const band = await $.ui.mount({ plugin: 'crab-crew', component: 'AbovePrompt', surface: 'desktop', props: {} } as never)
  await band.press({ key: 'compact-chat' })
  expect(ran).toContain('compact')
  await band.unmount()
})

test('the strip keeps both buttons on every surface', async ($, on) => {
  engine(on, [])
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  for (const surface of ['terminal', 'desktop'] as const) {
    const band = await $.ui.mount({ plugin: 'crab-crew', component: 'AbovePrompt', surface, props: {} } as never)
    expect(await band.find({ key: 'crew-open' })).toBeTruthy()
    expect(await band.find({ type: 'Text', text: /1 running/ })).toBeTruthy()
    expect((await band.find({ type: 'Text', text: /Compact/ }))?.text).toBe('⇣ Compact')
    await band.unmount()
  }
})

test('an agent goes from working to done, then folds away', async ($, on) => {
  const clock = engine(on, [])
  on('turn.complete', () => ({ text: '' }) as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.agent.spawn({ prompt: 'x', description: 'Searching files', subagentType: 'Explore', tool_use_id: 'toolu_1', parentModel: 'claude-opus-5-5' } as never)
  await clock.advance(30_000)
  await $.turn.complete({ agentId: 'a1', answer: 'found', durationMs: 30_000, isAborted: false } as never)
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.find({ type: 'Text', text: /^done 0:30$/ })).toBeTruthy()
    await ui.unmount()
  }
  await clock.advance(61_000)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /^History · 1$/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /^Searching files$/ })).toBeTruthy()
  await ui.unmount()
})

test('a finished agent can be deleted from the history, and Clear all empties it', async ($, on) => {
  const clock = engine(on, [])
  on('turn.complete', () => ({ text: '' }) as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  for (const name of ['First job', 'Second job', 'Third job']) {
    await $.agent.spawn({ prompt: 'x', description: name, subagentType: 'Explore', tool_use_id: `t-${name}`, parentModel: 'claude-opus-5-5' } as never)
  }
  for (const id of ['a1', 'a2', 'a3']) {
    await $.turn.complete({ agentId: id, answer: 'ok', durationMs: 1000, isAborted: false } as never)
  }
  await clock.advance(61_000)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /^History · 3$/ })).toBeTruthy()
  await ui.press({ key: 'forget-a2' })
  expect(await ui.find({ type: 'Text', text: /^History · 2$/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /^Second job$/ })).toBeFalsy()
  expect(await ui.find({ type: 'Text', text: /^First job$/ })).toBeTruthy()

  await ui.press({ key: 'history-clear' })
  expect(await ui.find({ type: 'Text', text: /^History/ })).toBeFalsy()
  await ui.unmount()
})

test('a narrow pane stacks the status under the name instead of squeezing it', async ($, on) => {
  engine(on, [])
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.agent.spawn({ prompt: 'x', description: 'Searching every file in the repo', subagentType: 'Explore', tool_use_id: 'toolu_1', parentModel: 'claude-opus-5-5' } as never)
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface, props: { ...PANE.props, bodyColumns: 30 } })
    expect(await ui.find({ type: 'Text', text: /Searching every file/ })).toBeTruthy()
    expect(await ui.find({ type: 'Text', text: /^working 0:00$/ })).toBeTruthy()
    await ui.unmount()
  }
})

test('pressing Crew again closes the pane', async ($, on) => {
  const opened: string[] = []
  const closed: string[] = []
  engine(on, opened)
  on('ui.panes', () => ({ value: opened.filter(id => !closed.includes(id)).map(id => ({ id, isPlaced: true })) }) as never)
  on('ui.close', (_, e) => (closed.push(e.id), { value: undefined }) as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const band = await $.ui.mount({ plugin: 'crab-crew', component: 'AbovePrompt', surface: 'desktop', props: {} } as never)
  await band.press({ key: 'crew-open' })
  expect(opened).toContain('crab-crew')
  await band.press({ key: 'crew-open' })
  expect(closed).toContain('crab-crew')
  await band.unmount()
})


test('the chat finishing plays the chime; an agent finishing does not; mute silences it', async ($, on) => {
  const clock = engine(on, [])
  on('model.complete', () => ({ value: { isAnswered: false, reason: 'empty-reply' } }) as never)
  const played: string[] = []
  on('audio.play', (_, e) => (played.push((e.clip as { asset: string }).asset), { value: undefined }) as never)
  // On Windows the chime goes through Windows' own sound player instead.
  on('process.run', (_, e) => {
    const cmd = (e as unknown as { argv: string[] }).argv.join(' ')
    const stdin = (e as unknown as { init?: { stdin?: string }; stdin?: string }).init?.stdin ?? (e as unknown as { stdin?: string }).stdin ?? ''
    const isCrabBell = /crawl\.ps1/.test(cmd) && stdin.includes('"ring":true')
    if (isCrabBell || (/SoundPlayer/.test(cmd) && /sounds\\done\.wav/.test(cmd))) played.push('sounds/done.wav')
    return { value: { exitCode: 0, stdout: isCrabBell ? 'rang' : '', stderr: '' } } as never
  })
  on('turn.complete', () => ({ text: '' }) as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  await $.turn.complete({ agentId: 'a9', answer: 'ok', durationMs: 1, isAborted: false } as never)
  await clock.advance(100)
  expect(played).toHaveLength(0)
  await $.turn.complete({ answer: 'done', durationMs: 1, isAborted: false } as never)
  await clock.advance(100)
  expect(played).toEqual(['sounds/done.wav'])
  await $.turn.complete({ answer: 'stopped', durationMs: 1, isAborted: true } as never)
  await clock.advance(100)
  expect(played).toHaveLength(1)

  const band = await $.ui.mount({ plugin: 'crab-crew', component: 'AbovePrompt', surface: 'desktop', props: {} } as never)
  expect((await band.find({ type: 'Text', text: /Sound/ }))?.text).toBe('🔔 Sound')
  await band.press({ key: 'sound-toggle' })
  expect((await band.find({ type: 'Text', text: /Muted/ }))?.text).toBe('🔕 Muted')
  await $.turn.complete({ answer: 'done', durationMs: 1, isAborted: false } as never)
  await clock.advance(100)
  expect(played).toHaveLength(1)

  await band.press({ key: 'sound-toggle' }) // unmuting plays it once, to show it works
  expect(played).toHaveLength(2)
  await band.unmount()
})

test('a chat that has not replied yet shows the usage another chat saw', async ($, on) => {
  engine(on, [], {
    'usage:last': {
      fiveHour: 41, fiveHourResets: new Date(NOW + 3_600_000).toISOString(),
      week: 18, weekResets: new Date(NOW + 2 * 86_400_000).toISOString(), at: NOW - 5_000,
    },
  }, false)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const band = await $.ui.mount({ plugin: 'crab-crew', component: 'AbovePrompt', surface: 'terminal', props: {} } as never)
  expect(await band.find({ type: 'Text', text: /^41%/ })).toBeTruthy()
  expect(await band.find({ type: 'Text', text: /^18%/ })).toBeTruthy()
  await band.unmount()
})

test('a limit whose reset time has passed shows 0%', async ($, on) => {
  engine(on, [], {
    'usage:last': {
      fiveHour: 88, fiveHourResets: new Date(NOW - 60_000).toISOString(),
      week: 20, weekResets: new Date(NOW + 86_400_000).toISOString(), at: NOW - 3 * 3_600_000,
    },
  }, false)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const band = await $.ui.mount({ plugin: 'crab-crew', component: 'AbovePrompt', surface: 'terminal', props: {} } as never)
  expect(await band.find({ type: 'Text', text: /^88%/ })).toBeFalsy()
  expect(await band.find({ type: 'Text', text: /^0%/ })).toBeTruthy()
  await band.unmount()
})

test('an idle chat never overwrites newer shared usage; a fresh reply does', async ($, on) => {
  // Another chat shared 41% a moment ago; this chat's own, older reading says 37%.
  const clock = engine(on, [], {
    'usage:last': {
      fiveHour: 41, fiveHourResets: new Date(NOW + 3_600_000).toISOString(),
      week: 18, weekResets: new Date(NOW + 2 * 86_400_000).toISOString(), at: NOW - 5_000,
    },
  })
  on('session.measure', (_, e) => ({ changed: e.changed }) as never)
  const shows = async (pattern: RegExp) => {
    const band = await $.ui.mount({ plugin: 'crab-crew', component: 'AbovePrompt', surface: 'terminal', props: {} } as never)
    const found = await band.find({ type: 'Text', text: pattern })
    await band.unmount()
    return Boolean(found)
  }
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect(await shows(/^41%/)).toBe(true)
  await clock.advance(6_000) // the shared reading is re-read every 2s: had this chat written its 37%, it would show now
  expect(await shows(/^41%/)).toBe(true)
  expect(await shows(/^37%/)).toBe(false)

  await $.session.measure({
    context: { window: 200_000, percent: 43 },
    rateLimits: [{ kind: 'five_hour', percentUsed: 52, resetsAt: new Date(NOW + 3_600_000).toISOString() }],
    changed: ['rateLimits'],
  } as never)
  await clock.advance(6_000)
  expect(await shows(/^52%/)).toBe(true)
})

test('the crab dresses for the job its tools show', () => {
  expect(nextRole('general-purpose', undefined, 'Grep')).toBe('research')
  expect(nextRole('general-purpose', 'research', 'Edit')).toBe('build')
  expect(nextRole('general-purpose', 'build', 'Read')).toBe('build')
  expect(nextRole('Explore', undefined, 'Bash')).toBe('research')
  expect(nextRole('general-purpose', undefined, 'Bash')).toBe(undefined)
  expect(nextRole('general-purpose', 'research', 'PowerShell')).toBe('research')
  expect(nextRole('Plan', undefined, 'Read')).toBe('plan')
  expect(roleOf({ type: 'code-review', lastTool: '' })).toBe('review')
  expect(roleOf({ type: 'Explore', lastTool: '' })).toBe('research')
  expect(roleOf({ type: 'general-purpose', lastTool: 'Write' })).toBe('build')
  expect(roleOf({ type: 'claude', lastTool: 'SubagentHandback' })).toBe('other')
})

test('the strip crab changes outfit with this chat', async ($, on) => {
  engine(on, [])
  on('tool.call', () => ({ result: 'ok' }) as never)
  on('turn.complete', () => ({ text: '' }) as never)
  on('process.run', () => ({ value: { exitCode: 0, stdout: '', stderr: '' } }) as never)
  on('audio.play', () => ({ value: undefined }) as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const band = await $.ui.mount({ plugin: 'crab-crew', component: 'AbovePrompt', surface: 'desktop', props: {} } as never)
  await $.tool.call({ tool: 'Edit', input: {}, tool_use_id: 't1' } as never)
  expect(JSON.stringify(await band.findAll({ type: 'Svg' }))).toContain('builder crab, running')
  await $.turn.complete({ answer: 'done', durationMs: 1, isAborted: false } as never)
  expect(JSON.stringify(await band.findAll({ type: 'Svg' }))).toContain('detective crab, running')
  await band.unmount()
})


test('the terminal draws the crab in character cells, and the job name in the strip', async ($, on) => {
  engine(on, [])
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.agent.spawn({ prompt: 'x', description: 'Searching files', subagentType: 'Explore', tool_use_id: 'toolu_1', parentModel: 'claude-opus-5-5' } as never)

  const pane = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await pane.findAll({ type: 'Raster' })).length).toBe(2)
  await pane.unmount()

  const band = await $.ui.mount({ plugin: 'crab-crew', component: 'AbovePrompt', surface: 'terminal', props: {} } as never)
  expect(await band.find({ type: 'Text', text: /^detective$/ })).toBeTruthy()
  await band.unmount()

  const art = termCrab('research', 'running', 0)
  expect([art.columns, art.rows]).toEqual([11, 3])
  const view = new DataView(Uint8Array.from(atob(art.cells), c => c.charCodeAt(0)).buffer)
  expect(view.byteLength).toBe(11 * 3 * 12)
  const glyphs = Array.from({ length: 11 * 3 }, (_, i) => view.getUint32(i * 12, true))
  expect(glyphs.every(g => [0x20, 0x2580, 0x2584].includes(g))).toBe(true)
  expect(glyphs).toContain(0x2580)
})

test('muted, a crab crawls in only when another program is in front', async ($, on) => {
  const clock = engine(on, [], { 'pref:muted': true })
  let front = 'claude'
  const notices: string[] = []
  const asked: string[] = []
  on('process.run', (_, e) => {
    const { argv, init } = e as unknown as { argv: string[]; init?: { stdin?: string } }
    const cmd = argv.join(' ')
    if (/crawl\.ps1/.test(cmd)) notices.push(init?.stdin ?? (e as unknown as { stdin?: string }).stdin ?? '')
    return { value: { exitCode: 0, stdout: /GetForegroundWindow/.test(cmd) ? `${front}\r\n` : '', stderr: '' } } as never
  })
  on('model.complete', (_, e) => {
    asked.push(JSON.stringify(e))
    return { value: { isAnswered: false, reason: 'empty-reply' } } as never
  })
  on('turn.complete', () => ({ text: '' }) as never)
  on('audio.play', () => ({ value: undefined }) as never)
  await $.session.start({ cwd: 'C:/work/Project Fire', surface: 'desktop', isInteractive: true })
  const finish = async () => {
    await $.turn.complete({ answer: 'I pushed it.', durationMs: 1, isAborted: false } as never)
    await clock.advance(100) // lets the background notice run
  }

  await finish()
  expect(notices).toHaveLength(0)

  front = 'chrome'
  await $.turn.complete({ agentId: 'a1', answer: 'x', durationMs: 1, isAborted: false } as never)
  expect(notices).toHaveLength(0)
  await finish()
  expect(notices).toHaveLength(1)
  expect(notices[0]).toContain('"chat":"Project Fire","text":"I pushed it","outcome":"done","ring":false')
  expect(asked).toHaveLength(0)
})

test('the crab also comes out on the bare desktop, over a minimized Claude, and when unsure', async ($, on) => {
  const clock = engine(on, [], { 'pref:muted': true })
  let probe = { exitCode: 0, stdout: 'claude' }
  let shown = 0
  on('process.run', (_, e) => {
    const cmd = (e as unknown as { argv: string[] }).argv.join(' ')
    if (/crawl\.ps1/.test(cmd)) shown++
    const out = /GetForegroundWindow/.test(cmd) ? probe : { exitCode: 0, stdout: '' }
    return { value: { ...out, stderr: '' } } as never
  })
  on('model.complete', () => ({ value: { isAnswered: false, reason: 'empty-reply' } }) as never)
  on('turn.complete', () => ({ text: '' }) as never)
  on('audio.play', () => ({ value: undefined }) as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const finish = async (next: typeof probe) => {
    probe = next
    await $.turn.complete({ answer: 'Done.', durationMs: 1, isAborted: false } as never)
    await clock.advance(100)
  }
  await finish({ exitCode: 0, stdout: 'claude\r\n' })
  expect(shown).toBe(0)
  for (const next of [{ exitCode: 0, stdout: 'explorer' }, { exitCode: 0, stdout: 'minimized' }, { exitCode: 0, stdout: '' }, { exitCode: 1, stdout: '' }]) {
    await finish(next)
  }
  expect(shown).toBe(4)
})

test('with sound on, every bell comes from a crab, and a broken crab still rings', async ($, on) => {
  const clock = engine(on, [])
  const runs: string[] = []
  let isBroken = false
  on('process.run', (_, e) => {
    const cmd = (e as unknown as { argv: string[] }).argv.join(' ')
    const isCrab = /crawl\.ps1/.test(cmd)
    runs.push(isCrab ? 'crab' : /SoundPlayer/.test(cmd) ? 'bell' : 'probe')
    return { value: { exitCode: isCrab && isBroken ? 1 : 0, stdout: isCrab && !isBroken ? 'rang' : '', stderr: '' } } as never
  })
  on('model.complete', () => ({ value: { isAnswered: false, reason: 'empty-reply' } }) as never)
  on('turn.complete', () => ({ text: '' }) as never)
  on('ui.toast', () => ({ value: undefined }) as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const finish = async () => {
    await $.turn.complete({ answer: 'Done.', durationMs: 1, isAborted: false } as never)
    await clock.advance(100)
  }
  await finish()
  expect(runs).toEqual(['crab'])
  isBroken = true
  await finish()
  expect(runs).toEqual(['crab', 'crab', 'bell'])
})

test('the done message comes from the reply itself, with no model call, and says when it needs you', async ($, on) => {
  const clock = engine(on, [])
  const sent: { text: string; outcome: string }[] = []
  let asked = 0
  on('process.run', (_, e) => {
    const stdin = (e as unknown as { init?: { stdin?: string }; stdin?: string }).init?.stdin ?? (e as unknown as { stdin?: string }).stdin
    if (stdin) sent.push(JSON.parse(stdin))
    return { value: { exitCode: 0, stdout: 'rang', stderr: '' } } as never
  })
  on('model.complete', () => (asked++, { value: { isAnswered: false, reason: 'empty-reply' } }) as never)
  on('turn.complete', () => ({ text: '' }) as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  for (const answer of [
    'Glad it works. The **screen crab** is on GitHub now.\n\n```\n/reload-plugins\n```',
    'I fixed the test.\n\nShould I push it?',
    '',
  ]) {
    await $.turn.complete({ answer, durationMs: 1, isAborted: false } as never)
    await clock.advance(100)
  }
  expect((sent[1] as unknown as { question: string }).question).toContain('Should I push it?')
  expect(sent.filter(x => x.text !== undefined).map(x => [x.outcome, x.text])).toEqual([
    ['done', 'The screen crab is on GitHub now'],
    ['done', 'finished replying'],
  ])
  expect(asked).toBe(0)
})

test('a plan list says whether the work is finished', () => {
  let plan = applyPlan([], 'mcp__ccd_turn__update_plan', { items: [{ status: 'in_progress' }, { status: 'pending' }, { status: 'pending' }] })!
  expect(leftInPlan(plan)).toEqual({ done: 0, total: 3 })
  plan = applyPlan(plan, 'mcp__ccd_turn__update_plan', { advance: true })!
  expect(plan).toEqual(['completed', 'in_progress', 'pending'])
  plan = applyPlan(plan, 'mcp__ccd_turn__update_plan', { advance: true })!
  // The last step is checked off as the reply ends, so it doesn't count as work left.
  expect(plan).toEqual(['completed', 'completed', 'in_progress'])
  expect(leftInPlan(plan)).toBeUndefined()
  expect(applyPlan(plan, 'mcp__ccd_turn__update_plan', { done: [3] })).toEqual(['completed', 'completed', 'completed'])
  expect(leftInPlan(applyPlan([], 'TodoWrite', { todos: [{ status: 'completed' }, { status: 'pending' }] })!)).toEqual({ done: 1, total: 2 })
  expect(applyPlan(plan, 'Edit', {})).toBeUndefined()
})

test('wording only counts when it clearly says more is left', () => {
  expect(signalsMore('Done with step 2 of 5. Next I will wire it in.')).toBe(true)
  expect(signalsMore('I fixed two of them. There are still to do: the tests.')).toBe(true)
  expect(signalsMore('Nothing is committed yet. Your public repository still has the old bell.')).toBe(false)
  expect(signalsMore("It's all on GitHub. Next steps are up to you.")).toBe(false)
})

test('the crab only gets a check when everything is finished', async ($, on) => {
  const clock = engine(on, [])
  const sent: { outcome: string; text: string }[] = []
  on('process.run', (_, e) => {
    const stdin = (e as unknown as { init?: { stdin?: string }; stdin?: string }).init?.stdin ?? (e as unknown as { stdin?: string }).stdin
    if (stdin) sent.push(JSON.parse(stdin))
    return { value: { exitCode: 0, stdout: 'rang', stderr: '' } } as never
  })
  on('tool.call', () => ({ result: 'ok' }) as never)
  on('prompt.submit', (_, e) => e as never)
  on('turn.complete', () => ({ text: '' }) as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const finish = async (answer: string) => {
    await $.turn.complete({ answer, durationMs: 1, isAborted: false } as never)
    await clock.advance(100)
  }
  const plan = (...status: string[]) =>
    $.tool.call({ tool: 'TodoWrite', todos: status.map(s => ({ content: 'x', status: s })), tool_use_id: 't' } as never)

  await plan('completed', 'pending', 'pending')
  await finish('Fixed the first part.')
  await plan('completed', 'completed', 'in_progress')
  await finish('All fixed. Should I push it?')
  await $.prompt.submit({ text: 'new job' } as never)
  await finish('Fixed it.')
  await $.agent.spawn({ prompt: 'x', description: 'Long job', subagentType: 'general-purpose', tool_use_id: 'a', parentModel: 'claude-opus-5-5' } as never)
  await finish('Started a long job.')

  expect(sent.filter(x => x.text !== undefined).map(x => [x.outcome, x.text])).toEqual([
    ['working', '1 of 3 steps done · Fixed the first part'],
    ['done', 'Fixed it'],
    ['working', '1 agent still working · Started a long job'],
  ])
})

test('the Insomnia button keeps the computer awake until pressed again, in every chat', async ($, on) => {
  const clock = engine(on, [])
  const runs: string[] = []
  on('process.run', (_, e) => {
    const cmd = (e as unknown as { argv: string[] }).argv.join(' ')
    runs.push(/awake\.ps1/.test(cmd) ? 'hold' : /\.stop/.test(cmd) ? (/New-Item/.test(cmd) ? 'stop' : 'clear') : 'other')
    // The helper keeps running until told to stop.
    return /awake\.ps1/.test(cmd) ? new Promise(() => {}) : ({ value: { exitCode: 0, stdout: '', stderr: '' } } as never)
  })
  on('turn.complete', () => ({ text: '' }) as never)
  await $.session.start({ cwd: 'C:/work', surface: 'desktop', isInteractive: true })
  const band = await $.ui.mount({ plugin: 'crab-crew', component: 'AbovePrompt', surface: 'desktop', props: {} } as never)
  expect((await band.find({ type: 'Text', text: /Insomnia/ }))?.text).toBe('💤 Insomnia off')

  await band.press({ key: 'insomnia-toggle' })
  await clock.advance(100)
  expect((await band.find({ type: 'Text', text: /Insomnia/ }))?.text).toBe('☕ Insomnia on')
  expect(runs).toContain('hold')

  await band.press({ key: 'insomnia-toggle' })
  await clock.advance(100)
  expect((await band.find({ type: 'Text', text: /Insomnia/ }))?.text).toBe('💤 Insomnia off')
  expect(runs).toContain('stop')
  await band.unmount()
})


test('away from Claude, a permission ask pops up with two buttons; deny stops and waits for you', async ($, on) => {
  engine(on, [])
  let front = 'chrome'
  let button = 'allow'
  const popups: string[] = []
  on('process.run', (_, e) => {
    const { argv, init } = e as unknown as { argv: string[]; init?: { stdin?: string } }
    const cmd = argv.join(' ')
    if (/ask\.ps1/.test(cmd)) popups.push(init?.stdin ?? (e as unknown as { stdin?: string }).stdin ?? '')
    const stdout = /GetForegroundWindow/.test(cmd) ? front : /ask\.ps1/.test(cmd) ? `${button}\r\n` : ''
    return { value: { exitCode: 0, stdout, stderr: '' } } as never
  })
  on('classic.PermissionRequest', () => ({ value: {} }) as never) // the normal dialog: no answer
  await $.session.start({ cwd: 'C:/work/Project Fire', surface: 'desktop', isInteractive: true })
  const ask = () => $.classic.PermissionRequest({ tool_name: 'Bash', tool_input: { command: 'rm -rf build' } } as never) as Promise<{ decision?: { behavior: string; interrupt?: boolean; message?: string } } | undefined>

  const yes = await ask()
  expect(yes?.decision?.behavior).toBe('allow')
  expect(popups).toHaveLength(1)
  expect(popups[0]).toContain('"tool":"Bash"')
  expect(popups[0]).toContain('rm -rf build')

  button = 'deny'
  const no = await ask()
  expect(no?.decision?.behavior).toBe('deny')
  expect(no?.decision?.interrupt).toBe(true)
  expect(no?.decision?.message).toMatch(/wait for them to come back/)

  // Looking at Claude: the normal dialog asks, no pop-up.
  front = 'claude'
  expect((await ask())?.decision).toBeUndefined()
  expect(popups).toHaveLength(2)

  // Switched off with the button: no pop-up even when away.
  front = 'chrome'
  const band = await $.ui.mount({ plugin: 'crab-crew', component: 'AbovePrompt', surface: 'desktop', props: {} } as never)
  expect((await band.find({ type: 'Text', text: /Pop-up/ }))?.text).toBe('🪟 Pop-ups on')
  await band.press({ key: 'ask-toggle' })
  expect((await band.find({ type: 'Text', text: /Pop-up/ }))?.text).toBe('🪟 Pop-ups off')
  expect((await ask())?.decision).toBeUndefined()
  expect(popups).toHaveLength(2)
  await band.unmount()
})

test('a pop-up nobody presses leaves the question to the normal dialog', async ($, on) => {
  engine(on, [])
  on('process.run', (_, e) => {
    const cmd = (e as unknown as { argv: string[] }).argv.join(' ')
    const stdout = /GetForegroundWindow/.test(cmd) ? 'chrome' : ''
    return { value: { exitCode: 0, stdout, stderr: '' } } as never
  })
  on('classic.PermissionRequest', () => ({ value: {} }) as never)
  await $.session.start({ cwd: 'C:/work', surface: 'desktop', isInteractive: true })
  const out = (await $.classic.PermissionRequest({ tool_name: 'Edit', tool_input: { file_path: 'a.md' } } as never)) as { decision?: unknown } | undefined
  expect(out?.decision).toBeUndefined()
})

// Process calls in these tests: what ran, and what each helper script says back.
function helpers(on: On, say: { front?: string; queue?: string; crawl?: string } = {}) {
  const ran = { focus: [] as string[][], queue: 0, crawl: 0 }
  on('process.run', (_, e) => {
    const argv = (e as unknown as { argv: string[] }).argv
    const cmd = argv.join(' ')
    let stdout = ''
    if (/focus\.ps1/.test(cmd)) ran.focus.push(argv.slice(argv.indexOf('-File') + 2))
    else if (/queue\.ps1/.test(cmd)) (ran.queue++, (stdout = say.queue ?? ''))
    else if (/crawl\.ps1/.test(cmd)) (ran.crawl++, (stdout = say.crawl ?? ''))
    else if (/GetForegroundWindow/.test(cmd)) stdout = say.front ?? 'chrome'
    return { value: { exitCode: 0, stdout, stderr: '' } } as never
  })
  return ran
}

test('pressing a chat opens the window it runs in: the Claude app, or its terminal', async ($, on) => {
  engine(on, [], {
    'crew:term': {
      sid: 'term', title: 'Build server', surface: 'terminal', updatedAt: NOW,
      agents: [{ id: 't1', title: 'Compiling', type: 'general-purpose', model: 'sonnet-5-5', status: 'running', tools: 1, lastTool: 'Bash', contextTokens: 1000, startedAt: NOW - 5000, endedAt: 0 }],
    },
  })
  const ran = helpers(on)
  await $.session.start({ cwd: 'C:/work/Project Fire', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  await ui.press({ key: 'open-other' })
  await ui.press({ key: 'open-term' })
  await ui.press({ key: 'open-self' })
  expect(ran.focus).toEqual([
    ['desktop', 'Lab report'],
    ['terminal', 'Build server'],
    ['desktop', 'Project Fire'],
  ])
  await ui.unmount()
})

test('a terminal chat opens its own terminal when its name is pressed', async ($, on) => {
  engine(on, [])
  const ran = helpers(on)
  await $.session.start({ cwd: 'C:/work/Notes', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'open-self' })
  expect(ran.focus).toEqual([['terminal', 'Notes']])
  await ui.unmount()
})

test('the + queues a message: this chat sends it to wait its turn, another chat gets it through the store', async ($, on) => {
  const store: Backing = new Map()
  engine(on, [], {}, true, store)
  const sent: string[] = []
  on('prompt.submit', (_, e) => (sent.push((e as { text: string }).text), { text: (e as { text: string }).text }) as never)
  const ran = helpers(on, { queue: '"Run the tests next \\u2014 then push"\r\n' })
  on('ui.toast', () => ({ value: undefined }) as never)
  await $.session.start({ cwd: 'C:/work/Project Fire', surface: 'desktop', isInteractive: true })

  const band = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await band.press({ key: 'queue-self' })
  expect(ran.queue).toBe(1)
  expect(sent).toEqual(['Run the tests next — then push'])
  await band.unmount()

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'queue-other' })
  expect(ran.queue).toBe(2)
  expect(store.get('queue:other')?.value).toEqual(['Run the tests next — then push'])
  expect(sent).toHaveLength(1) // not sent from here: the other chat sends its own
  await ui.unmount()
})

test('an empty or cancelled queue box sends nothing', async ($, on) => {
  engine(on, [])
  const sent: string[] = []
  on('prompt.submit', (_, e) => (sent.push((e as { text: string }).text), { text: (e as { text: string }).text }) as never)
  const ran = helpers(on, { queue: '' })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const band = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await band.press({ key: 'queue-self' })
  expect(ran.queue).toBe(1)
  expect(sent).toHaveLength(0)
  await band.unmount()
})

test('messages another chat queued for this one are sent in order, once', async ($, on) => {
  const store: Backing = new Map()
  const clock = engine(on, [], { 'queue:me': ['first thing', 'second thing'] }, true, store)
  const sent: string[] = []
  on('prompt.submit', (_, e) => (sent.push((e as { text: string }).text), { text: (e as { text: string }).text }) as never)
  helpers(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.advance(5000)
  expect(sent).toEqual(['first thing', 'second thing'])
  expect(store.get('queue:me')?.value).toEqual([])
  await clock.advance(5000)
  expect(sent).toHaveLength(2)
})

test('clicking the screen crab\'s words opens the chat; its + queues a message', async ($, on) => {
  const clock = engine(on, [], { 'pref:muted': true })
  const sent: string[] = []
  on('prompt.submit', (_, e) => (sent.push((e as { text: string }).text), { text: (e as { text: string }).text }) as never)
  on('turn.complete', () => ({ text: '' }) as never)
  on('ui.toast', () => ({ value: undefined }) as never)
  let click = 'open'
  const ran = { focus: 0, queue: 0 }
  on('process.run', (_, e) => {
    const cmd = (e as unknown as { argv: string[] }).argv.join(' ')
    if (/focus\.ps1/.test(cmd)) ran.focus++
    if (/queue\.ps1/.test(cmd)) ran.queue++
    const stdout = /GetForegroundWindow/.test(cmd) ? 'chrome' : /crawl\.ps1/.test(cmd) ? `${click}\r\n` : /queue\.ps1/.test(cmd) ? '"and then deploy"' : ''
    return { value: { exitCode: 0, stdout, stderr: '' } } as never
  })
  await $.session.start({ cwd: 'C:/work/Project Fire', surface: 'desktop', isInteractive: true })
  const finish = async () => {
    await $.turn.complete({ answer: 'I pushed it.', durationMs: 1, isAborted: false } as never)
    await clock.advance(100)
  }
  await finish()
  expect(ran).toEqual({ focus: 1, queue: 0 })
  // The old hand-back: a bare "queue" still falls back to the separate box.
  click = 'queue'
  await finish()
  expect(ran).toEqual({ focus: 1, queue: 1 })
  expect(sent).toEqual(['and then deploy'])
  // The + now opens the box inside the crab's own process: the typed text comes back, and no second box starts.
  click = 'text "run it \\u2014 then push"'
  await finish()
  expect(ran).toEqual({ focus: 1, queue: 1 })
  expect(sent).toEqual(['and then deploy', 'run it — then push'])
})

test('the pop-ups switch turns off every pop-up: the permission ask and the screen crab; the bell still follows its own button', async ($, on) => {
  const clock = engine(on, [], { 'pref:askpopup': false })
  const ran = { crab: 0, ask: 0, bell: 0 }
  on('process.run', (_, e) => {
    const cmd = (e as unknown as { argv: string[] }).argv.join(' ')
    if (/crawl\.ps1/.test(cmd)) ran.crab++
    if (/ask\.ps1/.test(cmd)) ran.ask++
    if (/SoundPlayer/.test(cmd)) ran.bell++
    const stdout = /GetForegroundWindow/.test(cmd) ? 'chrome' : ''
    return { value: { exitCode: 0, stdout, stderr: '' } } as never
  })
  on('classic.PermissionRequest', () => ({ value: {} }) as never)
  on('turn.complete', () => ({ text: '' }) as never)
  on('audio.play', () => ({ value: undefined }) as never)
  await $.session.start({ cwd: 'C:/work', surface: 'desktop', isInteractive: true })

  // Off, and away from Claude: no crab, no permission window, but the bell still rings.
  await $.turn.complete({ answer: 'Done.', durationMs: 1, isAborted: false } as never)
  await $.classic.PermissionRequest({ tool_name: 'Bash', tool_input: { command: 'ls' } } as never)
  await clock.advance(200)
  expect(ran).toEqual({ crab: 0, ask: 0, bell: 1 })

  // Off and muted: nothing at all.
  const band = await $.ui.mount({ plugin: 'crab-crew', component: 'AbovePrompt', surface: 'desktop', props: {} } as never)
  await band.press({ key: 'sound-toggle' })
  await clock.advance(200)
  ran.bell = 0
  await $.turn.complete({ answer: 'Done.', durationMs: 1, isAborted: false } as never)
  await clock.advance(200)
  expect(ran).toEqual({ crab: 0, ask: 0, bell: 0 })

  // Switched back on: the crab and the permission window come back.
  await band.press({ key: 'ask-toggle' })
  await $.turn.complete({ answer: 'Done.', durationMs: 1, isAborted: false } as never)
  await $.classic.PermissionRequest({ tool_name: 'Bash', tool_input: { command: 'ls' } } as never)
  await clock.advance(200)
  expect(ran.crab).toBe(1)
  expect(ran.ask).toBe(1)
  await band.unmount()
})

test('a crab warns once when the cache is about to go cold', async ($, on) => {
  const clock = engine(on, [], {}, true, undefined, 6 * 60_000)
  const sent: { label?: string; text: string }[] = []
  on('process.run', (_, e) => {
    const stdin = (e as unknown as { init?: { stdin?: string }; stdin?: string }).init?.stdin ?? (e as unknown as { stdin?: string }).stdin
    if (stdin) sent.push(JSON.parse(stdin))
    return { value: { exitCode: 0, stdout: 'rang', stderr: '' } } as never
  })
  await $.session.start({ cwd: 'C:/work', surface: 'desktop', isInteractive: true })
  // This cache expires 6 minutes in; the warning is for the last 5.
  await clock.advance(40_000)
  expect(sent).toHaveLength(0)
  await clock.advance(60_000)
  expect(sent).toHaveLength(1)
  expect(sent[0]!.label).toBe('Cache going cold')
  expect(sent[0]!.text).toMatch(/min left/)
})

test('a crab warns at 80% and 95% of a limit, once each', async ($, on) => {
  const clock = engine(on, [])
  const sent: { label?: string; text: string }[] = []
  on('process.run', (_, e) => {
    const stdin = (e as unknown as { init?: { stdin?: string }; stdin?: string }).init?.stdin ?? (e as unknown as { stdin?: string }).stdin
    if (stdin) sent.push(JSON.parse(stdin))
    return { value: { exitCode: 0, stdout: 'rang', stderr: '' } } as never
  })
  on('session.measure', (_, e) => ({ changed: e.changed }) as never)
  await $.session.start({ cwd: 'C:/work', surface: 'desktop', isInteractive: true })
  const measure = async (percentUsed: number) => {
    await $.session.measure({
      context: { window: 200_000, percent: 40 },
      rateLimits: [{ kind: 'five_hour', percentUsed, resetsAt: new Date(NOW + 3_600_000).toISOString() }],
      changed: ['rateLimits'],
    } as never)
    await clock.advance(100)
  }
  for (const p of [60, 81, 85, 96, 99]) await measure(p)
  expect(sent.map(x => x.text.split(',')[0])).toEqual(['5-hour limit is at 81%', '5-hour limit is at 96%'])
  expect(sent[0]!.label).toBe('Usage warning')
})


test('context is measured against the compaction window and follows a typed /compact', async ($, on) => {
  const live: { tokens?: number; estimate: number } = { tokens: 84_000, estimate: 0 }
  const clock = engine(on, [], {}, true, undefined, undefined, live)
  on('session.compact', () => ({ messages: [{ role: 'user', text: 'summary', toolUses: [] }] }) as never)
  const shows = async (pattern: RegExp) => {
    const band = await $.ui.mount({ plugin: 'crab-crew', component: 'AbovePrompt', surface: 'terminal', props: {} } as never)
    const found = await band.find({ type: 'Text', text: pattern })
    await band.unmount()
    return Boolean(found)
  }
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect(await shows(/^53%/)).toBe(true) // 84k of the 160k compaction window, not of 200k

  live.tokens = undefined
  live.estimate = 32_000
  await $.session.compact({ trigger: 'manual', messages: [{ role: 'user', text: 'summary', toolUses: [] }] } as never)
  await clock.advance(2_000)
  expect(await shows(/^~20%/)).toBe(true)
  expect(await shows(/^53%/)).toBe(false)
})

test('a grill asks one at a time, and away from Claude the crab asks each question', async ($, on) => {
  engine(on, [])
  const asked: string[] = []
  on('skill.prompt', (_, e) => ({ text: e.text }))
  on('tool.call', () => ({ result: 'dialog' }) as never)
  on('process.run', (_, e) => {
    const sent = e as unknown as { argv?: string[]; command?: string[]; stdin?: string; init?: { stdin?: string } }
    const stdin = sent.stdin ?? sent.init?.stdin
    if (stdin) asked.push(JSON.parse(stdin).question)
    const stdout = /GetForegroundWindow/.test((sent.argv ?? []).join(' ')) ? 'chrome' : btoa('Yes please')
    return { value: { exitCode: 0, stdout, stderr: '' } } as never
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const skill = await $.skill.prompt({ skill: 'mattpocock-skills:grilling', text: 'Grill.', frontmatter: {}, source: 'plugin' } as never)
  expect(skill.text).toMatch(/one question at a time/)

  const questions = ['First?', 'Second?'].map(question => ({
    question, header: 'h', multiSelect: false, options: [{ label: 'Yes', description: '' }, { label: 'No', description: '' }],
  }))
  const out = await $.tool.call({ tool: 'AskUserQuestion', questions } as never)
  expect(asked).toEqual(['First?', 'Second?'])
  expect(JSON.stringify(out.result)).toMatch(/"Second\?":"Yes please"/)
})

test('any question pops up only when you are away from Claude', async ($, on) => {
  engine(on, [])
  let front = 'claude'
  let popups = 0
  on('tool.call', () => ({ result: 'dialog' }) as never)
  on('process.run', (_, e) => {
    const cmd = (e as unknown as { argv: string[] }).argv.join(' ')
    if (/grill\.ps1/.test(cmd)) popups++
    const stdout = /GetForegroundWindow/.test(cmd) ? front : /grill\.ps1/.test(cmd) ? btoa('Yes') : ''
    return { value: { exitCode: 0, stdout, stderr: '' } } as never
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const questions = [{ question: 'Go?', header: 'h', multiSelect: false, options: [{ label: 'Yes', description: '' }, { label: 'No', description: '' }] }]
  const ask = async () => JSON.stringify((await $.tool.call({ tool: 'AskUserQuestion', questions } as never)).result)

  expect(await ask()).toBe('"dialog"')
  expect(popups).toBe(0)
  front = 'chrome'
  expect(await ask()).toMatch(/"Go\?":"Yes"/)
  expect(popups).toBe(1)
})

test('a reply that ends on a question is answered from the window and sent into the chat', async ($, on) => {
  const clock = engine(on, [])
  const sent: string[] = []
  const shown: { question: string; draft: string; options: unknown[] }[] = []
  on('turn.complete', () => ({ text: '' }) as never)
  on('prompt.submit', (_, e) => (sent.push(e.text), { text: e.text }))
  on('process.run', (_, e) => {
    const { argv, init, stdin } = e as unknown as { argv: string[]; init?: { stdin?: string }; stdin?: string }
    const cmd = argv.join(' ')
    let stdout = /GetForegroundWindow/.test(cmd) ? 'chrome' : ''
    if (/grill\.ps1/.test(cmd)) {
      shown.push(JSON.parse(init?.stdin ?? stdin ?? ''))
      // The first window runs out of time with words half typed; the second is answered.
      stdout = shown.length === 1 ? `again:${btoa('ye')}` : btoa('Yes')
    }
    return { value: { exitCode: 0, stdout, stderr: '' } } as never
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.turn.complete({ answer: 'I fixed the test.\n\nShould I push it?', durationMs: 1, isAborted: false } as never)
  await clock.advance(100)
  expect(shown.map(s => s.draft)).toEqual(['', 'ye'])
  expect(shown[0]!.question).toContain('Should I push it?')
  expect(shown[0]!.options).toHaveLength(2)
  expect(sent).toEqual(['Yes'])
})

test('a broken question window still sends the crab out', async ($, on) => {
  const clock = engine(on, [])
  const ran: string[] = []
  on('turn.complete', () => ({ text: '' }) as never)
  on('process.run', (_, e) => {
    const cmd = (e as unknown as { argv: string[] }).argv.join(' ')
    if (/(grill|crawl)\.ps1/.test(cmd)) ran.push(/grill/.test(cmd) ? 'window' : 'crab')
    const exitCode = /grill\.ps1/.test(cmd) ? 1 : 0
    return { value: { exitCode, stdout: /GetForegroundWindow/.test(cmd) ? 'chrome' : '', stderr: '' } } as never
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.turn.complete({ answer: 'Should I push it?', durationMs: 1, isAborted: false } as never)
  await clock.advance(100)
  expect(ran).toEqual(['window', 'crab'])
})
