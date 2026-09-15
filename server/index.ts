import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize, resolve } from 'node:path'
import type { User } from '../src/auth.ts'
import { normalizeIncident, type Incident } from '../src/incidents.ts'
import * as db from './db.ts'

const PORT = Number(process.env.PORT ?? 3001)
const DIST = resolve('dist')

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
}

class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

function send(res: ServerResponse, status: number, body?: unknown) {
  if (body === undefined) return res.writeHead(status).end()
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify(body))
}

async function readJson<T>(req: IncomingMessage): Promise<T> {
  let raw = ''
  for await (const chunk of req) raw += chunk
  try {
    return JSON.parse(raw) as T
  } catch {
    throw new HttpError(400, 'Invalid JSON body')
  }
}

const isNonEmptyString = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0

function validateUsers(body: unknown): User[] {
  if (!Array.isArray(body)) throw new HttpError(400, 'Expected an array of users')
  for (const u of body as Partial<User>[]) {
    if (!isNonEmptyString(u.username) || !isNonEmptyString(u.password) || (u.role !== 'admin' && u.role !== 'operator'))
      throw new HttpError(400, 'Invalid user')
  }
  if (!body.some((u: User) => u.role === 'admin')) throw new HttpError(400, 'At least one admin is required')
  return body.map((u: User) => ({ username: u.username.trim(), password: u.password, role: u.role }))
}

function validateIncident(body: unknown, id: string): Incident {
  const inc = body as Partial<Incident>
  if (!inc || inc.id !== id || !isNonEmptyString(inc.title) || !isNonEmptyString(inc.severity) || !isNonEmptyString(inc.reportedAt) || !isNonEmptyString(inc.status))
    throw new HttpError(400, 'Invalid incident')
  return normalizeIncident(inc as Parameters<typeof normalizeIncident>[0])
}

async function handleApi(req: IncomingMessage, res: ServerResponse, path: string) {
  const method = req.method ?? 'GET'
  const incidentMatch = path.match(/^\/api\/incidents\/([^/]+)$/)

  if (method === 'POST' && path === '/api/login') {
    const { username, password } = await readJson<{ username?: string; password?: string }>(req)
    const u = isNonEmptyString(username) ? db.findUser(username) : undefined
    if (!u || u.password !== password) throw new HttpError(401, 'Invalid username or password')
    return send(res, 200, u)
  }
  if (method === 'GET' && path === '/api/users') return send(res, 200, db.listUsers())
  if (method === 'PUT' && path === '/api/users') {
    const users = validateUsers(await readJson(req))
    db.replaceUsers(users)
    return send(res, 200, users)
  }
  if (method === 'GET' && path === '/api/incidents') return send(res, 200, db.listIncidents())
  if (method === 'POST' && path === '/api/incidents/seed') return send(res, 200, db.seedIncidents())
  if (incidentMatch) {
    const id = decodeURIComponent(incidentMatch[1])
    if (method === 'PUT') {
      const inc = validateIncident(await readJson(req), id)
      db.upsertIncident(inc)
      return send(res, 200, inc)
    }
    if (method === 'DELETE') return send(res, db.deleteIncident(id) ? 204 : 404)
  }
  throw new HttpError(404, 'Not found')
}

async function serveStatic(res: ServerResponse, path: string) {
  const rel = normalize(decodeURIComponent(path)).replace(/^(\.\.[/\\])+/, '')
  let file = join(DIST, rel === '/' ? 'index.html' : rel)
  if (!file.startsWith(DIST)) return send(res, 403)
  let data: Buffer
  try {
    data = await readFile(file)
  } catch {
    file = join(DIST, 'index.html') // SPA fallback
    try {
      data = await readFile(file)
    } catch {
      return res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found. Run `npm run build` first.')
    }
  }
  res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' }).end(data)
}

createServer(async (req, res) => {
  const path = new URL(req.url ?? '/', 'http://localhost').pathname
  try {
    if (path.startsWith('/api/')) await handleApi(req, res, path)
    else await serveStatic(res, path)
  } catch (err) {
    if (err instanceof HttpError) return send(res, err.status, { error: err.message })
    console.error(err)
    send(res, 500, { error: 'Internal server error' })
  }
}).listen(PORT, () => {
  console.log(`Incident Command API listening on http://localhost:${PORT} (db: ${db.DB_PATH})`)
})
