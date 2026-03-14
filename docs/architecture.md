# Architecture

## Goal

Claw Guard is an OpenClaw security plugin that intercepts risky agent activity, records audits, and can optionally ask `Claw_Guard_Server` for a remote policy decision.

## Main Runtime Flow

1. OpenClaw loads the plugin entry from `dist/index.js`.
2. The plugin resolves config from `openclaw.plugin.json` and runtime config.
3. The plugin initializes:
   - local guard engine
   - audit writer
   - OpenClaw config/log access
   - model adapter
   - intel HTTP client
   - exposure scanner
   - config security scanner
   - auto-upgrade controller
4. The plugin registers hooks, commands, and dashboard routes.
5. Hook events are evaluated locally and may also be sent to the remote policy service.
6. Decisions are written to structured audit logs and exposed in the dashboard.

## Hook Model

Active hooks:

- `before_tool_call`: inspects command, file, URL, and generic tool-call events
- `message_received`: inspects inbound user text, especially install operations

Pause behavior:

- When paused, all tool calls are blocked.
- When paused, normal incoming messages are blocked.
- Only control commands such as `/sec_resume`, `/sec_pause_status`, `/sec_claw_upgrade`, and `/help_sec` are allowed through.

## Decision Model

Local plugin modes:

- `enforce`: block red decisions
- `audit`: never block, only record and warn

Remote transport decisions:

- `block`
- `warn`
- `allow`

Typical behavior:

- Local rules evaluate commands, paths, and URLs.
- Install operations can be intercepted from message text.
- Remote policy can upgrade or confirm the decision.
- If remote evaluation fails, fallback behavior depends on `intel.failClosed`.

## Main Components

- `src/index.ts`: composition root; registers routes, commands, hooks, scanners, and controllers
- `src/hooks/`: hook installation, tool metadata mapping, warning replies, decision logs
- `src/guard/`: local rule engine and per-kind evaluators
- `src/intel/`: remote HTTP client and shared policy types
- `src/dashboard/`: gateway dashboard page and JSON endpoints
- `src/i18n/`: localized guard notices and dashboard strings
- `src/pause/`: emergency pause, resume, snapshot, and child-process termination
- `src/commands/`: upgrade, uninstall, auto-upgrade, and help commands
- `src/config-security/`: OpenClaw config security scan
- `src/exposure/`: public exposure scan
- `src/audit/`: JSONL audit output
- `src/runtime/`: OpenClaw file and model adapters

## State And Persistence

- Audit log: JSONL file under the plugin state directory unless overridden
- Pause snapshot: `pause-snapshot.json`
- Auto-upgrade state: `auto-upgrade.json`
- Dashboard recent hook events: in-memory ring buffer

## Dashboard

Routes:

- `GET /clawguard`
- `GET /clawguard/assets/:asset`
- `GET /clawguard/api/status`
- `POST /clawguard/api/action/:action`

Implementation notes:

- `src/dashboard/http.ts` now serves a minimal HTML shell plus bootstrap JSON.
- The interactive dashboard UI is a Preact app under `src/dashboard-app/`.
- `npm run build` first bundles the dashboard into `dashboard-assets/`, then copies those assets into `dist/dashboard-assets/` so the compiled plugin remains loadable from built output.

Supported dashboard actions:

- `pause`
- `resume`
- `config-scan`
- `exposure-scan`
- `settings`
