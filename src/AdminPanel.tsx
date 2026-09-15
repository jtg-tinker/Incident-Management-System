import { useState, type FormEvent } from 'react'
import { AlertTriangle, Check, Pencil, Plus, Shield, Trash2, UserIcon, X } from 'lucide-react'
import type { Role, User } from './auth'

interface Props {
  users: User[]
  currentUser: User
  onChange: (users: User[]) => void
}

const field =
  'w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2 text-sm text-slate-100 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/30'

export default function AdminPanel({ users, currentUser, onChange }: Props) {
  const [editing, setEditing] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)

  const isSelf = (u: User) => u.username === currentUser.username
  const adminCount = users.filter((u) => u.role === 'admin').length

  const nameTaken = (name: string, except?: string) =>
    users.some((u) => u.username.toLowerCase() === name.toLowerCase() && u.username !== except)

  const addUser = (u: User) => {
    onChange([...users, u])
    setAdding(false)
  }
  const updateUser = (original: string, u: User) => {
    onChange(users.map((x) => (x.username === original ? u : x)))
    setEditing(null)
  }
  const removeUser = (u: User) => {
    if (!confirm(`Remove user "${u.username}"?`)) return
    onChange(users.filter((x) => x.username !== u.username))
  }

  return (
    <section className="space-y-4">
      <div className="flex items-end justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <Shield className="h-4 w-4 text-indigo-300" /> User accounts
          </h2>
          <p className="text-xs text-slate-400">Add, update, or remove people who can sign in.</p>
        </div>
        <button
          onClick={() => setAdding(true)}
          disabled={adding}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-500 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-400 disabled:opacity-50"
        >
          <Plus className="h-4 w-4" /> Add user
        </button>
      </div>

      <ul className="overflow-hidden rounded-xl border border-white/10 bg-white/[0.03] divide-y divide-white/5">
        {adding && (
          <li className="p-4">
            <UserForm
              submitLabel="Create user"
              validateName={(n) => (nameTaken(n) ? 'Username already exists.' : null)}
              onCancel={() => setAdding(false)}
              onSubmit={addUser}
            />
          </li>
        )}
        {users.map((u) =>
          editing === u.username ? (
            <li key={u.username} className="p-4">
              <UserForm
                initial={u}
                submitLabel="Save changes"
                lockRole={isSelf(u) || (u.role === 'admin' && adminCount === 1)}
                validateName={(n) => (nameTaken(n, u.username) ? 'Username already exists.' : null)}
                onCancel={() => setEditing(null)}
                onSubmit={(next) => updateUser(u.username, next)}
              />
            </li>
          ) : (
            <li key={u.username} className="flex items-center gap-3 px-4 py-3">
              <div
                className={`grid h-9 w-9 place-items-center rounded-full ${
                  u.role === 'admin' ? 'bg-indigo-500/20 text-indigo-300' : 'bg-white/5 text-slate-300'
                }`}
              >
                {u.role === 'admin' ? <Shield className="h-4 w-4" /> : <UserIcon className="h-4 w-4" />}
              </div>
              <div className="flex-1">
                <p className="text-sm font-medium">
                  {u.username}
                  {isSelf(u) && <span className="ml-2 text-xs text-slate-500">(you)</span>}
                </p>
                <p className="font-mono text-xs text-slate-500">{'•'.repeat(Math.min(u.password.length, 12))}</p>
              </div>
              <RoleBadge role={u.role} />
              <button
                onClick={() => setEditing(u.username)}
                className="rounded-md p-2 text-slate-400 hover:bg-white/5 hover:text-white"
                title="Edit"
              >
                <Pencil className="h-4 w-4" />
              </button>
              <button
                onClick={() => removeUser(u)}
                disabled={isSelf(u)}
                className="rounded-md p-2 text-slate-400 hover:bg-white/5 hover:text-red-400 disabled:cursor-not-allowed disabled:opacity-30"
                title={isSelf(u) ? "You can't remove your own account" : 'Remove'}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ),
        )}
      </ul>
    </section>
  )
}

function RoleBadge({ role }: { role: Role }) {
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${
        role === 'admin'
          ? 'border-indigo-500/40 bg-indigo-500/15 text-indigo-300'
          : 'border-white/10 bg-white/5 text-slate-300'
      }`}
    >
      {role === 'admin' ? 'Administrator' : 'Operator'}
    </span>
  )
}

function UserForm({
  initial,
  submitLabel,
  lockRole = false,
  validateName,
  onCancel,
  onSubmit,
}: {
  initial?: User
  submitLabel: string
  lockRole?: boolean
  validateName: (name: string) => string | null
  onCancel: () => void
  onSubmit: (u: User) => void
}) {
  const [username, setUsername] = useState(initial?.username ?? '')
  const [password, setPassword] = useState(initial?.password ?? '')
  const [role, setRole] = useState<Role>(initial?.role ?? 'operator')
  const [error, setError] = useState<string | null>(null)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const name = username.trim()
    if (!name) return setError('Username is required.')
    if (password.length < 4) return setError('Password must be at least 4 characters.')
    const nameErr = validateName(name)
    if (nameErr) return setError(nameErr)
    onSubmit({ username: name, password, role })
  }

  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-end">
      <label className="text-sm">
        <span className="mb-1 block text-slate-400">Username</span>
        <input autoFocus value={username} onChange={(e) => setUsername(e.target.value)} className={field} />
      </label>
      <label className="text-sm">
        <span className="mb-1 block text-slate-400">Password</span>
        <input type="text" value={password} onChange={(e) => setPassword(e.target.value)} className={`${field} font-mono`} />
      </label>
      <label className="text-sm">
        <span className="mb-1 block text-slate-400">Role</span>
        <select
          value={role}
          onChange={(e) => setRole(e.target.value as Role)}
          disabled={lockRole}
          className={`${field} disabled:opacity-50`}
          title={lockRole ? 'Role is locked for the only/current administrator' : undefined}
        >
          <option value="operator">Operator</option>
          <option value="admin">Administrator</option>
        </select>
      </label>
      <div className="flex gap-2">
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-400"
        >
          <Check className="h-4 w-4" /> {submitLabel}
        </button>
        <button type="button" onClick={onCancel} className="rounded-lg p-2 text-slate-400 hover:bg-white/5 hover:text-white">
          <X className="h-4 w-4" />
        </button>
      </div>
      {error && (
        <p className="flex items-center gap-2 text-sm text-red-300 sm:col-span-4">
          <AlertTriangle className="h-4 w-4" /> {error}
        </p>
      )}
    </form>
  )
}
