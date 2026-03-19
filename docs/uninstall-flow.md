# Uninstall Flow

## Goal

`/uninstall` is meant to remove a local OpenClaw installation as completely as possible from inside the Claw Guard plugin while keeping the upstream `openclaw uninstall` command as the source of truth for official cleanup behavior.

## Current Strategy

The plugin launches a detached Node.js runner so the active OpenClaw session can disconnect without killing the uninstall task.

The runner performs these steps in order:

1. Detect the current `openclaw` executable on `PATH`.
2. Run the upstream uninstall command:
   - prefer `node <current entry> uninstall --all --yes --non-interactive`
   - fall back to `openclaw uninstall --all --yes --non-interactive`
3. Stop lingering OpenClaw gateway processes that were started outside launchd, systemd, or Windows Scheduled Tasks.
4. Remove the CLI automatically only when the detected executable looks like a package-manager global install.
5. Log the detected executable path and require manual cleanup for source checkouts, custom shims, or other non-standard installs.

## Why Extra Process Cleanup Exists

Upstream `openclaw uninstall` removes registered services and local data, but it only knows about service-managed gateway instances. During local testing, OpenClaw is often started manually from a shell, IDE, `npx`, or a source checkout. Those processes can survive after the official uninstall has already removed `~/.openclaw`.

Claw Guard therefore performs a best-effort scan for command lines that include both `openclaw` and `gateway`, then terminates the matching processes after the official uninstall succeeds.

## Why CLI Removal Is Conditional

`npm rm -g openclaw` only works for package-manager global installs. It does not correctly remove:

- source checkouts
- custom wrapper scripts
- symlinks that point outside a global package directory
- launch methods such as `npx` or `bun run`

The runner now inspects the resolved `openclaw` executable path before attempting automatic removal. If the executable does not appear to come from a global `node_modules/openclaw` install, the runner logs the resolved path and skips destructive guesses.

## Testing Expectations

Regression coverage for this feature should confirm that the generated runner script:

- still delegates to the upstream uninstall command first
- includes lingering process teardown logic
- only attempts automatic CLI removal for package-manager style installs
- keeps Windows-specific process cleanup support
