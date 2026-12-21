# RIW 3D Studio

RIW 3D Studio is a mobile-first 3D editor built with React, TypeScript, Three.js and React Three Fiber. It is an independent project inspired by established 3D-editor architecture; it is not a Blender replacement.

## Current editor capabilities

- Interactive 3D viewport with touch-friendly orbit and zoom.
- Perspective, front, side and top camera presets, plus focus-selected-object navigation.
- Installable PWA with RIW app icons, standalone display mode and cached offline app shell/assets.
- Primitive creation, scene hierarchy, selection, visibility, deletion, duplication and renaming.
- Hidden objects are excluded from the live viewport render tree so their disposable mesh and reference-texture resources can be released while remaining in the scene hierarchy.
- Performance diagnostics rank the five heaviest visible objects by estimated triangle count and show active modifier counts, helping locate geometry hotspots without changing source meshes.
- A mobile-accessible geometry optimization action evaluates enabled modifiers, merges compatible coplanar triangle pairs and removes redundant collinear face corners when all incident faces and interpolated UVs agree. It protects UV seams, material boundaries and curved/non-convex regions, commits through undoable scene history, and clears the baked modifier stack on the optimized object. The planning preview's 25%, 50% and 75% budgets remain estimates, not guaranteed reductions.
- Successful geometry optimization displays a before/after report for vertices, polygon faces and triangulated triangles, plus the measured local operation duration. These are mesh-topology counts and CPU-side elapsed time, not GPU frame-time or VRAM measurements; Undo/Redo clears the stale report.
- Move, rotate and scale gizmos, with bounded undo/redo history.
- Versioned RIW project JSON import/export with structural validation.
- Editable polygon topology for built-in primitives, including vertex, edge and face selection; edge-ring selection traverses opposite edges across connected quad faces.
- Face extrusion, inset and bevel operations, including batch operations on multiple non-adjacent faces.
- Touch/Shift-toggle multi-face, multi-vertex and multi-edge selection; selected vertices support axis movement and selected edges support batch subdivision.
- Batch edge subdivision preserves endpoint identity across topology changes; adjacent edges can be subdivided together.
- Quad edge-loop cuts that follow adjacent faces, interpolate UVs and preserve the source mesh.
- Basic vertex translation and shared-edge subdivision.
- PBR roughness/metalness controls and Matte, Metal, Plastic and Rubber presets.
- Basic per-face UV map preview and numeric U/V editing for each polygon corner.
- Flat named scene collections with grouped Outliner display and mobile object assignment.
- Non-destructive Array modifier with count, local axis, offset, enable/disable and evaluated GLB export.
- Non-destructive Mirror modifier for editable meshes with X/Y/Z reflection, optional seam merge and evaluated GLB export.
- Non-destructive Bevel modifier for selected independent faces, with editable width/depth and evaluated GLB export.
- Reorderable modifier stack with bounded evaluation, duplicate-ID validation and undoable mobile controls.
- Local image reference planes with transform controls and Front/Side/Rear/Top/Interior placement presets.
- GLB import as editable scene meshes (static geometry, transforms and basic PBR values) and GLB export.

## Development

Requirements: Node.js 22 or newer and npm.

```bash
npm install
npm run dev -- --host 0.0.0.0
```

Validation commands:

```bash
npm run typecheck
npm test
npm run build
npm run test:e2e
```

The GitHub Actions validation workflow runs typecheck, geometry tests, the production build, and Android-sized Playwright smoke tests on pushes and pull requests across all branches. A separate manual runner probe is available at `.github/workflows/runner-probe.yml`.

## Project status

The master roadmap, user decisions, implementation history and pending work are tracked in [`PROJECT_LOG.md`](PROJECT_LOG.md). Read it before starting each new work session.

The editor and geometry kernel are still under active development. The current editing milestone is not considered complete until CI passes and the interactive workflows, GLB export and mobile touch behavior are verified on an Android device.

Still planned: connected-region multi-face operations, nested collections, subdivision modifiers, reusable material/texture workflows, automatic UV unwrap/seam editing, advanced glTF resource/animation import, shared project context, account/cloud sync, procedural vehicle and architecture workflows, general-purpose topology-preserving mesh decimation, and large-scene optimization. The MCP server and editor bridge are implemented and pass a GitHub Actions browser integration test; physical Android/Termux validation and remote ChatGPT connector setup are still pending.


## Local MCP connection (experimental)

The MCP server and browser bridge can run on the same device. The server requires a private random bearer token and binds to loopback by default.

In Termux, from the project directory, start the MCP server in one session:

```bash
npm install
export RIW_MCP_TOKEN="$(node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))")"
npm run mcp
```

Keep that session running. In a second Termux session, start the editor's Vite server on loopback:

```bash
cd /ruta/a/Riw-3d-studio
npx vite --host 127.0.0.1
```

Open `http://127.0.0.1:5173` in the browser on the same device. The editor should show `AI LINKED` once its local WebSocket bridge connects to `127.0.0.1:8787`.

Security:
- Keep the MCP server bound to `127.0.0.1`; do not bind it to a public interface.
- Do not share the bearer token or paste it into public issues, logs or screenshots.
- Do not expose `/bridge` or `/health` through a tunnel. For future remote access, expose only authenticated `/mcp` over HTTPS.
- This setup is a local-device test, not a completed ChatGPT remote connector. The commands have not yet been verified on the user's physical Android device.

## AI account and context model

Google sign-in, when implemented, will identify the same RIW account across devices. It will not automatically merge private ChatGPT or Claude chat histories. RIW will store its own project context and expose authorized context through its MCP integration. AI provider/API credentials are separate from Google sign-in.

## Public repository notice

This repository is currently public for development and CI validation. Do not commit API keys, passwords, access tokens, private user data, or production credentials. Public visibility exposes the source code and commit history.


### Phase 2 · Part 8 — planar triangle merging
- Merge adjacent coplanar triangle pairs into convex polygon faces when material and per-corner UV values agree.
- Preserve vertex positions and leave curved regions, UV seams, material boundaries and non-convex pairs unchanged.
- Rebuild compact vertex indices and edges and validate the result. This is planar topology reduction, not general-purpose curved-surface decimation.


### Phase 2 · Part 10 — optimization report
- Report before/after vertex, polygon-face and triangulated-triangle counts, percentage reduction and local operation duration after a successful safe optimization.
- The report describes mesh topology and CPU-side operation time; it is not a GPU or VRAM benchmark.


### Phase 2 · Part 11 — topology safety guards
- Safe geometry optimization validates the evaluated source mesh before processing and validates the optimized result before committing it. Invalid topology blocks the operation with a specific reason; no scene change is committed.
- The existing mesh validator checks finite vertex coordinates, face corner indices, UV alignment, material indices, duplicate corners, and edge/face consistency.


### Phase 2 · Part 12 — integration and validation audit
- Expanded GitHub Actions validation to run on pushes and pull requests across all branches, including stacked feature branches.
- Added an integration audit documenting the dependency chain, validation scope, metric limitations, outstanding Android checks and completion criteria.
- A green workflow run and real-device Android checks are still required; this documentation does not claim those checks have passed.


## ChatGPT connection (MCP)

The initial read-only MCP bridge is documented in [`docs/MCP_CONNECTION.md`](docs/MCP_CONNECTION.md). It provides a local authenticated Streamable HTTP MCP server and a WebSocket link to the open editor. The first tools report connection status and inspect the active scene; remote ChatGPT connection still requires a trusted HTTPS tunnel and connector configuration. No write operations are exposed in this first milestone.
