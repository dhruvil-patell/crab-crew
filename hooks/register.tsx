import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, RenderChildren, SessionContextUsage, SessionRateLimit, TurnUsage } from 'claude-code'

import type { Agent, AwakeHold, Crew, HistoryItem, Meters, SharedLimits } from '../types'
import { AMBER, CLAY, GREEN, MUTED, RED, bar, chatIcon, crab, doneFrames, nextRole, roleOf, sleepyCrab, termCrab, termSleepyCrab, roleLabel, tile, toolRole } from './art'
import type { Gauge, Outcome } from './art'
import { applyPlan, leftInPlan, signalsMore } from './progress'
import type { Step } from './progress'

const PANE = 'crab-crew'
const KEY = 'crew:'
const FOLD_AFTER = 60_000
const ALIVE_FOR = 90_000

const NO_METERS: Meters = {
  context: null,
  isContextEstimated: false,
  fiveHour: null,
  fiveHourResets: '',
  week: null,
  weekResets: '',
  cacheExpiresAt: 0,
  cacheTtl: '1h',
}

const agents = atom({ plugin: 'crab-crew', key: 'agents' } as const, [], { shape: 'agents-1' })
const others = atom({ plugin: 'crab-crew', key: 'others' } as const, [], { shape: 'others-1' })
const meters = atom({ plugin: 'crab-crew', key: 'meters' } as const, NO_METERS, { shape: 'meters-1' })
const title = atom({ plugin: 'crab-crew', key: 'title' } as const, '')
const clockNow = atom({ plugin: 'crab-crew', key: 'now' } as const, 0)
const history = atom({ plugin: 'crab-crew', key: 'history' } as const, [], { shape: 'history-1' })
const showAll = atom({ plugin: 'crab-crew', key: 'showAll' } as const, false)
const muted = atom({ plugin: 'crab-crew', key: 'muted' } as const, false)
const awake = atom({ plugin: 'crab-crew', key: 'awake' } as const, false)
const askAway = atom({ plugin: 'crab-crew', key: 'askAway' } as const, true)
// What this chat itself is up to, for the little crab in the strip.
const doing = atom({ plugin: 'crab-crew', key: 'doing' } as const, { role: 'other', busy: false })

// The finish chime, a mute switch every chat shares, and the usage every chat shares.
const CHIME = { asset: 'sounds/done.wav' } as const
const MUTED_KEY = 'pref:muted'
const LIMITS_KEY = 'usage:last'
// One switch for every pop-up the mod opens by itself. (The key keeps its first name so saved choices still hold.)
const ASK_KEY = 'pref:askpopup'

// The history of finished agents, shared by every chat on this computer.
const HISTORY = 'history'
// Agents deleted from view, so they stay gone in every chat.
const HIDDEN = 'hidden'
const KEEP = 60
const SHORT_LIST = 8
let hiddenIds = new Set<string>()

// ---------- formatting ----------

const ago = (ms: number) => {
  const m = Math.floor(ms / 60_000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m}m ago`
  const hours = Math.floor(m / 60)
  return hours < 24 ? `${hours}h ago` : `${Math.floor(hours / 24)}d ago`
}

const timer = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000))
  return s >= 3600
    ? `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
    : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

const until = (iso: string, now: number) => {
  const left = Date.parse(iso) - now
  if (!Number.isFinite(left) || left <= 0) return ''
  const m = Math.round(left / 60_000)
  if (m >= 1440) return `resets in ${Math.floor(m / 1440)}d ${Math.round((m % 1440) / 60)}h`
  return m >= 60 ? `resets in ${Math.floor(m / 60)}h ${m % 60}m` : `resets in ${m}m`
}

const heat = (percent: number) => (percent >= 90 ? RED : percent >= 70 ? AMBER : CLAY)

const shortModel = (m: string | undefined) => (m ?? '').replace(/^claude-/, '').replace(/-\d{8}$/, '')

const inputOf = (u: TurnUsage) =>
  u.input_tokens + u.cache_read_input_tokens + u.cache_creation_input_tokens

function gauges(m: Meters, now: number): Gauge[] {
  const limit = (label: string, percent: number | null, resets: string): Gauge => {
    // A window whose reset time has passed starts again from nothing.
    const hasReset = percent !== null && resets !== '' && Date.parse(resets) <= now
    const shown = hasReset ? 0 : percent
    return {
      label,
      value: shown === null ? '—' : `${Math.round(shown)}%`,
      sub: shown === null ? 'after first reply' : hasReset ? 'just reset' : until(resets, now) || 'used',
      fill: (shown ?? 0) / 100,
      color: heat(shown ?? 0),
    }
  }
  const left = m.cacheExpiresAt - now
  const ttlMs = m.cacheTtl === '1h' ? 3_600_000 : 300_000
  const isWarm = m.cacheExpiresAt > 0 && left > 0

  return [
    limit('5-hour', m.fiveHour, m.fiveHourResets),
    limit('Weekly', m.week, m.weekResets),
    {
      ...limit('Context', m.context, ''),
      ...(m.isContextEstimated && m.context !== null ? { value: `~${Math.round(m.context)}%` } : {}),
      sub: m.context === null ? 'after next reply' : m.isContextEstimated ? 'estimate' : 'of the window',
    },
    {
      label: 'Cache',
      value: isWarm ? timer(left) : 'cold',
      sub: isWarm ? `${m.cacheTtl === '1h' ? '60' : '5'} min cache` : 're-reads on reply',
      fill: isWarm ? Math.min(1, left / ttlMs) : 0,
      color: !isWarm ? MUTED : left < ttlMs / 12 ? RED : left < ttlMs / 4 ? AMBER : GREEN,
    },
  ]
}

// ---------- engine work ----------

// Each chat's context window size, learned whenever the meters refresh, so painting the pane
// (every second while agents run) doesn't ask the engine for it again.
const windows = new Map<string, number>()

// The size /context measures a chat against. It is the compaction window, which can be smaller
// than the model's own, so it is asked for once and again only when the model's window changes.
const limits = new Map<string, { window: number; max: number }>()
// Chats that just compacted, and how many more ticks should re-read their context.
const recheck = new Map<string, number>()

async function contextFill($: EngineInterface, sid: string, context: SessionContextUsage) {
  const { tokens, window } = context
  const held = limits.get(sid)
  let max = held && held.window === window ? held.max : 0
  let estimate: number | null = null
  // With no reading yet (a new or just-compacted chat) a local estimate stands in; it is free.
  if (!max || tokens === undefined) {
    try {
      const full = (await $.session.usage({ breakdown: 'summary' })).context.breakdown
      if (full?.rawMaxTokens) {
        max = full.rawMaxTokens
        limits.set(sid, { window, max })
        estimate = Math.round((full.totalTokens / max) * 100)
      }
    } catch {
      // The plain figures below still work.
    }
  }
  windows.set(sid, max || window || 200_000)
  if (tokens === undefined) return { context: estimate, isContextEstimated: estimate !== null }
  return {
    context: max ? Math.min(100, Math.round((tokens / max) * 100)) : (context.percent ?? null),
    isContextEstimated: false,
  }
}

async function refreshMeters($: EngineInterface) {
  const usage = await $.session.usage()
  const fill = await contextFill($, await $.session.id(), usage.context)
  await update($, meters, m => ({
    ...m,
    ...fill,
    cacheExpiresAt: usage.promptCache?.expiresAt ?? 0,
    cacheTtl: usage.promptCache?.ttl ?? m.cacheTtl,
  }))
  // The 5-hour and weekly figures come from the newest reading any chat shared.
  // Only if no chat has shared one yet does this chat's own (maybe older) reading stand in.
  if (!(await useSharedLimits($))) await applyLimits($, usage.rateLimits)
}

const limitsOf = (list: readonly SessionRateLimit[]) => {
  const five = list.find(r => r.kind === 'five_hour')
  const week = list.find(r => r.kind === 'seven_day')
  return { five, week }
}

async function applyLimits($: EngineInterface, list: readonly SessionRateLimit[]) {
  const { five, week } = limitsOf(list)
  if (!five && !week) return
  await update($, meters, m => ({
    ...m,
    fiveHour: five?.percentUsed ?? m.fiveHour,
    fiveHourResets: five?.resetsAt ?? m.fiveHourResets,
    week: week?.percentUsed ?? m.week,
    weekResets: week?.resetsAt ?? m.weekResets,
  }))
}

// A reply just brought fresh limits: show them here and hand them to every other chat.
// Only this path writes the shared reading, so an idle chat can never overwrite newer numbers.
async function publishLimits($: EngineInterface, list: readonly SessionRateLimit[]) {
  const { five, week } = limitsOf(list)
  if (!five && !week) return
  await applyLimits($, list)
  const m = await read($, meters)
  const mine: SharedLimits = {
    fiveHour: m.fiveHour,
    fiveHourResets: m.fiveHourResets,
    week: m.week,
    weekResets: m.weekResets,
    at: await $.clock.now(),
  }
  await $.store.set(LIMITS_KEY, mine)
  appliedAt.set(await $.session.id(), mine.at)
  quietly(warnUsage($, list))
}

// When each chat last took the shared reading.
const appliedAt = new Map<string, number>()

// Take the shared reading if it's newer than what this chat shows. Answers whether one exists.
async function useSharedLimits($: EngineInterface): Promise<boolean> {
  const held = (await $.store.get(LIMITS_KEY)) as SharedLimits | undefined
  if (!held || typeof held.at !== 'number') return false
  const sid = await $.session.id()
  if (held.at <= (appliedAt.get(sid) ?? 0)) return true
  appliedAt.set(sid, held.at)
  await update($, meters, m => ({
    ...m,
    fiveHour: held.fiveHour ?? m.fiveHour,
    fiveHourResets: held.fiveHourResets || m.fiveHourResets,
    week: held.week ?? m.week,
    weekResets: held.weekResets || m.weekResets,
  }))
  return true
}

// ---------- sound ----------

async function loadMuted($: EngineInterface) {
  const isMuted = (await $.store.get(MUTED_KEY)) === true
  if ((await read($, muted)) !== isMuted) await update($, muted, () => isMuted)
}

// Pop-ups (the permission ask and the screen crab): on unless switched off. Every chat shares the choice.
async function loadAsk($: EngineInterface) {
  const isOn = (await $.store.get(ASK_KEY)) !== false
  if ((await read($, askAway)) !== isOn) await update($, askAway, () => isOn)
}

async function toggleAsk($: EngineInterface) {
  const isOn = !(await read($, askAway))
  await update($, askAway, () => isOn)
  quietly($.store.set(ASK_KEY, isOn))
}

async function chime($: EngineInterface) {
  if (await read($, muted)) return
  const root = $.plugin.root
  if (/^[A-Za-z]:[\\/]/.test(root)) {
    // The Windows app doesn't play a mod's sounds, so Windows' own player does.
    const file = `${root}\\${CHIME.asset.replace(/\//g, '\\')}`.replace(/'/g, "''")
    const { exitCode, stderr } = await $.process.run(
      [
        'powershell',
        '-NoProfile',
        '-NonInteractive',
        '-WindowStyle',
        'Hidden',
        '-Command',
        `(New-Object System.Media.SoundPlayer '${file}').PlaySync()`,
      ],
      { timeoutMs: 15_000 },
    )
    if (exitCode !== 0) throw new Error(stderr.trim() || `PowerShell exited with ${exitCode}`)
    return
  }
  await $.audio.play(CHIME, { gain: 0.8 })
}

// The bell button: mutes or unmutes the finish chime in every chat. Unmuting plays it once, so you hear it works.
async function toggleSound($: EngineInterface) {
  const isMuted = !(await read($, muted))
  await update($, muted, () => isMuted)
  quietly($.store.set(MUTED_KEY, isMuted))
  if (isMuted) return
  try {
    await chime($)
  } catch (err) {
    await $.ui.toast(`Couldn't play the chime: ${err instanceof Error ? err.message : String(err)}`)
  }
}

// ---------- insomnia: keep the computer awake ----------

// One chat holds the computer awake for all of them. It says so in the shared store
// every few seconds, so if that chat goes away the hold is seen to be over.
const AWAKE_KEY = 'awake'
const AWAKE_FRESH = 60_000
const awakeLoops = new Set<string>()

const isHeld = (held: AwakeHold | undefined, now: number): held is AwakeHold =>
  Boolean(held && typeof held.at === 'number' && now - held.at < AWAKE_FRESH)

const tidy = (sid: string) => sid.replace(/[^\w-]/g, '')

// The helper watches for this file and lets go of the computer when it appears.
const stopHolding = ($: EngineInterface, owner: string, how: 'stop' | 'clear') =>
  $.process.run(
    [
      ...POWERSHELL,
      '-Command',
      `$f = Join-Path $env:TEMP 'crab-crew-awake-${tidy(owner)}.stop'; ${how === 'stop' ? 'New-Item -Force -ItemType File $f | Out-Null' : 'Remove-Item -Force -ErrorAction SilentlyContinue $f'}`,
    ],
    { timeoutMs: 15_000 },
  )

// Holds the computer awake for as long as this chat is the one the shared store names.
async function holdAwake($: EngineInterface, sid: string) {
  if (awakeLoops.has(sid)) return
  awakeLoops.add(sid)
  try {
    for (;;) {
      const held = (await $.store.get(AWAKE_KEY)) as AwakeHold | undefined
      if (!isHeld(held, await $.clock.now()) || held.owner !== sid) break
      const { exitCode, stderr } = await $.process.run(
        [...POWERSHELL, '-ExecutionPolicy', 'Bypass', '-File', `${$.plugin.root}\\scripts\\awake.ps1`, tidy(sid), '540'],
        { timeoutMs: 580_000 },
      )
      if (exitCode !== 0) throw new Error(stderr.trim().slice(0, 200) || `PowerShell exited with ${exitCode}`)
    }
  } catch (err) {
    await $.store.delete(AWAKE_KEY)
    await update($, awake, () => false)
    await $.ui.toast(`Couldn't keep the computer awake: ${err instanceof Error ? err.message : String(err)}`)
  } finally {
    awakeLoops.delete(sid)
  }
}

async function loadAwake($: EngineInterface) {
  const held = (await $.store.get(AWAKE_KEY)) as AwakeHold | undefined
  const isOn = isHeld(held, await $.clock.now())
  if ((await read($, awake)) !== isOn) await update($, awake, () => isOn)
  // A chat that reloaded while holding the computer awake picks the hold back up.
  if (isOn && held.owner === (await $.session.id())) quietly(holdAwake($, held.owner))
}

// The Insomnia button: stops the computer sleeping until pressed again, from any chat.
async function toggleAwake($: EngineInterface) {
  if (!/^[A-Za-z]:[\\/]/.test($.plugin.root)) {
    await $.ui.toast('Insomnia only works on Windows.')
    return
  }
  const sid = await $.session.id()
  const held = (await $.store.get(AWAKE_KEY)) as AwakeHold | undefined
  if (isHeld(held, await $.clock.now())) {
    await $.store.delete(AWAKE_KEY)
    await update($, awake, () => false)
    quietly(stopHolding($, held.owner, 'stop'))
    return
  }
  await $.store.set(AWAKE_KEY, { owner: sid, at: await $.clock.now() } satisfies AwakeHold)
  await update($, awake, () => true)
  await stopHolding($, sid, 'clear')
  quietly(holdAwake($, sid))
}

// While this chat is the one holding the computer awake, keep saying so.
async function keepSaying($: EngineInterface) {
  const sid = await $.session.id()
  const held = (await $.store.get(AWAKE_KEY)) as AwakeHold | undefined
  if (isHeld(held, await $.clock.now()) && held.owner === sid) {
    await $.store.set(AWAKE_KEY, { owner: sid, at: await $.clock.now() } satisfies AwakeHold)
  }
}

// ---------- the crab that crawls onto the screen ----------

// Prints the program whose window is in front, or "minimized" if that window is tucked away.
const FRONT_APP = [
  `Add-Type -Name U -Namespace W -MemberDefinition '[DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(System.IntPtr h, out uint p); [DllImport("user32.dll")] public static extern bool IsIconic(System.IntPtr h);'`,
  `$h = [W.U]::GetForegroundWindow()`,
  `$p = [uint32]0`,
  `[void][W.U]::GetWindowThreadProcessId($h, [ref]$p)`,
  `if ([W.U]::IsIconic($h)) { 'minimized' } else { (Get-Process -Id $p).ProcessName }`,
].join('; ')

const POWERSHELL = ['powershell', '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden']

// What is in front right now. The crab stays home only when that is surely Claude:
// the bare desktop, another app, or no answer at all still gets one.
async function frontApp($: EngineInterface) {
  try {
    const { exitCode, stdout } = await $.process.run([...POWERSHELL, '-Command', FRONT_APP], { timeoutMs: 15_000 })
    return exitCode === 0 ? stdout.trim().toLowerCase() : ''
  } catch {
    return ''
  }
}

const plain = (s: string) =>
  s.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`#>"]+/g, '').replace(/\s+/g, ' ').trim()

const clip = (s: string, max = 70) => {
  if (s.length <= max) return s
  const head = s.slice(0, max - 1)
  return `${head.slice(0, head.lastIndexOf(' ') > 40 ? head.lastIndexOf(' ') : head.length).trimEnd()}…`
}

// Half a sentence about the reply, taken from the reply itself, so it costs no tokens.
function gist(answer: string, max = 70): { text: string; asks: boolean } {
  const lines = answer
    .replace(/```[\s\S]*?```/g, '')
    .split('\n')
    .map(l => l.trim())
    .filter(l => l && !/^(#|\||---)/.test(l))
    .map(l => plain(l.replace(/^([-*+]|\d+\.)\s+/, '')))
    .filter(Boolean)
  const sentences = (l: string) => l.split(/(?<=[.!?])\s+/)
  const last = lines[lines.length - 1] ?? ''
  if (last.endsWith('?')) {
    const all = sentences(last)
    return { text: clip(`Needs you: ${all[all.length - 1]}`, max), asks: true }
  }
  const all = lines.flatMap(sentences)
  // Openers like "Glad it works." say nothing about what got done.
  const told = all.find(x => x.split(' ').length >= 4) ?? all[0]
  return { text: told ? clip(told.replace(/[.:]$/, ''), max) : 'finished replying', asks: false }
}

// PowerShell reads its input in the old Windows alphabet, so send plain ASCII.
const ascii = (s: string) => s.replace(/[\u007f-\uffff]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)

// Each chat's plan list, kept to tell finished work from work that is only partly done.
const plans = new Map<string, Step[]>()

// Terminal chats: their window is the terminal, so "is the Claude app in front" says nothing about them.
const inTerminal = new Set<string>()

// A chat finished. Every bell comes with a crab that says which chat and what got done,
// and the crab rings it as the words appear. Muted, the crab only comes if you're away.
async function announce($: EngineInterface, answer: string, isFailed: boolean) {
  const sid = await $.session.id()
  // Is this chat's work really all done? Steps left in its plan, agents still running, or a reply that says more is left.
  const left = leftInPlan(plans.get(sid) ?? [])
  const agentsGoing = (await read($, agents)).filter(a => a.status === 'running').length
  const unfinished = left
    ? `${left.done} of ${left.total} steps done`
    : agentsGoing
      ? `${agentsGoing} agent${agentsGoing === 1 ? '' : 's'} still working`
      : signalsMore(answer)
        ? 'More to do'
        : ''
  const root = $.plugin.root
  const isMuted = await read($, muted)
  // The crab is a Windows window: elsewhere there is only the bell. With pop-ups off it is the same.
  if (!/^[A-Za-z]:[\\/]/.test(root) || (await $.store.get(ASK_KEY)) === false) return chime($)
  // A question to answer comes with its own window, in place of the crab.
  if (!isFailed && gist(answer).asks && (await askFromReply($, answer))) return
  let front = 'not checked'
  // The last attempt is kept, so a crab that never showed can be explained.
  const note = (result: string) =>
    quietly($.store.set('crawl:last', { at: new Date().toISOString(), front, result }))
  if (isMuted) {
    if (inTerminal.has(await $.session.id())) return
    front = await frontApp($)
    if (front === 'claude') return note('stayed home: muted, and Claude is in front')
  }

  let hasRung = false
  try {
    const chat = (await read($, title)) || 'Claude'
    const said = gist(answer, unfinished ? 56 : 70)
    // Only a check means everything asked for is finished. A question after a plan that is fully
    // done ("Should I push it?") is still a finished job; with no plan to go by, a question gets the amber sign.
    const hasPlan = (plans.get(sid)?.length ?? 0) > 0
    const outcome: Outcome = isFailed ? 'failed' : unfinished ? 'working' : said.asks && !hasPlan ? 'asks' : 'done'
    const text = unfinished ? `${unfinished} · ${said.text}` : said.text
    const frames = doneFrames(outcome)
    note('crawling')
    const ran = await sendCrab($, chat, { chat, text, outcome, ring: !isMuted, frames })
    hasRung = ran.hasRung
    if (ran.exitCode !== 0) throw new Error(ran.why)
    note('shown')
  } catch (err) {
    const why = err instanceof Error ? err.message : String(err)
    note(`failed: ${why}`)
    await $.ui.toast(`The screen crab couldn't come out: ${why}`)
    // Never silent: if the crab didn't get as far as ringing, ring here.
    if (!hasRung) await chime($)
  }
}

// Sends the screen crab out and acts on what was clicked. A click on its words opens this
// chat; its + queues a message for it.
async function sendCrab($: EngineInterface, title: string, data: Record<string, unknown>) {
  const { exitCode, stdout, stderr } = await $.process.run(
    [...POWERSHELL, '-STA', '-ExecutionPolicy', 'Bypass', '-File', `${$.plugin.root}\\scripts\\crawl.ps1`],
    { stdin: ascii(JSON.stringify(data)), timeoutMs: 40_000 },
  )
  const self: ChatRef = { sid: 'self', title }
  // The + opens the queue box inside the crab's own process and hands back what was typed.
  const typed = /^text (".*")\s*$/m.exec(stdout)?.[1]
  if (/^open$/m.test(stdout)) quietly(openChat($, self))
  else if (typed) quietly(queueText($, self, JSON.parse(typed) as string))
  else if (/^queue$/m.test(stdout)) quietly(queueFor($, self))
  return { exitCode, hasRung: stdout.includes('rang'), why: stderr.trim().slice(0, 200) || `PowerShell exited with ${exitCode}` }
}

// ---------- warnings: the cache going cold, and the usage limits filling up ----------

// A crab for something worth knowing before it costs you. No model is asked: it costs no tokens.
async function alertCrab($: EngineInterface, label: string, about: string, text: string) {
  if (!/^[A-Za-z]:[\\/]/.test($.plugin.root)) {
    await $.ui.toast(`${label}: ${text}`)
    return
  }
  // With pop-ups off, the meters in the strip still show it.
  if ((await $.store.get(ASK_KEY)) === false) return
  try {
    const chat = (await read($, title)) || 'Claude'
    const ran = await sendCrab($, chat, {
      chat: about || chat,
      label,
      text,
      outcome: 'alert',
      ring: !(await read($, muted)),
      frames: doneFrames('alert'),
    })
    if (ran.exitCode !== 0) throw new Error(ran.why)
  } catch (err) {
    await $.ui.toast(`${label}: ${text}`)
  }
}

// The cache expiry each chat has already warned about, so each warns once.
const coldWarned = new Map<string, number>()

// An idle chat whose cache is nearly gone: replying now is cheaper than replying later.
async function warnColdCache($: EngineInterface) {
  const { cacheExpiresAt, cacheTtl } = await read($, meters)
  const left = cacheExpiresAt - (await $.clock.now())
  const lead = cacheTtl === '1h' ? 5 * 60_000 : 60_000
  if (cacheExpiresAt <= 0 || left <= 0 || left > lead || (await read($, doing)).busy) return
  const sid = await $.session.id()
  if (coldWarned.get(sid) === cacheExpiresAt) return
  coldWarned.set(sid, cacheExpiresAt)
  const minutes = Math.max(1, Math.round(left / 60_000))
  quietly(alertCrab($, 'Cache going cold', '', `About ${minutes} min left. Reply now to keep it cheaper.`))
}

// Which warnings have gone out, shared so only one chat gives each one.
const WARNED = 'warned'

// Warns once at 80% and once at 95% of each limit, for each stretch until it resets.
async function warnUsage($: EngineInterface, list: readonly SessionRateLimit[]) {
  const { five, week } = limitsOf(list)
  const now = await $.clock.now()
  for (const [name, limit] of [['5-hour', five], ['Weekly', week]] as const) {
    const level = !limit ? 0 : limit.percentUsed >= 95 ? 95 : limit.percentUsed >= 80 ? 80 : 0
    if (!limit || !level) continue
    const resets = limit.resetsAt ?? ''
    // Rounded to the hour, so a reset time that shifts by a few seconds isn't a new warning.
    const stretch = `${name}:${Math.round((Date.parse(resets) || 0) / 3_600_000)}`
    let isNew = false
    await change<string[]>($, WARNED, [], sent => {
      isNew = !sent.includes(`${stretch}:${level}`)
      const keys = level === 95 ? [`${stretch}:80`, `${stretch}:95`] : [`${stretch}:80`]
      return [...new Set([...sent, ...keys])].slice(-20)
    })
    if (!isNew) continue
    const when = until(resets, now)
    quietly(alertCrab($, 'Usage warning', 'all chats', `${name} limit is at ${Math.round(limit.percentUsed)}%${when ? `, ${when}` : ''}.`))
  }
}

// ---------- permission asks that find you away from Claude ----------

// Programs that count as "looking at a terminal chat".
const TERMINALS = new Set(['windowsterminal', 'wt', 'powershell', 'pwsh', 'cmd', 'conhost', 'alacritty', 'wezterm-gui', 'mintty', 'code'])

// What the call is about, in a line or two a person can read at a glance.
function describeCall(input: unknown): string {
  const o = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  const first = [o.command, o.file_path, o.path, o.url, o.pattern, o.query, o.description].find(v => typeof v === 'string' && v)
  const text = typeof first === 'string' ? first : JSON.stringify(o)
  return clip(text.replace(/\s+/g, ' ').trim(), 220)
}

const DENIED =
  'The user pressed "Don\'t allow" on the pop-up. Do not retry this or look for a way around it. ' +
  'Stop now, tell the user briefly what you were about to do, and wait for them to come back and say what to do instead.'

/**
 * When Claude needs a yes or no and you're in another program, a small window pops up with two
 * buttons. Returns the answer, or nothing to leave the question to the normal dialog: that is
 * what happens when you're looking at Claude, when the pop-up is switched off, when it can't open
 * and when nobody presses anything. It never answers by itself.
 */
async function askPerson($: EngineInterface, tool: string, input: unknown) {
  // A question isn't a yes or no: it has its own dialog (or the grill window).
  if (tool === 'AskUserQuestion') return undefined
  const root = $.plugin.root
  // The last ask is kept, like the screen crab's, so a pop-up that never showed can be explained.
  const note = (result: string, front = '') =>
    quietly($.store.set('ask:last', { at: new Date().toISOString(), tool, front, result }))
  if (!/^[A-Za-z]:[\\/]/.test(root)) return note('left to the dialog: not Windows')
  if ((await $.store.get(ASK_KEY)) === false) return note('left to the dialog: pop-ups are off')
  const sid = await $.session.id()
  const front = await frontApp($)
  if (inTerminal.has(sid) ? TERMINALS.has(front) : front === 'claude') {
    return note(`left to the dialog: you are looking at ${inTerminal.has(sid) ? 'the terminal' : 'Claude'} (${front})`, front)
  }
  note('popup shown', front)
  try {
    const { exitCode, stdout } = await $.process.run(
      [...POWERSHELL, '-STA', '-ExecutionPolicy', 'Bypass', '-File', `${root}\\scripts\\ask.ps1`],
      {
        stdin: ascii(
          JSON.stringify({
            chat: (await read($, title)) || 'Claude',
            tool: tool.replace(/^mcp__[^_]+__/, ''),
            detail: describeCall(input),
            ring: !(await read($, muted)),
            frames: doneFrames('asks'),
            // Coming back to one of these closes the pop-up and lets the normal dialog ask.
            returnTo: inTerminal.has(sid) ? [...TERMINALS] : ['claude'],
          }),
        ),
        timeoutMs: 600_000, // ten minutes at most; after that the normal dialog asks
      },
    )
    const said = stdout.trim().split(/\s+/).pop()
    if (exitCode === 0 && (said === 'allow' || said === 'deny')) {
      note(`answered: ${said}`, front)
      return said
    }
    note(`left to the dialog: no button pressed (exit ${exitCode})`, front)
  } catch (err) {
    note(`left to the dialog: pop-up failed: ${err instanceof Error ? err.message : String(err)}`, front)
  }
  return undefined
}

// ---------- questions: the crab asks, one at a time ----------

// Said beside each request, so questions come through the tool the crab can show.
const ASK_WITH_TOOL = 'When you need an answer or a decision from the user, ask with the AskUserQuestion tool rather than writing the question in chat.'

const ONE_AT_A_TIME = [
  'This replaces the instructions above about asking in rounds: ask exactly one question at a time.',
  'Ask it by calling AskUserQuestion with that single question and 2 to 4 options, your recommended answer first,',
  'instead of writing the question in chat. Wait for the answer before working out the next question.',
].join(' ')

type Question = { question: string; multiSelect?: boolean; options?: { label: string; description?: string }[] }

// Shows each question in the crab's window and collects the answers. Returns nothing when the
// window can't be used or is closed, which leaves the questions to Claude's own dialog.
// Only when you're somewhere else: at Claude or your terminal, the question is asked there.
async function crabAsks($: EngineInterface, questions: readonly Question[]) {
  const root = $.plugin.root
  if (!/^[A-Za-z]:[\\/]/.test(root) || (await $.store.get(ASK_KEY)) === false) return undefined
  const inTerm = inTerminal.has(await $.session.id())
  const front = await frontApp($)
  if (inTerm ? TERMINALS.has(front) : front === 'claude') return undefined
  const answers: Record<string, string> = {}
  for (const [i, q] of questions.entries()) {
    const said = await askWindow($, inTerm, {
      count: questions.length > 1 ? `question ${i + 1} of ${questions.length}` : 'your turn',
      question: q.question,
      multi: q.multiSelect === true,
      options: (q.options ?? []).map(o => ({ label: o.label, about: o.description ?? '' })),
    })
    if (said === undefined) return undefined
    answers[q.question] = said
  }
  return answers
}

const decode = (b64: string) => new TextDecoder().decode(Uint8Array.from(atob(b64), c => c.charCodeAt(0)))

// One question in the crab's window: what was answered, or nothing if it was closed. A program
// run can last ten minutes at most, so the window hands back its half-typed words and reopens.
async function askWindow($: EngineInterface, inTerm: boolean, ask: { count: string; question: string; multi: boolean; options: { label: string; about: string }[] }) {
  let draft = ''
  for (let round = 0; round < 50; round++) {
    const { exitCode, stdout } = await $.process.run(
      [...POWERSHELL, '-STA', '-ExecutionPolicy', 'Bypass', '-File', `${$.plugin.root}\\scripts\\grill.ps1`],
      {
        stdin: ascii(
          JSON.stringify({
            ...ask,
            chat: (await read($, title)) || 'Claude',
            draft,
            ring: round === 0 && !(await read($, muted)),
            frames: doneFrames('asks'),
            // Coming back to one of these closes the window, so the question is asked right there.
            returnTo: inTerm ? [...TERMINALS] : ['claude'],
          }),
        ),
        timeoutMs: 600_000,
      },
    )
    const said = stdout.trim()
    // A window that broke is not one you closed: the caller still has to tell you something.
    if (exitCode !== 0) throw new Error(`the question window exited with ${exitCode}`)
    if (!said) return undefined
    if (!said.startsWith('again:')) return decode(said)
    draft = decode(said.slice(6))
  }
  return undefined
}

// How many requests each chat has had, so an answer to an old question isn't sent into newer work.
const requests = new Map<string, number>()

// A reply that ends on a question finds you elsewhere: answer it in the window and the chat carries
// on. Says whether the window was used.
async function askFromReply($: EngineInterface, answer: string) {
  const sid = await $.session.id()
  const inTerm = inTerminal.has(sid)
  const front = await frontApp($)
  if (inTerm ? TERMINALS.has(front) : front === 'claude') return false
  const lines = answer.replace(/```[\s\S]*?```/g, '').split('\n').map(l => plain(l)).filter(Boolean)
  const question = lines.slice(-6).join('\n').slice(-600)
  const last = (lines[lines.length - 1] ?? '').split(/(?<=[.!?])\s+/).pop() ?? ''
  const isYesNo = /^(should|shall|want|do|does|did|can|could|is|are|would|may|will)\b/i.test(last)
  const before = requests.get(sid) ?? 0
  try {
    const said = await askWindow($, inTerm, {
      count: 'your turn',
      question,
      multi: false,
      options: isYesNo ? [{ label: 'Yes', about: '' }, { label: 'No', about: '' }] : [],
    })
    if (said !== undefined && (requests.get(sid) ?? 0) === before) {
      quietly($.prompt.submit({ text: said.slice(0, 4000), asUser: true }))
    }
    return true
  } catch {
    return false
  }
}

// ---------- opening a chat, and queueing something for it ----------

// A chat as the pane names it. "self" stands for this chat.
type ChatRef = { sid: string; title: string; surface?: 'terminal' | 'desktop' }

const QUEUE = 'queue:'

async function resolveChat($: EngineInterface, chat: ChatRef): Promise<Required<ChatRef>> {
  const mine = await $.session.id()
  const sid = chat.sid === 'self' ? mine : chat.sid
  const surface = chat.surface ?? (sid === mine && inTerminal.has(mine) ? 'terminal' : 'desktop')
  return { sid, title: chat.title, surface }
}

// Brings the window the chat runs in to the front: the Claude app, or its terminal.
async function openChat($: EngineInterface, ref: ChatRef) {
  if (!/^[A-Za-z]:[\\/]/.test($.plugin.root)) {
    await $.ui.toast('Opening a chat only works on Windows.')
    return
  }
  const chat = await resolveChat($, ref)
  const where = chat.surface === 'terminal' ? 'terminal' : 'Claude app'
  try {
    const { exitCode } = await $.process.run(
      [...POWERSHELL, '-ExecutionPolicy', 'Bypass', '-File', `${$.plugin.root}\\scripts\\focus.ps1`, chat.surface, chat.title],
      { timeoutMs: 15_000 },
    )
    if (exitCode !== 0) await $.ui.toast(`Couldn't find the ${where} window for "${chat.title}".`)
  } catch (err) {
    await $.ui.toast(`Couldn't open the ${where}: ${err instanceof Error ? err.message : String(err)}`)
  }
}

// Asks what to queue, then holds it until the chat is free. This chat sends it straight away
// (it waits its turn); another chat finds it in the shared store and sends it itself.
async function queueFor($: EngineInterface, ref: ChatRef) {
  if (!/^[A-Za-z]:[\\/]/.test($.plugin.root)) {
    await $.ui.toast('Queueing from here only works on Windows.')
    return
  }
  const chat = await resolveChat($, ref)
  try {
    const { exitCode, stdout } = await $.process.run(
      [...POWERSHELL, '-STA', '-ExecutionPolicy', 'Bypass', '-File', `${$.plugin.root}\\scripts\\queue.ps1`],
      { stdin: ascii(JSON.stringify({ chat: chat.title })), timeoutMs: 600_000 },
    )
    const text = exitCode === 0 && stdout.trim() ? (JSON.parse(stdout.trim()) as unknown) : ''
    if (typeof text !== 'string') return
    await queueText($, chat, text)
  } catch (err) {
    await $.ui.toast(`Couldn't queue that: ${err instanceof Error ? err.message : String(err)}`)
  }
}

// Holds a typed message for a chat: this chat sends it at once (it waits its turn), another picks it up from the store.
async function queueText($: EngineInterface, ref: ChatRef, text: string) {
  if (!text.trim()) return
  try {
    const chat = await resolveChat($, ref)
    if (chat.sid === (await $.session.id())) {
      quietly($.prompt.submit({ text: text.slice(0, 4000), asUser: true }))
    } else {
      await change<string[]>($, QUEUE + chat.sid, [], list => [...list, text.slice(0, 4000)].slice(-20))
    }
    await $.ui.toast(`Queued for ${chat.title}. It goes in when the chat is free.`)
  } catch (err) {
    await $.ui.toast(`Couldn't queue that: ${err instanceof Error ? err.message : String(err)}`)
  }
}

// Messages other chats queued for this one: take them out of the store and send them in order,
// each starting when the one before it has finished.
async function drainQueue($: EngineInterface) {
  const key = QUEUE + (await $.session.id())
  const waiting = (await $.store.get(key)) as string[] | undefined
  if (!Array.isArray(waiting) || waiting.length === 0) return
  let taken: string[] = []
  for (let i = 0; i < 5 && taken.length === 0; i++) {
    const held = (await $.store.get(key, { isVersioned: true })) as { value: unknown; version: number }
    const list = Array.isArray(held.value) ? (held.value as string[]) : []
    if (list.length === 0) return
    if ((await $.store.set(key, [] as never, { ifVersion: held.version })).isSet) taken = list
  }
  quietly(
    (async () => {
      for (const text of taken) await $.prompt.submit({ text, asUser: true })
    })(),
  )
}

// This session's crew, written where every other chat on this computer can read it.
async function publish($: EngineInterface) {
  const sid = await $.session.id()
  const crew: Crew = {
    sid,
    title: (await read($, title)) || 'New chat',
    updatedAt: await $.clock.now(),
    surface: inTerminal.has(sid) ? 'terminal' : 'desktop',
    agents: (await read($, agents)).slice(-12),
  }
  await $.store.set(KEY + sid, crew)
}

// Agents seen running in other chats, so a new one pops the pane once.
const seen = new Set<string>()
let isPrimed = false

async function gather($: EngineInterface) {
  const sid = await $.session.id()
  const now = await $.clock.now()
  const list: Crew[] = []
  const keys = (await $.store.keys()).filter(k => k.startsWith(KEY) && k !== KEY + sid)
  const crews = await Promise.all(keys.map(async key => [key, (await $.store.get(key)) as Crew | undefined] as const))
  for (const [key, crew] of crews) {
    if (!crew || typeof crew.updatedAt !== 'number') continue
    if (now - crew.updatedAt > 86_400_000) {
      await $.store.delete(key)
      continue
    }
    if (now - crew.updatedAt <= ALIVE_FOR) list.push(crew)
  }
  list.sort((a, b) => b.updatedAt - a.updatedAt)

  let hasNew = false
  for (const crew of list) {
    for (const a of crew.agents) {
      if (a.status !== 'running' || seen.has(a.id)) continue
      seen.add(a.id)
      hasNew = true
    }
  }
  await update($, others, () => list)
  await loadHistory($)
  await loadMuted($)
  await loadAsk($)
  await loadAwake($)
  await useSharedLimits($)
  await drainQueue($)
  if (hasNew && isPrimed) quietly(openPane($))
  isPrimed = true
}

// ---------- history ----------

// Read, change and write a store key other chats also write, retrying if one of them got in first.
async function change<T>($: EngineInterface, key: string, fallback: T, fn: (v: T) => T): Promise<T> {
  for (let i = 0; i < 5; i++) {
    const held = (await $.store.get(key, { isVersioned: true })) as { value: unknown; version: number }
    const value = fn((held.value as T | undefined) ?? fallback)
    const { isSet } = await $.store.set(key, value as never, { ifVersion: held.version })
    if (isSet) return value
  }
  throw new Error('store busy')
}

async function loadHistory($: EngineInterface) {
  const items = ((await $.store.get(HISTORY)) as HistoryItem[] | undefined) ?? []
  hiddenIds = new Set(((await $.store.get(HIDDEN)) as string[] | undefined) ?? [])
  const visible = items.filter(x => !hiddenIds.has(x.id))
  const current = await read($, history)
  const isSame = current.length === visible.length && current.every((x, i) => x.id === visible[i]!.id)
  if (!isSame) await update($, history, () => visible)
}

async function remember($: EngineInterface, a: Agent) {
  const item: HistoryItem = { ...a, chat: (await read($, title)) || 'New chat' }
  const items = await change<HistoryItem[]>($, HISTORY, [], list => [...list.filter(x => x.id !== a.id), item].slice(-KEEP))
  await update($, history, () => items.filter(x => !hiddenIds.has(x.id)))
}

async function hide($: EngineInterface, ids: string[]) {
  for (const id of ids) hiddenIds.add(id)
  // Gone from view at once; the shared store catches up just after.
  await update($, history, list => list.filter(x => !hiddenIds.has(x.id)))
  await update($, clockNow, n => n + 1)
  const gone = new Set(ids)
  await change<HistoryItem[]>($, HISTORY, [], list => list.filter(x => !gone.has(x.id)))
  await change<string[]>($, HIDDEN, [], list => [...new Set([...list, ...ids])].slice(-300))
}

// Deletes one finished agent from the pane and the history.
const forget = ($: EngineInterface, id: string) => quietly(hide($, [id]))

// Deletes every finished agent: the history and the finished cards above it.
async function clearAll($: EngineInterface) {
  const finished = [
    ...(await read($, agents)),
    ...(await read($, others)).flatMap(c => c.agents),
  ].filter(a => a.status !== 'running')
  const ids = [...(await read($, history)).map(x => x.id), ...finished.map(a => a.id)]
  await update($, showAll, () => false)
  quietly(hide($, ids))
}

const setAgent = ($: EngineInterface, id: string, change: (a: Agent) => Agent) =>
  update($, agents, list => list.map(a => (a.id === id ? change(a) : a)))

// Same as typing /compact: queued until Claude finishes the current reply.
async function compactChat($: EngineInterface) {
  void $.ui.toast('Compacting this chat. If Claude is replying, it waits until the reply ends.')
  try {
    await $.command.run({ command: 'compact' })
  } catch {
    await $.ui.toast("Couldn't compact right now. Try /compact.")
  }
  quietly(refreshMeters($))
}

const openPane = ($: EngineInterface) => $.ui.open({ id: PANE, title: 'Crab crew' })

// The Crew button: opens the pane, or closes it if it's already open.
async function togglePane($: EngineInterface) {
  try {
    const isOpen = (await $.ui.panes()).some(p => p.id === PANE)
    await (isOpen ? $.ui.close({ id: PANE }) : openPane($))
  } catch {
    // Nothing to do: the next press tries again.
  }
}

// Background writes never take the session down: a busy store just skips this round.
const quietly = (work: Promise<unknown>) => void work.catch(() => {})

// One ticking timer per chat, stopped on /clear, resume and exit.
const ticks = new Map<string, { cancel: () => void }>()

// ---------- hooks ----------

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const ran = await next(e)
    await $.command.register({ name: 'crew', description: 'Open the crab crew agent tracker' })

    // A resumed chat keeps the title it had.
    const sid = await $.session.id()
    plans.delete(sid)
    if (e.surface === 'terminal') inTerminal.add(sid)
    else inTerminal.delete(sid)
    const saved = (await $.store.get(KEY + sid)) as Crew | undefined
    const folder = e.cwd.split(/[\\/]/).filter(Boolean).pop() ?? 'Chat'
    if (!(await read($, title))) await update($, title, () => saved?.title || folder)

    // The timer goes first, so a slow store below can't leave the meters frozen.
    ticks.get(sid)?.cancel()
    let beat = 0
    ticks.set(
      sid,
      $.clock.every(1000, async () => {
        beat++
        try {
          const now = await $.clock.now()
          const mine = await read($, agents)
          const theirs = await read($, others)
          const isBusy =
            mine.some(a => a.status === 'running' || (a.endedAt && now - a.endedAt < FOLD_AFTER + 2000)) ||
            theirs.some(c => c.agents.some(a => a.status === 'running'))
          const isCounting = (await read($, meters)).cacheExpiresAt > now - 2000
          // Every second while something moves; every 15s otherwise, so reset times still count down.
          if (isBusy || isCounting || beat % 15 === 0) await update($, clockNow, () => now)
          const left = recheck.get(sid) ?? 0
          if (left > 0) {
            recheck.set(sid, left - 1)
            await refreshMeters($)
          }
          if (beat % 2 === 0) await gather($)
          if (beat % 15 === 0) await publish($)
          if (beat % 15 === 0) await keepSaying($)
          if (beat % 5 === 0) await warnColdCache($)
        } catch {
          // Try again next second.
        }
      }),
    )

    try {
      await loadMuted($)
      await loadAsk($)
      await loadAwake($)
      await loadHistory($)
      await refreshMeters($)
      await publish($)
      await gather($)
    } catch {
      // The timer above catches up.
    }

    return ran
  })

  on('session.end', async ($, e, next) => {
    const sid = await $.session.id()
    ticks.get(sid)?.cancel()
    ticks.delete(sid)
    await $.store.delete(KEY + sid)
    // A chat that ends can't keep the computer awake any more.
    const held = (await $.store.get(AWAKE_KEY)) as AwakeHold | undefined
    if (held?.owner === sid) {
      await $.store.delete(AWAKE_KEY)
      quietly(stopHolding($, sid, 'stop'))
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('prompt.submit', async ($, e, next) => {
    // A new request starts a new plan.
    const asking = await $.session.id()
    requests.set(asking, (requests.get(asking) ?? 0) + 1)
    plans.delete(asking)
    // The first thing asked names the chat in other chats' panes.
    const first = e.text.split('\n').find(l => l.trim())?.trim() ?? ''
    const current = await read($, title)
    if (first && !first.startsWith('/') && (!current || !(await read($, agents)).length)) {
      const sid = await $.session.id()
      const saved = (await $.store.get(KEY + sid)) as Crew | undefined
      if (!saved?.title || saved.title === current) {
        await update($, title, () => (first.length > 42 ? `${first.slice(0, 40)}…` : first))
        await publish($)
      }
    }
    const canPop = /^[A-Za-z]:[\\/]/.test($.plugin.root) && (await $.store.get(ASK_KEY)) !== false
    if (canPop && !first.startsWith('/')) return next({ ...e, context: [...(e.context ?? []), ASK_WITH_TOOL] })
    return next(e)
  }).catch(($, e, next) => next(e))

  on('command.run', { command: 'crew' }, async $ => {
    await refreshMeters($)
    await gather($)
    await openPane($)
    return {}
  })

  on('classic.PermissionRequest', async ($, e, next) => {
    const said = await askPerson($, e.tool_name, e.tool_input)
    if (said === 'allow') return { decision: { behavior: 'allow' as const } }
    if (said === 'deny') return { decision: { behavior: 'deny' as const, message: DENIED, interrupt: true as const } }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('session.measure', async ($, e, next) => {
    if (e.changed.includes('rateLimits')) await publishLimits($, e.rateLimits)
    await refreshMeters($)
    return next(e)
  }).catch(($, e, next) => next(e))

  // A typed or automatic /compact sends no new reading, so look again once it has landed.
  on('session.compact', async ($, e, next) => {
    const done = await next(e)
    if (!e.agentId && e.trigger !== 'precompute' && !('skip' in done && done.skip !== undefined)) {
      recheck.set(await $.session.id(), 3)
    }
    return done
  }).catch(($, e, next) => next(e))

  on('skill.prompt', async ($, e, next) => {
    const out = await next(e)
    if (!/(^|:)grill/.test(e.skill)) return out
    return { ...out, text: `${out.text}\n\n${ONE_AT_A_TIME}` }
  }).catch(($, e, next) => next(e))

  on('tool.call', { tool: 'AskUserQuestion' }, async ($, e, next) => {
    const { questions, answers: already } = e as unknown as { questions: Question[]; answers?: object }
    if (already && Object.keys(already).length) return next(e)
    const answers = await crabAsks($, questions)
    return answers ? ({ result: { questions, answers } } as never) : next(e)
  }).catch(($, e, next) => next(e))

  on('agent.spawn', async ($, e, next) => {
    // The card goes up before the agent starts, so the pane pops the moment it is called.
    // Unique even when a workflow starts several agents from one tool call.
    const pending = `pending-${e.tool_use_id ?? ''}-${await $.clock.now()}-${Math.random().toString(36).slice(2, 8)}`
    const row: Agent = {
      id: pending,
      title: e.description || e.subagentType,
      type: e.subagentType,
      model: shortModel(e.model ?? e.parentModel),
      status: 'running',
      tools: 0,
      lastTool: '',
      contextTokens: 0,
      startedAt: await $.clock.now(),
      endedAt: 0,
    }
    await update($, agents, list => [...list, row].slice(-30))
    quietly(openPane($))
    quietly(publish($))

    const started = await next(e)
    try {
      if (started.deny !== undefined || !started.agentId) {
        await update($, agents, list => list.filter(a => a.id !== pending))
      } else {
        const id = started.agentId
        seen.add(id)
        await update($, agents, list =>
          list
            .filter(a => a.id !== id)
            .map(a => (a.id === pending ? { ...a, id, model: shortModel(started.model || a.model) } : a)),
        )
      }
    } catch {
      // Never leave a card stuck on "working".
      quietly(update($, agents, list => list.filter(a => a.id !== pending)))
    }
    quietly(publish($))
    return started
  }).catch(($, e, next) => next(e))

  on('turn.step', async function* ($, e, next) {
    if (!e.agentId && !(await read($, doing)).busy) await update($, doing, () => ({ role: 'other' as const, busy: true }))
    const result = yield* next(e)
    const usage = result.usage
    if (usage && e.agentId) {
      await setAgent($, e.agentId, a => ({
        ...a,
        // A teammate woken by a message is working again.
        status: 'running',
        endedAt: 0,
        model: shortModel(usage.model || a.model),
        contextTokens: inputOf(usage),
      }))
    }
    return result
  })

  on('tool.call', async ($, e, next) => {
    if (e.agentId) {
      await setAgent($, e.agentId, a => ({
        ...a,
        status: 'running',
        endedAt: 0,
        tools: a.tools + 1,
        lastTool: e.tool,
        role: nextRole(a.type, a.role, e.tool),
      }))
    } else {
      // Keep this chat's plan list, so a finished reply can say whether the work is.
      const sid = await $.session.id()
      const plan = applyPlan(plans.get(sid) ?? [], e.tool, e as unknown as Record<string, unknown>)
      if (plan) plans.set(sid, plan)
      // This chat's crab changes clothes as the work changes.
      const role = toolRole(e.tool)
      if (role && (await read($, doing)).role !== role) await update($, doing, () => ({ role, busy: true }))
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    if (e.agentId) {
      const now = await $.clock.now()
      await setAgent($, e.agentId, a => ({
        ...a,
        status: e.isAborted ? 'stopped' : e.reason === 'error' ? 'failed' : 'done',
        endedAt: now,
      }))
      quietly(publish($))
      const finished = (await read($, agents)).find(a => a.id === e.agentId)
      if (finished) quietly(remember($, finished))
    } else {
      await update($, doing, d => ({ ...d, busy: false }))
      // The chat itself finished: a soft two-note chime (agents finishing stay quiet).
      if (!e.isAborted) quietly(announce($, e.answer ?? '', e.reason === 'error' || e.reason === 'refusal'))
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  // ---------- the meter strip above the message box ----------

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const below = await next(e)
    if (e.props.hasSurvey) return below

    const now = (await read($, clockNow)) || (await $.clock.now())
    const meterNow = await read($, meters)
    const list = gauges(meterNow, now)
    const mine = (await read($, agents)).filter(a => a.status === 'running')
    const all = [...mine, ...(await read($, others)).flatMap(c => c.agents.filter(a => a.status === 'running'))]
    const running = all.length
    const chat = await read($, doing)
    const table = $.ui.resolve(e)
    const { Box, Text, Button } = table
    const Svg = e.surface !== 'terminal' && 'Svg' in table ? table.Svg : undefined
    const contextColor = heat(meterNow.context ?? 0)
    const isMuted = await read($, muted)
    const isAwake = await read($, awake)
    const isAsking = await read($, askAway)
    const miniRole = chat.busy || !all[0] ? chat.role : roleOf(all[0])
    // Dressed for this chat's work, or else for the first agent's.
    const mini = crab(miniRole, 'running', 2)

    return (
      <Box flexDirection="column">
        <Box flexDirection="row" flexWrap="wrap" alignItems="center" justifyContent="space-between" columnGap={2} rowGap={1} paddingX={1}>
          {/* Each meter is its own full-size tile. As the window narrows the tiles move onto
              new rows (4, then 2+2, then one per row) instead of shrinking, so text stays crisp. */}
          <Box flexDirection="row" flexWrap="wrap" columnGap={1} rowGap={1} flexShrink={1} minWidth={0}>
            {Svg ? (
              list.map(g => {
                const t = tile(g)
                return <Svg key={g.label} source={t.source} alt={t.alt} width={t.width} height={t.height} />
              })
            ) : (
              <Text wrap="truncate">
                {list.map(g => (
                  <Text key={g.label}>
                    <Text dimColor>{`${g.label} `}</Text>
                    <Text color={g.color}>{g === list[list.length - 1] ? g.value : `${g.value}  `}</Text>
                  </Text>
                ))}
              </Text>
            )}
          </Box>
          <Box flexDirection="row" alignItems="center" gap={1} flexShrink={0}>
            {Svg && (chat.busy || running > 0) && (
              <Svg source={mini.source} alt={mini.alt} width={mini.width} height={mini.height} isInteractive />
            )}
            {e.surface === 'terminal' && (chat.busy || running > 0) && (
              <Text color={CLAY}>{roleLabel(miniRole)}</Text>
            )}
            <Button key="crew-open" plain onPress={() => togglePane($)}>
              <Text color={running ? CLAY : MUTED}>{running ? `${running} running` : 'Crew'}</Text>
            </Button>
            <Button key="compact-chat" plain onPress={() => compactChat($)}>
              <Text color={contextColor}>⇣ Compact</Text>
            </Button>
            <Button key="sound-toggle" plain onPress={() => toggleSound($)}>
              <Text color={isMuted ? MUTED : CLAY}>{isMuted ? '🔕 Muted' : '🔔 Sound'}</Text>
            </Button>
            <Button key="ask-toggle" plain onPress={() => toggleAsk($)}>
              <Text color={isAsking ? CLAY : MUTED}>{isAsking ? '🪟 Pop-ups on' : '🪟 Pop-ups off'}</Text>
            </Button>
            <Button key="insomnia-toggle" plain onPress={() => toggleAwake($)}>
              <Text color={isAwake ? CLAY : MUTED}>{isAwake ? '☕ Insomnia on' : '💤 Insomnia off'}</Text>
            </Button>
          </Box>
        </Box>
        {below}
      </Box>
    )
  })

  // ---------- the agent pane ----------

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const now = (await read($, clockNow)) || (await $.clock.now())
    const window = windows.get(await $.session.id()) ?? ((await $.session.usage()).context.window || 200_000)
    const table = $.ui.resolve(e)
    const { Box, Text } = table
    const Svg = e.surface !== 'terminal' && 'Svg' in table ? table.Svg : undefined
    const crews: Crew[] = [
      { sid: 'self', title: (await read($, title)) || 'This chat', updatedAt: now, agents: await read($, agents) },
      ...(await read($, others)),
    ]
    const allRunning = crews.flatMap(c => c.agents.filter(a => a.status === 'running'))
    // A narrow pane stacks each card's status under its title and uses a smaller crab,
    // so names keep their room instead of being squeezed to a few letters.
    const isNarrow = e.props.bodyColumns < 44
    // The terminal's crab is 11 columns wide; a very narrow pane leaves it out.
    const Raster = e.surface === 'terminal' && 'Raster' in table && e.props.bodyColumns >= 30 ? table.Raster : undefined
    const frame = Math.floor(now / 1000)
    const statusRow = (left: RenderChildren, right: RenderChildren) =>
      isNarrow ? (
        <Box flexDirection="column" minWidth={0}>
          {left}
          {right}
        </Box>
      ) : (
        <Box flexDirection="row" justifyContent="space-between" gap={1}>
          <Box flexGrow={1} flexShrink={1} minWidth={0}>
            {left}
          </Box>
          <Box flexShrink={0}>{right}</Box>
        </Box>
      )

    const items = await read($, history)
    const isShowingAll = await read($, showAll)
    const { Button } = table

    const card = (a: Agent) => {
      const isRunning = a.status === 'running'
      const color = isRunning ? CLAY : a.status === 'done' ? GREEN : a.status === 'failed' ? RED : MUTED
      const sprite = crab(roleOf(a), a.status, isNarrow ? 2 : 3)
      const ctx = Math.min(1, a.contextTokens / window)
      const ctxBar = bar(ctx, heat(ctx * 100), isNarrow ? 80 : 120)
      const word = isRunning ? 'working' : a.status

      return (
        <Box key={a.id} flexDirection="row" gap={1} borderStyle="round" borderColor={isRunning ? CLAY : MUTED} paddingX={1}>
          {Svg ? (
            <Svg source={sprite.source} alt={sprite.alt} width={sprite.width} height={sprite.height} isInteractive={isRunning} />
          ) : Raster ? (
            <Raster key={`crab-${a.id}`} {...termCrab(roleOf(a), a.status, frame)} />
          ) : (
            <Text color={color}>{isRunning ? '◉' : a.status === 'done' ? '✓' : '✕'}</Text>
          )}
          <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
            {statusRow(
              <Text bold wrap="truncate">
                {a.title}
              </Text>,
              <Box flexDirection="row" gap={1}>
                <Text color={color}>{`${word} ${timer((a.endedAt || now) - a.startedAt)}`}</Text>
                {!isRunning && (
                  <Button key={`forget-${a.id}`} plain onPress={() => forget($, a.id)}>
                    <Text dimColor>✕</Text>
                  </Button>
                )}
              </Box>,
            )}
            <Text dimColor wrap="truncate">
              {[a.type, a.model].filter(Boolean).join(' · ')}
            </Text>
            <Text wrap="truncate">
              <Text>{`${a.tools} tool${a.tools === 1 ? '' : 's'}`}</Text>
              {a.lastTool ? <Text dimColor>{` · ${a.lastTool.replace(/^mcp__[^_]+__/, '')}`}</Text> : null}
              <Text dimColor>{` · context ${Math.round(ctx * 100)}%`}</Text>
            </Text>
            {Svg && a.contextTokens > 0 && <Svg source={ctxBar.source} alt="" width={ctxBar.width} height={ctxBar.height} />}
          </Box>
        </Box>
      )
    }

    const openIcon = chatIcon('open')
    const queueIcon = chatIcon('queue')

    const group = (c: Crew, isSelf: boolean) => {
      const running = c.agents.filter(a => a.status === 'running')
      const fresh = c.agents
        .filter(a => a.status !== 'running' && now - a.endedAt < FOLD_AFTER && !hiddenIds.has(a.id))
        .reverse()
      const isIdle = running.length === 0 && fresh.length === 0

      // Press the name to open the window this chat runs in; the + queues a message for it.
      const ref: ChatRef = isSelf ? { sid: 'self', title: c.title } : { sid: c.sid, title: c.title, surface: c.surface }
      const tag = isSelf ? 'self' : c.sid

      return (
        <Box key={c.sid} flexDirection="column" gap={isIdle ? 0 : 1}>
          {statusRow(
            <Button key={`open-${tag}`} plain onPress={() => quietly(openChat($, ref))}>
              <Box flexDirection="row" alignItems="center" gap={1}>
                {Svg ? (
                  <Svg source={openIcon.source} alt="Open this chat" width={openIcon.width} height={openIcon.height} />
                ) : (
                  <Text color={isIdle ? MUTED : CLAY}>↗</Text>
                )}
                <Text bold={!isIdle} dimColor={isIdle} wrap="truncate">
                  {`${c.title}${isSelf ? '  · this chat' : ''}`}
                </Text>
              </Box>
            </Button>,
            <Box flexDirection="row" gap={1}>
              <Text color={running.length ? CLAY : MUTED}>
                {running.length ? `${running.length} working` : isIdle ? 'idle' : 'resting'}
              </Text>
              <Button key={`queue-${tag}`} plain onPress={() => quietly(queueFor($, ref))}>
                {Svg ? (
                  <Svg source={queueIcon.source} alt="Queue a message" width={queueIcon.width} height={queueIcon.height} />
                ) : (
                  <Text color={CLAY}>＋</Text>
                )}
              </Button>
            </Box>,
          )}
          {running.map(card)}
          {fresh.map(card)}
        </Box>
      )
    }

    // Minimized to a widget: a glance, not the full list.
    if (e.props.placement === 'widget') {
      const shown = allRunning.slice(0, 2)
      return (
        <Box flexDirection="row" alignItems="center" gap={1}>
          {Svg && shown.map(a => {
            const s = crab(roleOf(a), 'running', 2)
            return <Svg key={a.id} source={s.source} alt={s.alt} width={s.width} height={s.height} isInteractive />
          })}
          <Text color={allRunning.length ? CLAY : MUTED} wrap="truncate">
            {allRunning.length ? `${allRunning.length} working` : 'Crew resting'}
          </Text>
        </Box>
      )
    }

    const sleepy = sleepyCrab()
    const chats = crews.filter(c => c.agents.some(a => a.status === 'running')).length

    // Finished agents, newest first, leaving out the ones still shown as cards above.
    const onCards = new Set(
      crews.flatMap(c => c.agents.filter(a => a.status === 'running' || now - a.endedAt < FOLD_AFTER).map(a => a.id)),
    )
    const past = items.filter(x => !onCards.has(x.id)).reverse()
    const shownPast = isShowingAll ? past : past.slice(0, SHORT_LIST)

    const historyRow = (item: HistoryItem) => {
      const color = item.status === 'done' ? GREEN : item.status === 'failed' ? RED : MUTED
      const s = crab(roleOf(item), item.status, 1.5)
      return (
        <Box key={item.id} flexDirection="row" alignItems="center" gap={1}>
          {Svg ? (
            <Svg source={s.source} alt={s.alt} width={s.width} height={s.height} />
          ) : (
            <Text color={color}>{item.status === 'done' ? '✓' : '✕'}</Text>
          )}
          <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
            <Text wrap="truncate">{item.title}</Text>
            <Text dimColor wrap="truncate">
              {[item.type, timer(item.endedAt - item.startedAt), item.chat, ago(now - item.endedAt)].filter(Boolean).join(' · ')}
            </Text>
          </Box>
          <Box flexShrink={0}>
            <Button key={`forget-${item.id}`} plain onPress={() => forget($, item.id)}>
              <Text dimColor>✕</Text>
            </Button>
          </Box>
        </Box>
      )
    }

    const historySection = past.length > 0 && (
      <Box key="history" flexDirection="column" gap={1}>
        <Box flexDirection="row" justifyContent="space-between" alignItems="center" gap={1}>
          <Box flexGrow={1} flexShrink={1} minWidth={0}>
            <Text bold wrap="truncate">{`History · ${past.length}`}</Text>
          </Box>
          <Box flexDirection="row" gap={1} flexShrink={0}>
            {past.length > SHORT_LIST && (
              <Button key="history-more" plain onPress={() => quietly(update($, showAll, v => !v))}>
                <Text color={CLAY}>{isShowingAll ? 'Show less' : 'Show all'}</Text>
              </Button>
            )}
            <Button key="history-clear" plain onPress={() => clearAll($)}>
              <Text dimColor>Clear all</Text>
            </Button>
          </Box>
        </Box>
        {shownPast.map(historyRow)}
      </Box>
    )

    return (
      <Box flexDirection="column" gap={1}>
        <Text color={allRunning.length ? CLAY : MUTED}>
          {allRunning.length
            ? `${allRunning.length} agent${allRunning.length === 1 ? '' : 's'} working in ${chats} chat${chats === 1 ? '' : 's'}`
            : 'All quiet'}
        </Text>
        {crews.every(c => c.agents.length === 0) && past.length === 0 && (
          <Box flexDirection="column" alignItems="center" gap={1}>
            {Svg && <Svg source={sleepy.source} alt={sleepy.alt} width={sleepy.width} height={sleepy.height} isInteractive />}
            {Raster && <Raster key="sleepy" {...termSleepyCrab()} />}
            <Text dimColor>No agents yet. A crab shows up the moment one starts.</Text>
          </Box>
        )}
        {crews.map((c, i) => group(c, i === 0))}
        {historySection}
      </Box>
    )
  })
}
