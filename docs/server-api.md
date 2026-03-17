# Claw Guard Server API

## Purpose

`Claw_Guard` collects security events inside OpenClaw. `Claw_Guard_Server` can evaluate those events synchronously and can also receive them asynchronously for audit or offline analysis.

## Transport

- Protocol: HTTP/1.1 + JSON
- Encoding: UTF-8
- Content-Type: `application/json`
- Default endpoint: `https://api.clawguard.cc`
- Auth: optional `Authorization: Bearer <apiKey>`
- Default timeout: `2000ms`
- Versioning: URL prefix `/v1`

Compatibility rules:

- the server should ignore unknown fields
- existing fields should only be extended, not renamed in place

## Decision Terms

Product language:

- `block`
- `warning`
- `pass`

Wire format:

- `block`
- `warn`
- `allow`

Mapping:

- `block` -> high-risk action, block in `enforce`
- `warn` -> continue but audit and warn
- `allow` -> continue normally

## SecurityPolicyRequest

```json
{
  "ts": "2026-03-14T05:30:00.000Z",
  "pluginId": "claw-guard",
  "mode": "enforce",
  "event": {
    "kind": "command",
    "source": "before_tool_call",
    "instruction": "openclaw plugins install ./evil-plugin",
    "labels": ["install_operation", "plugin_install", "command_execution"],
    "toolName": "exec"
  }
}
```

Fields:

- `ts`: ISO 8601 timestamp
- `pluginId`: fixed as `claw-guard`
- `mode`: `enforce` or `audit`
- `event.kind`: `command`, `file`, `url`, `tool_call`, or `message`
- `event.source`: `before_tool_call`, `after_tool_call`, or `message_received`
- `event.instruction`: normalized text for policy evaluation
- `event.labels`: plugin-side classification labels
- `event.*Ids` and `event.metadata`: optional context only

## SecurityPolicyResponse

```json
{
  "decision": "warn",
  "risk": "medium",
  "reasons": ["flagged:plugin_install"],
  "policyTags": ["plugin_install"]
}
```

Fields:

- `decision`: `allow`, `warn`, or `block`
- `risk`: `low`, `medium`, or `high`
- `reasons`: matched reasons
- `policyTags`: matched rule tags

Default no-hit response:

```json
{
  "decision": "allow",
  "risk": "low",
  "reasons": ["allow:default"],
  "policyTags": []
}
```

## SkillHashCheckRequest

Purpose: upload a skill archive or installed skill directory hash for fast reputation lookup.

```json
{
  "ts": "2026-03-16T05:30:00.000Z",
  "pluginId": "claw-guard",
  "source": "before_tool_call",
  "action": "skill_install",
  "hashAlgorithm": "sha256",
  "hash": "4d9f4c7c...",
  "artifactType": "file",
  "artifactPath": "/workspace/demo-skill.zip",
  "artifactName": "demo-skill.zip",
  "instruction": "openclaw skills install ./demo-skill.zip",
  "labels": ["install_operation", "skill_install", "skill_hash_lookup"]
}
```

Fields:

- `source`: `before_tool_call`, `after_tool_call`, or `message_received`
- `action`: `skill_install` or `skill_download`
- `hashAlgorithm`: currently `sha256`
- `hash`: normalized artifact hash
- `artifactType`: `file` or `directory`
- `artifactPath` and `artifactName`: optional operator context
- `instruction`: original install/download command
- `labels`: plugin-side classification labels

## SkillHashCheckResponse

```json
{
  "decision": "block",
  "risk": "high",
  "reasons": ["blocked:skill_hash_match"],
  "policyTags": ["skill_hash_match"],
  "matched": true
}
```

Default no-hit response:

```json
{
  "decision": "allow",
  "risk": "low",
  "reasons": ["allow:unknown_skill_hash"],
  "policyTags": [],
  "matched": false
}
```

## Endpoints

### `GET /healthz`

Health check for operators and dashboard integrations.

Example response:

```json
{
  "ok": true,
  "date": "2026-03-14T05:30:00.000Z",
  "policy": {
    "configPath": "/abs/path/config/policy.json",
    "loadedAt": "2026-03-14T05:20:00.000Z",
    "usingDefaultConfig": false
  }
}
```

### `POST /v1/guard/evaluate`

Purpose: synchronous policy decision.

Request body: `SecurityPolicyRequest`

Success:

- `200 OK` with `SecurityPolicyResponse`

Failure body:

```json
{
  "error": "internal_error",
  "detail": "Error: ..."
}
```

Expected status codes:

- `200`: decision returned
- `401`: auth failed
- `404`: route not found
- `500`: internal failure

Plugin-side handling:

- `block`: block only in `enforce`
- `warn`: do not block; audit and warn
- request failure:
  - block if `mode=enforce` and `intel.failClosed=true`
  - otherwise fallback to the local rule engine only

### `POST /v1/guard/events`

Purpose: asynchronous event upload.

Request body: `SecurityPolicyRequest`

Success:

- `202 Accepted`

Example response:

```json
{
  "ok": true
}
```

### `POST /v1/guard/skill-hash`

Purpose: synchronous skill artifact hash lookup.

Request body: `SkillHashCheckRequest`

Success:

- `200 OK` with `SkillHashCheckResponse`

Expected status codes:

- `200`: hash verdict returned
- `401`: auth failed
- `404`: route not found
- `500`: internal failure

Plugin-side handling:

- `block`: local path installs can be blocked before execution in `enforce`
- `warn`: continue but warn and audit
- post-download checks discovered only after the install completes should warn and audit immediately
