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

- `mode`: `enforce`
- `notifications.channelWarningsEnabled`: `true`
- `autoUpgrade.enabled`: `false`
- `pause.active`: `false`
- `pause.killChildren`: `true`
- `pause.killScope`: `managed`
- `pause.killGraceMs`: `3000`
- `intercept.installOperations`: `true`
- `intel.endpoint`: `http://127.0.0.1:8787`
- `intel.timeoutMs`: `2000`
- `intel.failClosed`: `false`
- local rule lists default to empty arrays

## Rule Model

Local rules are strict allow/deny lists:

- `rules.allow.commands`
- `rules.allow.paths`
- `rules.allow.urls`
- `rules.deny.commands`
- `rules.deny.paths`
- `rules.deny.urls`

These rules are used by the local guard engine before or alongside remote policy evaluation.

## Dashboard Features

The dashboard is a gateway-authenticated operator surface for:

- current plugin mode and enablement
- pause state and snapshot state
- recent hook signals
- audit summary and recent audit entries
- latest config scan result
- latest exposure scan result
- saving a limited settings subset

Dashboard-saveable settings:

- `enabled`
- `mode`
- `notifications.defaultLocale`
- `autoUpgrade.enabled`
- `autoUpgrade.dailyTime`
- `pause.active`
- `pause.killChildren`
- `pause.killScope`
- `pause.killGraceMs`
- `intercept.installOperations`
- `intel.uploadEnabled`
- `intel.failClosed`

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

## Commands

Core operator commands:

- `/help_sec`
- `/uninstall`
- `/uninstall confirm <token>`
- `/sec_claw_upgrade`
- `/sec_claw_upgrade confirm <token>`
- `/sec_auto_upgrade status`
- `/sec_auto_upgrade on <HH:mm>`
- `/sec_auto_upgrade off`
- `/sec_runtime_status`
- `/sec_model_probe <text>`
- `/sec_log_tail [maxChars]`
- `/sec_exposure_scan`
- `/sec_config_scan`
- `/sec_pause`
- `/sec_resume`
- `/sec_pause_status`
- `/sec_config_get`
- `/sec_config_write`
- `/sec_hook_events [count]`
- `/sec_audit_tail [count]`
- `/sec_block_stats [count]`

Auth expectations:

- pause and upgrade controls require auth
- most read-only inspection commands do not

## Emergency Pause

Pause is a hard stop mechanism:

- set `pause.active=true`
- disable channels and cron through config mutation
- write a snapshot before changes
- optionally terminate child processes
- dispatch `SIGUSR1` or `SIGTERM` depending on restart support

Resume restores exact pre-pause values from the snapshot. If the snapshot is missing or invalid, resume fails instead of guessing.
