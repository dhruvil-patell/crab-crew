// Hand-drawn pixel art and gauges: SVG strings, and character cells for the terminal.

import type { Role } from '../types'

export const CLAY = '#D97757'
export const AMBER = '#E0A33B'
export const RED = '#E05A4F'
export const GREEN = '#4FAE7B'
export const MUTED = '#8C8781'
const FONT = 'ui-sans-serif,-apple-system,Segoe UI,sans-serif'

const PALETTE: Record<string, string> = {
  b: CLAY,
  d: '#A8543A',
  w: '#FFF6EE',
  k: '#2B1D18',
  y: '#F2C14E',
  Y: '#C9962B',
  n: '#9A6A45',
  N: '#5E3B26',
  u: '#5B8DEF',
  U: '#3E66C2',
  e: '#4FAE7B',
  E: '#2F7D55',
  g: '#B8C2CF',
  G: '#7E8A99',
  p: '#C98BE0',
  P: '#8E58A8',
  c: '#F2A7A0',
  l: '#DCEBFA',
  r: '#B5503A',
  R: RED,
  a: AMBER,
  m: '#D8CFC4',
}

// 16 x 14 grid. Each layer animates on its own.
const LEGS = [
  '................', '................', '................', '................',
  '................', '................', '................', '................',
  '................', '................',
  '...d.d....d.d...',
  '..d..d....d..d..',
  '................', '................',
]
const BODY = [
  '................', '................', '................',
  '....ww....ww....',
  '....wk....kw....',
  '.....d....d.....',
  '...bbbbbbbbbb...',
  '..bcbbbkkbbbcb..',
  '..bbbbbbbbbbbb..',
  '...dddddddddd...',
  '................', '................', '................', '................',
]
const CLAWS = [
  '................', '................', '................', '................',
  'b.b..........b.b',
  'bbb..........bbb',
  '.b............b.',
  '.bb..........bb.',
  '................', '................', '................', '................',
  '................', '................',
]

// ---------- jobs ----------

const typeRole = (type: string): Role => {
  const t = type.toLowerCase()
  if (t.includes('plan')) return 'plan'
  if (t.includes('review') || t.includes('verif')) return 'review'
  if (/explore|search|research|fetch|web|guide/.test(t)) return 'research'
  return 'other'
}

/** The job a tool points to, or nothing for tools that say nothing about it. */
export function toolRole(tool: string): Role | undefined {
  if (/^(Edit|Write|MultiEdit|NotebookEdit)$/.test(tool)) return 'build'
  if (/^(Read|Grep|Glob|LS|WebSearch|WebFetch)$/.test(tool)) return 'research'
  if (/^mcp__.*__[a-z_]*(search|read|get|list|find|fetch|query)/i.test(tool)) return 'research'
  return undefined
}

/**
 * An agent's job after it uses a tool. Planners and reviewers keep their own
 * outfit; anyone who has started building stays a builder, so the crab doesn't
 * change clothes on every other tool call.
 */
export function nextRole(type: string, current: Role | undefined, tool: string): Role | undefined {
  const fromType = typeRole(type)
  if (fromType === 'plan' || fromType === 'review') return fromType
  // A search agent running a command is still searching.
  const isShell = tool === 'Bash' || tool === 'PowerShell'
  const fromTool = isShell && fromType === 'research' ? 'research' : toolRole(tool)
  if (current === 'build' || !fromTool) return current
  return fromTool
}

export const roleOf = (a: { type: string; role?: Role; lastTool: string }): Role =>
  a.role ?? nextRole(a.type, undefined, a.lastTool) ?? typeRole(a.type)

// ---------- costumes ----------

// Everything is drawn on a 22 x 16 grid. The crab sits in the middle; props go
// beside its claws, and stay above row 10 on the right, where the badge goes.
const CRAB_X = 3

type Sprite = [x: number, y: number, rows: string[]]

type Costume = {
  label: string
  /** Worn on the head: bobs with the body. */
  hat: Sprite[]
  /** Lies beside the crab and stays put. */
  still: Sprite[]
  /** Held in the claws: two frames that take turns while working. */
  held: [Sprite[], Sprite[]]
}

const COSTUMES: Record<Role, Costume> = {
  // Hard hat, a swinging hammer and a stack of bricks.
  build: {
    label: 'builder',
    hat: [
      [10, 0, ['yy']],
      [8, 1, ['yyyYYy']],
      [7, 2, ['yyyyYYyy']],
      [5, 3, ['YYYYYYYYYYYY']],
      // A hi-vis band across the shell.
      [6, 9, ['yy']],
      [14, 9, ['yy']],
    ],
    still: [[0, 10, ['.rrr.', 'mmmmm', 'rr.rr', 'mmmmm', 'r.rrr']]],
    held: [
      [[17, 1, ['GGGGG', 'gGGGg', '..N..', '..N..', '..N..', '..N..']]],
      [[18, 5, ['..GG', 'NNGG', '..GG', '..gg']]],
    ],
  },
  // Detective cap and a big magnifying glass held up to one eye, over a stack of books.
  research: {
    label: 'detective',
    hat: [
      [10, 0, ['nn']],
      [8, 1, ['nNnnNn']],
      [7, 2, ['nnnNNnnn']],
      [5, 3, ['NNNnnnnnnNNN']],
    ],
    still: [[0, 11, ['.uuu.', 'uwwwu', 'eeee.', 'ewwwe', '.....']]],
    held: [
      [[11, 2, ['.GGGG.', 'GwlllG', 'GkklwG', 'GkklwG', 'GllllG', '.GGGG.']], [17, 7, ['n..', '.nn', '..n']]],
      [[11, 2, ['.GGGG.', 'GllllG', 'GlkklG', 'GlkklG', 'GllllG', '.GGGG.']], [17, 7, ['n..', '.nn', '..n']]],
    ],
  },
  // A beret, a pencil and a blueprint being drawn up.
  plan: {
    label: 'architect',
    hat: [
      [13, 0, ['E']],
      [8, 1, ['eeeeee']],
      [6, 2, ['eeeeeeeeee']],
      [6, 3, ['EEEEEEEE']],
    ],
    still: [],
    held: [
      [
        [0, 2, ['UUUUU', 'uuuuu', 'uwwuu', 'uwuwu', 'uwwwu', 'uuuuu', 'UUUUU']],
        [19, 1, ['c', 'g', 'y', 'y', 'y', 'n', 'k']],
      ],
      [
        [0, 2, ['UUUUU', 'uuuuu', 'uwwwu', 'uwuwu', 'uwwwu', 'uuuuu', 'UUUUU']],
        [19, 2, ['c', 'g', 'y', 'y', 'n', 'k']],
      ],
    ],
  },
  // A graduation cap and a clipboard filling up with ticks.
  review: {
    label: 'inspector',
    hat: [
      [6, 1, ['PPPPPPPPPP']],
      [8, 2, ['pPPPPp']],
      [9, 3, ['PPPP']],
      [16, 2, ['y', 'y', 'Y']],
    ],
    still: [],
    held: [
      [[0, 3, ['.GGG.', 'nwwwn', 'neewn', 'nwwwn', 'nwwwn', 'nwwwn', 'nnnnn']]],
      [[0, 3, ['.GGG.', 'nwwwn', 'neewn', 'nwwwn', 'neewn', 'nwwwn', 'nnnnn']]],
    ],
  },
  // Everything else: headphones on, music going.
  other: {
    label: 'headphones',
    hat: [
      [7, 2, ['UUUUUUUU']],
      [6, 3, ['U........U']],
      [5, 4, ['uu........uu', 'uu........uu', 'uu........uu']],
    ],
    still: [],
    held: [
      [
        [0, 0, ['.pp', '.p.', '.p.', 'pp.']],
        [19, 2, ['.ee', '.e.', 'ee.']],
      ],
      [
        [1, 2, ['.ee', '.e.', 'ee.']],
        [18, 0, ['.pp', '.p.', '.p.', 'pp.']],
      ],
    ],
  },
}

// Drawings repeat (a few jobs x a few states) and are rebuilt on every repaint, so each is
// built once. The cap keeps a ticking value, like the cache countdown, from growing it forever.
const MEMO_CAP = 96
function memo<A extends unknown[], R>(make: (...a: A) => R): (...a: A) => R {
  const seen = new Map<string, R>()
  return (...a) => {
    const key = a.length === 1 && typeof a[0] === 'string' ? a[0] : JSON.stringify(a)
    let hit = seen.get(key)
    if (hit === undefined) {
      if (seen.size >= MEMO_CAP) seen.clear()
      hit = make(...a)
      seen.set(key, hit)
    }
    return hit
  }
}

const pixels = (rows: string[], dx = 0, dy = 0) => {
  let out = ''
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const fill = PALETTE[row[x]!]
      if (fill) out += `<rect x="${x + dx}" y="${y + dy}" width="1" height="1" fill="${fill}"/>`
    }
  })
  return out
}

const sprites = (list: Sprite[]) => list.map(([x, y, rows]) => pixels(rows, x, y)).join('')

const hop = (begin: string) =>
  `<animateTransform attributeName="transform" type="translate" values="0 0;0 -1" keyTimes="0;0.5" dur="0.7s" calcMode="discrete" begin="${begin}" repeatCount="indefinite"/>`

// Shows one of the two frames for half of each beat.
const blink = (values: string) =>
  `<animate attributeName="opacity" values="${values}" keyTimes="0;0.5" dur="0.7s" calcMode="discrete" repeatCount="indefinite"/>`

const badge = (status: string) => {
  if (status === 'done') {
    return `<circle cx="18.5" cy="13" r="2.6" fill="${GREEN}"/><path d="M17.3 13.1l0.9 0.9l1.6-1.7" stroke="#fff" stroke-width="0.65" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`
  }
  if (status === 'failed' || status === 'stopped') {
    const c = status === 'failed' ? RED : MUTED
    return `<circle cx="18.5" cy="13" r="2.6" fill="${c}"/><path d="M17.4 11.9l2.2 2.2M19.6 11.9l-2.2 2.2" stroke="#fff" stroke-width="0.65" stroke-linecap="round"/>`
  }
  return ''
}

const svg = (inner: string, scale: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${22 * scale}" height="${16 * scale}" viewBox="0 0 22 16" shape-rendering="crispEdges">${inner}</svg>`

/** A crab dressed for its job. Running crabs hop, snap their claws and use their props. */
export const crab = memo(function crab(role: Role, status: string, scale: number = 3) {
  const costume = COSTUMES[role]
  const isRunning = status === 'running'
  const body = pixels(BODY, CRAB_X, 1) + sprites(costume.hat)
  const claws = pixels(CLAWS, CRAB_X, 1)
  const legs = pixels(LEGS, CRAB_X, 1) + sprites(costume.still)
  const [first, second] = costume.held
  const dim = status === 'stopped' ? ' opacity="0.55"' : ''
  // Props are drawn under the claws, so the claws look like they grip them.
  const inner = isRunning
    ? `${legs}<g>${hop('0s')}${body}</g><g>${blink('1;0')}${sprites(first)}</g><g opacity="0">${blink('0;1')}${sprites(second)}</g><g>${hop('0.35s')}${claws}</g>`
    : `<g${dim}>${legs}${body}${sprites(first)}${claws}</g>${badge(status)}`
  return {
    source: svg(inner, scale),
    width: 22 * scale,
    height: 16 * scale,
    alt: `${costume.label} crab, ${status}`,
  }
})

// ---------- the done crab ----------

// The crab that crawls onto the screen when a chat finishes: party hat, one claw
// cheering, the other holding up a sign. Green check: all done. Blue dots: still
// working, only part of it is done. Amber question mark: it needs you. Red cross: it stopped short.

export type Outcome = 'done' | 'working' | 'asks' | 'failed' | 'alert'

const CHEER_CLAW = ['b.b', 'bbb', '.b.', '.bb', '..b', '..b']
const HELD_CLAW = ['b.b', 'bbb', '.b.', 'bb.']
const PARTY_HAT = ['.yy.', '.pp.', 'pyyp', 'pppppp']

// Each sign has one drawing per walking frame.
const SIGNS: Record<Outcome, string[][]> = {
  done: [['.eeeee.', 'eeeeeee', 'eeeeewe', 'eeeewee', 'eweweee', 'eeweeee', '.eeeee.']],
  // Dots filling in, like a message being written.
  working: [
    ['.uuuuu.', 'uuuuuuu', 'uuuuuuu', 'uwuwuuu', 'uuuuuuu', 'uuuuuuu', '.uuuuu.'],
    ['.uuuuu.', 'uuuuuuu', 'uuuuuuu', 'uwuwuwu', 'uuuuuuu', 'uuuuuuu', '.uuuuu.'],
  ],
  asks: [['.aaaaa.', 'aawwwaa', 'awaaawa', 'aaaawaa', 'aaawaaa', 'aaaaaaa', '.aawaa.']],
  // A warning: the cache or a usage limit.
  alert: [['.aaaaa.', 'aaawaaa', 'aaawaaa', 'aaawaaa', 'aaaaaaa', 'aaawaaa', '.aaaaa.']],
  failed: [['.RRRRR.', 'RwRRRwR', 'RRwRwRR', 'RRRwRRR', 'RRwRwRR', 'RwRRRwR', '.RRRRR.']],
}

/** The two walking frames of the done crab as plain pixels, which Windows draws itself. */
export const doneFrames = memo(function doneFrames(outcome: Outcome): [number, number, string][][] {
  const isParty = outcome === 'done'
  const isBuilding = outcome === 'working'
  return [0, 1].map(step => {
    const confetti: Sprite[] = !isParty
      ? []
      : step
        ? [[1, 0, ['u']], [0, 9, ['y']], [3, 2, ['p']], [20, 9, ['e']]]
        : [[3, 0, ['y']], [0, 3, ['p']], [1, 11, ['u']], [21, 10, ['c']]]
    const hat: Sprite[] = [
      [9, 0, PARTY_HAT.slice(0, 3)],
      [8, 3, PARTY_HAT.slice(3)],
    ]
    const layers: Sprite[] = [
      [CRAB_X + step, 1, LEGS],
      [CRAB_X, 1, BODY],
      // Done: a party hat. Still working: a hard hat.
      ...(isParty ? hat : isBuilding ? COSTUMES.build.hat : []),
      // The cheering claw waves; the other holds the sign from underneath.
      [CRAB_X, 3 - step, CHEER_CLAW],
      [17, step, SIGNS[outcome][step % SIGNS[outcome].length]!],
      [16, 7 + step, HELD_CLAW],
      ...confetti,
    ]
    const out = new Map<string, [number, number, string]>()
    for (const [dx, dy, rows] of layers) {
      rows.forEach((row, y) => {
        for (let x = 0; x < row.length; x++) {
          const fill = PALETTE[row[x]!]
          if (fill) out.set(`${x + dx},${y + dy}`, [x + dx, y + dy, fill])
        }
      })
    }
    return [...out.values()]
  })
})

/** A sleeping crab for the empty state. */
export const sleepyCrab = memo(function sleepyCrab(scale: number = 4) {
  const closed = BODY.map((r, i) => (i === 3 ? '................' : i === 4 ? '....kk....kk....' : r))
  const z = `<text x="15" y="3" font-size="3" font-family="${FONT}" fill="${MUTED}">z<animate attributeName="opacity" values="0;1;0" dur="2.4s" repeatCount="indefinite"/></text>`
  return {
    source: svg(`<g opacity="0.85">${pixels(LEGS, CRAB_X, 1)}${pixels(closed, CRAB_X, 1)}${pixels(CLAWS, CRAB_X, 1)}</g>${z}`, scale),
    width: 22 * scale,
    height: 16 * scale,
    alt: 'Sleeping crab',
  }
})

export type Gauge = { label: string; value: string; sub: string; fill: number; color: string }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')

/**
 * One meter: a ring gauge and three lines of text, always drawn at full size.
 * The strip lays these out side by side and wraps them as the window narrows,
 * so the text never shrinks.
 */
export const TILE_W = 140
export const TILE_H = 44

export const tile = memo(function tile(g: Gauge) {
  const r = 15
  const C = 2 * Math.PI * r
  const fill = Math.max(0, Math.min(1, g.fill))
  const dash = (fill * C).toFixed(1)
  const inner =
    `<circle cx="22" cy="22" r="${r}" fill="none" stroke="${MUTED}" stroke-opacity="0.22" stroke-width="4"/>` +
    (fill > 0
      ? `<circle cx="22" cy="22" r="${r}" fill="none" stroke="${g.color}" stroke-width="4" stroke-linecap="round" stroke-dasharray="${dash} ${C.toFixed(1)}" transform="rotate(-90 22 22)"/>`
      : '') +
    `<text x="46" y="14" font-size="10" font-weight="600" letter-spacing="0.6" fill="${MUTED}">${esc(g.label.toUpperCase())}</text>` +
    `<text x="46" y="30" font-size="15" font-weight="700" fill="${g.color}">${esc(g.value)}</text>` +
    `<text x="46" y="41" font-size="9.5" fill="${MUTED}">${esc(g.sub)}</text>`
  return {
    source: `<svg xmlns="http://www.w3.org/2000/svg" width="${TILE_W}" height="${TILE_H}" viewBox="0 0 ${TILE_W} ${TILE_H}" font-family="${FONT}">${inner}</svg>`,
    alt: `${g.label} ${g.value}, ${g.sub}`,
    width: TILE_W,
    height: TILE_H,
  }
})

/** A thin context bar under an agent's card. */
export const bar = memo(function bar(fraction: number, color: string, width: number = 120) {
  const filled = Math.round(Math.max(0, Math.min(1, fraction)) * width)
  return {
    source: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="4" viewBox="0 0 ${width} 4"><rect width="${width}" height="4" rx="2" fill="${MUTED}" opacity="0.22"/>${filled > 0 ? `<rect width="${filled}" height="4" rx="2" fill="${color}"/>` : ''}</svg>`,
    width,
    height: 4,
  }
})

/** Small round chips for the chat row: "open this chat" (a window with an arrow leaving it) and
 *  "queue a message for it" (a plus). Soft clay disc, crisp strokes, sized to sit beside the name. */
export const chatIcon = memo(function chatIcon(kind: 'open' | 'queue', lit = true) {
  const ink = lit ? CLAY : MUTED
  const glyph =
    kind === 'open'
      ? `<path d="M8.4 5.8H7a1.7 1.7 0 0 0-1.7 1.7V13A1.7 1.7 0 0 0 7 14.7h5.5a1.7 1.7 0 0 0 1.7-1.7v-1.4" fill="none" stroke="${ink}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M10 10l4.4-4.4M11.4 5.6h3v3" fill="none" stroke="${ink}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>`
      : `<path d="M10 6.3v7.4M6.3 10h7.4" fill="none" stroke="${ink}" stroke-width="1.7" stroke-linecap="round"/>`
  return {
    source: `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20"><circle cx="10" cy="10" r="9.25" fill="${ink}" opacity="0.13"/><circle cx="10" cy="10" r="9.25" fill="none" stroke="${ink}" stroke-width="0.9" opacity="0.4"/>${glyph}</svg>`,
    width: 20,
    height: 20,
  }
})

// ---------- the terminal ----------

// The terminal can't show SVG, so the same pixel art goes into character cells,
// two pixels to a cell (one above the other) using half blocks.

/** "Whatever the terminal's own color is", in a Raster cell. */
const BLANK = 0x01000000

function encode(pixelsAt: (string | undefined)[][]) {
  const columns = pixelsAt[0]!.length
  const rows = pixelsAt.length / 2
  const bytes = new Uint8Array(columns * rows * 12)
  const view = new DataView(bytes.buffer)
  const rgb = (hex: string) => parseInt(hex.slice(1), 16)
  let at = 0
  for (let y = 0; y < pixelsAt.length; y += 2) {
    for (let x = 0; x < columns; x++) {
      const top = pixelsAt[y]![x]
      const bottom = pixelsAt[y + 1]![x]
      const cell = top
        ? [0x2580, rgb(top), bottom ? rgb(bottom) : BLANK]
        : bottom
          ? [0x2584, rgb(bottom), BLANK]
          : [0x20, BLANK, BLANK]
      for (const word of cell) {
        view.setUint32(at, word, true)
        at += 4
      }
    }
  }
  return { columns, rows, cells: btoa(String.fromCharCode(...bytes)) }
}

// A much smaller crab than the desktop's: 11 cells wide and 3 lines tall, the
// height of the text beside it. The hat's color says what job it is doing.
const HATS: Record<Role, string> = { build: 'y', research: 'n', plan: 'p', review: 'u', other: 'g' }

const SMALL = [
  '...hhhhh...',
  'b..wk.kw..b',
  'bb.d...d.bb',
  '.bbbbbbbbb.',
  '..bbbkbbb..',
  '..d.d.d.d..',
]
// The same crab a moment later, claws lowered.
const SNAP = [
  '...hhhhh...',
  '...wk.kw...',
  'b..d...d..b',
  'bbbbbbbbbbb',
  '..bbbkbbb..',
  '.d.d...d.d.',
]

const paint = (rows: string[], hat: string) =>
  rows.map(row => Array.from(row, key => PALETTE[key === 'h' ? hat : key]))

/** The terminal's crab. A running one changes pose as `frame` alternates between 0 and 1. */
const termPose = memo((role: Role, isSnap: boolean) => encode(paint(isSnap ? SNAP : SMALL, HATS[role])))
export function termCrab(role: Role, status: string, frame = 0) {
  return termPose(role, status === 'running' && frame % 2 === 1)
}

export const termSleepyCrab = memo(function termSleepyCrab() {
  // No hat, and shut eyes.
  return encode(paint(SMALL.map((r, i) => (i === 0 ? '...........' : i === 1 ? 'b..kk.kk..b' : r)), 'g'))
})

/** The job's name, for the terminal's strip. */
export const roleLabel = (role: Role) => COSTUMES[role].label
