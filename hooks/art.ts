// Hand-drawn pixel art and gauges, all as SVG strings.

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

type Hat = { rows: string[]; label: string }

const HATS: Record<string, Hat> = {
  explore: {
    label: 'detective',
    rows: [
      '......nnnn...GGG',
      '.....nNnnNn.GlllG',
      '....NnnnnnnN.GGG',
    ],
  },
  plan: {
    label: 'hard hat',
    rows: ['......yyyy......', '.....yyyyyy.....', '...YYYYYYYYYY...'],
  },
  research: {
    label: 'reporter cap',
    rows: ['................', '.....eeeeee.....', '....eeeeeeeeEE..'],
  },
  review: {
    label: 'wizard hat',
    rows: ['.......p........', '......pPp.......', '....PPPPPPP.....'],
  },
  general: {
    label: 'beanie',
    rows: ['.......ww.......', '.....uuuuuu.....', '....UUUUUUUU....'],
  },
}

export function hatFor(type: string): Hat {
  const t = type.toLowerCase()
  if (t.includes('explore') || t.includes('search')) return HATS.explore!
  if (t.includes('plan')) return HATS.plan!
  if (t.includes('fetch') || t.includes('research') || t.includes('web')) return HATS.research!
  if (t.includes('review') || t.includes('verif')) return HATS.review!
  return HATS.general!
}

const pixels = (rows: string[], dy = 0) => {
  let out = ''
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const fill = PALETTE[row[x]!]
      if (fill) out += `<rect x="${x}" y="${y + dy}" width="1" height="1" fill="${fill}"/>`
    }
  })
  return out
}

const hop = (begin: string) =>
  `<animateTransform attributeName="transform" type="translate" values="0 0;0 -1" keyTimes="0;0.5" dur="0.7s" calcMode="discrete" begin="${begin}" repeatCount="indefinite"/>`

const badge = (status: string) => {
  if (status === 'done') {
    return `<circle cx="14.5" cy="12.5" r="2.4" fill="${GREEN}"/><path d="M13.4 12.6l0.8 0.8l1.5-1.6" stroke="#fff" stroke-width="0.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`
  }
  if (status === 'failed' || status === 'stopped') {
    const c = status === 'failed' ? RED : MUTED
    return `<circle cx="14.5" cy="12.5" r="2.4" fill="${c}"/><path d="M13.5 11.5l2 2M15.5 11.5l-2 2" stroke="#fff" stroke-width="0.6" stroke-linecap="round"/>`
  }
  return ''
}

/** A crab wearing the hat of its agent type. Running crabs hop and snap their claws. */
export function crab(type: string, status: string, scale = 3) {
  const hat = hatFor(type)
  const isRunning = status === 'running'
  const body = pixels(BODY, 1) + pixels(hat.rows)
  const claws = pixels(CLAWS, 1)
  const legs = pixels(LEGS, 1)
  const dim = status === 'stopped' ? ' opacity="0.55"' : ''
  const inner = isRunning
    ? `${legs}<g>${hop('0s')}${body}</g><g>${hop('0.35s')}${claws}</g>`
    : `<g${dim}>${legs}${body}${claws}</g>${badge(status)}`
  return {
    source: `<svg xmlns="http://www.w3.org/2000/svg" width="${17 * scale}" height="${15 * scale}" viewBox="0 0 17 15" shape-rendering="crispEdges">${inner}</svg>`,
    width: 17 * scale,
    height: 15 * scale,
    alt: `${hat.label} crab, ${status}`,
  }
}

/** A sleeping crab for the empty state. */
export function sleepyCrab(scale = 4) {
  const closed = BODY.map((r, i) => (i === 3 ? '................' : i === 4 ? '....kk....kk....' : r))
  const z = `<text x="12" y="3" font-size="3" font-family="${FONT}" fill="${MUTED}">z<animate attributeName="opacity" values="0;1;0" dur="2.4s" repeatCount="indefinite"/></text>`
  return {
    source: `<svg xmlns="http://www.w3.org/2000/svg" width="${17 * scale}" height="${15 * scale}" viewBox="0 0 17 15" shape-rendering="crispEdges"><g opacity="0.85">${pixels(LEGS, 1)}${pixels(closed, 1)}${pixels(CLAWS, 1)}</g>${z}</svg>`,
    width: 17 * scale,
    height: 15 * scale,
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

