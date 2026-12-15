import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { nextRole, roleOf, termCrab } from './art'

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

function engine(on: On, opened: string[], seed: Record<string, unknown> = {}, hasLimits = true) {
  const clock = mock.clock(on, { now: NOW })
  mock.store(on, {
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
  on('session.usage', () => ({
    value: {
      startedAt: NOW,
      context: { window: 200_000, percent: 42 },
      rateLimits: hasLimits
        ? [
            { kind: 'five_hour', percentUsed: 37, resetsAt: new Date(NOW + 2 * 3_600_000 + 15 * 60_000).toISOString() },
            { kind: 'seven_day', percentUsed: 12, resetsAt: new Date(NOW + 3 * 86_400_000).toISOString() },
          ]
        : [],
      promptCache: { ttl: '1h', expiresAt: NOW + 45 * 60_000 },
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
  expect(sent.map(x => [x.outcome, x.text])).toEqual([
    ['done', 'The screen crab is on GitHub now'],
    ['asks', 'Needs you: Should I push it?'],
    ['done', 'finished replying'],
  ])
  expect(asked).toBe(0)
})

