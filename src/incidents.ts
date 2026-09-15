export type Severity = 'Critical' | 'High' | 'Medium' | 'Low'
export type Status = 'New' | 'Acknowledged' | 'Resolved'

export type ActivityType = 'created' | 'acknowledged' | 'resolved' | 'reopened' | 'assigned' | 'note' | 'email'

export interface ActivityEntry {
  id: string
  type: ActivityType
  user: string
  at: string // ISO timestamp
  detail?: string
}

export interface Email {
  id: string
  from: string
  to: string
  subject: string
  body: string
  sentBy: string
  sentAt: string
}

export interface Note {
  id: string
  text: string
  user: string
  at: string // ISO timestamp
}

export interface Incident {
  id: string
  title: string
  severity: Severity
  reportedAt: string // ISO timestamp
  status: Status
  acknowledgedAt?: string
  resolvedAt?: string
  assignee?: string
  notes: Note[]
  activity: ActivityEntry[]
  emails: Email[]
}

export const SUPPORT_EMAIL = 'support@xyz.com'

export function newActivity(type: ActivityType, user: string, detail?: string): ActivityEntry {
  return { id: crypto.randomUUID(), type, user, at: new Date().toISOString(), detail }
}

export function newNote(text: string, user: string): Note {
  return { id: crypto.randomUUID(), text, user, at: new Date().toISOString() }
}

/** Fill in fields added after the first release so older saved data still loads. */
export function normalizeIncident(
  raw: Partial<Omit<Incident, 'notes'>> & { notes?: Note[] | string } & Pick<Incident, 'id' | 'title' | 'severity' | 'reportedAt' | 'status'>,
): Incident {
  const { notes, ...rest } = raw
  return {
    activity: [],
    emails: [],
    ...rest,
    // Notes used to be a single free-text string; carry it over as one legacy entry.
    notes: Array.isArray(notes) ? notes : notes ? [{ id: crypto.randomUUID(), text: notes, user: 'System', at: raw.reportedAt }] : [],
  }
}

export const SEVERITIES: Severity[] = ['Critical', 'High', 'Medium', 'Low']

/** Base weight per severity. Critical dominates; a Low can never outrank a fresh Critical. */
export const SEVERITY_WEIGHT: Record<Severity, number> = {
  Critical: 1000,
  High: 500,
  Medium: 200,
  Low: 50,
}

/** Points gained per minute an incident stays unresolved (older incidents escalate). */
export const AGE_POINTS_PER_MIN = 1

/** Bonus for incidents nobody has looked at yet. */
export const UNACKNOWLEDGED_BONUS = 100

export interface PriorityBreakdown {
  severity: number
  age: number
  unacknowledged: number
  total: number
  ageMinutes: number
}

export function priorityBreakdown(inc: Incident, now = Date.now()): PriorityBreakdown {
  const ageMinutes = Math.max(0, Math.floor((now - new Date(inc.reportedAt).getTime()) / 60000))
  const severity = SEVERITY_WEIGHT[inc.severity]
  const age = ageMinutes * AGE_POINTS_PER_MIN
  const unacknowledged = inc.status === 'New' ? UNACKNOWLEDGED_BONUS : 0
  return { severity, age, unacknowledged, ageMinutes, total: severity + age + unacknowledged }
}

export function priorityScore(inc: Incident, now = Date.now()): number {
  return priorityBreakdown(inc, now).total
}

export function sortByPriority(list: Incident[], now = Date.now()): Incident[] {
  return [...list].sort((a, b) => {
    const diff = priorityScore(b, now) - priorityScore(a, now)
    if (diff !== 0) return diff
    return new Date(a.reportedAt).getTime() - new Date(b.reportedAt).getTime()
  })
}

function todayAt(h: number, m: number): string {
  const d = new Date()
  d.setHours(h, m, 0, 0)
  return d.toISOString()
}

const SEED_ROWS: Pick<Incident, 'id' | 'title' | 'severity' | 'reportedAt' | 'status'>[] = [
  { id: 'INC-101', title: 'The Printer Has Declared Independence', severity: 'Medium', reportedAt: todayAt(9, 0), status: 'New' },
  { id: 'INC-102', title: 'Coffee Machine Failure - Workforce Now Operating in Safe Mode', severity: 'Critical', reportedAt: todayAt(9, 12), status: 'New' },
  { id: 'INC-103', title: 'The Spreadsheet Has Become Self-Aware', severity: 'High', reportedAt: todayAt(9, 3), status: 'New' },
  { id: 'INC-104', title: 'Mysterious "Reply All" Incident Under Investigation', severity: 'Critical', reportedAt: todayAt(9, 20), status: 'New' },
  { id: 'INC-105', title: 'Break Room Fridge Light Is Experiencing Downtime', severity: 'Low', reportedAt: todayAt(8, 50), status: 'New' },
]

export const SEED_INCIDENTS: Incident[] = SEED_ROWS.map((i) =>
  normalizeIncident({ ...i, activity: [{ ...newActivity('created', 'System', 'Loaded from test data'), at: i.reportedAt }] }),
)

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

export function formatAge(minutes: number): string {
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes}m`
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return m ? `${h}h ${m}m` : `${h}h`
}
