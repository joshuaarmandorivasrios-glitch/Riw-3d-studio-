# RIW AI Agent — ChatGPT Integration Foundation

## Goal

Allow the user to describe a 3D task in natural language and have ChatGPT inspect, plan, execute, validate, correct, and save work in the open RIW 3D Studio editor. The user should not need to type shell commands or MCP JSON for ordinary modeling tasks.

## Current verified foundation

- The MCP service exposes authenticated Streamable HTTP at `/mcp`.
- The editor connects to the local server through `ws://127.0.0.1:8787/bridge`.
- The MCP toolset includes scene inspection, primitive creation, object transforms/visibility/rename/duplicate/delete, mesh operations, materials, UV assignment, project save/export and undo/redo.
- The GitHub Actions integration test starts the real MCP server and production browser editor, creates a sphere through MCP, then verifies it through scene inspection.
- The user's Android session previously showed `AI LINKED` and a live scene inspection response.
- These facts prove the local bridge path, not a remote ChatGPT connection.

## Non-negotiable user experience

- The user gives modeling instructions in ordinary Spanish or English.
- No routine Termux commands, curl calls, JSON payloads, or manual tool invocation by the user.
- The agent must inspect before editing, plan multi-step operations, execute in bounded batches, inspect after each batch, and correct failures.
- Destructive operations require explicit confirmation. Every edit must support undo where possible.
- Show the plan, progress, tool results, errors and save/export status in a readable activity panel.
- Keep the app mobile-first and usable on Android.
- Never report success unless the editor returns a successful operation receipt and a follow-up inspection confirms the expected result.

## ChatGPT connection constraints (verified 2026-12-21)

- ChatGPT custom MCP connections are currently documented for Business and Enterprise/Edu workspaces on ChatGPT web; custom MCP connections are not supported in the ChatGPT mobile app.
- ChatGPT's authenticated MCP plugin flow expects OAuth 2.1 authorization/discovery. The current RIW MCP endpoint uses a static Bearer token and is not yet OAuth-compatible.
- The user's current Free Android ChatGPT experience cannot directly attach this custom MCP server. Do not promise that ChatGPT is connected, and do not build an unsafe public tunnel as a workaround.
- A remote endpoint must use HTTPS. Never expose `/bridge` or `/health`; only the protected MCP resource may be reachable through a properly restricted route.
- The OpenAI API is not the same thing as the ChatGPT subscription. Do not silently replace ChatGPT with an API-key-based model or introduce paid API usage.

## Architecture direction

1. **Keep MCP as the editor-control boundary.** The existing MCP tools remain the only route for the model to inspect or mutate the scene.
2. **Add OAuth 2.1 before any supported ChatGPT remote connection.** Use a mature identity provider where practical; do not hand-roll a token issuer without a security review. Support the MCP authorization metadata, PKCE, scopes, resource binding and token validation required by the selected provider.
3. **Add an agent policy layer.** Define safe read/write categories, argument validation, operation budgets, explicit destructive confirmation, cancellation and bounded retries.
4. **Add task execution receipts.** Each planned step records intent, tool name, arguments, result, verification inspection and undo checkpoint.
5. **Add an in-app agent activity UI only when a real model/runtime is available.** Do not ship a fake chat or claim that a deterministic mock is ChatGPT.
6. **Keep provider adapters separate.** ChatGPT remains the selected target. Any alternate provider must be an explicit user-approved option, never an automatic substitution.
7. **Automate local startup for the user.** If local device interaction is required, prefer a one-tap launcher/PWA workflow. Do not make the user copy shell commands as the normal operating model.

## Implementation sequence

- A0 — Confirm product constraints and ChatGPT availability (this document).
- A1 — Audit MCP protocol, transport and authorization assumptions.
- A2 — Design OAuth 2.1 resource-server integration compatible with ChatGPT's current MCP authorization contract.
- A3 — Implement authorization and security tests; keep loopback-only development mode working.
- A4 — Prepare a narrowly scoped HTTPS/Secure MCP Tunnel deployment path without exposing editor WebSocket or health endpoints.
- A5 — Only when the user's ChatGPT workspace and device support custom MCP, connect and verify read-only scene inspection.
- A6 — Enable safe write tools, confirmation boundaries, post-action inspection and undo.
- A7 — Add task planner/activity UI and prove complete natural-language modeling workflows.
- A8 — Add Android one-tap startup and physical-device regression tests.

## Safety gates

- Never expose the raw Bearer token in UI logs, URLs, GitHub, screenshots or chat.
- Never bind the MCP server to `0.0.0.0` for public access.
- Never proxy `/bridge` or `/health` publicly.
- Do not permit model-supplied arbitrary JavaScript, shell commands, filesystem paths or unrestricted network requests.
- Limit object count, mesh complexity, operation count and execution time per task.
- Require user confirmation for deletion, overwriting projects, or other irreversible actions.
- On disconnect or timeout, stop the task, report the last verified state and preserve undo/recovery options.

## Current status

The local MCP/editor control foundation is implemented and its automated round-trip test is green. The remote ChatGPT connection is blocked by account-surface availability and the current static-token authentication design. No remote connection, OAuth flow, secure tunnel, or in-app ChatGPT agent has been implemented yet.


## Verified comparison with the working Rustudio integration

The active Rustudio connector in this ChatGPT session reports a hosted HTTPS MCP endpoint on `web.rustudio.org` and exposes dedicated read/edit/play/live tool groups. Its editor session is live on Android. RIW currently exposes only a loopback MCP service (`127.0.0.1:8787`) and a browser WebSocket bridge (`ws://127.0.0.1:8787/bridge`). This is why Rustudio tools are callable here while RIW tools are not: Rustudio already has a hosted, registered connector path; RIW does not. Do not attempt to reuse Rustudio's endpoint or credentials for RIW.
