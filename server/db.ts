import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import type { User } from '../src/auth.ts'
import { SEED_INCIDENTS, normalizeIncident, type ActivityEntry, type Email, type Incident, type Note } from '../src/incidents.ts'

export const DB_PATH = resolve(process.env.DB_PATH ?? 'data/incident-command.db')

const SEED_USERS: User[] = [
  { username: 'Bob', password: 'Bob123', role: 'operator' },
  { username: 'Tom', password: 'Tom123', role: 'operator' },
  { username: 'Bill', password: 'Bill123?', role: 'operator' },
  { username: 'Admin', password: 'Admin123!', role: 'admin' },
]

mkdirSync(dirname(DB_PATH), { recursive: true })
const db = new DatabaseSync(DB_PATH)
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS users (
    username TEXT PRIMARY KEY,
    password TEXT NOT NULL,
    role     TEXT NOT NULL CHECK (role IN ('admin', 'operator'))
  );
  CREATE TABLE IF NOT EXISTS incidents (
    id              TEXT PRIMARY KEY,
    title           TEXT NOT NULL,
    severity        TEXT NOT NULL,
    reported_at     TEXT NOT NULL,
    status          TEXT NOT NULL,
    acknowledged_at TEXT,
    resolved_at     TEXT,
    assignee        TEXT
  );
  CREATE TABLE IF NOT EXISTS notes (
    id          TEXT PRIMARY KEY,
    incident_id TEXT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
    user        TEXT NOT NULL,
    text        TEXT NOT NULL,
    at          TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS notes_incident_idx ON notes (incident_id, at);
  CREATE TABLE IF NOT EXISTS activity (
    id          TEXT PRIMARY KEY,
    incident_id TEXT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
    type        TEXT NOT NULL CHECK (type IN ('created', 'acknowledged', 'resolved', 'reopened', 'assigned', 'note', 'email')),
    user        TEXT NOT NULL,
    at          TEXT NOT NULL,
    detail      TEXT
  );
  CREATE INDEX IF NOT EXISTS activity_incident_idx ON activity (incident_id, at);
  CREATE TABLE IF NOT EXISTS emails (
    id          TEXT PRIMARY KEY,
    incident_id TEXT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
    from_addr   TEXT NOT NULL,
    to_addr     TEXT NOT NULL,
    subject     TEXT NOT NULL,
    body        TEXT NOT NULL,
    sent_by     TEXT NOT NULL,
    sent_at     TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS emails_incident_idx ON emails (incident_id, sent_at);
`)

function transaction<T>(fn: () => T): T {
  db.exec('BEGIN')
  try {
    const result = fn()
    db.exec('COMMIT')
    return result
  } catch (err) {
    db.exec('ROLLBACK')
    throw err
  }
}

// ---- users -----------------------------------------------------------------

const selectUsers = db.prepare('SELECT username, password, role FROM users ORDER BY rowid')
const insertUser = db.prepare('INSERT INTO users (username, password, role) VALUES (?, ?, ?)')
const selectUserByName = db.prepare('SELECT username, password, role FROM users WHERE lower(username) = lower(?)')

export function listUsers(): User[] {
  return selectUsers.all() as unknown as User[]
}

export function findUser(username: string): User | undefined {
  return selectUserByName.get(username.trim()) as unknown as User | undefined
}

/** The UI edits the whole user list at once, so we replace it atomically. */
export function replaceUsers(users: User[]) {
  transaction(() => {
    db.exec('DELETE FROM users')
    for (const u of users) insertUser.run(u.username, u.password, u.role)
  })
}

if (listUsers().length === 0) replaceUsers(SEED_USERS)

// ---- incidents -------------------------------------------------------------

interface IncidentRow {
  id: string
  title: string
  severity: string
  reported_at: string
  status: string
  acknowledged_at: string | null
  resolved_at: string | null
  assignee: string | null
}

/**
 * Notes, activity and emails are one-to-many children of an incident. They are append-only:
 * new entries are inserted, existing ones are never modified or removed (deleting the incident cascades).
 */
interface ChildTable<T extends { id: string }> {
  key: 'notes' | 'activity' | 'emails'
  insert: (incidentId: string, item: T) => void
  selectAll: () => (T & { incident_id: string })[]
}

const insertNote = db.prepare('INSERT OR IGNORE INTO notes (id, incident_id, user, text, at) VALUES (?, ?, ?, ?, ?)')
const selectNotes = db.prepare('SELECT id, incident_id, user, text, at FROM notes ORDER BY at')
const insertActivity = db.prepare('INSERT OR IGNORE INTO activity (id, incident_id, type, user, at, detail) VALUES (?, ?, ?, ?, ?, ?)')
const selectActivity = db.prepare('SELECT id, incident_id, type, user, at, detail FROM activity ORDER BY at')
const insertEmail = db.prepare(
  'INSERT OR IGNORE INTO emails (id, incident_id, from_addr, to_addr, subject, body, sent_by, sent_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
)
const selectEmails = db.prepare(
  'SELECT id, incident_id, from_addr AS "from", to_addr AS "to", subject, body, sent_by AS sentBy, sent_at AS sentAt FROM emails ORDER BY sent_at',
)

const notesTable: ChildTable<Note> = {
  key: 'notes',
  insert: (incidentId, n) => insertNote.run(n.id, incidentId, n.user, n.text, n.at),
  selectAll: () => selectNotes.all() as unknown as (Note & { incident_id: string })[],
}
const activityTable: ChildTable<ActivityEntry> = {
  key: 'activity',
  insert: (incidentId, a) => insertActivity.run(a.id, incidentId, a.type, a.user, a.at, a.detail ?? null),
  selectAll: () =>
    (selectActivity.all() as unknown as (ActivityEntry & { incident_id: string; detail: string | null })[]).map((a) => ({
      ...a,
      detail: a.detail ?? undefined,
    })),
}
const emailsTable: ChildTable<Email> = {
  key: 'emails',
  insert: (incidentId, e) => insertEmail.run(e.id, incidentId, e.from, e.to, e.subject, e.body, e.sentBy, e.sentAt),
  selectAll: () => selectEmails.all() as unknown as (Email & { incident_id: string })[],
}
const childTables = [notesTable, activityTable, emailsTable] as const

function insertChildren(inc: Incident) {
  for (const n of inc.notes ?? []) notesTable.insert(inc.id, n)
  for (const a of inc.activity ?? []) activityTable.insert(inc.id, a)
  for (const e of inc.emails ?? []) emailsTable.insert(inc.id, e)
}

/** One-time migration: earlier versions kept notes/activity/emails as JSON columns on incidents. */
function migrateLegacyJsonColumns() {
  const cols = new Set((db.prepare('PRAGMA table_info(incidents)').all() as { name: string }[]).map((c) => c.name))
  const legacy = childTables.filter((t) => cols.has(t.key))
  if (legacy.length === 0) return
  transaction(() => {
    const rows = db.prepare(`SELECT id, reported_at, ${legacy.map((t) => t.key).join(', ')} FROM incidents`).all() as Record<string, string>[]
    for (const r of rows) {
      for (const t of legacy) {
        const raw = r[t.key]
        if (!raw || raw === '[]') continue
        let parsed: unknown
        try {
          parsed = JSON.parse(raw)
        } catch {
          parsed = undefined
        }
        // Notes were once a single plain-text string.
        const items = Array.isArray(parsed) ? parsed : t.key === 'notes' ? [{ id: crypto.randomUUID(), text: raw, user: 'System', at: r.reported_at }] : []
        for (const item of items) (t.insert as (id: string, item: unknown) => void)(r.id, item)
      }
    }
    for (const t of legacy) db.exec(`ALTER TABLE incidents DROP COLUMN ${t.key}`)
  })
  console.log(`Migrated legacy JSON columns into tables: ${legacy.map((t) => t.key).join(', ')}`)
}
migrateLegacyJsonColumns()

const selectIncidents = db.prepare('SELECT * FROM incidents ORDER BY reported_at')
const upsertIncidentStmt = db.prepare(`
  INSERT INTO incidents (id, title, severity, reported_at, status, acknowledged_at, resolved_at, assignee)
  VALUES (@id, @title, @severity, @reported_at, @status, @acknowledged_at, @resolved_at, @assignee)
  ON CONFLICT (id) DO UPDATE SET
    title = excluded.title, severity = excluded.severity, reported_at = excluded.reported_at, status = excluded.status,
    acknowledged_at = excluded.acknowledged_at, resolved_at = excluded.resolved_at, assignee = excluded.assignee
`)
const insertIncidentIfMissing = db.prepare(`
  INSERT OR IGNORE INTO incidents (id, title, severity, reported_at, status, acknowledged_at, resolved_at, assignee)
  VALUES (@id, @title, @severity, @reported_at, @status, @acknowledged_at, @resolved_at, @assignee)
`)
const deleteIncidentStmt = db.prepare('DELETE FROM incidents WHERE id = ?')

function toRow(inc: Incident): IncidentRow {
  return {
    id: inc.id,
    title: inc.title,
    severity: inc.severity,
    reported_at: inc.reportedAt,
    status: inc.status,
    acknowledged_at: inc.acknowledgedAt ?? null,
    resolved_at: inc.resolvedAt ?? null,
    assignee: inc.assignee ?? null,
  }
}

function groupByIncident<T extends { id: string }>(table: ChildTable<T>): Map<string, T[]> {
  const map = new Map<string, T[]>()
  for (const { incident_id, ...item } of table.selectAll()) {
    const list = map.get(incident_id) ?? []
    list.push(item as unknown as T)
    map.set(incident_id, list)
  }
  return map
}

export function listIncidents(): Incident[] {
  const notes = groupByIncident(notesTable)
  const activity = groupByIncident(activityTable)
  const emails = groupByIncident(emailsTable)
  return (selectIncidents.all() as unknown as IncidentRow[]).map((r) =>
    normalizeIncident({
      id: r.id,
      title: r.title,
      severity: r.severity as Incident['severity'],
      reportedAt: r.reported_at,
      status: r.status as Incident['status'],
      acknowledgedAt: r.acknowledged_at ?? undefined,
      resolvedAt: r.resolved_at ?? undefined,
      assignee: r.assignee ?? undefined,
      notes: notes.get(r.id) ?? [],
      activity: activity.get(r.id) ?? [],
      emails: emails.get(r.id) ?? [],
    }),
  )
}

export function upsertIncident(inc: Incident) {
  transaction(() => {
    upsertIncidentStmt.run({ ...toRow(inc) })
    insertChildren(inc)
  })
}

export function deleteIncident(id: string): boolean {
  return deleteIncidentStmt.run(id).changes > 0
}

/** Insert the challenge test data, skipping any ids that already exist. */
export function seedIncidents(): Incident[] {
  transaction(() => {
    for (const inc of SEED_INCIDENTS) {
      if (insertIncidentIfMissing.run({ ...toRow(inc) }).changes > 0) insertChildren(inc)
    }
  })
  return listIncidents()
}
