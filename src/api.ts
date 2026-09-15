import type { User } from './auth'
import type { Incident } from './incidents'

async function request<T>(path: string, { body, ...init }: Omit<RequestInit, 'body'> & { body?: unknown } = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!res.ok) {
    const msg = await res.json().then((b) => b?.error as string | undefined).catch(() => undefined)
    throw new Error(msg ?? `${res.status} ${res.statusText}`)
  }
  return res.status === 204 ? (undefined as T) : res.json()
}

export const api = {
  /** Resolves to null on bad credentials; rejects if the server is unreachable. */
  async login(username: string, password: string): Promise<User | null> {
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username, password }),
    })
    if (res.status === 401) return null
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`)
    return res.json()
  },
  listUsers: () => request<User[]>('/users'),
  saveUsers: (users: User[]) => request<User[]>('/users', { method: 'PUT', body: users }),
  listIncidents: () => request<Incident[]>('/incidents'),
  saveIncident: (inc: Incident) => request<Incident>(`/incidents/${encodeURIComponent(inc.id)}`, { method: 'PUT', body: inc }),
  deleteIncident: (id: string) => request<void>(`/incidents/${encodeURIComponent(id)}`, { method: 'DELETE' }),
}
