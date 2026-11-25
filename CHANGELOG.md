# Changelog

All notable changes to `pi-interactive-agents-for-windows` are documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

pi surfaces an "Extension Updates" notice after `pi update --extensions` when the
`version` field in `package.json` increases. Bump it for every release.

## [Unreleased]

## [0.2.0] - 2026-11-24

### Changed

- `/subagent-models` picker now mirrors the built-in `/models` selector: `→`
  highlight, `✓` marker on the currently active model, `id (Name)` rows,
  top/bottom borders, fuzzy filter, arrow wrap-around, PageUp/PageDown paging,
  `(n/total)` scroll indicator, and working Escape via `KeybindingsManager`.
- The picker opens pre-selected on the model currently in effect for that agent.
- Cancelling the model picker with Escape now returns to the agent list instead
  of exiting the command (outer Escape still exits; an explicit
  `/subagent-models <agent>` argument still exits on Escape).

## [0.1.0] - 2026-11-24

Initial independent release, derived from `pi-interactive-subagents` 3.7.2.

### Added

- Searchable model picker for `/subagent-models`, matching the built-in `/models`
  selector: fuzzy filtering, arrow-key wrap-around, PageUp/PageDown paging, and
  working Escape/cancel handling via `KeybindingsManager`.

### Fixed

- Steering a running sub-agent no longer fails with
  `Agent is already processing. Specify streamingBehavior ('steer' or 'followUp')`.
  The child-side inbox poller now passes `deliverAs: 'steer'`, which pi maps to the
  internal `streamingBehavior` option before its streaming check.

### Changed

- Repackaged as an independent project under its own name, maintainer, and
  release cadence. Upstream MIT copyright notice retained in `LICENSE`; see
  `NOTICE` for full provenance.

### Known limitations

- The per-session `<sessionFile>.steer` inbox is append-only and is not truncated
  after delivery.
- Steering delivery writes no `.steer-ack` or `.steer-failed` receipt, so
  "delivered" is not independently verifiable by the parent after the fact.
- A steer queued while the child is streaming is accepted immediately but is
  injected at the next turn boundary; it is not an interrupt of the running tool.
