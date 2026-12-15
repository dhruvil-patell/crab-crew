// Hand-drawn pixel art and gauges, all as SVG strings.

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
export function crab(role: Role, status: string, scale = 3) {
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
}

/** A sleeping crab for the empty state. */
export function sleepyCrab(scale = 4) {
  const closed = BODY.map((r, i) => (i === 3 ? '................' : i === 4 ? '....kk....kk....' : r))
  const z = `<text x="15" y="3" font-size="3" font-family="${FONT}" fill="${MUTED}">z<animate attributeName="opacity" values="0;1;0" dur="2.4s" repeatCount="indefinite"/></text>`
  return {
    source: svg(`<g opacity="0.85">${pixels(LEGS, CRAB_X, 1)}${pixels(closed, CRAB_X, 1)}${pixels(CLAWS, CRAB_X, 1)}</g>${z}`, scale),
    width: 22 * scale,
    height: 16 * scale,
    alt: 'Sleeping crab',
  }
}

export type Gauge = { label: string; value: string; sub: string; fill: number; color: string }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')

/**
 * One meter: a ring gauge and three lines of text, always drawn at full size.
 * The strip lays these out side by side and wraps them as the window narrows,
 * so the text never shrinks.
 */
export const TILE_W = 140
export const TILE_H = 44

export function tile(g: Gauge) {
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
}

/** A thin context bar under an agent's card. */
export function bar(fraction: number, color: string, width = 120) {
  const filled = Math.round(Math.max(0, Math.min(1, fraction)) * width)
  return {
    source: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="4" viewBox="0 0 ${width} 4"><rect width="${width}" height="4" rx="2" fill="${MUTED}" opacity="0.22"/>${filled > 0 ? `<rect width="${filled}" height="4" rx="2" fill="${color}"/>` : ''}</svg>`,
    width,
    height: 4,
  }
}

