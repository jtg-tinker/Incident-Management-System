# React + TypeScript + Vite

## Running locally

Incidents and users are stored in a SQLite database served by a small Node API (`server/`). It uses Node's built-in
`node:sqlite` module and runs TypeScript directly, so there are no extra dependencies — **Node 24+ is required**.

- **Development (two terminals):**
  1. `npm run server` — API on http://localhost:3001 (restarts on change)
  2. `npm run dev` — Vite dev server with HMR; `/api` is proxied to the API.
- **Production:** `npm run build && npm start`, then open http://localhost:3001. The API serves the built `dist/`.

The database is created on first start at `data/incident-command.db` (override with `DB_PATH=...`; port with `PORT=...`).
It is seeded with the default users (`Admin` / `Admin123!`, `Bob` / `Bob123`, …). The example incidents can be loaded
on demand with `curl -X POST http://localhost:3001/api/incidents/seed`. Delete the `data/` folder to reset everything.

> Note: `dist/index.html` can no longer be opened over `file://` since the app now needs the API.

## Querying the database

Everything is stored relationally, so it can be queried directly with `sqlite3 data/incident-command.db`:

| Table       | One row per…                | Key columns                                                                  |
|-------------|-----------------------------|------------------------------------------------------------------------------|
| `incidents` | ticket                      | `id`, `title`, `severity`, `status`, `reported_at`, `acknowledged_at`, `resolved_at`, `assignee` |
| `notes`     | saved note                  | `incident_id`, `user`, `text`, `at`                                          |
| `activity`  | audit-trail event           | `incident_id`, `type`, `user`, `at`, `detail`                                |
| `emails`    | email sent from a ticket    | `incident_id`, `from_addr`, `to_addr`, `subject`, `body`, `sent_by`, `sent_at` |
| `users`     | login                       | `username`, `password`, `role`                                               |

All child tables reference `incidents(id)` with `ON DELETE CASCADE`. Timestamps are ISO-8601 strings (UTC). Examples:

```sql
-- Notes for a ticket, oldest first
SELECT user, at, text FROM notes WHERE incident_id = 'INC-104' ORDER BY at;

-- Mean time to acknowledge, by severity (minutes)
SELECT severity, round(avg((julianday(acknowledged_at) - julianday(reported_at)) * 1440), 1) AS ack_minutes
FROM incidents WHERE acknowledged_at IS NOT NULL GROUP BY severity;

-- Who resolved the most tickets this month
SELECT user, count(*) FROM activity
WHERE type = 'resolved' AND at >= date('now', 'start of month') GROUP BY user ORDER BY 2 DESC;
```

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `oxlint-tsgolint` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.
