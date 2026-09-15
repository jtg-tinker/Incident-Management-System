import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  Flame,
  ListOrdered,
  LogOut,
  Plus,
  Settings,
  Shield,
  Siren,
  Trash2,
  UserIcon,
  X,
} from 'lucide-react'
import Login from './Login'
import AdminPanel from './AdminPanel'
import IncidentDetail, { Badge, severityStyles, statusStyles } from './IncidentDetail'
import { loadSession, saveSession, type User } from './auth'
import { api } from './api'
import {
  SEVERITIES,
  SEVERITY_WEIGHT,
  SUPPORT_EMAIL,
  AGE_POINTS_PER_MIN,
  UNACKNOWLEDGED_BONUS,
  formatAge,
  formatTime,
  newActivity,
  newNote,
  normalizeIncident,
  priorityBreakdown,
  sortByPriority,
  type Incident,
  type Severity,
} from './incidents'

const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err))

function toLocalInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export default function App() {
  const [users, setUsers] = useState<User[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [sessionName, setSessionName] = useState<string | null>(loadSession)
  const [syncError, setSyncError] = useState<string | null>(null)

  useEffect(() => {
    api.listUsers().then(setUsers, (err) => setLoadError(errorMessage(err)))
  }, [])

  const currentUser = useMemo(
    () => users?.find((u) => u.username === sessionName) ?? null,
    [users, sessionName],
  )

  const login = async (username: string, password: string) => {
    const u = await api.login(username, password)
    if (!u) return false
    setSessionName(u.username)
    saveSession(u.username)
    // Refresh so a login from a stale user list still resolves.
    setUsers(await api.listUsers())
    return true
  }
  const logout = () => {
    setSessionName(null)
    saveSession(null)
  }

  const updateUsers = (next: User[]) => {
    // Keep the session pointing at the current user if they were renamed.
    if (currentUser && !next.some((u) => u.username === currentUser.username)) {
      const renamed = next.find((u) => !users?.some((o) => o.username === u.username))
      if (renamed) {
        setSessionName(renamed.username)
        saveSession(renamed.username)
      }
    }
    setUsers(next)
    api.saveUsers(next).catch((err) => setSyncError(errorMessage(err)))
  }

  if (loadError) return <ConnectionError message={loadError} />
  if (!users) return <Splash>Connecting to server…</Splash>
  if (!currentUser) return <Login onLogin={login} />
  return (
    <>
      {syncError && <SyncErrorBanner message={syncError} onDismiss={() => setSyncError(null)} />}
      <Dashboard
        user={currentUser}
        users={users}
        onUsersChange={updateUsers}
        onLogout={logout}
        onSyncError={setSyncError}
      />
    </>
  )
}

function Splash({ children }: { children: ReactNode }) {
  return <div className="grid min-h-screen place-items-center text-sm text-slate-400">{children}</div>
}

function ConnectionError({ message }: { message: string }) {
  return (
    <Splash>
      <div className="max-w-md rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-rose-200">
        <p className="flex items-center gap-2 font-semibold">
          <AlertTriangle className="h-5 w-5" /> Cannot reach the Incident Command server
        </p>
        <p className="mt-2 text-sm text-rose-200/80">
          {message}. Start it with <code className="font-mono">npm run server</code> and reload.
        </p>
      </div>
    </Splash>
  )
}

function SyncErrorBanner({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 bg-rose-600 px-4 py-2 text-sm text-white">
      <span className="flex items-center gap-2">
        <AlertTriangle className="h-4 w-4" /> Failed to save to the server: {message}. Your last change may be lost.
      </span>
      <button onClick={onDismiss} className="rounded p-1 hover:bg-white/20" aria-label="Dismiss">
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}

function Dashboard({
  user,
  users,
  onUsersChange,
  onLogout,
  onSyncError,
}: {
  user: User
  users: User[]
  onUsersChange: (users: User[]) => void
  onLogout: () => void
  onSyncError: (message: string) => void
}) {
  const isAdmin = user.role === 'admin'
  const [tab, setTab] = useState<string>('queue') // 'queue' | 'admin' | incident id
  const [openTabs, setOpenTabs] = useState<string[]>([])
  const [incidents, setIncidents] = useState<Incident[]>([])
  const [now, setNow] = useState(() => Date.now())
  const [showForm, setShowForm] = useState(false)
  const [showResolved, setShowResolved] = useState(true)

  const reportError = (err: unknown) => onSyncError(errorMessage(err))

  useEffect(() => {
    api.listIncidents().then(
      (list) => setIncidents(list.map(normalizeIncident)),
      (err) => onSyncError(errorMessage(err)),
    )
  }, [onSyncError])

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [])

  const active = useMemo(
    () => sortByPriority(incidents.filter((i) => i.status !== 'Resolved'), now),
    [incidents, now],
  )
  const resolved = useMemo(
    () =>
      incidents
        .filter((i) => i.status === 'Resolved')
        .sort((a, b) => new Date(b.resolvedAt ?? 0).getTime() - new Date(a.resolvedAt ?? 0).getTime()),
    [incidents],
  )
  const top = active[0]

  const persist = (inc: Incident) => {
    setIncidents((list) =>
      list.some((i) => i.id === inc.id) ? list.map((i) => (i.id === inc.id ? inc : i)) : [...list, inc],
    )
    api.saveIncident(inc).catch(reportError)
  }

  const update = (id: string, fn: (inc: Incident) => Partial<Incident>) => {
    const cur = incidents.find((i) => i.id === id)
    if (!cur) return
    const patch = fn(cur)
    if (Object.keys(patch).length === 0) return
    persist({ ...cur, ...patch })
  }

  const acknowledge = (id: string) =>
    update(id, (i) => ({
      status: 'Acknowledged',
      acknowledgedAt: new Date().toISOString(),
      activity: [...i.activity, newActivity('acknowledged', user.username)],
    }))
  const resolve = (id: string) =>
    update(id, (i) => ({
      status: 'Resolved',
      resolvedAt: new Date().toISOString(),
      activity: [...i.activity, newActivity('resolved', user.username)],
    }))
  const reopen = (id: string) =>
    update(id, (i) => ({
      status: 'Acknowledged',
      resolvedAt: undefined,
      activity: [...i.activity, newActivity('reopened', user.username)],
    }))
  const assign = (id: string, assignee: string | undefined) =>
    update(id, (i) =>
      i.assignee === assignee
        ? {}
        : {
            assignee,
            activity: [
              ...i.activity,
              newActivity('assigned', user.username, assignee ? `Assigned to ${assignee}` : 'Unassigned'),
            ],
          },
    )
  const addNote = (id: string, text: string) => {
    const trimmed = text.trim()
    if (!trimmed) return
    update(id, (i) => ({
      notes: [...i.notes, newNote(trimmed, user.username)],
      activity: [...i.activity, newActivity('note', user.username, trimmed.length > 80 ? `${trimmed.slice(0, 80)}…` : trimmed)],
    }))
  }
  const sendEmail = (id: string, email: { to: string; subject: string; body: string }) =>
    update(id, (i) => ({
      emails: [
        ...i.emails,
        { id: crypto.randomUUID(), from: SUPPORT_EMAIL, sentBy: user.username, sentAt: new Date().toISOString(), ...email },
      ],
      activity: [...i.activity, newActivity('email', user.username, `To ${email.to}: "${email.subject}"`)],
    }))

  const openIncident = (id: string) => {
    setOpenTabs((tabs) => (tabs.includes(id) ? tabs : [...tabs, id]))
    setTab(id)
  }
  const closeTab = (id: string) => {
    setOpenTabs((tabs) => tabs.filter((t) => t !== id))
    if (tab === id) setTab('queue')
  }

  const remove = (id: string) => {
    setIncidents((list) => list.filter((i) => i.id !== id))
    closeTab(id)
    api.deleteIncident(id).catch(reportError)
  }

  const addIncident = (inc: Incident) => {
    persist({ ...inc, activity: [newActivity('created', user.username)] })
    setShowForm(false)
  }

  const counts = SEVERITIES.map((s) => ({ s, n: active.filter((i) => i.severity === s).length }))
  const openTab = tab !== 'queue' && tab !== 'admin' ? incidents.find((i) => i.id === tab) : undefined

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_rgba(99,102,241,0.12),_transparent_55%)]">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-slate-950/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="grid h-9 w-9 place-items-center rounded-lg bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-400/40">
              <Siren className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold tracking-tight">Incident Command</h1>
              <p className="text-xs text-slate-400">
                {active.length} active · {resolved.length} resolved
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {tab === 'queue' && (
              <button
                onClick={() => setShowForm(true)}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-500 px-3 py-2 text-sm font-medium text-white shadow-lg shadow-indigo-500/25 hover:bg-indigo-400"
              >
                <Plus className="h-4 w-4" /> Add incident
              </button>
            )}
            <div className="ml-2 flex items-center gap-2 border-l border-white/10 pl-3">
              <div
                className={`grid h-8 w-8 place-items-center rounded-full ${
                  isAdmin ? 'bg-indigo-500/20 text-indigo-300' : 'bg-white/5 text-slate-300'
                }`}
                title={isAdmin ? 'Administrator' : 'Operator'}
              >
                {isAdmin ? <Shield className="h-4 w-4" /> : <UserIcon className="h-4 w-4" />}
              </div>
              <span className="hidden text-sm font-medium sm:inline">{user.username}</span>
              <button
                onClick={onLogout}
                className="rounded-md p-2 text-slate-400 hover:bg-white/5 hover:text-white"
                title="Sign out"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
        <nav className="mx-auto flex max-w-6xl items-end gap-1 overflow-x-auto px-4 sm:px-6">
          <TabButton active={tab === 'queue'} onClick={() => setTab('queue')} icon={<ListOrdered className="h-4 w-4" />}>
            Incident queue
          </TabButton>
          {isAdmin && (
            <TabButton active={tab === 'admin'} onClick={() => setTab('admin')} icon={<Settings className="h-4 w-4" />}>
              Administration
            </TabButton>
          )}
          {openTabs.map((id) => {
            const inc = incidents.find((i) => i.id === id)
            if (!inc) return null
            return (
              <TabButton
                key={id}
                active={tab === id}
                onClick={() => setTab(id)}
                onClose={() => closeTab(id)}
                icon={<span className={`h-2 w-2 rounded-full ${severityStyles[inc.severity].bar}`} />}
              >
                <span className="font-mono">{id}</span>
              </TabButton>
            )
          })}
        </nav>
      </header>

      {tab === 'admin' && isAdmin ? (
        <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
          <AdminPanel users={users} currentUser={user} onChange={onUsersChange} />
        </main>
      ) : openTab ? (
        <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
          <IncidentDetail
            inc={openTab}
            users={users}
            currentUser={user}
            now={now}
            actions={{ onAck: acknowledge, onResolve: resolve, onReopen: reopen, onAssign: assign, onAddNote: addNote, onSendEmail: sendEmail }}
          />
        </main>
      ) : (
      <main className="mx-auto max-w-6xl space-y-8 px-4 py-6 sm:px-6">
        {/* Top priority */}
        <section aria-label="Top priority">
          {top ? (
            <TopPriorityCard inc={top} now={now} onAck={acknowledge} onResolve={resolve} onOpen={openIncident} />
          ) : (
            <div className="flex items-center gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-6 text-emerald-200">
              <CheckCircle2 className="h-6 w-6" />
              <div>
                <p className="font-semibold">All clear</p>
                <p className="text-sm text-emerald-200/70">No active incidents. Add one to get started.</p>
              </div>
            </div>
          )}
        </section>

        {/* Stats */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {counts.map(({ s, n }) => (
            <div key={s} className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs uppercase tracking-wider text-slate-400">{s}</span>
                <span className={`h-2 w-2 rounded-full ${severityStyles[s].bar}`} />
              </div>
              <p className="mt-1 text-2xl font-semibold tabular-nums">{n}</p>
            </div>
          ))}
        </section>

        {/* Active queue */}
        <section>
          <div className="mb-3 flex items-end justify-between">
            <div>
              <h2 className="text-base font-semibold">Active queue</h2>
              <p className="text-xs text-slate-400">Sorted by priority score — highest first</p>
            </div>
            <PriorityLegend />
          </div>
          {active.length === 0 ? (
            <p className="rounded-xl border border-dashed border-white/10 p-8 text-center text-sm text-slate-500">
              Nothing in the queue.
            </p>
          ) : (
            <ul className="space-y-2">
              {active.map((inc, idx) => (
                <IncidentRow
                  key={inc.id}
                  inc={inc}
                  rank={idx + 1}
                  now={now}
                  onAck={acknowledge}
                  onResolve={resolve}
                  onRemove={remove}
                  onOpen={openIncident}
                />
              ))}
            </ul>
          )}
        </section>

        {/* Resolved */}
        <section>
          <button
            onClick={() => setShowResolved((v) => !v)}
            className="mb-3 flex items-center gap-2 text-base font-semibold text-slate-300 hover:text-white"
          >
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            Resolved ({resolved.length})
            <span className="text-xs font-normal text-slate-500">{showResolved ? 'hide' : 'show'}</span>
          </button>
          {showResolved && resolved.length > 0 && (
            <ul className="space-y-2 opacity-70">
              {resolved.map((inc) => (
                <li
                  key={inc.id}
                  className="flex flex-wrap items-center gap-3 rounded-xl border border-white/5 bg-white/[0.02] px-4 py-3"
                >
                  <OpenLink id={inc.id} onOpen={openIncident} className="font-mono text-xs text-slate-400">{inc.id}</OpenLink>
                  <OpenLink id={inc.id} onOpen={openIncident} className="flex-1 text-sm text-slate-300 line-through decoration-slate-600">{inc.title}</OpenLink>
                  <Badge className={severityStyles[inc.severity].badge}>{inc.severity}</Badge>
                  <Badge className={statusStyles.Resolved}>Resolved {inc.resolvedAt && formatTime(inc.resolvedAt)}</Badge>
                  {inc.assignee && <span className="text-xs text-slate-500">{inc.assignee}</span>}
                  <button onClick={() => reopen(inc.id)} className="text-xs text-slate-400 hover:text-white">
                    Reopen
                  </button>
                  <button onClick={() => remove(inc.id)} className="text-slate-500 hover:text-red-400" title="Delete">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
      )}

      {showForm && <AddIncidentModal existingIds={incidents.map((i) => i.id)} onClose={() => setShowForm(false)} onAdd={addIncident} />}
    </div>
  )
}

function TabButton({
  active,
  onClick,
  onClose,
  icon,
  children,
}: {
  active: boolean
  onClick: () => void
  onClose?: () => void
  icon: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div
      role="tab"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => e.key === 'Enter' && onClick()}
      onAuxClick={(e) => e.button === 1 && onClose?.()}
      className={`group -mb-px inline-flex shrink-0 cursor-pointer items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium transition ${
        active ? 'border-indigo-400 text-white' : 'border-transparent text-slate-400 hover:text-slate-200'
      }`}
    >
      {icon} {children}
      {onClose && (
        <button
          onClick={(e) => {
            e.stopPropagation()
            onClose()
          }}
          className="-mr-1 rounded p-0.5 text-slate-500 hover:bg-white/10 hover:text-white"
          title="Close tab"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  )
}

function OpenLink({ id, onOpen, children, className = '' }: { id: string; onOpen: (id: string) => void; children: React.ReactNode; className?: string }) {
  return (
    <button
      onClick={() => onOpen(id)}
      className={`text-left hover:text-indigo-300 hover:underline decoration-indigo-400/50 underline-offset-2 ${className}`}
      title="Open incident"
    >
      {children}
    </button>
  )
}

function PriorityLegend() {
  return (
    <details className="group relative text-xs text-slate-400">
      <summary className="cursor-pointer list-none select-none hover:text-slate-200">How is priority scored?</summary>
      <div className="absolute right-0 z-10 mt-2 w-72 rounded-xl border border-white/10 bg-slate-900 p-4 shadow-2xl">
        <p className="mb-2 font-medium text-slate-200">score = severity + age + unacknowledged</p>
        <ul className="space-y-1">
          {SEVERITIES.map((s) => (
            <li key={s} className="flex justify-between">
              <span>{s}</span>
              <span className="tabular-nums">{SEVERITY_WEIGHT[s]}</span>
            </li>
          ))}
          <li className="flex justify-between border-t border-white/10 pt-1">
            <span>Per minute open</span>
            <span className="tabular-nums">+{AGE_POINTS_PER_MIN}</span>
          </li>
          <li className="flex justify-between">
            <span>Still “New”</span>
            <span className="tabular-nums">+{UNACKNOWLEDGED_BONUS}</span>
          </li>
        </ul>
        <p className="mt-2 text-slate-500">Severity dominates; older and untouched incidents escalate over time. Ties break on earliest report.</p>
      </div>
    </details>
  )
}

function ScoreChips({ inc, now }: { inc: Incident; now: number }) {
  const b = priorityBreakdown(inc, now)
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
      <span className="rounded bg-white/5 px-1.5 py-0.5">
        {inc.severity} <span className="text-slate-200">+{b.severity}</span>
      </span>
      <span className="rounded bg-white/5 px-1.5 py-0.5">
        open {formatAge(b.ageMinutes)} <span className="text-slate-200">+{b.age}</span>
      </span>
      {b.unacknowledged > 0 && (
        <span className="rounded bg-white/5 px-1.5 py-0.5">
          unacknowledged <span className="text-slate-200">+{b.unacknowledged}</span>
        </span>
      )}
    </div>
  )
}

interface RowActions {
  onAck: (id: string) => void
  onResolve: (id: string) => void
  onOpen: (id: string) => void
}

function TopPriorityCard({ inc, now, onAck, onResolve, onOpen }: { inc: Incident; now: number } & RowActions) {
  const b = priorityBreakdown(inc, now)
  const sev = severityStyles[inc.severity]
  return (
    <div className={`relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-slate-900 to-slate-950 p-6 ring-1 ${sev.ring}`}>
      <div className={`absolute inset-y-0 left-0 w-1.5 ${sev.bar}`} />
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-red-300">
            <Flame className="h-4 w-4" /> Top priority
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <OpenLink id={inc.id} onOpen={onOpen} className="font-mono text-sm text-slate-400">{inc.id}</OpenLink>
            <Badge className={sev.badge}>{inc.severity}</Badge>
            <Badge className={statusStyles[inc.status]}>{inc.status}</Badge>
            {inc.assignee && (
              <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                <UserIcon className="h-3.5 w-3.5" /> {inc.assignee}
              </span>
            )}
          </div>
          <h2 className="mt-2 text-xl font-semibold leading-snug sm:text-2xl">
            <OpenLink id={inc.id} onOpen={onOpen}>{inc.title}</OpenLink>
          </h2>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-4 w-4" /> Reported {formatTime(inc.reportedAt)} · open {formatAge(b.ageMinutes)}
            </span>
            <OpenLink id={inc.id} onOpen={onOpen} className="inline-flex items-center gap-1.5 text-indigo-300">
              <ExternalLink className="h-4 w-4" /> Open details
            </OpenLink>
          </div>
          <div className="mt-3">
            <ScoreChips inc={inc} now={now} />
          </div>
        </div>
        <div className="flex flex-col items-end gap-3">
          <div className="text-right">
            <p className="text-xs uppercase tracking-wider text-slate-500">Priority score</p>
            <p className="text-4xl font-bold tabular-nums">{b.total}</p>
          </div>
          <div className="flex gap-2">
            {inc.status === 'New' && (
              <button
                onClick={() => onAck(inc.id)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-400/40 bg-indigo-500/15 px-3 py-2 text-sm font-medium text-indigo-200 hover:bg-indigo-500/25"
              >
                <Eye className="h-4 w-4" /> Acknowledge
              </button>
            )}
            <button
              onClick={() => onResolve(inc.id)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-400"
            >
              <CheckCircle2 className="h-4 w-4" /> Resolve
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function IncidentRow({
  inc,
  rank,
  now,
  onAck,
  onResolve,
  onRemove,
  onOpen,
}: { inc: Incident; rank: number; now: number; onRemove: (id: string) => void } & RowActions) {
  const b = priorityBreakdown(inc, now)
  const sev = severityStyles[inc.severity]
  return (
    <li className="group relative flex flex-wrap items-center gap-3 overflow-hidden rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 transition hover:bg-white/[0.05]">
      <div className={`absolute inset-y-0 left-0 w-1 ${sev.bar}`} />
      <span className="w-6 text-center text-sm font-semibold tabular-nums text-slate-500">{rank}</span>
      <OpenLink id={inc.id} onOpen={onOpen} className="font-mono text-xs text-slate-400">{inc.id}</OpenLink>
      <div className="min-w-[200px] flex-1">
        <OpenLink id={inc.id} onOpen={onOpen} className="text-sm font-medium text-slate-100">{inc.title}</OpenLink>
        <ScoreChips inc={inc} now={now} />
      </div>
      <Badge className={sev.badge}>{inc.severity}</Badge>
      <Badge className={statusStyles[inc.status]}>{inc.status}</Badge>
      <span
        className={`inline-flex items-center gap-1 text-xs ${inc.assignee ? 'text-slate-300' : 'text-slate-600'}`}
        title={inc.assignee ? `Assigned to ${inc.assignee}` : 'Unassigned'}
      >
        <UserIcon className="h-3.5 w-3.5" /> {inc.assignee ?? '—'}
      </span>
      <span className="inline-flex items-center gap-1 text-xs text-slate-400">
        <Clock className="h-3.5 w-3.5" /> {formatTime(inc.reportedAt)}
      </span>
      <span className="w-14 text-right text-lg font-semibold tabular-nums">{b.total}</span>
      <div className="flex items-center gap-1.5">
        {inc.status === 'New' && (
          <button
            onClick={() => onAck(inc.id)}
            className="rounded-md border border-indigo-400/40 px-2.5 py-1.5 text-xs font-medium text-indigo-200 hover:bg-indigo-500/20"
            title="Acknowledge"
          >
            Acknowledge
          </button>
        )}
        <button
          onClick={() => onResolve(inc.id)}
          className="rounded-md border border-emerald-400/40 px-2.5 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/20"
          title="Resolve"
        >
          Resolve
        </button>
        <button
          onClick={() => onRemove(inc.id)}
          className="rounded-md p-1.5 text-slate-600 opacity-0 transition hover:text-red-400 group-hover:opacity-100"
          title="Delete"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </li>
  )
}

function AddIncidentModal({
  existingIds,
  onClose,
  onAdd,
}: {
  existingIds: string[]
  onClose: () => void
  onAdd: (inc: Incident) => void
}) {
  const nextId = useMemo(() => {
    const nums = existingIds.map((id) => Number(id.replace(/\D/g, ''))).filter((n) => !Number.isNaN(n))
    return `INC-${(nums.length ? Math.max(...nums) : 100) + 1}`
  }, [existingIds])

  const [id, setId] = useState(nextId)
  const [title, setTitle] = useState('')
  const [severity, setSeverity] = useState<Severity>('High')
  const [reportedAt, setReportedAt] = useState(() => toLocalInputValue(new Date()))
  const [status, setStatus] = useState<Incident['status']>('New')
  const [error, setError] = useState<string | null>(null)

  const duplicate = existingIds.includes(id.trim())

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!id.trim()) return setError('Incident ID is required.')
    if (!title.trim()) return setError('Title is required.')
    if (!reportedAt) return setError('Reported time is required.')
    const inc: Incident = normalizeIncident({
      id: id.trim().toUpperCase(),
      title: title.trim(),
      severity,
      reportedAt: new Date(reportedAt).toISOString(),
      status,
      acknowledgedAt: status !== 'New' ? new Date().toISOString() : undefined,
      resolvedAt: status === 'Resolved' ? new Date().toISOString() : undefined,
    })
    onAdd(inc)
  }

  const field = 'w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2 text-sm text-slate-100 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/30'

  return (
    <div className="fixed inset-0 z-30 grid place-items-center bg-black/60 p-4 backdrop-blur-sm" onClick={onClose}>
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl border border-white/10 bg-slate-950 p-6 shadow-2xl"
      >
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-lg font-semibold">New incident</h2>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-sm">
            <span className="mb-1 block text-slate-400">Incident ID</span>
            <input value={id} onChange={(e) => setId(e.target.value)} className={`${field} font-mono`} />
            {duplicate && <span className="mt-1 block text-xs text-amber-300">ID exists — saving will overwrite it.</span>}
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-slate-400">Severity</span>
            <select value={severity} onChange={(e) => setSeverity(e.target.value as Severity)} className={field}>
              {SEVERITIES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label className="text-sm sm:col-span-2">
            <span className="mb-1 block text-slate-400">Title / description</span>
            <input
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="What's broken?"
              className={field}
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-slate-400">Reported time</span>
            <input type="datetime-local" value={reportedAt} onChange={(e) => setReportedAt(e.target.value)} className={field} />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-slate-400">Status</span>
            <select value={status} onChange={(e) => setStatus(e.target.value as Incident['status'])} className={field}>
              <option>New</option>
              <option>Acknowledged</option>
              <option>Resolved</option>
            </select>
          </label>
        </div>

        {error && (
          <p className="mt-4 flex items-center gap-2 text-sm text-red-300">
            <AlertTriangle className="h-4 w-4" /> {error}
          </p>
        )}

        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm text-slate-300 hover:bg-white/5">
            Cancel
          </button>
          <button type="submit" className="rounded-lg bg-indigo-500 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-400">
            Add incident
          </button>
        </div>
      </form>
    </div>
  )
}
