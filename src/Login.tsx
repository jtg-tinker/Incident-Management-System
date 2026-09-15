import { useState, type FormEvent } from 'react'
import { AlertTriangle, LogIn, Siren } from 'lucide-react'

export default function Login({ onLogin }: { onLogin: (username: string, password: string) => Promise<boolean> }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      if (!(await onLogin(username, password))) {
        setError('Invalid username or password.')
        setPassword('')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reach the server.')
    } finally {
      setBusy(false)
    }
  }

  const field =
    'w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2.5 text-sm text-slate-100 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/30'

  return (
    <div className="grid min-h-screen place-items-center bg-[radial-gradient(ellipse_at_top,_rgba(99,102,241,0.15),_transparent_55%)] p-4">
      <form
        onSubmit={submit}
        className="w-full max-w-sm rounded-2xl border border-white/10 bg-slate-950/80 p-8 shadow-2xl backdrop-blur"
      >
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-3 grid h-12 w-12 place-items-center rounded-xl bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-400/40">
            <Siren className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight">Incident Command</h1>
          <p className="mt-1 text-sm text-slate-400">Sign in to manage the incident queue</p>
        </div>

        <div className="space-y-4">
          <label className="block text-sm">
            <span className="mb-1 block text-slate-400">Username</span>
            <input
              autoFocus
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className={field}
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-slate-400">Password</span>
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={field}
            />
          </label>
        </div>

        {error && (
          <p className="mt-4 flex items-center gap-2 text-sm text-red-300">
            <AlertTriangle className="h-4 w-4" /> {error}
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-500 px-4 py-2.5 text-sm font-medium text-white shadow-lg shadow-indigo-500/25 hover:bg-indigo-400 disabled:opacity-60"
        >
          <LogIn className="h-4 w-4" /> Sign in
        </button>
      </form>
    </div>
  )
}
