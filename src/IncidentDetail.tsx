import { useState, type FormEvent } from 'react'
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  FilePlus2,
  Mail,
  MailCheck,
  RotateCcw,
  Send,
  StickyNote,
  UserCheck,
} from 'lucide-react'
import {
  SUPPORT_EMAIL,
  formatAge,
  formatDateTime,
  formatTime,
  priorityBreakdown,
  type ActivityType,
  type Incident,
  type Severity,
} from './incidents'
import type { User } from './auth'

export const severityStyles: Record<Severity, { badge: string; bar: string; ring: string }> = {
  Critical: { badge: 'bg-red-500/15 text-red-300 border-red-500/40', bar: 'bg-red-500', ring: 'ring-red-500/50' },
  High: { badge: 'bg-orange-500/15 text-orange-300 border-orange-500/40', bar: 'bg-orange-500', ring: 'ring-orange-500/50' },
  Medium: { badge: 'bg-amber-400/15 text-amber-200 border-amber-400/40', bar: 'bg-amber-400', ring: 'ring-amber-400/50' },
  Low: { badge: 'bg-sky-400/15 text-sky-200 border-sky-400/40', bar: 'bg-sky-400', ring: 'ring-sky-400/50' },
}

export const statusStyles: Record<Incident['status'], string> = {
  New: 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/40',
  Acknowledged: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/40',
  Resolved: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
}

export function Badge({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${className}`}>
      {children}
    </span>
  )
}

const activityMeta: Record<ActivityType, { label: string; icon: React.ReactNode; color: string }> = {
  created: { label: 'created the incident', icon: <FilePlus2 className="h-3.5 w-3.5" />, color: 'text-slate-300 bg-white/10' },
  acknowledged: { label: 'acknowledged', icon: <Eye className="h-3.5 w-3.5" />, color: 'text-indigo-300 bg-indigo-500/20' },
  resolved: { label: 'resolved', icon: <CheckCircle2 className="h-3.5 w-3.5" />, color: 'text-emerald-300 bg-emerald-500/20' },
  reopened: { label: 'reopened', icon: <RotateCcw className="h-3.5 w-3.5" />, color: 'text-amber-300 bg-amber-500/20' },
  assigned: { label: 'changed assignee', icon: <UserCheck className="h-3.5 w-3.5" />, color: 'text-sky-300 bg-sky-500/20' },
  note: { label: 'added a note', icon: <StickyNote className="h-3.5 w-3.5" />, color: 'text-yellow-200 bg-yellow-500/20' },
  email: { label: 'sent an email', icon: <MailCheck className="h-3.5 w-3.5" />, color: 'text-fuchsia-300 bg-fuchsia-500/20' },
}

export interface DetailActions {
  onAck: (id: string) => void
  onResolve: (id: string) => void
  onReopen: (id: string) => void
  onAssign: (id: string, assignee: string | undefined) => void
  onAddNote: (id: string, text: string) => void
  onSendEmail: (id: string, email: { to: string; subject: string; body: string }) => void
}

const field =
  'w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2 text-sm text-slate-100 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/30'

export default function IncidentDetail({
  inc,
  users,
  currentUser,
  now,
  actions,
}: {
  inc: Incident
  users: User[]
  currentUser: User
  now: number
  actions: DetailActions
}) {
  const b = priorityBreakdown(inc, now)
  const sev = severityStyles[inc.severity]
  const timeline = [...inc.activity].sort((a, c) => new Date(c.at).getTime() - new Date(a.at).getTime())

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      {/* Left column */}
      <div className="space-y-6">
        <section className={`relative overflow-hidden rounded-2xl border border-white/10 bg-slate-900/60 p-6 ring-1 ${sev.ring}`}>
          <div className={`absolute inset-y-0 left-0 w-1.5 ${sev.bar}`} />
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm text-slate-400">{inc.id}</span>
            <Badge className={sev.badge}>{inc.severity}</Badge>
            <Badge className={statusStyles[inc.status]}>{inc.status}</Badge>
            <span className="ml-auto text-sm text-slate-400">
              Priority <span className="text-lg font-semibold text-white tabular-nums">{b.total}</span>
            </span>
          </div>
          <h2 className="mt-3 text-2xl font-semibold leading-snug">{inc.title}</h2>
          <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-xs uppercase tracking-wider text-slate-500">Reported</dt>
              <dd className="mt-0.5 inline-flex items-center gap-1.5 text-slate-200">
                <Clock className="h-4 w-4 text-slate-400" /> {formatDateTime(inc.reportedAt)}
              </dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wider text-slate-500">
                {inc.status === 'Resolved' ? 'Time to resolve' : 'Open for'}
              </dt>
              <dd className="mt-0.5 text-slate-200">
                {inc.status === 'Resolved' && inc.resolvedAt
                  ? formatAge(Math.floor((new Date(inc.resolvedAt).getTime() - new Date(inc.reportedAt).getTime()) / 60000))
                  : formatAge(b.ageMinutes)}
              </dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wider text-slate-500">Assigned to</dt>
              <dd className="mt-0.5">
                <select
                  value={inc.assignee ?? ''}
                  onChange={(e) => actions.onAssign(inc.id, e.target.value || undefined)}
                  className="w-full rounded-md border border-white/10 bg-slate-900 px-2 py-1 text-sm text-slate-100 outline-none focus:border-indigo-400"
                >
                  <option value="">Unassigned</option>
                  {users.map((u) => (
                    <option key={u.username} value={u.username}>
                      {u.username}
                      {u.username === currentUser.username ? ' (me)' : ''}
                    </option>
                  ))}
                </select>
              </dd>
            </div>
          </dl>
          <div className="mt-5 flex flex-wrap gap-2">
            {inc.status === 'New' && (
              <button
                onClick={() => actions.onAck(inc.id)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-400/40 bg-indigo-500/15 px-3 py-2 text-sm font-medium text-indigo-200 hover:bg-indigo-500/25"
              >
                <Eye className="h-4 w-4" /> Acknowledge
              </button>
            )}
            {inc.status !== 'Resolved' ? (
              <button
                onClick={() => actions.onResolve(inc.id)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-400"
              >
                <CheckCircle2 className="h-4 w-4" /> Resolve
              </button>
            ) : (
              <button
                onClick={() => actions.onReopen(inc.id)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-sm font-medium text-amber-200 hover:bg-amber-500/25"
              >
                <RotateCcw className="h-4 w-4" /> Reopen
              </button>
            )}
            {inc.assignee !== currentUser.username && (
              <button
                onClick={() => actions.onAssign(inc.id, currentUser.username)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-sm text-slate-200 hover:bg-white/5"
              >
                <UserCheck className="h-4 w-4" /> Assign to me
              </button>
            )}
          </div>
        </section>

        <NotesSection inc={inc} onAdd={(text) => actions.onAddNote(inc.id, text)} />

        <EmailSection inc={inc} onSend={(email) => actions.onSendEmail(inc.id, email)} />
      </div>

      {/* Right column: activity */}
      <aside className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 lg:sticky lg:top-28 lg:self-start">
        <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold">
          <Activity className="h-4 w-4 text-indigo-300" /> Activity
          <span className="text-xs font-normal text-slate-500">({timeline.length})</span>
        </h3>
        {timeline.length === 0 ? (
          <p className="text-sm text-slate-500">No activity yet.</p>
        ) : (
          <ol className="relative space-y-4 border-l border-white/10 pl-5">
            {timeline.map((a) => {
              const meta = activityMeta[a.type]
              return (
                <li key={a.id} className="relative">
                  <span className={`absolute -left-[29px] grid h-6 w-6 place-items-center rounded-full ${meta.color}`}>
                    {meta.icon}
                  </span>
                  <p className="text-sm">
                    <span className="font-medium">{a.user}</span>{' '}
                    <span className="text-slate-400">{meta.label}</span>
                  </p>
                  {a.detail && <p className="mt-0.5 text-xs text-slate-400">{a.detail}</p>}
                  <p className="mt-0.5 text-xs text-slate-500">{formatDateTime(a.at)}</p>
                </li>
              )
            })}
          </ol>
        )}
      </aside>
    </div>
  )
}

function NotesSection({ inc, onAdd }: { inc: Incident; onAdd: (text: string) => void }) {
  const [draft, setDraft] = useState('')
  const canSave = draft.trim().length > 0
  const notes = [...inc.notes].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!canSave) return
    onAdd(draft)
    setDraft('')
  }

  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
      <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
        <StickyNote className="h-4 w-4 text-yellow-200" /> Notes
        <span className="text-xs font-normal text-slate-500">({notes.length})</span>
      </h3>
      <form onSubmit={submit}>
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') submit(e)
          }}
          rows={3}
          placeholder="Add a note: investigation findings, root cause, workarounds…"
          className={`${field} resize-y`}
        />
        <div className="mt-3 flex items-center justify-end gap-3">
          <span className="text-xs text-slate-500">⌘/Ctrl + Enter to save</span>
          <button
            type="submit"
            disabled={!canSave}
            className="rounded-lg bg-indigo-500 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-400 disabled:opacity-40"
          >
            Save note
          </button>
        </div>
      </form>
      {notes.length > 0 && (
        <ul className="mt-4 space-y-3 border-t border-white/10 pt-4">
          {notes.map((n) => (
            <li key={n.id} className="rounded-lg border border-white/5 bg-slate-900/60 p-3">
              <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-slate-200">{n.user}</span>
                <time dateTime={n.at} className="text-slate-500">
                  {formatDateTime(n.at)}
                </time>
              </div>
              <p className="whitespace-pre-wrap text-sm text-slate-300">{n.text}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function EmailSection({
  inc,
  onSend,
}: {
  inc: Incident
  onSend: (email: { to: string; subject: string; body: string }) => void
}) {
  const [to, setTo] = useState('')
  const [subject, setSubject] = useState(`[${inc.id}] ${inc.title}`)
  const [body, setBody] = useState(
    `Hello,\n\nWe're writing to update you on incident ${inc.id} (${inc.severity}): "${inc.title}", reported at ${formatTime(inc.reportedAt)}.\n\nCurrent status: ${inc.status}.\n\nWe'll follow up as soon as we have more information.\n\nRegards,\nXYZ Support`,
  )
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to.trim())) return setError('Enter a valid recipient email address.')
    if (!subject.trim()) return setError('Subject is required.')
    if (!body.trim()) return setError('Message body is required.')
    setError(null)
    onSend({ to: to.trim(), subject: subject.trim(), body })
    setSent(true)
    setTimeout(() => setSent(false), 2500)
  }

  const history = [...inc.emails].sort((a, b) => new Date(b.sentAt).getTime() - new Date(a.sentAt).getTime())

  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
      <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
        <Mail className="h-4 w-4 text-fuchsia-300" /> Compose email
      </h3>
      <form onSubmit={submit} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">
            <span className="mb-1 block text-slate-400">From</span>
            <input value={SUPPORT_EMAIL} readOnly className={`${field} cursor-not-allowed text-slate-400`} />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-slate-400">To</span>
            <input
              type="email"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              placeholder="customer@example.com"
              className={field}
            />
          </label>
        </div>
        <label className="block text-sm">
          <span className="mb-1 block text-slate-400">Subject</span>
          <input value={subject} onChange={(e) => setSubject(e.target.value)} className={field} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-slate-400">Message</span>
          <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={8} className={`${field} resize-y font-mono text-xs leading-relaxed`} />
        </label>
        {error && (
          <p className="flex items-center gap-2 text-sm text-red-300">
            <AlertTriangle className="h-4 w-4" /> {error}
          </p>
        )}
        <div className="flex items-center justify-end gap-3">
          {sent && (
            <span className="inline-flex items-center gap-1.5 text-sm text-emerald-300">
              <MailCheck className="h-4 w-4" /> Sent
            </span>
          )}
          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-lg bg-fuchsia-600 px-4 py-2 text-sm font-medium text-white hover:bg-fuchsia-500"
          >
            <Send className="h-4 w-4" /> Send email
          </button>
        </div>
      </form>

      {history.length > 0 && (
        <div className="mt-5 border-t border-white/10 pt-4">
          <h4 className="mb-2 text-xs uppercase tracking-wider text-slate-500">Sent ({history.length})</h4>
          <ul className="space-y-2">
            {history.map((m) => (
              <li key={m.id}>
                <details className="rounded-lg border border-white/5 bg-white/[0.02] px-3 py-2">
                  <summary className="cursor-pointer text-sm">
                    <span className="font-medium">{m.subject}</span>
                    <span className="ml-2 text-xs text-slate-500">
                      to {m.to} · {formatDateTime(m.sentAt)} · by {m.sentBy}
                    </span>
                  </summary>
                  <pre className="mt-2 whitespace-pre-wrap font-mono text-xs leading-relaxed text-slate-300">{m.body}</pre>
                </details>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
