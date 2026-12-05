# Changelog

All notable changes to this project are documented in this file. The format
follows Keep a Changelog and the project follows Semantic Versioning.

## [Unreleased]

## [0.2.0] - 2026-12-05

### Fixed

- Inline custom properties keep a `;` inside their value (data URI, quoted
  string).
- The theme comes back when a framework rewrites the portal root's `class` or
  `style`.
- Nested scopes are all mirrored, the nearest one winning.
- Only what changed is written, so an animated scope no longer rewrites every
  overlay on each frame.
- React `getContainer()` no longer leaves a stray `div` in `body` after a
  discarded render or an unmount.
- A global or sticky RegExp in `classes` matches on every call.

### Removed

- `resolve`, `matchingClasses`, `inlineVars`, `MARK`, `release` and
  `hasMirror` are no longer exported. They were undocumented internals.

### Changed

- The Node version requirement moved from `engines` to `devEngines`, so
  installing the package no longer checks it.

- Development tools updated (vite, vitest, happy-dom, tsdown). `glob` and
  `minimatch`, used by `@vue/test-utils`, are forced to a fixed version to
  close the security alerts. These packages are only used for the tests: the
  published files do not change.

## [0.1.2] - 2026-10-08

### Changed

- Built with TypeScript 7. The published files and types are unchanged.

## [0.1.1] - 2026-10-02

### Changed

- Published under the `@kaveraa` scope, like the other kaveraa packages:
  `npm i @kaveraa/followtheme`. The unscoped `followtheme` 0.1.0 is
  unpublished.

## [0.1.0] - 2026-10-02

### Added

- Core: `start`, `apply`, `scopeOf`, `configure`. A theme scope (attribute,
  theme class or inline custom properties) is mirrored onto every portal
  root opened from inside it, kept in sync, released on removal.
- React: `FollowTheme` provider and `useFollowTheme(ref)` hook.
- Vue: `followtheme` plugin and `useFollowTheme(target)` composable.
