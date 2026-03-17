# Modular Refactor Draft

## Why This Refactor Exists

`Claw_Guard` is growing in three directions at the same time:

- more commands
- more OpenClaw hook listeners
- more local risk scanning strategies and target objects

The current layout is still understandable, but extension work now spreads across too many places. The main pressure points are:

- `src/index.ts` is both composition root and business workflow host
- hook registration and hook behavior are coupled inside a single installation flow
- risk object detection and risk policy decisions are mixed together conceptually
- dashboard, config, i18n, and command changes rely too much on manual coordination

This document describes a target architecture that keeps the current plugin behavior but makes new feature work additive instead of cross-cutting.

## Design Goals

- keep OpenClaw integration explicit and version-compatible
- make new commands additive through registration, not central branching
- make new hook listeners additive by event and by feature
- separate risk object detection from risk policy evaluation
- reduce the amount of business logic living in `src/index.ts`
- make dashboard, config, i18n, and command surfaces easier to evolve together

## Target Shape

Recommended target layout:

```text
src/
  app/
    bootstrap.ts
    plugin-context.ts
    registries.ts
  core/
    audit/
    config/
    i18n/
    openclaw/
    types/
  features/
    commands/
      index.ts
      definitions/
    dashboard/
    exposure-scan/
    message-guard/
    pause-control/
    tool-guard/
    upgrade-control/
  hooks/
    before-tool-call/
    message-received/
    session-start/
  risk/
    detectors/
    pipeline/
    policies/
    types.ts
  runtime/
    intel/
    model/
    openclaw-files/
```

This is a target shape, not a requirement to rename every existing folder immediately.

Current progress:

- `src/index.ts` is already a thin plugin entry.
- `src/app/bootstrap.ts` is now a composition root again instead of hosting most operational workflows.
- bootstrap-owned workflow code has started moving into `src/app/services/`, which currently holds shared path/config, audit query, pause runtime, dashboard service, and hook signal buffering modules.

## Module Responsibilities

### `app/`

This layer is the only place that should know how the whole plugin is wired together.

- build the plugin runtime context
- load config
- create registries
- install features
- install hook handlers
- register commands, dashboard routes, and services

`app/bootstrap.ts` should become the new composition root. The current `src/index.ts` should only export the OpenClaw plugin definition and call bootstrap helpers.

### `core/`

This layer contains stable utilities and shared contracts.

- config resolution and config update helpers
- audit writer primitives
- i18n helpers
- OpenClaw adapter types
- shared result and error types

`core/` should not depend on feature modules.

### `features/`

This layer holds user-visible product capabilities. Each feature owns its own command, dashboard, i18n, config fragment, and risk contributions when relevant.

Examples:

- `features/pause-control/`: pause state, resume flow, snapshot handling, dashboard action exposure
- `features/tool-guard/`: tool-related risk handling and warning behavior
- `features/message-guard/`: `message_received` logic and install interception
- `features/commands/`: command registration and definitions
- `features/dashboard/`: dashboard routes, status shape, and action handlers

The key rule is: add behavior inside the feature first, then expose it through registration.

### `hooks/`

This layer becomes event-oriented instead of installer-oriented.

Recommended direction:

- `hooks/before-tool-call/`
- `hooks/message-received/`
- additional hook folders only when the plugin really needs them

Each hook folder should own:

- input normalization from OpenClaw events
- handler execution order
- hook-specific short-circuit rules

`installHooks()` can remain temporarily, but it should become a thin adapter that installs registered handlers instead of containing the main policy flow itself.

### `risk/`

This layer is the main refactor target for long-term extensibility.

Split the current guard logic into:

- `detectors/`: identify what the incoming event represents
- `policies/`: evaluate whether the detected object is allowed, warned, or blocked
- `pipeline/`: orchestrate detector and policy execution

Examples of detectors:

- command detector
- file detector
- URL detector
- install-intent detector
- generic tool-call detector

Examples of policy modules:

- deny-list path policy
- shell command escalation policy
- external URL policy
- message install interception policy
- remote intel merge policy

This makes it easier to add new scan objects later without turning `guard/engine.ts` into a large `if/else` tree.

## Registration Model

The plugin should move toward registration-based assembly.

### Command Registration

Target interface:

```ts
export type ClawGuardCommandDefinition = {
  name: string;
  description: string;
  register: (ctx: PluginContext) => void;
};
```

`features/commands/index.ts` should export a list of command definitions. Bootstrap should iterate over the list and register them.

Benefits:

- new commands are additive
- command metadata stays close to command logic
- command-specific i18n and dashboard integration can live beside the command

### Hook Handler Registration

Target interface:

```ts
export type HookHandlerDefinition<TEvent> = {
  event: "before_tool_call" | "message_received";
  order?: number;
  handle: (event: TEvent, ctx: PluginContext) => Promise<unknown> | unknown;
};
```

The event installer should gather all handlers for one hook, sort them by order, and execute them consistently.

Benefits:

- adding a new `message_received` behavior does not require editing a large central handler
- hook flow becomes traceable by ordered definitions

### Risk Detector Registration

Target interface:

```ts
export type RiskDetector = {
  name: string;
  supports: (input: HookSecurityInput) => boolean;
  detect: (input: HookSecurityInput) => DetectedRiskObject[];
};
```

Detectors should only identify risk objects. They should not decide block or allow.

### Risk Policy Registration

Target interface:

```ts
export type RiskPolicy = {
  name: string;
  appliesTo: (object: DetectedRiskObject) => boolean;
  evaluate: (object: DetectedRiskObject, ctx: PluginContext) => RiskVerdict | null;
};
```

Policies should only return local policy verdicts. Remote intel merging should be a later pipeline stage, not part of every policy.

## Feature Contract

To reduce manual coordination across dashboard, i18n, config, and commands, each feature should be allowed to contribute a small manifest.

Suggested shape:

```ts
export type ClawGuardFeature = {
  name: string;
  commands?: ClawGuardCommandDefinition[];
  hooks?: HookHandlerDefinition<unknown>[];
  riskDetectors?: RiskDetector[];
  riskPolicies?: RiskPolicy[];
  dashboard?: DashboardContribution;
  i18n?: I18nContribution;
  config?: ConfigContribution;
  init?: (ctx: PluginContext) => Promise<void> | void;
};
```

This does not need to be over-engineered. Even a partial feature manifest is already better than implicit coordination through multiple unrelated files.

## Plugin Context

The plugin needs one explicit runtime context object so features do not reach directly into global module state.

Suggested shape:

```ts
export type PluginContext = {
  api: OpenClawPluginApi;
  config: ClawGuardConfig;
  audit: FileAuditWriter;
  intelClient: SecurityPolicyClient | null;
  modelAdapter: GuardModelAdapter | null;
  statePaths: {
    logPath: string;
    snapshotPath: string;
    autoUpgradePath: string;
  };
  runtime: {
    isPaused: () => boolean;
    setPaused: (next: boolean) => void;
    recordSignal: (signal: HookSignal) => void;
  };
};
```

This keeps dependencies explicit and makes tests easier to build around feature boundaries.

## Recommended Migration Plan

### Phase 1: Thin Bootstrap

- move setup helpers out of `src/index.ts`
- keep behavior unchanged
- create `app/bootstrap.ts` and `app/plugin-context.ts`
- make `src/index.ts` mostly export wiring

Success criteria:

- `src/index.ts` becomes a thin entry file
- no change to plugin manifest or runtime behavior

### Phase 2: Command Registry

- create `features/commands/index.ts`
- move command metadata and registration into separate definitions
- central bootstrap iterates over exported definitions

Success criteria:

- adding a command no longer requires editing a long central registration block

### Phase 3: Hook Registry By Event

- split current `features/hooks/index.ts` behavior by OpenClaw event
- keep a compatibility installer that wires registered handlers
- introduce explicit ordering for handlers

Success criteria:

- adding a new `message_received` listener is additive
- hook side effects are easier to test in isolation

### Phase 4: Risk Pipeline

- introduce `risk/detectors/`, `risk/policies/`, and `risk/pipeline/`
- port existing command, path, URL, and tool-call logic into the new pipeline
- keep current verdict behavior stable while moving implementation

Success criteria:

- new scan object types can be added without rewriting the main engine
- detector logic and policy logic are testable separately

### Phase 5: Feature Contributions

- let dashboard, i18n, and config receive feature-level contributions
- reduce manual synchronization when new capabilities are added

Success criteria:

- feature additions have a smaller edit surface
- docs and implementation are easier to keep aligned

## What Should Not Change

The refactor should not change these constraints:

- `openclaw/` remains the API and behavior reference
- the plugin still ships a strict `openclaw.plugin.json`
- security defaults remain fail-closed for clearly risky actions
- OpenClaw hooks stay explicit and traceable
- runtime behavior must remain testable without the optional server

## Near-Term Recommendation

The next practical step is not a full rewrite. It is:

1. create `app/bootstrap.ts`
2. introduce a command registry
3. introduce event-specific hook registries
4. only then move risk evaluation into a detector/policy pipeline

This order reduces risk because it shrinks the main entry point first, then makes extension work additive, and only after that changes the decision engine internals.
