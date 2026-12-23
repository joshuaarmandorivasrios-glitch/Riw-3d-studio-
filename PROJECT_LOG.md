## 2026-12-21 — MCP edge loop and edge ring selection

- Added authenticated MCP tools for selecting connected edge loops and opposite-edge rings from one or more seed edge indices.
- The editor reuses the existing topology-aware selection algorithms; it does not invent paths through boundaries, irregular poles, non-quad faces or ambiguous topology.
- The command switches the selected object into mesh Edit / Edge mode, clears incompatible component selections and highlights the resulting edges.
- Primitive objects are converted to editable mesh data before the selection is displayed; selection itself does not alter polygon topology or UVs.
- Added MCP tool-list, bridge forwarding and empty-seed schema tests. The editor still validates seed indices and rejects duplicates/out-of-range values.
- Scope note: selection is a UI/editor state change, not a geometry edit, so it does not create an undo-history entry.


## 2026-12-21 — Quad Edge Slide foundation

- Added a signed Edge Slide operation for one connected open edge chain or closed loop on manifold quad strips.
- Positive/negative offsets choose opposite adjacent quad sides; selected vertices move by interpolated correspondence while topology, face-corner UVs, material indices and seam metadata remain unchanged.
- Rejects branched/disconnected selections, boundary/non-manifold edges, non-quad faces and invalid amounts instead of guessing.
- Builds an undirected edge index once per operation, avoiding repeated full-edge scans while collecting face incidence and selected-edge counts.
- Exposed the operation as the authenticated MCP tool `riw3d_mesh_slide_edges`; the editor bridge validates the object, edge selection and signed amount, applies the mesh through scene history, and returns updated topology counts. Added forwarding and schema-boundary tests.
- Added a touch slider and one-step scene-history action. This first version is a commit control, not a live modal preview; support for multiple disconnected loops and boundary slides remains future work.
# RIW 3D Studio — Project Log

## 2026-12-21 — Vertex Slide controls

- Replaced the two fixed ±0.1 actions with a touch-friendly signed offset slider from −1.00 to +1.00 in 0.05 increments.
- The selected offset is committed as one scene-history operation; zero offset is disabled, and the existing topology/UV/material/seam validation remains in the geometry kernel.
- This is a numeric commit control, not a live geometry preview; interactive modal preview remains future work.

## 2026-12-21 — Topology-aware Vertex Slide

- Added an immutable `slideVertices(mesh, vertexIndices, amount)` geometry operation for selected valence-two vertices.
- The slide direction is derived from the normalized incoming/outgoing edge-chain tangent. Signed movement is bounded to a fraction of the shorter incident edge length.
- Ambiguous vertices (valence other than two, zero-length edges or opposing tangent directions), invalid selections and unsafe amounts are rejected instead of guessing a direction.
- The operation changes only selected vertex coordinates; face loops, edge topology, face-corner UVs, material assignments and UV seam metadata are retained.
- Added two touch-friendly Vertex-mode actions: **Vertex slide +0.1** and **Vertex slide −0.1**. Both commit through the existing scene history path, so undo/redo applies normally.
- Added regression tests for forward/reverse/zero slide, immutable source data, topology and UV/material/seam preservation, invalid selections, ambiguous valence and unsafe parameters.
- Scope note: this is a constrained edge-chain tangent slide foundation, not yet Blender's full interactive slide modal or edge-slide tool. Edge Slide and continuous numeric preview remain future work.
- Latest source commit sequence: geometry `41381d0`, tests `d65ebc0` / `273cd5e`, editor UI `2db7791`. A fresh complete GitHub Actions run is required before marking this feature validated. No physical Android-device test is claimed.

> This is the source of truth for project decisions, implementation progress, validation and pending work. Read this file and inspect the GitHub repository before starting each new work session.

## Product vision

Build **RIW 3D Studio**, a powerful mobile-first 3D creation suite for Android and desktop browsers, aiming for a broad Blender-like workflow over time. It must remain usable on Android/Termux, with performance budgets, touch-first controls and progressive delivery. “Similar to Blender” is the direction, not a claim of feature parity.

## Product principles and user decisions

- The project is RIW 3D Studio. Do not rename it or switch to another project.
- Android phone + Termux + Brave are the primary development environment; avoid workflows that require a desktop PC.
- The user accepts a large installation footprint (potentially several GB) if the application is properly optimized and remains smooth.
- Prefer complete, coherent implementation slices. Split large phases into smaller parts and keep moving without repeatedly asking the user to restate the plan.
- Inspect GitHub branches, pull requests, files and CI before continuing work. Keep changes on feature branches and PRs; never merge or change `main` without explicit permission.
- Never claim a feature, connection or test works until there is direct evidence.
- Keep mobile performance, memory use, touch ergonomics, data safety and undo/redo as first-class requirements.
- ChatGPT ↔ RIW 3D Studio integration should use the project's own authenticated MCP bridge, allowing scene inspection and eventually controlled editing from ChatGPT.

## Current architecture

- React + TypeScript + Vite.
- Three.js + React Three Fiber / Drei for the viewport.
- PWA support and mobile-first interface.
- Geometry kernel and editable mesh data in `src/geometry`.
- Scene/editor state and history in `src`.
- MCP server in `server/mcp-server.ts`, browser bridge in `src/ai/mcp-bridge.ts`.
- Node.js 24 is the target runtime for development and MCP server; Android/Termux is the primary local environment.

## Existing implementation (present in repository; still needs full CI/device verification)

- Interactive touch-friendly 3D viewport, orbit/zoom and camera presets.
- Primitive creation, selection, scene hierarchy, visibility, deletion, duplication and rename.
- Transform gizmos and bounded undo/redo history.
- Versioned project JSON import/export and GLB import/export.
- Editable polygon topology for built-in primitives; vertex, edge and face selection.
- Extrude, inset, bevel, edge subdivision and quad loop cuts.
- Batch topology operations and mesh validation/safety guards.
- PBR roughness/metalness controls and basic material presets.
- Basic per-face UV preview and numeric UV editing.
- Scene collections, Array/Mirror/Bevel modifiers, reference planes.
- Geometry optimization for compatible coplanar triangles and redundant collinear corners, with before/after reports.
- Performance diagnostics for viewport geometry and draw-call counters.
- Initial read-only MCP bridge implementation on branch `feat/mcp-connection-foundation` (PR #15): local WebSocket editor bridge, authenticated Streamable HTTP endpoint, connection status and scene inspection tools. This is **not yet a live remote ChatGPT connection**.

## Master roadmap

Status key: `[x]` implemented in code (not necessarily fully validated), `[~]` in progress, `[ ]` pending.

### Track A — Reliable foundation and ChatGPT connection

- [~] A1. Stabilize MCP server dependencies and make CI validate the MCP server itself.
- [ ] A2. Run the MCP server and editor together on Android/Termux; verify the local `AI LINKED` indicator.
- [ ] A3. Configure a secure HTTPS tunnel and connect the remote MCP endpoint to ChatGPT.
- [ ] A4. Verify the MCP handshake and read live scene data from ChatGPT.
- [ ] A5. Add safe write tools: create primitive/object, rename, transform, set visibility, delete with confirmation, duplicate.
- [ ] A6. Add mesh operations: extrude, inset, bevel, loop cut, vertex movement and modifier controls, each with schema validation and undo integration.
- [ ] A7. Add save/export tools and operation receipts; implement undo/redo tools.
- [ ] A8. Add automated MCP protocol tests, authorization tests, malformed-input tests and bridge-disconnect tests.

### Track B — Modeling and geometry (Blender-like workflow)

- [ ] B1. Complete object/edit mode architecture and robust selection tools.
- [~] B2. Connected-region face selection, grow/shrink face selection implemented with tests; edge loop/ring selection and selection filters remain pending.
- [~] B3. Initial merge/weld vertex operation implemented in the geometry kernel with UV-preserving face cleanup and tests; dissolve, fill, bridge, knife/cut and normals tools remain pending.
- [ ] B4. Subdivision Surface modifier with Catmull–Clark evaluation and editable levels.
- [ ] B5. Boolean modifier/operations (union, difference, intersection) with topology validation.
- [ ] B6. General-purpose mesh decimation, remeshing and topology-preserving simplification.
- [ ] B7. Sculpting foundation: brush framework, symmetry, masking and dynamic topology strategy.
- [ ] B8. Retopology and snapping/alignment workflows.
- [ ] B9. Mesh diagnostics: non-manifold edges, degenerate faces, normals, loose geometry and repair actions.

### Track C — Modifiers and procedural modeling

- [ ] C1. Complete modifier stack architecture, stable ordering, enable/disable, apply and undo.
- [ ] C2. Solidify, subdivision, weighted normals, smooth, decimate and additional common modifiers.
- [ ] C3. Curve-based modeling, bevel profiles, screw/revolve and procedural arrays.
- [ ] C4. Geometry Nodes-inspired procedural graph system with reusable nodes, parameters and instancing.
- [ ] C5. Non-destructive workflow consistency across viewport, save files and exports.

### Track D — Materials, textures and UV

- [ ] D1. Material datablocks, reusable materials, multiple material slots and per-face assignments.
- [ ] D2. Texture image loading, packed/external assets, image previews and color-space controls.
- [ ] D3. UV editor with islands, seams, pinning, packing, unwrap and projection modes.
- [ ] D4. PBR maps: base color, roughness, metallic, normal, AO, opacity and emissive.
- [ ] D5. Node-based material editor and procedural textures.

### Track E — Animation, rigging and simulation

- [ ] E1. Timeline, frame range, playback, keyframes and interpolation curves.
- [ ] E2. Object transforms animation and Dope Sheet / Graph Editor foundations.
- [ ] E3. Armatures, bones, skinning, weight painting and pose mode.
- [ ] E4. glTF animation import/export and animation clips.
- [ ] E5. Physics/simulation roadmap: rigid bodies, cloth and particles, staged by mobile feasibility.

### Track F — Scene, lighting and rendering

- [ ] F1. Nested collections/hierarchies, scene organization and reusable assets.
- [ ] F2. Camera system, multiple cameras, focal length and depth of field.
- [ ] F3. Lighting: point, spot, area and directional lights; shadows and environment lighting.
- [ ] F4. World/background settings, HDR environment support and exposure/color management.
- [ ] F5. Render/export pipeline with quality presets and mobile-safe limits.
- [ ] F6. Scene instancing, linked duplicates and large-scene streaming.

### Track G — Import/export and project interoperability

- [ ] G1. Robust GLB/glTF import: hierarchy, materials, textures, cameras, lights, skins and animations.
- [ ] G2. GLB/glTF export preserving supported scene data.
- [ ] G3. OBJ, STL and other practical interchange formats, with clear capability boundaries.
- [ ] G4. Native RIW project format with version migrations, asset references and recovery.
- [ ] G5. Autosave, crash recovery, backups and project validation.

### Track H — Mobile UX, performance and reliability

- [ ] H1. Touch-first selection, transform, snapping, context menus and viewport navigation.
- [ ] H2. Adaptive UI panels for narrow screens/tablets and desktop layouts.
- [ ] H3. GPU/CPU profiling, memory budgets, texture limits, LOD and instancing.
- [ ] H4. Background jobs/workers for expensive geometry and import/export tasks.
- [ ] H5. Large-scene stress tests, low-memory handling and graceful degradation.
- [ ] H6. Accessibility, localization and reliable keyboard/mouse support.
- [ ] H7. PWA offline behavior and install/update reliability.

### Track I — Testing, release and project operations

- [ ] I1. CI must run typecheck, unit/geometry tests, production build and Android-sized E2E tests.
- [ ] I2. Add dedicated MCP tests and ensure `server/mcp-server.ts` is included in typechecking.
- [ ] I3. Maintain reproducible dependency installation and lockfile strategy.
- [ ] I4. Test on the user's Android device before declaring mobile completion.
- [ ] I5. Maintain changelog, project log, architecture notes and release checklist.

## Current work session — 2026-12-20

### MCP connection foundation

- Created feature branch `feat/mcp-connection-foundation` from the Phase 2 integration-validation branch.
- Opened draft PR #15: https://github.com/joshuaarmandorivasrios-glitch/Riw-3d-studio-/pull/15
- Implemented an authenticated local Streamable HTTP MCP endpoint and a WebSocket bridge to the open editor.
- Added initial read-only tools: `riw3d_connection_status` and `riw3d_scene_inspect`.
- Added an editor indicator: `AI LINKED` / `AI OFFLINE`.
- Added setup/security notes in `docs/MCP_CONNECTION.md`.
- First CI run #50721043325 failed during dependency installation: `@modelcontextprotocol/node@^1.0.0` had no matching published version. No typecheck, geometry tests, build or E2E tests ran in that attempt.
- Corrected dependencies to the published MCP SDK v2 package line, updated CI to Node 24, and included `server/mcp-server.ts` in TypeScript validation. A new CI run must verify these corrections.
- No live Android test or remote ChatGPT handshake has been completed yet.
- No PR has been merged; `main` remains untouched.

### Immediate next actions

1. Verify the new CI run. Fix every dependency, TypeScript, runtime, build or E2E failure before extending the bridge.
2. Add MCP server unit/protocol tests, including auth rejection and disconnected editor behavior.
3. Confirm local startup instructions on Android/Termux with the user; never ask them to expose a public endpoint without authentication.
4. Establish a trusted HTTPS tunnel and configure ChatGPT's remote MCP connector, then verify a real scene inspection.
5. Only after the read-only connection is proven, implement controlled write operations with undo and validation.
6. Continue the roadmap in order, recording each finished part and its test evidence here.

## Session log template

For each implementation session, append:
- Date:
- Branch / PR:
- Goal:
- Files changed:
- Tests run and exact result:
- Known limitations:
- Next action:

## Completion standard

A roadmap item is complete only when its implementation exists, automated checks pass where applicable, relevant interaction is verified, and limitations are documented. A green build alone does not prove correct 3D behavior or Android performance. Full project completion requires all critical workflows to work reliably, not merely a large feature checklist.


### CI correction — WebSocket typings

- Dependency installation and Chromium setup now pass on Node 24.
- TypeScript validation exposed missing `@types/ws` declarations, causing implicit-any errors in the MCP WebSocket handlers.
- Added `@types/ws@^8.5.13` to devDependencies. The next CI run must confirm typecheck, geometry tests, production build and mobile viewport smoke tests.
- The failed run #50722353203 stopped at TypeScript validation; later test stages were skipped. No claim of passing build/E2E is made.


### MCP exposure hardening

- Reviewed the full MCP server and local browser bridge after CI surfaced the missing WebSocket types.
- Added an explicit tunnel security requirement: only route `/mcp` through HTTPS; block `/bridge` and `/health` at the tunnel/proxy layer. The browser bridge must remain loopback-only on the Android device.
- This is a documentation/security guard, not proof that a tunnel has been configured. Remote connection remains pending.

## Work session — 2026-12-21 · Vertex and edge selection grow/shrink

- Added one-ring Grow and boundary-ring Shrink operations for vertex and edge selections in `src/editor/selection.ts`.
- Vertex traversal uses valid mesh edges; edge traversal expands through shared endpoints. Shrink retains only elements whose full local adjacency is selected, while isolated vertices are preserved.
- Invalid seeds and malformed edge references are ignored safely. Added geometry tests for regular grids, isolated vertices, mixed selections and malformed topology.
- Added touch-friendly Grow/Shrink actions to Vertex and Edge edit modes. These actions only update selection; they do not mutate geometry or create unnecessary undo states.
- Validation: awaiting GitHub Actions on the updated branch head. No physical Android test is claimed.

## Work session — 2026-12-21 · CI and MCP verification

- Reviewed the latest GitHub Actions failure on run #50727538135. TypeScript validation, all 41 geometry unit tests and the production build passed; 21 of 22 Android-sized Playwright tests passed.
- Corrected the curved-sphere optimization E2E expectation. The safe optimizer can merge coplanar triangle pairs into polygon faces while preserving the triangulated triangle count; the previous test incorrectly expected no optimization. The updated test checks that polygon-face count decreases and triangle count stays unchanged.
- Added `server/mcp-server.test.ts` with integration coverage for Bearer-token rejection, malformed JSON handling, MCP initialization/tool discovery, and editor WebSocket connect/disconnect status.
- Added the MCP integration test to `tsconfig.node.json` so server-side tests are typechecked with the server.
- Current validation must confirm the revised sphere test and MCP integration suite before this milestone is considered stable.
- Branch remains `feat/mcp-connection-foundation`; draft PR #15 remains unmerged. `main` has not been modified.
- No live Android/Termux run, remote tunnel, or ChatGPT MCP connector handshake has been performed yet. Those steps still require the local server to be started on the user's device and a secure HTTPS route to be configured.


### CI milestone — read-only MCP foundation green

- GitHub Actions run #50730313727 completed with conclusion **success** on commit `7bc8cdc81a4f87f739a2494193ab250360198a72`.
- Verified successful steps: dependency installation, Chromium setup, TypeScript validation, geometry tests, production build and Android-sized browser smoke tests.
- Fixed the sphere optimization E2E parser by correcting the numeric-count regular expression.
- Added an MCP-to-editor bridge round-trip test: the MCP scene-inspection request is forwarded to the simulated editor bridge and the editor response is returned through MCP.
- This is automated CI evidence only. The Android-sized browser test is not a physical-device test; no Termux startup, real Android viewport, public tunnel or remote ChatGPT connector handshake has been verified.
- Draft PR #15 remains open and unmerged; `main` remains untouched.
- Next implementation slice: expand the bridge from read-only inspection to validated, undo-aware write commands, starting with safe scene operations and explicit deletion confirmation.


### MCP write-command slice — implementation submitted for CI

- Expanded the local bridge protocol to forward editor commands and return command receipts/errors.
- Added MCP tools for primitive creation, rename, bounded transforms, visibility, duplication and deletion.
- The editor validates object IDs, supported primitive kinds, name length, finite transform vectors and the explicit deletion confirmation flag.
- All scene edits call the editor's existing `applyScene` history path; duplicate copies mesh/modifier data and delete requires `confirm=true`.
- Added MCP tests for the expanded tool inventory, write-command forwarding and rejection of deletion without confirmation.
- Updated the connection guide to document the current tools and safety boundaries.
- These changes are committed on the feature branch but are **not yet validated by a new CI run**. The earlier green run #50730313727 validates the preceding read-only milestone, not this write-command slice.
- Next: inspect CI for this exact branch head, fix any failures, then extend tests to editor-side command handling and begin local Termux verification. No Android or remote ChatGPT connection is claimed.


### CI milestone — controlled scene editing passed

- GitHub Actions run #50731102928 completed successfully (all 8 validation steps passed) for the initial scene write-command slice.
- Expanded MCP tools for mesh modeling: face extrusion, inset, bevel, vertex movement, edge subdivision and loop cut.
- Editor-side mesh commands convert supported primitives to editable mesh data when needed, validate selections and numeric inputs, run existing geometry algorithms, validate resulting topology and apply changes through the editor history.
- Added MCP schema/forwarding tests for mesh extrusion and invalid bounds.
- Updated connection documentation with the mesh tool inventory.
- Latest mesh-operation changes are committed but still require their own CI run; do not treat run #50731102928 as validating this newer slice.


### CI milestone — mesh modeling passed

- GitHub Actions run #50732115138 completed with conclusion **success** for commit `98f58647918e3500e1a1f787c075faad5e9b4206`.
- All nine steps passed: dependency installation, Chromium setup, TypeScript validation, geometry tests, production build and Android-sized browser smoke tests.
- This validates the mesh-modeling implementation in CI only. It does not establish physical Android/Termux behavior or a remote ChatGPT connection.
- Draft PR #15 remains open and unmerged; `main` remains untouched.

### MCP material and UV control — implementation submitted for CI

- Added `riw3d_material_set` for an existing object's base color, roughness and metalness, with bounded schema and editor-side validation.
- Added `riw3d_mesh_set_face_uvs` for per-corner UV editing on a selected polygon, using the existing topology validator and scene-history path.
- Added MCP schema tests for invalid roughness and incomplete UV corner data.
- These additions are awaiting a dedicated CI run; no pass is claimed yet.
- Next: validate this slice, then expand material slots/texture assets only after inspecting the current material data model and persistence/export behavior.


### CI milestone — material and UV editing passed

- GitHub Actions run #50733573008 completed with conclusion **success** for the material + UV correction at the feature-branch head.
- All relevant steps passed: dependency installation, Chromium setup, TypeScript validation, geometry tests, production build and Android-sized browser smoke tests.
- The initial failure was a stale MCP tool-inventory expectation in the test suite; the expected inventory was updated to include `riw3d_material_set` and `riw3d_mesh_set_face_uvs`. The rerun passed.
- Material controls set base color, roughness and metalness; UV commands set per-corner coordinates on a polygon. Both use the editor's scene update/history path.
- CI verifies typechecking, tests, build and browser smoke behavior. It does not yet prove texture sampling from edited UVs in the live viewport, physical Android performance, Termux startup, remote tunneling or a ChatGPT MCP handshake.
- Draft PR #15 remains open and unmerged; `main` remains untouched.
- Next slice: inspect the existing project persistence/export and history APIs, then expose safe MCP save/export and undo/redo operations with tests. Verify UV-to-renderer behavior separately before claiming end-to-end UV texturing.


### MCP project workflow — save, export and history implementation submitted for CI

- Added `riw3d_project_save`: persists the current scene object array to the connected editor's local browser storage and returns a save receipt.
- Added `riw3d_project_export`: triggers a local browser download of the native `.riw3d.json` project or binary `.glb` model. The MCP caller receives a structured operation receipt; the file itself remains on the editor device.
- Added `riw3d_history_undo` and `riw3d_history_redo`, reusing the editor's existing bounded 60-state history and returning the updated history capability state.
- GLB export requests receive a 30-second bridge timeout; ordinary editor bridge requests retain the 8-second timeout.
- Added MCP tool inventory, bridge-forwarding and invalid-export-format tests; updated `docs/MCP_CONNECTION.md`.
- GitHub Actions run #50734587989 completed successfully on commit `49b3577141ae710122ab4e2284041739d6895567`: TypeScript validation, geometry tests, production build and Android-sized browser smoke tests all passed.
- The CI run validates compilation, current test suites and a browser smoke path; it does not yet provide dedicated browser E2E coverage of MCP-triggered save/download/undo/redo. Local Android/Termux and remote ChatGPT connection remain unverified.
- Next: add focused browser E2E coverage for MCP command dispatch and the save/export/history actions, then validate GLB UV preservation.


### MCP browser E2E coverage added — awaiting CI

- Added Playwright coverage that dispatches the same editor command event used by the local MCP WebSocket bridge.
- New E2E verifies `project.save` writes the current two-object scene to `localStorage` and returns a save receipt.
- New E2E verifies `project.export` triggers a real browser download with the returned native project filename.
- New E2E verifies `history.undo` and `history.redo` change the live editor object count and return matching direction receipts.
- These tests exercise the editor-side command handler and browser effects, but do not yet start the Node MCP server and WebSocket bridge together in a browser test.
- GitHub Actions run #50737739314 was queued for commit `2e22efce81bb33ff65b6e495930696129571850e`; no result is claimed yet.
- Next: fix any CI failure, then add an end-to-end test that boots the MCP server and connects the browser bridge, followed by local Termux validation.


### CI milestone — MCP editor E2E and UV-buffer regression passed

- GitHub Actions run #50737820924 completed with conclusion **success** for feature-branch head `4072587686b104a4c67126b837d577852b5ddb75`.
- All nine validation steps passed: dependency installation, Chromium setup, TypeScript validation, geometry tests, production build and Android-sized browser smoke/E2E tests.
- The new Playwright tests verified that MCP editor-command dispatch saves the current scene to browser local storage, triggers a native RIW project download with the returned filename, and performs live editor undo/redo with matching object counts and receipts.
- The new geometry regression test verified per-corner UV values survive mesh triangulation in the expected corner order.
- This is automated GitHub CI evidence. It does not prove the Node MCP server and browser bridge have been booted together in one end-to-end process, nor physical Android/Termux operation or a remote ChatGPT MCP handshake.
- Draft PR #15 remains open, draft and unmerged; `main` remains untouched.
- Next: inspect the MCP server protocol tests and Playwright/Vite setup, then build a combined integration test that starts the real MCP server and browser editor bridge and verifies a real MCP tool call changes the live scene. After CI passes, proceed to the user's Android/Termux startup test.


### Combined MCP server ↔ browser editor integration test added — awaiting CI

- Updated Playwright to start both the production preview server and the real local MCP HTTP/WebSocket server during browser E2E runs. The MCP server is bound to loopback with a dedicated test-only Bearer token; it is not exposed publicly.
- Added a real integration test that opens the browser editor, waits for its AI LINKED indicator, calls riw3d_object_create through authenticated HTTP /mcp, verifies the live editor's object count changes, then calls riw3d_scene_inspect through MCP and verifies the created sphere is present in the returned scene snapshot.
- Disabled full parallel execution for this Playwright suite because the editor bridge intentionally supports one active editor WebSocket connection at a time; running multiple editor pages concurrently could replace the active connection and make the integration test nondeterministic.
- GitHub Actions run #50738569676 passed all nine validation steps on head `6e6e3270ea9d178b0f6e9770e2ee9a304248b84b`. This includes the combined real MCP HTTP/WebSocket server + production browser editor round-trip test.
- Next: inspect CI results and fix any confirmed issue. If green, document the combined server-to-browser round trip, then move to local Android/Termux startup and verify the real device AI LINKED state. Remote HTTPS tunneling and ChatGPT connector setup remain later steps.


### Integration milestone — real MCP HTTP → editor round trip passed

- GitHub Actions run #50738569676 completed successfully for exact head `6e6e3270ea9d178b0f6e9770e2ee9a304248b84b`.
- All nine workflow steps passed, including TypeScript, geometry, production build, Chromium setup and Android-sized browser tests.
- The integration E2E starts the actual MCP service and production preview together, waits for the browser editor's AI LINKED state, invokes authenticated `riw3d_object_create` over `/mcp`, verifies the editor object count updates, then calls `riw3d_scene_inspect` and verifies the created sphere in the scene response.
- This proves the server-to-browser round trip in GitHub's automated browser environment. It does not prove operation on the user's physical Android/Termux device or remote ChatGPT access over HTTPS.
- PR #15 remains draft and unmerged; `main` is unchanged.
- Next phase: verify Termux-compatible startup instructions, token generation, local bind and browser/editor URL; then perform the live Android test with the user. Only after local validation, configure a secure HTTPS tunnel that exposes `/mcp` only, and establish the ChatGPT MCP connector.


### Termux local validation preparation

- Added README instructions for starting the MCP server and browser editor in two Termux sessions, generating a 256-bit random token with Node's crypto API, and opening the editor locally on loopback.
- The instructions explicitly keep the MCP service on 127.0.0.1, warn against sharing the bearer token, and prohibit exposing /bridge or /health through a future tunnel.
- The documented commands are preparation only; they have not been executed on the user's physical Android device. The exact local repository path is intentionally left as a placeholder for the user's checkout.
- Next: wait for CI on the documentation update, then guide the user through the two-session Termux launch and verify AI LINKED. Remote HTTPS access and ChatGPT connector handshake remain pending.


### CI milestone — Termux startup documentation passed

- GitHub Actions run #50797880327 completed with conclusion **success** for feature-branch head `9ebc2f257838c5bf09d9b31f587fc6ab67d20474`.
- All nine validation steps passed, including TypeScript validation, geometry tests, production build and Android-sized browser smoke tests.
- This validates the repository after adding the two-session Termux startup and security instructions. It is not a physical Android/Termux execution and does not establish a remote ChatGPT connection.
- Draft PR #15 remains open and unmerged; `main` remains untouched.
- Next: start the MCP server and Vite editor on the user's Android device, verify the local `AI LINKED` indicator, and then test authenticated local MCP status before configuring any public HTTPS tunnel.


## Work session — 2026-12-21 · RIW AI Agent foundation

- Created feature branch `feat/riw-ai-agent-foundation` from `feat/mcp-connection-foundation`; PR #15 remains open, draft and unmerged. `main` is untouched.
- Re-checked the repository, MCP server, browser bridge, server integration tests, Vite configuration and project roadmap before planning the next phase.
- Confirmed the current branch has a real MCP HTTP → browser editor round-trip test and the latest CI run #50799236406 passed all nine validation stages on head `752bdbc65e702d034f43f1308aad86905983697b`.
- Confirmed the current MCP service uses a static Bearer token. This is suitable for the existing local test path but is not yet the OAuth 2.1 authorization flow expected for an authenticated ChatGPT custom MCP connection.
- Checked current OpenAI documentation: custom MCP connections are supported on ChatGPT web for Business and Enterprise/Edu workspaces, not in the mobile app; authenticated MCP integrations use OAuth 2.1. The user's current Free Android surface therefore cannot directly attach this custom server.
- Added `docs/RIW_AI_AGENT_ARCHITECTURE.md` to define the intended natural-language agent workflow, OAuth/security prerequisites, execution receipts, safety gates and a no-routine-Termux-command user experience.
- No provider was substituted, no API billing was introduced, no public tunnel was created, and no remote ChatGPT connection is claimed.
- Next: audit the MCP authorization/transport implementation and design the OAuth 2.1 path without weakening the local-only security model. Keep the user out of shell/JSON workflows; all repository changes should be made through the GitHub workflow where possible.


## 2026-12-21 — Rustudio connector comparison

- Inspected the active Rustudio integration from this ChatGPT session: its `session_info` reports a live Android editor session and a hosted HTTPS MCP endpoint under `web.rustudio.org/__mcp/…`; the integration exposes dedicated read, edit, play, place and live tool groups.
- Confirmed the RIW project is different: its current editor bridge is loopback-only (`127.0.0.1:8787`) and the browser connects to `ws://127.0.0.1:8787/bridge`. It has no hosted relay or ChatGPT connector registered in this session.
- Therefore the Rustudio connection cannot simply be redirected to RIW. RIW needs a secure hosted relay / remote MCP deployment path, and ChatGPT custom MCP support is currently web-only for Business and Enterprise/Edu workspaces, not the user's Free Android app.
- No token, tunnel, public endpoint, or alternate model provider was introduced. PR #15 remains open and draft; `main` remains untouched.


## Work session — 2026-12-21 · Blender-like modeling foundation

- Continued only on `feat/riw-ai-agent-foundation`; PR #15 and `main` were not modified.
- Audited the current README, master roadmap, editor shell, geometry kernel, modifier evaluator and touch UI before selecting the next modeling slice.
- Implemented edge-connected face adjacency based on shared mesh edges (not shared vertices), one-ring Grow, boundary Shrink and full Linked-region selection.
- Integrated the three face-selection actions into the existing mobile mesh-edit panel.
- Added Vitest coverage for shared-edge adjacency, vertex-only non-adjacency, grow/shrink behavior, isolated faces, connected-region traversal and invalid indices.
- Pending validation: GitHub Actions must run on this exact feature-branch head. These operations are not marked complete until CI passes and the mobile interaction is verified.
- Next modeling slices: edge loop/ring selection; weld/merge/dissolve/fill/bridge; mesh diagnostics; subdivision and boolean workflows; then expanded materials/UV, lights/cameras, animation, import/export, autosave/recovery and mobile performance.
- ChatGPT connection remains deliberately deferred until the editor itself is substantially complete and a supported connection surface is available.


## Work session — 2026-12-21 · Vertex merge / weld foundation

- Continued on `feat/riw-ai-agent-foundation` only. The branch head before this slice was `77cdf50efe1a1ce3e297655bc7d36e345c0c9ded`; `main` and draft PR #15 were not changed.
- Added a non-mutating `mergeVertices` geometry operation that merges two or more selected vertices at their centroid.
- The operation collapses duplicate face corners, removes degenerate/duplicate faces, compacts unused vertices, rebuilds edges and validates the resulting mesh.
- Preserved face-corner UVs for all surviving corners and added tests for centroid placement, UV preservation, source immutability, invalid selections and all-faces-removed protection.
- Integrated a **Merge selected vertices** action into the mobile vertex-edit panel. It uses the existing scene-history path and clears stale component selections after the topology changes.
- Moved the face-selection test imports to the module header for consistent test organization.
- Validation is pending for the final feature-branch head; no CI pass or physical Android test is claimed.
- Next: connect the weld operation to the edit-mode controls with undo/history, then add dissolve/fill/bridge operations and topology diagnostics.
- ChatGPT MCP connection remains deferred while the editor's modeling capabilities are expanded.

 
## Work session — 2026-12-21 · Catmull–Clark Subdivision Surface
- Continued on `feat/riw-ai-agent-foundation`; `main` and PR #15 remain untouched.
- Added Catmull–Clark subdivision evaluation with shared edge/face points, smooth interior vertex rules and boundary crease preservation.
- UVs remain face-corner data and interpolate per face to preserve seams.
- Added non-destructive Subdivision modifier with levels 1–3, a 100,000-face safety ceiling and editor controls.
- Added tests for cube topology counts, multi-level evaluation, UV data, non-destructive source preservation and unsafe levels.
- GitHub Actions runs triggered by the per-file commits were cancelled by subsequent pushes. A final validation run is being triggered after the implementation batch; no passing CI or Android test is claimed until that run completes.
- Next: edge loop/ring selection, Dissolve, Fill and Bridge, followed by Boolean and sculpt foundations.

## Work session — 2026-12-21 · Guided Blender-style interface

- Added a collapsible **Start modeling** guide to the desktop properties panel and Android tools panel.
- The guide provides four actionable steps: create a primitive, enter mesh edit mode, switch to face selection and extrude a selected face. Actions are wired to the existing editor operations; unavailable steps remain disabled until their prerequisites exist.
- Added concise viewport navigation tips and clearer workflow hierarchy, with larger touch targets and a two-column modifier launcher layout.
- Preserved the existing dark workspace, viewport and mobile bottom navigation; this is an incremental UX pass rather than a full visual redesign.
- Validation note: the prior Subdivision CI run #50812389081 was cancelled during dependency installation after later commits superseded it. A fresh CI run is required for the combined Subdivision + UX branch head. No passing test or Android-device result is claimed.
- Next: continue the Blender-like modeling track with topology selection/operations, then improve the workspace with dedicated tool categories, clearer property sections and keyboard/touch shortcuts.

## Work session — 2026-12-21 · Edge-loop selection and UX test repair

- Added `getEdgeLoopSelection` in `src/editor/selection.ts`: traverses opposite edges through connected quad faces, keeps multiple valid seed edges, and stops at boundaries, non-quad faces or ambiguous non-manifold edges.
- Added topology tests for a two-quad strip, invalid/duplicate seed indices and a non-quad continuation boundary.
- Exposed **Select edge loop** in Edge edit mode. This is a selection operation; it does not modify geometry. Existing **Loop cut** remains a separate topology operation.
- Repaired the guided workflow's accessible button names after the Android browser suite detected duplicate exact names (`Create` and `Face`). The guide actions now use distinct labels so existing mobile tests can target the original editor controls reliably.
- CI run #50813168173: TypeScript validation, geometry tests and production build passed; 22 browser checks passed, while 3 Android-sized browser checks failed due to duplicate accessible button names introduced by the guide. The labels have been disambiguated in the latest source; a new CI run is required to verify the repair.
- Next: implement a separate, well-defined edge-ring traversal and then topology operations such as dissolve, fill and bridge. Edge ring is intentionally not conflated with edge loop.


## Work session — 2026-12-21 · Android guide locator regression

- Investigated GitHub Actions run #50814169280. TypeScript, geometry tests and production build passed; 22 of 25 Android-sized browser tests passed.
- The three browser failures shared one cause: Playwright's accessible-name matching treated the guide labels **Open create panel** and **Face mode** as matches for the existing **Create** and **Face** controls.
- Renamed the guide actions to **Open object panel** and **Polygon mode**, avoiding those overlapping words while preserving the same editor actions.
- A fresh CI run is required to confirm the Android-sized browser suite; no pass is claimed yet.
- Continue with Edge Ring only after the UX regression is verified. 

- Final validation is triggered from the consolidated branch head after the sequential App and log commits; the intermediate workflow was cancelled by the follow-up documentation push.


## Work session — 2026-12-21 · Final Android guide locator repair

- Inspected the complete logs for CI run #50816223929. TypeScript, all 71 unit tests and the production build passed; 24 of 25 Android-sized browser tests passed.
- The remaining failure was another duplicate accessible name: the guide's disabled **Extrude** action matched the real mesh-edit **Extrude** tool in Playwright strict mode.
- Renamed only the guide action to **Try extrusion**; it still invokes the same real extrusion handler when prerequisites are met. The actual editor tool remains named **Extrude** for discoverability and test compatibility.
- Trigger a final CI run after this log commit; no passing status is claimed until it completes.


## Work session — 2026-12-21 · Edge-ring terminology and selection correction

- Rechecked the existing selection traversal against the Blender manual before adding another selection feature. The current opposite-edge traversal across quad faces matches Edge Ring semantics: it selects non-connected opposite edges continuing through a face row. It was previously exposed under the incorrect **Select edge loop** name.
- Renamed the geometry-selection helper to `getEdgeRingSelection`, updated its tests and changed the mobile/desktop Edge edit action and notification to **Select edge ring**. The traversal still stops at boundaries, non-quad faces and non-manifold edges; it does not modify mesh geometry.
- This corrects the feature's terminology rather than claiming a separate Edge Loop implementation. True connected edge-loop traversal remains a distinct future task.
- Reference: Blender Manual, Select Loops — Edge Rings: https://docs.blender.org/manual/en/5.2/modeling/meshes/selecting/loops.html
- Next: implement true connected edge-loop traversal separately, then continue with topology operations (Dissolve, Fill and Bridge).


## Work session — 2026-12-21 · Separate connected Edge Loop selection

- Added a distinct connected Edge Loop traversal, separate from Edge Ring. The loop continues through regular four-valence quad vertices by following the opposite edge in the vertex face fan.
- Ambiguous topology intentionally stops traversal: boundaries, poles/non-four-valence vertices, non-quad incident faces and incomplete/non-manifold face fans.
- Kept Edge Ring as its own opposite-edge-through-quad-faces selection operation.
- Added regular quad-grid tests proving connected loop behavior and boundary stopping; retained edge-ring tests.
- Added separate **Select edge loop** and **Select edge ring** controls in edge edit mode.
- Validation pending on this consolidated commit; no CI pass or physical Android test is claimed.
- Next: implement safe Dissolve operations, followed by Fill and Bridge topology tools.


## Work session — 2026-12-21 · Selected boundary-loop Fill

- Added a topology-safe **Fill boundary loop** operation for Edge edit mode.
- The operation accepts only one explicitly selected, closed loop of boundary edges; it rejects interior edges, open/multiple/intersecting loops, duplicate selections and mixed materials.
- The new polygon follows the boundary's opposite winding, receives planar projected UVs, preserves the original mesh data and is revalidated before use.
- Added geometry tests using an annular quad mesh to verify a hole fill, UV generation, source immutability and invalid-selection rejection.
- Integrated the operation into the edge-selection panel. The button is disabled until at least three edges are selected; failures are shown without applying geometry.
- Validation is pending for the consolidated feature branch head. No CI or physical Android result is claimed yet.
- Next: implement a separate Bridge operation for two compatible boundary loops, then investigate Dissolve with strict UV/material/topology preservation.


## Work session — 2026-12-21 · Bridge compatible boundary loops

- Added **Bridge boundary loops** as a separate edge-mode modeling operation.
- It accepts exactly two disconnected, simple boundary cycles, requires equal vertex counts and one shared material, and rejects interior edges, open loops, duplicate edges and incompatible topology.
- The second loop is reversed for consistent boundary winding; a cyclic offset is selected by minimum paired-vertex distance to reduce twisting.
- Creates one quad per boundary segment with fresh UV coordinates, keeps all source vertices and faces unchanged, rebuilds edges and validates the result before applying.
- Added tests for two-loop bridging, quad/UV output, source immutability and invalid selections.
- Added the operation to the edge-edit panel. Automated validation is pending on the consolidated branch head; no Android-device result is claimed.
- Next: implement conservative Dissolve for selected coplanar internal edges, preserving material and UV continuity.


## CI correction — Bridge boundary-edge test

- GitHub Actions run #50826164175 stopped at TypeScript validation: one Bridge rejection test passed `Edge[]` where `bridgeBoundaryLoops` requires selected edge indices (`number[]`).
- Corrected the test to pass the full list of edge indices; production geometry code was not changed.
- The correction is committed on `feat/riw-ai-agent-foundation`. A fresh CI run must validate this exact head before Bridge is considered green.


## Work session — 2026-12-21 · Selected coplanar Edge Dissolve

- Added `dissolveCoplanarEdges(mesh, edgeIndices, tolerance)` to the geometry kernel.
- The operation resolves selected edges by stable endpoint identity, requires exactly two incident faces, matching material, coplanarity, matching orientation, continuous per-corner UVs at the shared edge, and a single strictly convex polygon boundary.
- Each successful dissolve rebuilds the edge list and validates the resulting mesh. The input mesh remains immutable; a failure rejects the operation rather than returning a partially edited mesh.
- Added geometry tests for a successful diagonal dissolve, UV seam rejection, non-coplanar rejection, boundary-edge rejection, and invalid selections.
- Added the **Dissolve edges** action to edge edit mode; it uses the existing scene history path and clears the stale edge selection after success.
- GitHub Actions for the preceding Bridge correction were superseded by these commits. Validate the final branch head after this complete slice; do not call Bridge or Dissolve green until the latest run succeeds.

- Follow-up validation repair: the Bridge open-loop regression test now supplies six selected edges (enough to pass the operation's minimum-input guard) while deliberately leaving one cycle incomplete, so it reaches and verifies the intended simple-cycle rejection.


## Work session — 2026-12-21 · Boundary and non-manifold edge selection

- Added topology filters for boundary edges (used by exactly one face) and non-manifold edges (used by more than two faces).
- Added **Select boundary** and **Select non-manifold** actions to Edge edit mode. These are selection-only operations; they do not modify geometry and can be followed by existing modeling operations where valid.
- Added tests for open quad-strip boundaries, a deliberately three-face non-manifold edge, and empty-result cases.
- GitHub Actions run #50827376742 passed on the preceding branch head, including the Bridge and Dissolve validation. This new selection slice requires its own CI validation.


## Work session — 2026-12-21 · Sharp edge selection by angle

- Added `getSharpEdgeSelection(mesh, angleDegrees)` to select manifold edges based on the angle between adjacent polygon normals.
- The UI uses a 30-degree threshold; boundary and non-manifold edges remain covered by their dedicated filters. Degenerate face normals are skipped, and invalid thresholds outside 0–180 degrees are rejected.
- Added tests for folded faces, coplanar faces, threshold changes, invalid thresholds, and non-manifold exclusion.
- Added **Select sharp · 30°** to Edge edit mode. This is a selection-only operation and does not alter geometry.
- GitHub Actions must validate this complete slice before it is considered finished.


## Work session — 2026-12-21 · Vertex topology selection filters

- Added vertex-selection filters for loose vertices (not referenced by any face, including wire-only vertices), boundary vertices (endpoints of open boundary edges) and vertices touching non-manifold edges.
- Exposed all three as actions in Vertex edit mode; each action replaces the current vertex selection and reports the selected count without modifying geometry.
- Added tests for loose/wire-only vertices, open quad-strip boundaries, non-manifold shared-edge endpoints, duplicate suppression and empty results.
- The preceding sharp-edge selection slice passed GitHub Actions run #50829213391, including TypeScript validation, geometry tests, production build and Android-sized browser smoke tests.
- This vertex-filter slice requires validation on its final branch head. It does not claim physical Android testing.


## Work session — 2026-12-21 · Vertex valence selection

- Added getVertexValenceSelection to select mesh vertices by unique incident-edge count, with validated inclusive ranges and duplicate-edge protection.
- Exposed quick filters for valence 3, valence 4 and valence 5+ in Vertex edit mode. These actions only change selection and do not mutate mesh geometry.
- Added tests for exact valence, inclusive ranges, duplicate edge entries and invalid ranges.
- The previous vertex topology filters passed GitHub Actions run #50829907112 on commit 02a82afa5d9d0d21886dfbb920acd12f8119487b, including typecheck, geometry tests, production build and Android-sized browser smoke tests.
- This valence-selection slice requires validation on its final branch head; no physical-device test is claimed.


## Work session — 2026-12-21 · Similar face-area selection

- Added a geometry-aware face selection filter that compares actual 3D polygon surface areas against one or more selected seed faces.
- The relative tolerance is validated, defaults to 1% in the helper, and the editor action uses a 5% tolerance for practical matching.
- Invalid seed indices and degenerate faces are ignored; the operation changes selection only and never modifies mesh geometry.
- Added tests for matching triangles/quads, multiple seeds, relative tolerance, degenerate faces, invalid seeds and invalid tolerance values.
- GitHub Actions validation is required for this complete slice; no physical Android-device test is claimed.


## Work session — 2026-12-21 · Similar face normals and material selection

- Added face selection by surface-normal direction with a validated 0–180° angular threshold. Opposite winding is intentionally not treated as the same normal direction.
- Added face selection by material index, supporting one or multiple seed faces.
- Added editor actions for a 10° similar-normal selection and same-material selection. Both actions only change selection and never mutate geometry.
- Added tests for aligned/perpendicular normals, reversed winding, invalid seeds, threshold validation and material groups.
- Requires GitHub Actions validation on the final branch head; no physical-device test is claimed.

- Test refinement: explicitly verifies that a perpendicular face is excluded at 89° and included at the 90° boundary, matching the inclusive angular threshold.


## Work session — 2026-12-21 · Flip selected face normals

- Added `flipSelectedFaces` to reverse the winding of one or more selected polygon faces.
- Reverses each face's UV corner array in lockstep with its vertex loop, keeping texture coordinates attached to the same geometric corners.
- Validates source and result topology, rejects empty/duplicate/out-of-range selections, and leaves the input mesh unchanged.
- Added **Flip face normals** to Face edit mode; it uses the normal scene-apply/history path and retains the current face selection.
- Added geometry tests for selected/unselected faces, UV correspondence, immutability, validation and invalid selections.
- CI validation is pending; this operation flips selected faces only and does not attempt automatic whole-mesh outward-normal repair.


- Android E2E locator repair: renamed the action to **Flip selected normals** so its accessible name does not collide with the separate **Face** mode button under Playwright's substring matching. Geometry tests, TypeScript and production build passed on the previous head; the mobile E2E suite is rerunning against this label correction.


## Work session — 2026-12-21 · Recalculate closed-mesh normals outward

- Added `recalculateClosedMeshNormals`: builds face adjacency from directed edge uses, propagates consistent winding across each connected component, then uses signed volume to orient each closed shell outward.
- Supports multiple disconnected closed components. Rejects open boundaries, non-manifold edges, non-orientable components and zero-volume shells rather than guessing an outside direction.
- Keeps UV corner coordinates attached when face winding is reversed, preserves source immutability, rebuilds edges and validates the output.
- Added **Recalculate outward normals** in Face edit mode. This is a whole-mesh operation on the active editable object, not a selected-faces-only operation.
- Added tests for repairing one reversed face, repairing a fully inverted shell, UV/topology preservation, source immutability and unsupported open/degenerate cases.
- GitHub Actions validation is pending. No physical-device testing is claimed.


## Work session — 2026-12-21 · Mesh topology diagnostics

- Added a read-only mesh integrity report for boundary edges, non-manifold edges, loose vertices and zero-area/degenerate faces.
- Degenerate-face detection uses 3D surface area with a scale-aware tolerance; the operation validates input and does not mutate the mesh.
- Added unit tests for a clean closed box, an open mesh with a loose vertex, a three-face non-manifold edge, a zero-area face, invalid input and source immutability.
- Added **Inspect mesh integrity** to Face edit mode. The report is surfaced in the editor notification without changing geometry or selection.
- GitHub Actions validation is required for this branch head; no physical Android-device test is claimed.


## Work session — 2026-12-21 · Selected-face triangulation

- Added triangulateSelectedFaces to triangulate only selected polygon faces while leaving unselected face loops intact.
- Preserves vertex positions, face winding, per-corner UVs, material indices and source immutability; rebuilds edges and validates the result.
- Returns the new face indices so the editor can keep the generated triangles selected after the operation.
- Added tests for mixed selected/unselected faces, UV/material preservation, triangle no-op, invalid/duplicate/empty selections and topology validation.
- Added **Triangulate selected faces** to Face edit mode.
- Uses the editor's existing fan triangulation convention; concave polygon triangulation will need a dedicated robust ear-clipping implementation before claiming general concave support.


## Work session — 2026-12-21 · Safe loose-vertex cleanup

- Added `removeLooseVertices` to the geometry kernel. It removes only vertices unused by face loops, remaps all surviving face indices, rebuilds edges and validates the result.
- Preserves face-corner UVs, material assignments, face order and source immutability. Returns the removed source indices and safely returns a copy when there is nothing to remove.
- Added **Remove loose vertices** to Vertex edit mode. The operation uses the normal scene-apply/history path and clears stale element selections after the topology changes.
- Added geometry tests for trailing and leading loose vertices, remapping, UV/material preservation, no-op copies, invalid input and topology validation; added Android-layout E2E coverage for the control.
- Fixed the mobile E2E selector to match the **Face** mode button exactly, avoiding a substring collision with **Triangulate selected faces**.
- Awaiting GitHub Actions validation on the final branch head; no physical-device test is claimed.


## Work session — 2026-12-21 · Concave polygon ear-clipping triangulation

- Replaced fan-only polygon triangulation with dominant-plane projection and ear clipping, preserving source corner order and therefore face winding.
- Both the selected-face edit operation and the viewport's non-indexed geometry builder now use the same triangulation kernel, so concave faces render and edit consistently.
- Face-corner UVs and material assignments are copied from the exact source corners used by each generated triangle.
- Degenerate and polygons that cannot be safely ear-clipped (including self-intersecting outlines) are rejected rather than silently producing overlapping triangles.
- Added a concave pentagon regression test checking triangle count, signed covered area, UV corner counts, material preservation, viewport face IDs, topology and source immutability.
- GitHub Actions validation is pending for the latest branch head; no physical-device test is claimed.


## Work session — 2026-12-21 · Proportional vertex editing

- Added `moveVerticesProportionally` to the mesh kernel. Selected vertices receive the full delta; nearby unselected vertices receive a smoothstep falloff based on distance to the nearest selected vertex.
- The influence radius is measured in mesh-local units and validated as finite and positive. Duplicate, empty and out-of-range selections are rejected.
- Added mobile Vertex-mode controls to toggle proportional editing and adjust the influence radius. Existing X/Y/Z nudge controls now use proportional movement when enabled and retain ordinary movement when disabled.
- Every edit still flows through the normal scene/history pipeline, so undo/redo remains available.
- Added unit coverage for full selected movement, smooth neighboring falloff, outside-radius stability, immutability, topology validation and invalid inputs; added Android-sized browser coverage for the toggle and radius slider.
- GitHub Actions validation is pending for the latest branch head; no physical-device test is claimed.


## 2026-12-21 — Touch transform snapping

- Added a mobile-first Snap toggle to the transform tool strip, with configurable increments (0.1, 0.25, 0.5 and 1.0).
- Wired the same increment into Three.js transform controls: translation snaps in scene units, rotation snaps in degrees, and scale snaps by the selected increment.
- Snapping is opt-in and defaults OFF, preserving existing freeform manipulation. It applies to Move, Rotate and Scale gizmos.
- Added Android-sized browser E2E coverage for the toggle state and increment selection.
- Validation is pending the GitHub Actions run for this commit. No claim of physical-device testing is made.


## 2026-12-21 — First UV unwrapping workflow

- Added `planarUnwrapFaces` to the geometry kernel: each selected polygon is projected onto a stable face-local tangent plane, normalized without stretching its aspect ratio, and packed into a deterministic square-grid atlas.
- Selected polygons become independent UV islands; unselected face UVs, mesh vertices, topology, edges and material assignments remain unchanged.
- Validates face selection, UV margin, degenerate polygons and final mesh data; source mesh remains immutable.
- Added kernel tests for packed islands, UV bounds, preservation of unselected faces/topology, and invalid requests.
- Added a Face-mode action **Planar unwrap selected** and Android-sized browser E2E visibility coverage.
- This is an initial per-face planar unwrap and grid packer, not yet Blender-style angle-based smart unwrap, seam marking, island rotation or interactive UV island editing.
- CI validation pending for this commit.


## Work session — 2026-12-21 · Multi-face UV island editing

- Added a validated UV transform kernel for selected face sets. Translation, rotation and uniform scale operate around the combined UV bounds center, preserve unselected face UVs and never mutate the source mesh.
- Expanded the UV editor from a single-face preview to a multi-face island preview. The editor now exposes mobile-sized U/V nudge controls, 15-degree rotation and uniform scale steps.
- All transforms commit through the scene history pipeline, preserving undo/redo. UVs may intentionally move outside 0–1; this is useful for tiled textures and is not clamped.
- Added geometry tests for multi-face translation, rotation, scaling, preservation of unselected faces, immutability and invalid input rejection.
- This is a first interactive transform panel: pointer-drag island selection, packing optimization, seam-aware island grouping and freeform gizmo transforms remain future work.
- GitHub Actions validation is pending for the consolidated branch head; no physical Android-device test is claimed.


## Work session — 2026-12-21 · Direct UV island selection and touch dragging

- Reworked the UV preview to display all mesh face islands, with selected islands highlighted and individually keyboard-focusable.
- Added tap selection, Shift+tap multi-selection, and pointer/touch dragging to translate selected UV islands directly in the preview. Drag offsets are converted from the responsive SVG viewport into UV-space units.
- UV changes still pass through `transformFaceUVs` and the existing `applyScene` history pipeline; unselected faces remain untouched and undo/redo stays available.
- Kept the existing precise nudge, rotate and scale controls as accessible alternatives. Added touch-action handling to avoid browser scrolling while manipulating islands.
- GitHub Actions validation is pending for this branch head. This is direct selection and translation; rectangle/lasso selection, live drag preview and island packing optimization remain future work. No physical Android-device test is claimed.


## Work session — 2026-12-21 · UV island box selection

- Added drag-marquee selection to the UV editor: dragging on empty preview space selects every UV island whose projected bounds intersect the selection rectangle; Shift + drag adds to the current selection.
- Preserved direct island tap/keyboard selection and touch dragging. The marquee is rendered as a temporary overlay and is removed when the gesture completes or is cancelled.
- Selection is UI-only and does not modify mesh UV data; island transforms still use `transformFaceUVs` and the normal scene history path.
- Note: box selection currently uses projected island bounding-box intersection (not exact polygon clipping); lasso selection and live transform preview remain future improvements. GitHub Actions validation is pending; no physical Android-device test is claimed.


## Work session — 2026-12-21 · Rotation-aware UV atlas packing

- Replaced the fixed square-grid UV layout with a deterministic shelf packer that sorts projected face islands by size, tries 90-degree orientation alternatives, and uses one shared scale across selected islands.
- Added configurable per-side gutter spacing, binary-search scale fitting, and explicit failure when the requested margins cannot fit the selection inside the 0–1 atlas.
- Preserved per-face corner mapping, mesh topology, materials, unselected UVs, and source immutability. The operation validates the final mesh before returning it.
- Expanded geometry tests to assert non-overlapping atlas bounds, UV range, gutter separation, immutability and valid topology for a six-face cube.
- This is deterministic rectangle/shelf packing, not a global optimal MaxRects solver or seam-aware smart unwrap. GitHub Actions validation is pending for the latest branch head; no physical Android-device test is claimed.

- Added a mobile-friendly UV island margin slider to the Face edit tools. The selected value is passed into the atlas packer, and an Android-sized E2E check verifies that the control is reachable and adjustable.


## Work session — 2026-12-21 · UV validation repair and per-face materials

- Fixed the Android E2E assertion for the UV margin slider by scoping the duplicate percentage text to `.uv-margin-control`; CI #546's TypeScript, 121 unit tests and production build passed, while one browser assertion failed only because two identical `3.0%` labels were present.
- Added `assignFaceMaterial`, a validated immutable mesh operation that assigns an existing material-slot index to selected faces while preserving topology and per-corner UVs.
- Added material slots to scene objects with mobile controls to create/select slots, edit slot color, and assign the active slot to selected faces.
- Added per-face material groups to viewport geometry and GLB export so face assignments render and export as distinct PBR materials.
- Added geometry tests for safe face assignment and Android-sized E2E coverage for creating/selecting material slots. Validation for the latest branch head is pending; texture image maps and node-based materials remain future work.


## Work session — 2026-12-21 · Material-slot JSX repair

- Corrected the missing JSX expression boundary around the selected material color control that blocked TypeScript validation.
- Standardized the second mesh-rendering path to use Three.js `attachArray="material"`, matching the primary renderer and GLB material-group flow.
- Reset the active material slot to slot 0 when switching scene objects, preventing a stale slot index from carrying across objects.
- Commit: `56c7fc60214283d70c70c00b6d2738bc43af8f41`. GitHub Actions validation is running for this exact head; no physical Android-device validation is claimed.

### Material texture maps — initial base-color pipeline

- Added per-material-slot base-color texture import for PNG, JPEG and WEBP files.
- Mobile-friendly import and remove controls are available in Face Edit mode for the selected material slot.
- Texture files are limited to 2 MB each and 2048 × 2048 pixels; project image/texture payload is capped at 3.5 MB to reduce localStorage quota risk.
- Texture data is stored in the native scene/project JSON and reloaded into Three.js materials; GLB export now embeds the selected slot's base-color texture.
- Native project import validates material slot count (maximum 32), names, colors, PBR scalar ranges, texture data URI type/size and total image payload before applying.
- Added Android-sized browser coverage for texture upload and persistence.
- Scope: this is the first base-color map pipeline only. Roughness, metallic, normal, AO, opacity and emissive maps, texture transforms, color-space controls, UV channel selection and image editing remain future work.
- Validation status: pending latest GitHub Actions run; do not mark complete until typecheck, geometry tests, build and browser E2E pass.



## Work session — 2026-12-21 · PBR texture channels and GLB integration

- Expanded per-material-slot texture support to four channels: base color, roughness, metalness and tangent-space normal.
- Added independent import/remove controls for each channel in the mobile Face material panel.
- Preserved PNG/JPEG/WEBP validation, a 2 MB per-map limit, 2048 × 2048 maximum dimensions and the shared 3.5 MB project image budget.
- Native project persistence and import validation now include all four map payloads and filenames.
- Viewport and Array modifier instances load all four maps. Base-color textures use sRGB; roughness, metalness and normal maps use non-color texture space.
- GLB export embeds all four PBR channels in exported materials.
- Expanded Android-sized browser coverage to import each map, verify local persistence and remove the normal map. Replaced the malformed 1×1 PNG test fixture with a valid CRC-generated PNG.
- AO remains deferred because Three.js requires a correctly populated secondary UV attribute. Opacity/emissive maps, texture transforms, channel packing, painting and node-based materials remain future work.
- CI #569 confirmed TypeScript, 123 unit tests and production build, but the browser suite had 25/26 passing due to the malformed PNG fixture. The updated E2E test and full PBR changes are awaiting a fresh CI run. No physical Android-device test is claimed.


## 2026-12-21 — PBR Android E2E locator repair

- GitHub Actions run #574 passed TypeScript validation, all 123 unit tests and the production build; 25 of 26 Android-sized browser tests passed.
- The remaining browser failure was a strict-mode ambiguity because the filename `checker.png` appeared in two material-slot UI locations. The PBR upload and persistence assertions were not reporting a product failure.
- Scoped the filename assertion to the **Face material slots** region in commit `b36f32cbf9f8a2a774f96a2ffa8ed92a686ccde3`.
- A fresh GitHub Actions run for the updated PR head is required before this PBR phase is marked fully validated. No physical Android-device test is claimed.


## 2026-12-21 — PBR texture E2E selector follow-up

- GitHub Actions run `50857281939` passed TypeScript validation, all 123 geometry tests and the production build; 25/26 Android-sized browser tests passed.
- The remaining E2E failure was another strict-mode duplicate filename locator (`roughness.png` appeared in the slot summary and map row). The same ambiguity could affect metalness and normal filenames.
- Scoped all three PBR filename assertions to the **Face material slots** region in commit `9cf71f51e4d0a5ad57ab8ef7da3765f0c0cf6a1e`.
- Awaiting a fresh CI run for the repaired branch head. No physical Android-device validation is claimed.


## 2026-12-21 — Ambient Occlusion maps and dedicated UV2 atlas

- Added an Ambient Occlusion texture channel per material slot, with independent import/remove controls and native project persistence.
- AO map data is loaded as non-color texture data and passed to Three.js `MeshStandardMaterial.aoMap` in both primary and Array-instance rendering paths.
- Extended native project import validation and the shared image budget to include AO map data and filenames.
- Extended editable mesh triangulation to generate a deterministic, bounded, non-overlapping UV2 tile for every output triangle. This secondary atlas is independent of the artist-editable UV0 channel and is available in viewport geometry and GLB export.
- GLB export now writes the UV2 attribute (TEXCOORD_1) alongside the existing UV0 channel and embeds AO maps.
- Added a geometry regression test verifying UV2 bounds and unique triangle tiles, and Android-sized E2E coverage for AO import, persistence and removal.
- The UV2 atlas is intentionally a generated per-triangle atlas, not an editable seam-based unwrap. AO textures should be authored or baked for this generated atlas layout; existing UV0 texture maps remain unchanged.
- Fixed the earlier UV margin E2E strict-mode ambiguity by selecting the first matching displayed percentage in commit `5d5f7d3f79c3aae45a6290e21191beb313ef7df9`.
- Current implementation commits include `1f4819a0f9a31f965754654208d05baa68c173e0`, `8947f065c233955c0b4f31e84d37a278fe279937`, `31956888a0d22953373b007a940bf088db0596f7`, `bcb1c5242dbef61787280ca9d9e384edb9ecf2e1` and `d8880e62133febd7e8263efc0d55a3534d747dcc`.
- Validation is pending for the final branch head; do not mark complete until TypeScript, geometry tests, production build and Android-sized browser E2E all pass. No physical Android-device validation is claimed.

- Follow-up: standard Three.js primitive geometry now receives a UV2 copy of UV0 when needed, so AO maps also have a valid second channel before conversion to editable mesh; commit `3a71e4e5185c313190debfe7b036d80e227464e9`. The generated per-triangle atlas remains specific to editable triangulated meshes.


## 2026-12-21 — AO/UV2 browser-test follow-up

- The first CI run for AO/UV2 passed TypeScript validation, all 124 unit tests and the production build. Android-sized browser E2E had 25/26 passing.
- The sole failure was an older UV-margin assertion that expected a text node to be visible even though the responsive layout keeps that duplicate text hidden. Replaced the visibility check with a direct range-input value assertion after keyboard interaction.
- Renamed the AO removal assertion to reflect the actual channel and retained the check that the normal map remains while AO data is removed.
- Fix commit: `f1d5615c78fcd3697b66561f5d60e58ee489cd46`.
- A fresh Actions run for the latest branch head is pending. AO/UV2 is not yet marked fully validated.


## 2026-12-21 — GLB AO test correction and UV seam foundation

- GitHub Actions run `50880386149` passed TypeScript validation, all 124 unit tests and the production build; 25/26 Android-sized browser tests passed.
- The single E2E failure was in the new GLB assertion: the test imported AO into Material 2 but never assigned that slot to any face. The exporter correctly omitted the unused material slot. Updated the scenario to export AO from Material 1, which is used by the cube's face groups; this tests real exported content rather than expecting unused materials to be serialized.
- Added optional `MeshData.seams` metadata for undirected UV seam edges, with validation that seam pairs reference real mesh edges and do not duplicate.
- Added immutable `setEdgeSeams` and `preserveEdgeSeams` geometry helpers. The scene mutation pipeline keeps seam flags when edges survive topology edits and drops flags for edges that no longer exist. Explicit empty seam arrays allow users to clear markings.
- Added mobile Edge-mode **Mark seam** and **Clear seam** controls, a seam count, and amber viewport highlighting. Seam metadata is stored with the native RIW project; GLB does not have a standard editable seam attribute, so seam markings are not claimed to round-trip through GLB.
- Added geometry tests for marking, clearing, validation, immutability and preservation of surviving seams, plus Android UI visibility/disabled-state coverage.
- Commits: `8c42d6953d84c9b5d6ef3d522cc0020e1493e0ad` (GLB E2E slot correction), `eab89741e4f62c8021dd7a321617539a4e2ef41c`, `cf5935de5dc318d0ce5e869c71c586f046f07613`, `cfee095561029c4f2f1b4e41ca71663a7246130d`, `91e71b59f9e0faf73410539b7d9d2e173d3dd7fa`, `b1f5527e6297de26809365fa471d347f29f3af01`, `d4300820681e998dce3f1585d0081e7cc2f42097`.
- The current branch head requires a fresh complete Actions run before UV seams and the corrected AO/UV2 export assertion are marked validated. No physical Android-device test is claimed.


## 2026-12-21 — GLB second UV channel compatibility fix

- The latest Actions run passed TypeScript, all 126 unit tests and the production build; 25/26 Android-sized browser tests passed.
- The remaining E2E assertion confirmed the GLB included the AO occlusion texture but did not expose the second UV attribute as `TEXCOORD_1`.
- Three.js r171's GLTFExporter maps the second glTF UV set from the geometry attribute named `uv1`, while the AO material shader in this version uses `uv2`. The exporter geometry now carries the generated AO atlas under both names: `uv2` for the AO shader and `uv1` for glTF `TEXCOORD_1`. Primitive geometry's fallback UV setup also ensures both attributes exist.
- This is a compatibility bridge, not duplicated editable UV data: both attributes are sourced from the dedicated generated AO atlas. The editable texture UV0 remains unchanged.
- Fresh GitHub Actions validation is required before calling the AO/UV2 GLB round-trip complete.
- Fix commit: `4da7d7d2d25b5393a6af4efec6a9fb3e282fc0ef`.


## 2026-12-21 — Seam-aware planar UV island unwrap

- Added `unwrapSeamIslands(mesh, faceIndices, margin)` to the geometry kernel.
- Selected faces are grouped by shared manifold edges; marked UV seams break connectivity and create separate UV islands. Unmarked shared edges retain continuous UV coordinates across neighboring faces.
- Each connected island receives a stable planar projection based on its aggregate face normal and longest projected edge, then is packed into a deterministic grid atlas with configurable padding.
- Preserves unselected face UVs, mesh topology, face materials, and seam metadata; validates inputs and output without mutating the source.
- Explicit limitation: this is seam-aware planar projection and packing, not Blender's angle-based/conformal unwrap. Curved or strongly non-planar islands can show projection distortion; conformal/angle-based unfolding and rotation-aware global packing remain future work.
- Added geometry tests for continuous UVs without a seam, split islands with a marked seam, atlas bounds, immutability and invalid selections/margins.
- Added **Unwrap seam islands** to the mobile Face edit tools, using the existing UV margin control and scene undo/history path.
- The GLB AO/UV2 compatibility fix now supplies both `uv2` (Three.js r171 AO shader) and `uv1` (GLTFExporter `TEXCOORD_1`) from the dedicated generated AO atlas. Its E2E check still needs a fresh complete run.
- Relevant commits: `4da7d7d2d25b5393a6af4efec6a9fb3e282fc0ef`, `ebfc9ca4a74c1a188051a5b42d635bbbb9be45b7`, `c0e3ac281f9195533acbee7f1ce11c35f084b421`, `df87cf060adbe40922776ebad7040aa6c7d09461`, `9b1d723c60725dd1b7927f116c2e0c41365d8b0a`.
- Validation pending on the consolidated branch head. Previous run #50881659755 passed TypeScript, 126 tests and production build; its only browser failure was the missing glTF `TEXCOORD_1` attribute. No physical Android-device test is claimed.


## 2026-12-21 — UV seam selection workflow

- Added `getSeamEdgeSelection(mesh)`, which resolves seam metadata against actual mesh edges using undirected edge identity and returns the corresponding edge-selection indices.
- Added mobile Edge-mode **Select marked seams** action. It selects every currently marked UV seam so users can quickly inspect, clear, or reuse a seam layout without manually tapping each edge.
- Added unit coverage for reversed endpoint ordering, empty seam arrays, and meshes without seam metadata.
- This is selection-only and does not mutate mesh topology or UV coordinates. Existing undo/history behavior is unchanged.
- The preceding branch head passed all GitHub Actions checks, including TypeScript, 126 geometry tests, production build and Android-sized browser smoke tests. This new commit sequence requires its own fresh CI run before validation is claimed.
- Commits: `7e973f0887be3b94e3df7dd5f9ebac9c8e0193ea`, `d5517fc4fabf9f96ea4ad10866a4be1cb31d8938`, `350c4e49443b0ed0cadaeca37730d28ecdd1dcf8`.


## 2026-12-21 — Boundary edge selection shortcut

- Added mobile Edge-mode **Select boundary edges** action using the existing topology-aware selector for edges used by exactly one face.
- This complements **Select marked seams**: open borders can now be selected in one action, then marked as UV seams or inspected without manually tapping every edge.
- Added Android-sized browser smoke-test assertions for both edge-selection shortcuts.
- Selection is non-destructive and does not alter mesh topology, seam metadata or UV coordinates.
- The preceding branch head's CI was still running when this entry was written; this latest head requires fresh validation.
- Commits: `c7f4745f2c0155134af3a067e74b6f4c8fbb6c52`, `5f16eb3ece4909f112a9bc1994f3c7d9dc94d8c5`.


## 2026-12-21 — UV workflow + sculpt batch (draft validation)

- **Connected UV island selection:** UV Editor now derives islands from shared mesh edges whose per-corner UV coordinates match. Tapping any face selects the complete connected island; Shift adds/removes complete islands.
- **UV overlap inspection:** added triangle-clipping intersection-area diagnostics. Shared borders alone are ignored. The safe inspection cap is 2,000 selected triangles; pairs are reported by face indices and overlap area. The UV Editor marks affected faces red and reports overlap-pair count.
- **UV packing:** added deterministic rotated shelf packing with a binary-searched uniform scale and configurable gutter. Selected connected islands are packed into the 0–1 atlas; unselected faces are preserved.
- **Curved projection:** added spherical longitude/latitude projection for selected faces, followed by atlas packing. This is a practical spherical chart, not a conformal least-squares unwrap; poles and extreme distortion remain limitations. Degenerate latitude/longitude charts fall back to the existing validated planar unwrap rather than emitting zero-area UV islands.
- **Continuous touch sculpt strokes:** added an interpolated stroke kernel that samples the path at radius-based spacing, validates finite local-space points and bounds input to 128 touch samples / 512 generated samples. The viewport now supports an explicit Sculpt mode in Vertex edit mode; drag across the mesh to paint one continuous stroke committed as a single undoable scene update. Orbit controls are suspended during Sculpt mode to prevent camera movement competing with brush gestures. The original centered single-dab action remains available. Pointer cancel safely discards an unfinished stroke. This is still vertex-based sculpting without dynamic topology or remeshing.
- **Sculpt foundation:** added immutable, validated local-space Draw, Inflate and Smooth brush kernel with smoothstep falloff, bounded radius/strength and topology-neighbor smoothing. Vertex-mode controls expose brush, radius, strength and apply action. The single-dab UI applies a brush around the centroid of selected vertices (or mesh bounding-box center when none are selected); continuous touch strokes are now supported in the viewport, while dynamic topology and remeshing remain future work.
- Added unit tests for connected/disconnected UV islands, positive-area overlaps vs shared borders, atlas packing, spherical projection, sculpt modes, immutability and invalid brush parameters. Added Android-sized browser assertions for the new UV and sculpt controls, including the Sculpt mode toggle. Unit coverage now exercises continuous stroke interpolation and its safety limits.
- New isolated branch: `feat/uv-workflow-sculpt-batch`, based on `feat/riw-ai-agent-foundation`. No changes to `main`; previous PR #16 remains untouched. Fresh GitHub Actions validation is pending for the batch head.

### CI correction — continuous sculpt stroke typing
- Fixed the missing `Vec3` type import used by local-space sculpt stroke points.
- Made pointer-capture invocation defensive against nullable/loosely typed event targets while retaining the browser gesture flow.
- Corrected the sculpt brush test fixture to pass explicit box dimensions and a mesh name.
- GitHub Actions must rerun against the updated branch head; the previous run stopped at TypeScript validation before geometry, build, or browser tests.

### Geometry CI follow-up — UV pack and sculpt assertions
- Updated the UV packing test to compare the full UV coordinate; shelf packing can legitimately place separate islands on different rows while sharing the same U coordinate.
- Increased the sculpt stroke test brush radius so the stroke actually reaches vertices on the box fixture; the earlier radius was smaller than the nearest vertex distance and correctly produced no geometry change.
- Both failures were test expectation/fixture issues; geometry implementation was not changed by this correction. Awaiting fresh GitHub Actions validation.


## 2026-12-21 — Separate selected faces into independent objects

- Added a validated immutable geometry operation that splits a selected polygon region into two compact meshes: the original remainder and a new separated part.
- Both outputs rebuild edge topology and compact vertex indices, preserving face winding, per-corner UVs, material-slot indices and only the UV seam metadata that remains valid in each partition.
- Added the mobile Face-mode **Separate selected faces** action. It creates a new scene object with the original transform and material slots, keeps the unselected geometry in the source object, and selects the new part.
- The operation refuses empty, duplicate, out-of-range and whole-mesh selections so it cannot silently delete the source object. Both output meshes are validated before the scene is changed; the scene update is one undoable history step.
- Added geometry regression coverage for compact topology, UV/material preservation, seam remapping, immutability and invalid selections, plus Android-sized browser coverage for the visible/disabled action state.
- GitHub Actions validation is required for this batch before calling the feature complete. No physical Android-device test is claimed.


### Face-separation CI assertion correction

- The first latest-head run passed TypeScript and 139/140 tests; one new assertion expected eight vertices for the separated pair of adjacent cube faces.
- The operation correctly compacted that selected region to six unique vertices. Corrected the fixture expectation to six; the remaining four cube faces continue to use all eight source vertices.
- This is a test expectation correction, not a relaxation of mesh validation. A fresh full Actions run is required.


## 2026-12-21 — Modifier seam preservation

- Fixed Mirror evaluation to carry marked UV seam edges onto the reflected topology while retaining original seam metadata and validating every remapped edge.
- Fixed Catmull–Clark Subdivision to split each marked seam into its two child edges at every subdivision level. Per-face-corner UV interpolation remains independent, so the seam does not get welded by subdivision.
- Added regression tests for Mirror seam reflection and Subdivision seam propagation over two levels, including topology validation.
- This is a geometry-kernel correctness improvement; no claim of full Blender crease/sharp-edge weighting is made. Full latest-head GitHub Actions validation is required.


## 2026-12-21 — Spatially hashed merge by distance

- Added an immutable geometry-kernel operation that welds all vertex pairs within a configurable local-space distance using a spatial hash and transitive union-find clusters.
- Each cluster is replaced by its centroid. The operation rebuilds compact topology, removes collapsed/degenerate and duplicate faces, preserves surviving per-corner UVs and material assignments, and remaps only still-valid UV seam edges.
- Added the mobile Vertex-mode **Merge by distance · 0.001** action. It is separate from the existing explicit selected-vertex centroid merge and is undoable through the scene history pipeline.
- Added regression tests for nearby-vertex welding, UV/material retention, seam remapping, immutability, no-op behavior, invalid meshes and threshold safety.
- Scope note: distance is measured in mesh-local units; the current UI uses a conservative fixed 0.001-unit threshold. A user-adjustable tolerance control and broader cleanup tools remain future work.
- GitHub Actions validation is required for this latest head before the operation is marked fully verified. No physical Android-device test is claimed.


## 2026-12-21 — Linked vertex and edge component selection

- Added graph traversal for selecting all vertices reachable from selected vertex seeds through mesh edges. Wire-only components and isolated vertices are supported.
- Added edge-component traversal through shared endpoints, allowing a selected edge to expand to the entire connected edge network.
- Exposed **Select linked vertices** in Vertex mode and **Select linked edges** in Edge mode. Both require an existing seed selection and replace the current selection with the full reachable component.
- Added tests for separate mesh components, multi-seed selection, isolated vertices, wire geometry, invalid seeds and malformed edge references.
- These commands change selection only; they do not modify geometry and therefore do not create undo-history entries.
- GitHub Actions validation is pending for this commit. No physical Android-device test is claimed.


## 2026-12-21 — MCP merge-by-distance modeling command

- Exposed the existing validated spatial-hash **Merge by distance** geometry operation to the local MCP editor bridge as `riw3d_mesh_merge_by_distance`.
- The tool accepts an object ID and a bounded local-space merge distance (default 0.001, maximum 1 unit); the editor validates the value, applies the existing immutable weld operation, validates the resulting mesh, and records the change through the existing scene-history pipeline.
- The MCP response reports resulting vertex/edge/face counts and the exact number of merged vertices. If no vertices are close enough, the geometry operation returns the original mesh without inventing a change.
- Added MCP tool discovery and bridge-forwarding regression coverage. The existing Android UI action and geometry implementation are reused; no duplicate weld algorithm was introduced.
- Await fresh GitHub Actions validation for TypeScript, tests, production build and Android-sized browser smoke tests.


## 2026-12-21 — Master roadmap and mobile hardware targets

- Added `docs/MASTER_ROADMAP.md` as the durable handoff and product-scope source of truth: Blender-like core capabilities, completed/partial/pending status, recommended implementation order, mobile performance gates and release requirements.
- Separated core parity work from visual/interface-only requests in an explicit **Extra UI tasks** section. Moving buttons or rearranging panels does not affect the core parity estimate.
- Recorded the user's target tiers as design goals: minimum Android 4 GB RAM, baseline 6 GB RAM, and high-tier 8–12 GB+; approximately 10 GB free storage is an initial allowance for projects/assets/cache, not the installed app size. These targets are not yet device-validated.
- Current conservative global parity estimate remains approximately 19%; this is a planning estimate, not code coverage. Track estimates and missing major disciplines are documented in the roadmap.
- Verified latest current-head GitHub Actions: push run #785 and PR run #786 both succeeded, including TypeScript validation, geometry tests, production build and Android-sized browser smoke tests. No physical Android-device test or remote ChatGPT connection is claimed.
- Handoff rule: every new chat must read this roadmap and the latest project log, inspect GitHub state/CI, and update the roadmap plus log after major work.
- No PR was merged and `main` was not modified.


## 2026-12-21 — Expose boundary topology tools to the RIW agent

- Added authenticated MCP tools for coplanar edge dissolve, filling a closed boundary loop, and bridging two boundary loops.
- Reused the existing geometry-kernel operations `dissolveCoplanarEdges`, `fillBoundaryLoop` and `bridgeBoundaryLoops`; no duplicate geometry algorithm was introduced.
- Added strict input bounds at the MCP schema and editor command boundary. Fill requires at least three selected edges; bridge requires at least six; the geometry kernel remains responsible for verifying closed, valid boundary topology and compatible loops.
- Each accepted operation flows through the existing scene history path and validates the resulting mesh before applying it.
- Added all three tools to MCP tool-discovery regression coverage. Existing geometry tests already cover the underlying topology kernels; latest-head GitHub Actions must validate the bridge wiring.
- Updated `docs/MASTER_ROADMAP.md`: these geometry kernels are now marked partial because their authenticated agent interface exists, while direct UI workflows, grid fill and broader delete modes remain outstanding.
- No PR merge and no changes to `main`.

## 2026-12-21 — Boundary topology MCP forwarding validation

- Confirmed the geometry kernel already has focused regression coverage for coplanar-edge dissolve, boundary-loop fill and bridging two boundary loops; no duplicate geometry tests were added.
- Added an end-to-end MCP HTTP/WebSocket test that invokes all three registered tools, verifies their exact editor bridge methods and confirms their edge-index parameters are forwarded.
- Added a schema rejection check for a boundary fill request with fewer than three edges.
- The two CI runs for the preceding implementation commit both passed TypeScript validation, geometry tests, production build and Android-sized browser smoke tests. This new forwarding test requires a fresh CI run before it is considered validated.

## 2026-12-21 — Direct selected-face deletion

- Goal: add a real mesh-editing delete operation directly in the editor, not only through the future agent interface.
- Implementation: added immutable `deleteSelectedFaces` geometry operation. It rejects empty, duplicate, invalid and whole-mesh selections; removes selected polygons; compacts surviving vertex indices; rebuilds unique edges; and remaps only surviving UV seam edges. Face-corner UVs and material indices are retained.
- UI: added **Delete selected faces** in face-selection mode. It is disabled when no faces are selected or when the selection would delete the entire mesh. The operation commits through existing scene history/undo and clears stale face selection.
- Tests: added regression coverage for source immutability, topology compaction, UV/material preservation, seam remapping and invalid selections. CI for this feature is pending.
- Previous milestone evidence: MCP forwarding tests for dissolve/fill/bridge passed on Actions push run 50934605925 and PR run 50934616000, including TypeScript, geometry, production build and Android-sized browser smoke tests.
- Files: `src/geometry/mesh.ts`, `src/geometry/mesh.test.ts`, `src/App.tsx`, `docs/MASTER_ROADMAP.md`.
- Limitations: this adds face deletion only; vertex/edge delete modes and knife/bisect are still outstanding. Browser viewport CI is not physical Android validation.
- Next: wait for CI; then add delete-edge modes with explicit topology semantics and tests.

## 2026-12-21 — Batched mesh deletion and selection workflow

- Goal: close the basic delete workflow across face, vertex and edge edit modes in one cohesive delivery.
- Geometry: extracted a shared immutable face-removal/vertex-compaction path that rebuilds edges, remaps surviving UV seams, and preserves per-corner UVs and material assignments.
- Vertex mode: added Delete vertices + faces. Every polygon incident to a selected vertex is removed; the remaining mesh is compacted and validated.
- Edge mode: added Delete edges + faces. Every polygon incident to a selected edge is removed; edge dissolve remains a separate operation for supported coplanar merging.
- Selection workflow: added Select all, Invert selection and Clear selection for the active vertex/edge/face mode.
- Safety: empty, duplicate, invalid and whole-mesh destructive selections are rejected; operations use scene history/undo and clear stale topology selections.
- Tests: added regression coverage for vertex/edge deletion, incidence, compaction, UV/material preservation, seam survival, source immutability and invalid inputs.
- Validation baseline: preceding face-delete correction passed GitHub Actions PR run #811 (TypeScript, geometry tests, production build and Android-sized browser smoke tests). This new batch requires a fresh full CI run.
- Files: `src/geometry/mesh.ts`, `src/geometry/mesh.test.ts`, `src/App.tsx`, `docs/MASTER_ROADMAP.md`.
- Limitations: edge deletion removes adjacent faces; use Dissolve edges for supported coplanar face merging. Physical Android device validation remains outstanding.
- Next: Knife/Bisect and Grid Fill as the next cohesive topology phase.


## 2026-12-21 — Axis-aligned bisect and capped cut
- Goal: add a real mesh-cut operation to the editor kernel and expose it in mesh edit mode.
- Implementation: added `bisectMesh`, clipping every polygon to both sides of an axis-aligned plane, sharing edge intersections, interpolating face-corner UVs, validating one simple closed cut loop, and creating a planar cap. Both halves remain in the mesh.
- UI: added X/Y/Z plane selection, signed plane offset and an undoable “Bisect and fill cut” action.
- Safety limits: plane must cross the mesh without passing through existing vertices; the first implementation supports one simple closed intersection loop and rejects unsupported/multiple-loop cases.
- Tests: box bisect topology, cap size, UV alignment, plane coordinates, source immutability and invalid plane rejection.
- CI: pending on the new branch head; no physical Android device test claimed.
- Next: Knife stroke cutting and Grid Fill; then modal preview/cancel and more general multi-loop bisect.


## 2026-12-21 — Rectangular quad Grid Fill
- Added `gridFillBoundaryLoop` to fill one simple rectangular boundary with a quad patch.
- Detects four clear corners, validates equal opposing segment counts, and interpolates interior vertices with a Coons patch so all four boundary arcs are respected.
- Generates quad faces with planar UVs, retains the existing mesh faces/materials and surviving seam metadata, and validates the resulting topology before returning.
- Added the edge-mode Grid Fill action with undoable scene application and a count of generated quads.
- Tests cover a 2×2 grid hole, quad count, inserted interior vertex, validation and unsupported small loops.
- Limits: this first version requires one rectangular-like loop, four detectable corners and matching opposite side segment counts; it does not claim Blender's full Grid Fill span/offset controls.
- CI: pending on current PR head; no physical-device test claimed.
- Next: Knife stroke workflow and modal preview/cancel.


## 2026-12-21 — Grid Fill boundary-loop regression correction

- GitHub Actions run #833 correctly exposed that the original 5×5 grid-hole test selected every open boundary edge in the fixture: both the intended inner hole and the outer perimeter. The kernel correctly rejected that disconnected multi-loop selection.
- Corrected the success fixture to select only the eight edges on the inner rectangular hole and added an explicit regression proving that a selection containing multiple disconnected boundary loops is rejected.
- This preserves the kernel's safety contract; it does not weaken validation or silently choose one of several loops.
- TypeScript passed in the failed run; geometry tests stopped at this fixture before build/browser checks. Fresh full CI is required for commit `4afe8e847bd6d40d54809a66388911866f1c1c80` and the documentation follow-up.
- Files: `src/geometry/mesh.test.ts`, `docs/MASTER_ROADMAP.md`, `PROJECT_LOG.md`.
- No physical Android-device validation is claimed. PR #17 remains draft/unmerged and `main` remains untouched.
- Next: verify the corrected Grid Fill phase, then begin the next substantial topology block (Knife geometry foundation, interaction preview/commit/cancel, and topology cleanup only where they can be implemented and tested safely).


## 2026-12-22 — Knife tool: geometry and interactive workflow
- Repaired escaped template-literal syntax in the first Knife kernel commit after GitHub Actions exposed TypeScript parser errors.
- Geometry: the Knife kernel splits one convex planar face along a chord between two distinct boundary edges, inserts intersection vertices, interpolates face-corner UVs, retains material indices, remaps affected seam edges, rebuilds topology and validates an immutable result.
- Viewport: added touch/mouse drag capture on the selected face, local-space stroke tracking, live dashed preview, pending green preview, pointer-cancel cleanup and camera-orbit suspension while drawing.
- Workflow: added Start Knife, Confirm cut and Cancel controls. Confirmation applies through the scene history pipeline as one undoable operation; cancellation leaves the mesh unchanged.
- Limits: one convex planar face with open boundary edges only. Multi-face strokes, concave polygons and connected shared-edge propagation remain future extensions and are not claimed.
- Full latest-head GitHub Actions validation is required. No PR merge, no main-branch changes and no physical Android-device test claimed.


## 2026-12-22 — Knife interactive release: CI correction
- Goal: complete and validate the first touch/mouse Knife workflow rather than leave an unverified UI integration.
- Implementation: fixed nullable triangle-to-polygon face mapping before submitting a Knife preview; moved the confirm handler above the JSX toolbar that references it, avoiding temporal-dead-zone TypeScript errors.
- Files: `src/App.tsx`.
- Tests / CI evidence: the first validation attempt (#849) caught these two TypeScript integration issues; a fresh full Actions run is required after this correction.
- Limitations: current geometry kernel remains a single-face chord cut on convex faces with open boundary edges. Continuous multi-face Knife paths, cutting across shared topology, and multi-cut networks are a separate substantial topology phase and are not claimed as complete.
- Next: run typecheck, geometry tests, production build and browser smoke tests on the corrected head; then plan the multi-face Knife topology phase.


## 2026-12-22 — Knife single-face validation passed

- Corrected polygon containment so Knife endpoints exactly on the face boundary are accepted; points outside the polygon remain rejected, and the edge locator still requires strict interior points on two distinct boundary edges (not corners).
- GitHub Actions push run #861 (run ID 50961929346) passed: dependency installation, Chromium setup, TypeScript validation, geometry tests, production build and Android-sized browser smoke tests.
- Knife first interactive release is now validated by automated CI. It supports a single strictly convex planar face with open boundary edges, touch/mouse drag preview, confirm/cancel and one undo step; UV interpolation, material indices, seam splitting and topology validation are covered by geometry tests.
- Explicit limitations remain: connected multi-face strokes, shared-edge traversal and multi-cut networks are not yet implemented. CI viewport tests do not establish physical Android-device performance.
- Branch: feat/uv-workflow-sculpt-batch; commit: 05884d7fd4c0d8667ca6872fbdf4e0d526039bb1. PR #17 remains open/draft/unmerged; main untouched.
- Next: implement connected multi-face Knife traversal with safe edge splitting and UV/material/seam propagation, beginning with a well-defined supported surface class and regression tests.


## 2026-12-22 — Knife multi-segment face stroke foundation

- Added a sampled polyline Knife kernel for one strictly convex face. The stroke must begin and end on distinct open boundary edges; intermediate samples stay inside the face and on its plane.
- The kernel inserts the sampled path as shared cut vertices, splits the face into two consistently wound polygons, interpolates face-corner UVs over the face triangulation, retains the source material assignment, and splits a marked UV seam when an endpoint subdivides its edge.
- Added bounded stroke sampling in the viewport (maximum 128 points), a live yellow polyline preview, pending green preview, confirm/cancel flow, and one undoable geometry commit. Straight strokes continue to use the connected coplanar multi-face kernel; non-straight strokes currently route to the single-face polyline kernel.
- Added tests for a multi-segment cut, UV/material/seam retention, source immutability, and rejection of off-plane, outside-face, duplicate-sample, undersampled, and self-intersecting paths.
- **Still not complete:** curved strokes traversing multiple faces, surface-following across non-coplanar faces, and a robust multi-face path graph remain unsupported. Such paths are rejected by the face kernel rather than approximated across folds. Full GitHub Actions validation is required before this batch is accepted; Android-sized browser tests are not physical-device validation.


## 2026-12-22 — Surface-following multi-face Knife milestone

- Extended Knife from a single-face stroke to connected planar convex face patches: straight cuts and sampled curved polylines can cross multiple coplanar faces, while sampled surface-following strokes can traverse connected folded planar faces.
- The surface path tracer unfolds adjacent faces across shared edges, resolves transition points, and the cut kernel creates one welded transition vertex per crossing before splitting the traversed faces.
- Preserves face-corner UV interpolation, material indices and surviving seam metadata; rebuilds edge topology and validates the result without mutating the source mesh.
- Added coverage for a 3×3 coplanar grid, a curved multi-face stroke, a folded two-face strip, a folded three-face chain with two transitions, invalid jumps and a non-planar-face rejection guard.
- Editor integration tracks the face associated with each stroke sample and routes the gesture to the matching single-face, coplanar-patch or folded-surface kernel. Preview, confirm, cancel and scene undo remain integrated.
- Added Android-sized Playwright coverage for Knife controls, safe cancellation and disabled confirmation before a valid stroke. This verifies the UI control path, not the geometry of a real pointer-drawn stroke on physical Android hardware.
- GitHub Actions run #939 (run ID 51105634479) passed: TypeScript validation, geometry tests, production build and Android-sized browser smoke tests.
- Scope limits remain intentional: only connected planar convex faces are supported for folded traversal; non-planar/warped faces, concave faces, face revisits, corner/ambiguous transitions, unsupported branching and arbitrary multi-cut networks are rejected or remain unsupported. This is not full Blender Knife parity.
- PR #17 remains draft/open/unmerged; main remains untouched.

## 2026-12-22 — Solidify modifier foundation
- Added a non-destructive Solidify modifier with bounded thickness (0.001–100), offset (-1..1), and optional boundary rim generation.
- Generates inner and outer shells from vertex normals, closes open boundaries when rim is enabled, and retains face-corner UVs, material indices, and duplicated seam metadata.
- Integrated with ordered modifier evaluation, editor controls, undo/redo scene updates, project persistence, and GLB export through the existing evaluation pipeline.
- Safety checks reject invalid meshes, degenerate normals/edges, non-manifold edges, and topology above bounded limits.
- Tests cover open planes, closed cubes, centered/one-sided offsets, rim control, seams, metadata, disabled modifiers, and invalid settings.
- Known limits: no self-intersection resolution, variable thickness weights, even-thickness correction, or custom rim material.


## 2026-12-22 — Solidify validation and master priority board
- Solidify foundation validated by GitHub Actions runs #953 and #954 on commit 63d7d89e3d879ff1eed2cf839b302c4fe6f21633. TypeScript, geometry tests, production build and Android-sized browser smoke tests passed.
- Reconciled the Master Roadmap with the implemented Solidify scope and marked advanced Solidify parity as remaining work.
- Added a fixed 13-workstream execution board spanning editor/workspace, modeling, modifiers/procedural tools, UV/textures, materials, sculpting, animation, physics, rendering, interoperability, assets/collaboration, mobile release and RIW AI Agent readiness.
- Kept overall Blender-like scope at the conservative 19% estimate; the count is a workstream plan, not a count of individual tools or a claim of parity.
- PR #17 remains open/draft/unmerged; main remains untouched.
- Next: finish Solidify hardening, then execute a cohesive transform/interaction phase before moving to advanced mesh selection and repair.


## 2026-12-22 — Professional transform foundations
- Added Global/Local orientation selection to the object transform gizmo.
- Added X/Y/Z gizmo-handle filtering with a guard that keeps at least one axis available.
- Rotation values in the object properties panel are now displayed and entered in degrees while the scene continues storing radians.
- Batch duplication now supports 1–10 copies and a configurable world-X spacing offset; generated copies preserve object data and transform orientation/scale while receiving distinct IDs and names.
- Added Android-sized browser assertions for orientation, axis constraints, degree entry and batch duplication. These are automated browser checks, not a physical Android-device test.
- Still pending in this workstream: true pivot modes (including 3D cursor), numeric transform draft/apply/cancel workflow, transform snapping targets and deeper modal interaction parity.


## 2026-12-22 — 3D cursor pivot foundation
- Added a visible viewport cursor marker with editable numeric X/Y/Z placement.
- Added Object Origin / 3D Cursor pivot selection to the numeric transform editor.
- Numeric rotation and scale now transform the selected object's position around the cursor when position is not explicitly edited; direct position entry remains absolute.
- Added an Android-sized E2E regression test for rotation around the cursor and cursor coordinate controls.
- This is a single-object numeric pivot foundation, not full Blender pivot parity. Gizmo attachment, multi-object pivots, click-to-place cursor and full modal gizmo previews remain outstanding.
- Awaiting fresh full GitHub Actions validation; no physical Android test is claimed.


## 2026-12-22 — 3D cursor pivot floating-point hardening
- After disambiguating the duplicate desktop/mobile cursor-coordinate selector, the browser regression reached the transform assertion and exposed a floating-point residue (`1.1102230246251565e-16`) where the mathematically expected coordinate was zero.
- Normalized only near-zero computed pivot coordinates (absolute magnitude below `1e-10`) to exact zero. This prevents numerical noise from leaking into editable transform fields without rounding meaningful coordinates.
- TypeScript, geometry, production build passed on the previous head; full browser suite is being rerun on the new head. No physical Android testing is claimed.


## 2026-12-22 — Interactive 3D cursor placement (implementation; CI pending)
- Added a one-shot viewport placement mode for the visible 3D cursor. A tap on a mesh records the exact world-space intersection; a tap on the ground plane places the cursor on the floor.
- Prevented the placement gesture from also selecting the hit object. The placement mode exits after one successful tap and temporarily disables OrbitControls to prevent touch navigation from competing with placement.
- Disabled the action while Sculpt or Knife mode is active. Added an Android-sized browser E2E test that checks ground placement updates the editable cursor Y coordinate and returns the tool to inactive state.
- Files: `src/App.tsx`, `tests/e2e/editor.e2e.ts`, `docs/MASTER_ROADMAP.md`.
- Validation: last complete CI run on prior head `0293eac` passed; this new source/test head requires fresh TypeScript, geometry, build and browser checks. No physical Android device test is claimed.
- Remaining in transform workstream: TransformControls gizmo pivot attachment, multi-object pivot modes, snapping targets and full modal preview/confirm/cancel.


## 2026-12-22 — Cursor placement browser-test correction
- CI run `51151433534` passed TypeScript validation, geometry tests and production build; 28/29 Android-sized browser tests passed. The new cursor-placement test timed out because the mobile transform panel overlays the center of the canvas and intercepted Playwright's hit-tested click.
- Updated the test to dispatch a touch `PointerEvent` directly on the canvas at the same viewport coordinate. This isolates the renderer's raycast and placement behavior from the unrelated overlay hit-test. It does not claim a full physical-device touch test.
- The app placement code was not changed by this test correction. Await a fresh complete CI run before marking the placement phase validated.


## 2026-12-22 — Phase 1 persistence foundation

- Added `src/editor/project-storage.ts`: versioned RIW project documents (schema v2), a stable project/scene envelope, IndexedDB project storage, and bounded recovery snapshots.
- Added migration from the legacy `riw3d-scene` localStorage array and the version-one native RIW export shape. Valid v2 documents with multiple scenes are preserved by the schema layer so scene management can be added without another storage-format break.
- Integrated IndexedDB hydration into the editor and debounced autosave after scene changes. The editor flushes a project save and recovery checkpoint when the page becomes hidden or is leaving; manual Save also writes a recovery checkpoint.
- Recovery history is capped at 20 snapshots per project. The legacy localStorage scene key remains as a compatibility fallback; when IndexedDB is unavailable, the editor reports the fallback storage mode instead of claiming IndexedDB was used.
- Added unit tests for v2 document creation, legacy scene-array migration, v1 project migration, valid multi-scene document preservation and malformed-data fallback.
- Scope boundary: the recovery data layer exists, but users still need a recovery browser/restore flow, portable backup/restore UX, and multi-scene editor controls. Linked assets, asset library and saved workspaces remain pending.
- Commits: `e8d7307`, `2ecaf92`, `8873dbb`, `0c351d2`, `59a0b0c`, `80e853a`. Latest branch head: `80e853a911d09e8b83c70f4036801166eaac0324`.
- Validation: latest-head GitHub Actions run is pending; do not mark this persistence batch validated until TypeScript, geometry tests, production build and Android-sized browser smoke tests finish. No physical Android-device test is claimed.
