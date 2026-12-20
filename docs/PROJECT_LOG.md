# Project Log

## 2026-12-20 — Initial editor foundation
- Confirmed repository: `joshuaarmandorivasrios-glitch/Riw-3d-studio-`.
- Repository was empty at start of implementation.
- Added a mobile-first React/TypeScript/Vite editor foundation.
- Added Three.js viewport, primitive creation, selection, outliner, transform/color inspector, local persistence and GLB export.
- Documented the account/context distinction: Google sign-in is RIW identity; shared AI context is stored by RIW and accessed through MCP, not imported from private assistant chat histories.
- Next: install dependencies on device, run typecheck/build, fix any runtime issues, then add robust editing history and MCP.
- Added a responsive mobile scene drawer so the Scene and Tools tabs open usable panels on phones.
- Removed a remote HDR environment dependency to improve startup reliability on mobile networks.
- Added a GitHub Actions workflow for TypeScript and production-build validation. No run was returned yet, so the app is not being marked as build-tested.
