# dsh-cursor-projects

A DeepSeek Harness plugin for the Web UI and for agents:

- browse local Cursor projects and their agent transcripts;
- submit a long task to the local Cursor CLI as a **durable run** that survives
  an HTTP disconnect or a DSH restart;
- poll the run, read its log, read `result.md`, or cancel it;
- register any workspace path (not only directories found under
  `~/.cursor/projects`) and mark it trusted for `--force`.

The page is a normal Harness main panel: a **Cursor 项目 / Cursor projects**
icon appears in the left sidebar panel list, after Plugins and Schedules.

## The run model

A POST to `/runs` writes the full prompt to the workspace and returns at once:

```
<workspace>/.cursor-tasks/<runId>/prompt.md      full prompt (no argv limit)
<workspace>/.cursor-tasks/<runId>/result.md      Cursor-written result (optional)

%LOCALAPPDATA%/dsh-cursor-projects/runs/<runId>/
  job.json          runner input
  meta.json         state, timestamps, exit code, chat id, paths
  events.jsonl      raw cursor-agent stream-json
  stderr.log        CLI stderr
  result.md         extracted reply + tool calls + Cursor result + stderr tail
```

The CLI only receives a short instruction:

> Read and execute the task in `.cursor-tasks/<runId>/prompt.md`. When finished,
> write the final answer and verification notes to
> `.cursor-tasks/<runId>/result.md`.

That removes the Windows command-line length limit and lets Cursor read the
original document with its own file tools.

A separate detached Node process (`runner.mjs`) owns the cursor-agent child, so
closing the page or disconnecting the HTTP client does not kill the task. It
writes `meta.json` and `result.md` when the run ends. `GET /runs/:id` sees the
result even after the HTTP caller is gone.

## HTTP API

`/plugins/dsh-cursor-projects/api`

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/projects` | scanned Cursor projects + registered workspaces |
| POST | `/projects` | register `{path}` |
| POST | `/projects/trust` | set `{projectId|path, trusted}` |
| GET | `/sessions?project=<id>` | session list |
| GET | `/session?project=<id>&id=<session>` | parsed transcript |
| POST | `/project-path` | save a scanned project's workspace path |
| GET | `/status` | plugin version, CLI/app discovery, run root |
| POST | `/probe` | run `cursor-agent status` and `--list-models` |
| POST | `/runs` | `{workspace|projectId, prompt|promptFile, mode?, model?, force?, timeoutSeconds?, title?}` → `{runId}` |
| GET | `/runs?projectId=&workspace=&limit=` | recent runs |
| GET | `/runs/:id` | state, exit code, chat id, log tail, result preview |
| GET | `/runs/:id/log?tail=N` | text tail of events + stderr |
| GET | `/runs/:id/result` | `result.md` |
| POST | `/runs/:id/cancel` | cancel flag, then process-tree kill fallback |
| POST | `/open` | open the project in Cursor |

`POST /send` is gone (410): the old SSE route was a long connection whose close
killed the child.

## Agent tools

`cursor_task_submit`, `cursor_task_status`, `cursor_task_cancel`,
`cursor_task_result`.

`cursor_task_submit` accepts `workspace` or `projectId`, `prompt` or
`promptFile`, `mode` (`agent|plan|ask`), `model`, `force`, `timeoutSeconds`, and
`title`. It returns the queued run immediately. Tools use the same run manager
as the HTTP routes; the UI and the agent cannot diverge.

## Trust and `--force`

`--trust` alone does not allow arbitrary shell execution in a headless run.
`force: true` adds `--force`, but only for a workspace in the trusted list.
Register and trust a workspace first:

```json
POST /projects            {"path": "F:\\Downloads\\sch"}
POST /projects/trust      {"path": "F:\\Downloads\\sch", "trusted": true}
```

`POST /runs` with `force: true` for an untrusted workspace returns
`403 workspace_not_trusted`.

## One run per workspace

`POST /runs` checks the workspace's `.cursor-tasks/active.json` and the run
metas. A second submission while a run is queued/running returns
`409 workspace_busy` with `activeRunId`. Cancel writes `cancel.requested`; the
runner kills the CLI tree and records `cancelled`; a stale runner is killed by
the host as a fallback.

## Prerequisites: Cursor CLI login and models

The plugin does not contain Cursor credentials. On this machine the CLI reports
`authenticated: true` because a token is stored, but:

- `cursor-agent --list-models` prints **“No models available for this account.”**;
- a real prompt exits 1 with `Authentication required`;
- `cursor-agent update` fails with `[unauthenticated]`;
- the local Cursor desktop `auth.json` access/refresh tokens both expired on
  **2026-06-21**.

So the remaining blocker is outside the plugin: re-login (`agent login`), use a
different account with CLI access, or set `CURSOR_API_KEY`. Until then every run
reaches the runner, records the prompt and stderr, and ends with a truthful
`error` result; the UI/probe shows `models: 0` and `CLI unavailable`.

## Verification performed

- Long prompt: 11,568 characters written byte-for-byte to
  `.cursor-tasks/<runId>/prompt.md`; run returned immediately.
- Durable run: detached runner wrote `meta.json`, `events.jsonl`,
  `stderr.log`, `result.md`; status went queued → running → error with exit 1
  and the `Authentication required` stderr in `result.md`.
- `promptFile`: `A方案-重跑与改写清单.md` (6,081 bytes) copied with an identical
  SHA-256 into the task directory.
- Tools: `cursor_task_submit`, `cursor_task_status`, `cursor_task_result`
  exercised; `cursor_task_cancel` shares the tested HTTP cancel path.
- Workspace registration, trust gate (`403 workspace_not_trusted`),
  per-workspace busy lock (`409 workspace_busy`), cancel endpoint, and log tail
  endpoint exercised.
- Runner cancel with a sleeping fake CLI: state `cancelled`, child killed.
- UI visual rendering is not verified because this session has no browser
  control; the sidebar/panel slot registrations are live.

## Installation state

Linked in the `desktop` profile:

```
dsh-cursor-projects -> F:\Downloads\dsh-work\dsh-cursor-projects
```

Run `dsh-cursor-projects` is compiled from `index.js` and `runner.mjs`; after
source edits, reinstall or restart DSH so a fresh module generation is loaded.
The client bundle (`client.js`) is served on the next page refresh.
