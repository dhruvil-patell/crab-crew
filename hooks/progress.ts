// Tells a finished piece of work from one that is only partly done, without a model.

export type Step = 'pending' | 'in_progress' | 'completed'

const STEPS: readonly string[] = ['pending', 'in_progress', 'completed']

const toSteps = (list: unknown): Step[] | undefined =>
  Array.isArray(list)
    ? list.map(x => {
        const status = (x as { status?: unknown } | null)?.status
        return STEPS.includes(status as string) ? (status as Step) : 'pending'
      })
    : undefined

/**
 * The plan list after a tool call, or undefined when the call isn't about the plan.
 * Handles TodoWrite (the whole list each time) and the desktop app's update_plan
 * (a whole list, or a step: advance, done, start).
 */
export function applyPlan(steps: readonly Step[], tool: string, args: Record<string, unknown>): Step[] | undefined {
  if (tool === 'TodoWrite') return toSteps(args.todos)
  if (!/update_plan$/.test(tool)) return undefined
  const whole = toSteps(args.items)
  if (whole) return whole
  const next = [...steps]
  if (args.advance === true) {
    const at = next.indexOf('in_progress')
    if (at >= 0) next[at] = 'completed'
    const upcoming = next.indexOf('pending')
    if (upcoming >= 0) next[upcoming] = 'in_progress'
  }
  if (Array.isArray(args.done)) {
    for (const n of args.done) if (typeof n === 'number' && next[n - 1]) next[n - 1] = 'completed'
  }
  if (typeof args.start === 'number' && next[args.start - 1]) next[args.start - 1] = 'in_progress'
  return next
}

/**
 * How far along the plan is, or undefined when everything is done. The last step may
 * still read "in progress" when the reply ends, since it's checked off right then, so
 * only steps not yet started (or a second one in progress) mean work is left.
 */
export function leftInPlan(steps: readonly Step[]): { done: number; total: number } | undefined {
  const pending = steps.filter(s => s === 'pending').length
  const going = steps.filter(s => s === 'in_progress').length
  if (pending === 0 && going <= 1) return undefined
  return { done: steps.filter(s => s === 'completed').length, total: steps.length }
}

// Clear admissions that more is left. Deliberately narrow: "not yet" and "next steps"
// show up in finished replies too ("Nothing is committed yet").
const MORE =
  /\b(still (needs? to|has to|have to|to (do|be))\b|left to do|remaining (steps?|tasks?|work|items?)|(next|now),? i('ll| will)\b|i('ll| will) (now )?(continue|move on|keep going|pick up)|to be continued|work in progress|not (all )?(done|finished|complete)\b|only (done|finished|completed) (part|the first|some))/i

/** Whether the end of a reply says there is more to do. Also catches "step 2 of 5". */
export function signalsMore(answer: string): boolean {
  const tail = answer.slice(-700)
  if (MORE.test(tail)) return true
  const count = /\b(?:step|part|phase|task)\s+(\d+)\s+of\s+(\d+)\b/i.exec(tail)
  return Boolean(count && Number(count[1]) < Number(count[2]))
}
