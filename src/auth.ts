export type Role = 'admin' | 'operator'

export interface User {
  username: string
  password: string
  role: Role
}

export const SESSION_KEY = 'incident-command:session:v1'

/** Users live in the server's SQLite database; only the signed-in username is remembered locally. */
export function loadSession(): string | null {
  return localStorage.getItem(SESSION_KEY)
}

export function saveSession(username: string | null) {
  if (username) localStorage.setItem(SESSION_KEY, username)
  else localStorage.removeItem(SESSION_KEY)
}
