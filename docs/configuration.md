# Configuration And Operations

## Config Shape

Plugin id: `claw-guard`

Top-level config fields:

- `enabled`
- `mode`
- `notifications`
- `autoUpgrade`
- `pause`
- `intercept`
- `log`
- `openclaw`
- `model`
- `intel`
- `rules`

Important defaults:

- `mode`: `standard`
- `notifications.channelWarningsEnabled`: `true`
- `autoUpgrade.enabled`: `false`
- `pause.active`: `false`
- `pause.killChildren`: `true`
- `pause.killScope`: `managed`
- `pause.killGraceMs`: `3000`
- `intercept.installOperations`: `true`
- `intel.endpoint`: `https://api.clawguard.cc`
- `intel.timeoutMs`: `2000`
- `intel.failClosed`: `false`
- local rule lists default to empty arrays

Runtime overrides:

- `CG_INTEL_ENDPOINT`: override the intel server endpoint without changing checked-in config
- `CG_INTEL_API_KEY`: override the intel server API key for local or private environments
- `CG_LOG_RECEIVED_MESSAGES`: set to `1`, `true`, or `yes` to emit `message_received` user-message snippets into Claw Guard hook observation logs for debugging; default is off

Mode semantics:

- `ignore`: observe and audit only; do not warn or block from policy decisions
- `standard`: apply policy decisions as-is; `warn` warns and `block` blocks
- `enforce`: upgrade all non-allow policy decisions into blocks

## Rule Model

Local rules combine explicit allow/deny lists with built-in heuristics:

- `rules.allow.commands`
- `rules.allow.paths`
- `rules.allow.urls`
- `rules.deny.commands`
- `rules.deny.paths`
- `rules.deny.urls`

Rule outcomes:

- explicit allowlist matches: `allow`
- explicit denylist matches: `block`
- built-in heuristics: `warn` or `block` depending on severity
- no match: `allow`

These local decisions are combined with remote policy evaluation before the selected plugin mode decides whether to allow, warn, or block.

## Dashboard Features

The dashboard is a gateway-authenticated operator surface for:

- current plugin mode and enablement
- pause state and snapshot state
- recent hook signals
- audit summary and recent audit entries
- latest aggregated security scan result
- saving a limited settings subset

Dashboard-saveable settings:

- `enabled`
- `mode`
- `notifications.defaultLocale`
  - controls the language used when Claw Guard sends block/warning notices back into the chat channel
  - can be changed from `/sec_language <locale>` or the dashboard settings page
  - runtime changes are persisted in the plugin state file instead of `openclaw.json`, so switching locale does not restart the gateway
- `autoUpgrade.enabled`
- `autoUpgrade.dailyTime`
- `pause.active`
- `pause.killChildren`
- `pause.killScope`
- `pause.killGraceMs`
- `intercept.installOperations`
- `intel.uploadEnabled`
- `intel.failClosed`

All dashboard-saveable plugin settings above are persisted in plugin state instead of `openclaw.json`.
The mutable settings file is `state/claw-guard/mutable-config.json`.

## i18n

Current supported locales:

- `en-US`
- `zh-CN`
- `ja-JP`
- `ko-KR`
- `fr-FR`
- `de-DE`
- `es-ES`
- `ru-RU`

Localization is used for:

- guard warning notices sent back to channels
- dashboard labels and copy

Auto language mode:

- `/sec_language auto` clears the fixed locale override
- warning notices fall back to runtime locale resolution when no fixed locale is saved
- manual `/sec_language <locale>` pins the locale until `/sec_language auto` is used again
- the saved override lives in `state/claw-guard/notification-locale.json` as mutable plugin state
- other mutable plugin settings such as mode, auto-upgrade, pause defaults, intercept, and intel live in `state/claw-guard/mutable-config.json`

## Commands

Core operator commands:

- `/sec_help`
- `/uninstall`
- `/uninstall confirm <token>`
- `/sec_openclaw_upgrade`
- `/sec_openclaw_upgrade confirm <token>`
- `/sec_scan`
- `/sec_language [auto|locale]`
- `/sec_block_stats [count]`

Upgrade command replies are localized using the same saved notice locale as `/sec_language`.
`/sec_scan` also uses the saved notice locale and returns a human-readable summary instead of raw JSON.
`/sec_block_stats` uses the saved notice locale and returns a human-readable summary instead of raw JSON.
`/uninstall` confirmation and launch replies use the saved notice locale as well.
All chat command replies returned by the plugin are normalized to start with a `Claw Guard` title line.

Auth expectations:

- upgrade controls require auth
- most read-only inspection commands do not

## Emergency Pause

Pause is a hard stop mechanism:

- set `pause.active=true`
- disable channels and cron through config mutation
- write a snapshot before changes
- optionally terminate child processes
- dispatch `SIGUSR1` or `SIGTERM` depending on restart support

Pause and resume remain available from the dashboard action API and dashboard UI.

Resume restores exact pre-pause values from the snapshot. If the snapshot is missing or invalid, resume fails instead of guessing.
