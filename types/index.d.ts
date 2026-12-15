export type AgentStatus = 'running' | 'done' | 'failed' | 'stopped'

/** What a crab is dressed for. */
export type Role = 'build' | 'research' | 'plan' | 'review' | 'other'

export type Agent = {
  id: string
  title: string
  type: string
  model: string
  status: AgentStatus
  tools: number
  lastTool: string
  /** The job its tools show it doing; absent until one does. */
  role?: Role
  contextTokens: number
  startedAt: number
  endedAt: number
}

export type Crew = {
  sid: string
  title: string
  updatedAt: number
  agents: Agent[]
}

/** The 5-hour and weekly limits last seen by any chat: they are account-wide. */
export type SharedLimits = {
  fiveHour: number | null
  fiveHourResets: string
  week: number | null
  weekResets: string
  at: number
}

/** A finished agent kept in the shared history, with the chat it ran in. */
export type HistoryItem = Agent & { chat: string }

export type Meters = {
  context: number | null
  fiveHour: number | null
  fiveHourResets: string
  week: number | null
  weekResets: string
  cacheExpiresAt: number
  cacheTtl: string
}

declare module 'claude-code' {
  interface PluginState {
    'crab-crew': {
      agents: Shaped<Agent[]>
      others: Shaped<Crew[]>
      meters: Shaped<Meters>
      history: Shaped<HistoryItem[]>
      title: string
      now: number
      showAll: boolean
      muted: boolean
      doing: { role: Role; busy: boolean }
    }
  }
}
