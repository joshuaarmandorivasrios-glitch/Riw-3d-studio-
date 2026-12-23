# RIW 3D Studio — Master Roadmap and Handoff

> Source of truth for the product scope, Blender-parity plan, mobile hardware targets, implementation status and next work. Read this document and `PROJECT_LOG.md` before continuing in a new chat. Update both whenever a major capability is implemented. This is a roadmap, not a claim that RIW already matches Blender.

Last reviewed: 2026-12-22  
Repository: https://github.com/joshuaarmandorivasrios-glitch/Riw-3d-studio-  
Active branch: `feat/uv-workflow-sculpt-batch`  
Current PR: #17 (draft, open, unmerged; base is `feat/riw-ai-agent-foundation`).  
Main branch: do not modify or merge without explicit user approval.

## 1. Product goal

Build **RIW 3D Studio**, a serious, Blender-inspired 3D creation application with a mobile-first architecture. The target is broad professional 3D workflows, not a pixel-perfect copy of Blender's desktop UI. RIW should be usable on Android phones, tablets and desktop browsers, with touch-first controls, adaptive quality and strict performance/memory safeguards.

The user explicitly wants the core Blender-like capabilities tracked here. Interface layout requests (move a button, change panel arrangement, colors, icons, visual preferences, etc.) belong in **Extra UI tasks** and must not distort the core feature-completion percentage.

## 2. Mobile hardware targets

These are **design targets to validate**, not measured compatibility claims.

| Profile | Target device | Design goal |
|---|---|---|
| Minimum | Android phone with 4 GB RAM | Basic modeling, small scenes, low-resolution textures, conservative viewport quality, reduced background work; graceful warnings instead of crashes. |
| Baseline | Android phone with 6 GB RAM | Normal daily editing, moderate meshes, several materials, touch sculpting and practical GLB workflows. This is the user's reference class. |
| High | 8–12 GB RAM or more | Larger scenes, higher texture limits, more modifiers, richer viewport effects and heavier background operations, subject to GPU capability. |
| Desktop/tablet | Capable browser + GPU | Expanded panels, mouse/keyboard shortcuts, larger scenes and higher quality settings. |

Storage policy:
- Treat **about 10 GB of free user storage** as the initial planning allowance for projects, imported assets, texture caches, autosaves and temporary exports—not as a requirement for the installed app itself.
- Keep the app package and base assets lean; stream or download optional assets on demand.
- Provide cache controls, project-size estimates, cleanup that never deletes user projects without confirmation, and low-storage warnings.
- Do not assume every 4 GB phone has the same GPU, thermal headroom or storage speed. RAM alone is not a compatibility guarantee.

Mobile acceptance gates:
1. Establish reproducible Android device/browser test matrix: 4 GB minimum, 6 GB baseline, high tier.
2. Measure cold start, scene load, orbit responsiveness, edit operation latency, memory peak, export time and thermal degradation.
3. Test low-memory recovery, context loss, tab suspension, interrupted imports and storage exhaustion.
4. Use adaptive viewport resolution, texture limits, geometry budgets, LOD/instancing and cancellable background jobs.
5. Never mark a device tier supported based only on desktop CI's Android-sized viewport.

## 3. Progress snapshot

**Estimated overall Blender-like functional scope: 19% (rough planning estimate).** This is not code coverage, not a feature count, and not a measured quality score. The estimate remains conservative because animation, rigging, physics, node systems and production rendering are major missing disciplines.

Indicative track estimates (qualitative planning estimates; not additive):
- Scene/editor foundation: 65%
- Modeling and mesh editing: 49%
- Modifiers/procedural modeling: 45%
- UV and textures: 38%
- PBR materials: 37%
- Import/export: 46%
- Sculpting: 20%
- Animation/rigging: 0%
- Physics/simulation: 0%
- Advanced rendering/compositing/nodes: 0%

Recent milestones: boundary/topology operations include dissolve coplanar edges, fill one boundary loop, bridge two boundary loops, Grid Fill, Bisect and direct face/vertex/edge deletion. Knife supports sampled single-face, coplanar-patch and folded planar multi-face paths with bounded topology validation; non-planar/concave faces, ambiguous transitions, face revisits, branching paths and arbitrary multi-cut networks remain unsupported. Solidify now has a first validated foundation: thickness, offset, optional boundary rims, inner/outer shells, UV/material retention, seam propagation and modifier-stack evaluation. GitHub Actions runs #953 and #954 passed on head `63d7d89e3d879ff1eed2cf839b302c4fe6f21633`, including TypeScript, geometry tests, production build and Android-sized browser smoke tests. These viewport tests are not physical Android-device evidence.

## 4. Status legend

- [x] Implemented in source and has relevant automated validation evidence.
- [~] Partially implemented, foundation only, or still awaiting a specific validation step.
- [ ] Not implemented / substantial work remains.
- [!] Known limitation or risk requiring attention.

A feature is not [x] merely because a button exists. It must perform real work, validate inputs, preserve data, integrate with undo/redo where appropriate, and have tests. A green CI run does not prove physical-device performance.

## 5. Core capability roadmap

### A. Scene, project and editor foundation
- [x] Interactive 3D viewport with orbit/zoom and camera presets.
- [x] Object creation, selection, rename, duplicate, delete, visibility and transforms.
- [x] Scene hierarchy and collections foundation.
- [x] Undo/redo history.
- [x] Local project persistence and native RIW JSON import/export.
- [x] GLB import/export foundation.
- [~] Full object/edit mode separation and polished selection state across all tools.
- [ ] Multi-scene management, linked assets, reusable asset browser and library management.
- [~] Versioned IndexedDB project persistence (schema v2), migration from the legacy localStorage scene and v1 RIW export, debounced autosave, visibility/pagehide flush, manual recovery checkpoints capped at 20, and a localStorage compatibility fallback. Recovery browsing/restoration UI, crash-recovery choice flow, portable backup/restore UX and multi-scene persistence integration remain pending.
- [ ] Professional workspace system (saved layouts, editors, panels and context-sensitive tools).



Phase 1 persistence foundation (2026-12-22): RIW now writes a versioned v2 project document to IndexedDB, migrates the previous single-scene localStorage array and v1 RIW project shape, autosaves after a short debounce, flushes on document hide/pagehide, and keeps up to 20 recovery snapshots. Manual save creates a recovery checkpoint. The existing localStorage scene key remains as a compatibility fallback for older builds and browser tests. This is partial persistence infrastructure—not yet a complete crash-recovery interface, snapshot browser, portable backup/restore UX, multi-scene editor, or linked asset library. New schema/migration unit tests are present; latest-head GitHub Actions validation is pending.

### B. Modeling and mesh editing
- [x] Editable polygon meshes and vertex/edge/face selection.
- [x] Extrude, inset, bevel, edge subdivision and quad loop cut foundations.
- [x] Vertex/edge selection grow/shrink and topology-aware edge loop/ring selection.
- [x] Vertex Slide constrained foundation and signed edge slide on manifold quad strips.
- [x] Merge vertices by distance geometry operation and MCP exposure.
- [x] Selected-face triangulation, concave polygon ear clipping and normal/winding tools.
- [x] Mesh diagnostics for boundary/non-manifold edges, loose vertices and degenerate faces.
- [x] Remove loose vertices, proportional editing and touch transform snapping.
- [x] Coplanar edge dissolve, boundary-loop fill, bridge-loop, rectangular Grid Fill, Bisect, and face/vertex/edge deletion workflows are implemented with geometry validation and regression coverage.
- [x] Knife interactive workflow across a single convex planar face, connected coplanar convex patches, sampled curved polylines across coplanar faces, and connected folded planar convex faces. Includes touch/mouse sample tracking, live/pending previews, confirm/cancel, one undo step, UV interpolation, material/seam preservation, welded shared-edge transitions and topology validation. Full CI passed in run #939 (run ID 51105634479). Non-planar/warped and concave faces, ambiguous/corner transitions, face revisits, branching paths and arbitrary multi-cut networks remain unsupported. Axis-aligned Bisect and capped simple-loop cuts are implemented.
- [~] Transform workflow foundations: Global/Local orientation, axis constraints, degree-based numeric drafts with apply/cancel, batch duplication, and a visible 3D cursor pivot for numeric rotation/scale. Remaining: multi-object median/individual pivots, gizmo pivot attachment, interactive cursor placement, modal gizmo preview/cancel, snapping to vertices/edges/faces and duplication arrays.
- [ ] Advanced selection: shortest path, checker deselect, select similar, linked islands, sharp/material/normal criteria.
- [ ] Retopology tools, shrinkwrap workflows and surface snapping.
- [ ] Reliable mesh repair suite and non-manifold repair actions.
- [ ] Robust large-mesh operations with cancellation and progress reporting.

### C. Modifiers and procedural modeling
- [x] Ordered non-destructive modifier stack foundation with bounded stack.
- [x] Array and Mirror modifiers.
- [x] Bevel and Catmull–Clark subdivision modifiers with viewport/export evaluation.
- [x] Mirror seam merge controls and modifier safety limits.
- [~] Solidify foundation: thickness, offset, optional rims, shell generation, UV/material/seam retention and bounded validation; advanced parity still pending (self-intersection prevention, even-thickness correction, vertex weights and custom rim material).
- [ ] Weighted normals, smooth, decimate, remesh, weld and shrinkwrap modifiers.
- [ ] Curve, screw/revolve, skin, lattice and geometry deformation modifiers.
- [ ] Apply/reorder/duplicate modifier operations with predictable undo and save/export behavior.
- [ ] Procedural node graph system: node editor, sockets, typed values, evaluation graph, instancing and reusable groups.
- [ ] Geometry Nodes-like procedural modeling and asset scattering.

### D. UV editing and texture authoring
- [x] Face UV editing and UV island selection/transform.
- [x] Planar and seam-aware unwrap foundations.
- [x] UV island box selection, shelf packing, overlap diagnostics and curved projection.
- [x] Seam marking and boundary/seam edge selection.
- [x] Face-corner UV preservation across supported mesh operations.
- [ ] Full angle-based/conformal unwrap, pin/unpin, relax, stitch, weld and pack quality controls.
- [ ] Multiple UV maps per mesh and robust UV layer management.
- [ ] UDIM/tiled texture workflow (mobile-scoped, likely later phase).
- [ ] Texture painting, clone/brush tools, masks and paint layers.
- [ ] Image editor with crop, color correction and texture inspection.

### E. Materials and shading
- [x] PBR roughness/metalness controls and presets.
- [x] Per-face material slots and assignments.
- [x] Base color, roughness, metalness, normal and AO texture foundations.
- [ ] Opacity/transmission, emission, clearcoat and other practical material channels.
- [ ] Reusable material datablocks and linked material libraries.
- [ ] Node-based shader editor with procedural textures and reusable groups.
- [ ] Material preview modes, texture baking and shader diagnostics.

### F. Sculpting
- [~] Draw, inflate and smooth brush foundations; touch strokes interpolate samples and commit as one undo step.
- [ ] Full brush library: clay, clay strips, crease, scrape, flatten, pinch, grab, layer, mask and pose.
- [ ] Symmetry, radial symmetry, brush falloff curves, stabilizer and stroke settings.
- [ ] Masking, face sets, hide/show geometry and sculpt selection.
- [ ] Voxel remesh, dynamic topology and multiresolution sculpting with mobile budgets.
- [ ] Sculpt layers, detail management and high/low-poly workflow.

### G. Animation and rigging
- [ ] Timeline, frame range, playback and keyframe insertion.
- [ ] Transform animation, interpolation, Dope Sheet and Graph Editor.
- [ ] Drivers, constraints and animation actions/clips.
- [ ] Armatures, bones, inverse kinematics and pose mode.
- [ ] Weight painting, skinning, vertex groups and deformation testing.
- [ ] Shape keys / morph targets.
- [ ] Animation import/export and glTF clip management.

### H. Physics and simulation
- [ ] Rigid bodies, collision shapes, constraints and baking.
- [ ] Cloth and soft-body simulation.
- [ ] Particle systems and hair/strand workflows.
- [ ] Fluid/smoke simulation strategy, likely desktop/high-tier first.
- [ ] Mobile-safe simulation budgets, pause/resume, cache and deterministic playback.

### I. Lighting, camera and rendering
- [ ] Full camera settings: focal length, sensor, depth of field and multiple cameras.
- [ ] Point, spot, directional and area lights with shadow controls.
- [ ] World/environment lighting, HDRI, exposure and color management.
- [ ] Real-time preview quality tiers, shadow maps and reflection strategies.
- [ ] Offline/high-quality renderer strategy; progressive rendering and cancellation.
- [ ] Render layers/passes, compositing graph and post-processing.
- [ ] Render output formats, resolution presets and export queue.
- [ ] Mobile thermal/performance controls and safe defaults.

### J. Import, export and interoperability
- [x] Native RIW project JSON and GLB import/export foundation.
- [ ] Full glTF fidelity: hierarchy, materials, textures, cameras, lights, skins, animations and extensions.
- [ ] OBJ, STL, FBX strategy (licensing/technical feasibility), USD strategy and common interchange formats.
- [ ] Asset relinking, missing-file repair and packed asset management.
- [ ] Import validation, warnings, scale/orientation controls and batch conversion.
- [ ] Round-trip regression fixtures to detect data loss.

### K. Collaboration, assets and extensibility
- [ ] Asset browser, searchable library, tags, previews and favorites.
- [ ] Add-on/plugin architecture with permissions and version compatibility.
- [ ] Project collaboration and safe merge/conflict strategy.
- [ ] Cloud sync/backup only after privacy, cost and offline behavior are designed.
- [ ] Documentation, tutorials and sample projects.

### L. RIW AI Agent (after editor core is mature)
- [~] Authenticated local MCP server + WebSocket editor bridge; read-only scene inspection foundation.
- [x] Validated, undo-aware scene/object write tools and several mesh operations exposed through MCP.
- [x] MCP selection tools for edge loop/ring and merge-by-distance bridge tool.
- [ ] Run and verify the server on Android/Termux with the editor open.
- [ ] Secure remote transport; expose only authenticated `/mcp`, never public `/bridge` or `/health`.
- [ ] Verify a real ChatGPT MCP handshake and live scene inspection; do not assume a plan upgrade alone guarantees compatibility.
- [ ] Add operation previews, explicit approval for destructive actions, transaction receipts and reliable rollback.
- [ ] Agent planning: inspect scene/topology, propose steps, execute approved operations, validate results and report evidence.
- [ ] Permission tiers, audit log, rate limits, disconnect safety and recovery.
- [ ] Agent-assisted modeling workflows and reusable task recipes.

## 6. Mobile performance and release engineering
- [ ] Device-tier profiles with adjustable mesh/texture/viewport budgets.
- [ ] Adaptive resolution and frame-rate controls; pause expensive rendering when backgrounded.
- [ ] Instancing, LOD, frustum culling, geometry batching and draw-call budgets.
- [ ] Web Workers for heavy geometry, texture processing and import/export where supported.
- [ ] Memory accounting for geometry, textures, render targets and undo history.
- [ ] Undo history memory cap and safe cleanup of temporary data.
- [ ] IndexedDB/project storage strategy and large-file streaming.
- [ ] Offline PWA install/update and recovery behavior.
- [ ] Accessibility, Spanish/English localization, keyboard/mouse and touch parity.
- [ ] Automated performance benchmarks on representative 4 GB / 6 GB / high-tier devices.
- [ ] Release signing, privacy/security review, crash reporting policy, store packaging and staged rollout.

## 7. Extra UI tasks (not part of Blender-parity percentage)

Record visual/interface requests here, separately from core capability work:
- [ ] Panel rearrangements, toolbar placement and button relocation.
- [ ] Icons, labels, colors, typography, themes and visual polish.
- [ ] Context menus, shortcuts display and mobile navigation refinements.
- [ ] Customizable workspace layouts and personal UI preferences.

Only promote an item from this section into the core roadmap if it introduces a genuinely new editing capability or workflow.

## 8. Current implementation and validation notes

Current stack: React, TypeScript, Vite, Three.js / React Three Fiber / Drei, PWA, geometry kernel under `src/geometry`, editor in `src`, MCP server under `server`.

Current branch: `feat/uv-workflow-sculpt-batch`.  
Last fully validated head before the current cursor-placement change: `0293eac2e0d89a21d6bb26b1bfb4f230c76c8167` (3D cursor numeric pivot hardening).  
PR #17: open, draft, unmerged. Its current base is `feat/riw-ai-agent-foundation`.  
Other draft PRs #15 and #16 remain open/unmerged.  
`main` remains untouched.

Latest CI evidence:
- Numeric 3D cursor pivot head `0293eac2e0d89a21d6bb26b1bfb4f230c76c8167`: GitHub Actions run ID `51149915329` completed successfully, including TypeScript validation, geometry tests, production build and Android-sized browser smoke tests.
- The current interactive cursor-placement commits are newer than that validated head; their full CI run is pending and must pass before this feature is marked validated.
- Solidify head `63d7d89e3d879ff1eed2cf839b302c4fe6f21633`: GitHub Actions runs #953 and #954 also passed all automated checks.
- Knife surface-following milestone: run #939 passed all automated checks.
- Android-sized browser smoke tests are viewport automation only, not physical Android-device validation.
- This is not proof of a physical Android device test, Termux server startup or remote ChatGPT connection.

Key source areas:
- `src/App.tsx` — editor UI/state and MCP command handling.
- `src/geometry/mesh.ts` — mesh operations.
- `src/geometry/mesh.test.ts` — geometry regression tests.
- `src/editor/selection.ts` — topology-aware selection.
- `server/mcp-server.ts` and `server/mcp-server.test.ts` — MCP tools and server tests.
- `src/ai/mcp-bridge.ts` — browser/editor bridge.
- `PROJECT_LOG.md` — chronological implementation history.

## 9. Master priority board — 13 major workstreams

This is the fixed count of **13 major workstreams** still to complete or mature for RIW's broad Blender-like target. It is not a count of individual buttons, and it does not mean every item starts from zero: several already have working foundations. Keep this list as the single priority source; update checkboxes and evidence after each coherent phase. Execute in order unless a dependency or safety issue requires a change.

### P0 — Current editor foundations and modeling core
1. [~] **Project, scene and workspace system** — multi-scene, linked/reusable assets, asset browser foundation, robust autosave/crash recovery/version migration/backup, saved workspaces and panel/editor layouts.
2. [~] **Professional transform and interaction tools** — Global/Local orientation, X/Y/Z constraints, numeric draft/apply/cancel, batch duplication, and a visible 3D cursor used by numeric rotation/scale. Interactive placement is now implemented on mesh surfaces and the ground plane, with orbit controls suspended during placement. Remaining: gizmo pivot integration, multi-object pivot modes, geometry snapping targets and full modal transform parity.
3. [~] **Advanced mesh modeling, selection and repair** — shortest-path/checker/select-similar/linked selection; robust non-manifold repair; retopology, shrinkwrap and surface snapping; complex Knife path graphs and multi-cut topology; cancellable large-mesh operations.

### P1 — Geometry authoring systems
4. [~] **Modifier and procedural modeling suite** — extend Solidify beyond its first foundation; weighted normals, smooth, decimate, remesh, weld, shrinkwrap, curve/screw/skin/lattice/deformation; apply/reorder/duplicate modifier controls; then procedural node graphs, reusable groups and geometry scattering.
5. [~] **UV and texture authoring** — conformal/angle-based unwrap, pin/unpin, relax, stitch/weld, quality packing, multiple UV maps, tiled/UDIM strategy, texture painting, masks and image editor.
6. [~] **Materials and node-based shading** — complete practical PBR channels, reusable material datablocks/libraries, shader nodes, procedural textures, material preview, baking and diagnostics.
7. [~] **Sculpting system** — clay/crease/scrape/flatten/pinch/grab/layer/mask/pose brushes, symmetry, falloff/stabilization, masks/face sets, voxel remesh, dynamic topology, multires and sculpt layers.

### P2 — Production disciplines
8. [ ] **Animation and rigging** — timeline/keyframes, Dope Sheet/Graph Editor, actions/drivers/constraints, armatures, IK, weight painting, skinning, shape keys and glTF clips.
9. [ ] **Physics and simulation** — rigid bodies/collisions/constraints, cloth/soft bodies, particles/hair, fluid/smoke strategy, caches and mobile-safe deterministic controls.
10. [ ] **Camera, lighting and rendering** — full camera/lens/DOF, light types/shadows, HDRI/world/exposure/color management, real-time quality tiers, offline renderer, render layers/passes, compositing and export queue.
11. [~] **Interoperability and asset pipeline** — strengthen glTF round-trip fidelity for hierarchy/materials/textures/cameras/lights/skins/animation; OBJ/STL and feasible FBX/USD support; relinking, packed assets, batch conversion and regression fixtures.

### P3 — Shipping and extensibility
12. [~] **Asset ecosystem and collaboration** — searchable asset browser, tags/previews/favorites, add-on/plugin permissions and compatibility, project collaboration/conflict handling, offline-aware cloud sync/backup, tutorials and sample projects.
13. [~] **Mobile performance, release and RIW AI Agent readiness** — 4 GB/6 GB/high-tier device profiles, LOD/instancing/workers/memory accounting/undo caps/IndexedDB/offline PWA/accessibility/benchmarks/release gates; then secure Android MCP runtime, authenticated remote transport, ChatGPT handshake, explicit approvals, operation previews, rollback, audit log and agent planning. AI remote control remains gated on security and a real compatible client connection.

**Current execution order:** finish validating and hardening Solidify's bounded foundation; next take a cohesive modeling interaction/transform phase, then advanced mesh selection/repair, then continue down the numbered board. Do not jump to the remote AI Agent before editor-core safety and the required connection tests are ready.

**Progress rule:** overall Blender-like scope remains a conservative ~19% planning estimate. Do not increase it just because one modifier or a batch of UI controls lands; adjust only after meaningful coverage across complete workflows and disciplines.

---

## 10. Handoff protocol for every new chat

1. Read this file and the latest end of `PROJECT_LOG.md`.
2. Inspect GitHub: active branch, PRs, latest commit and Actions runs. Never assume the last chat's state is still current.
3. Confirm the correct repository is `joshuaarmandorivasrios-glitch/Riw-3d-studio-`; do not mix it with the user's other projects.
4. Continue on the authorized feature branch/PR. Do not merge or modify `main` without explicit approval.
5. Implement one coherent, tested feature slice at a time. Avoid pushing more commits while the latest CI is still running if doing so would cancel the run.
6. Update the relevant roadmap checkbox/notes and append a dated `PROJECT_LOG.md` entry with files, tests, evidence, limitations and next step.
7. Report the actual status and distinguish automated browser tests from physical Android tests.
8. Keep the user's core goal fixed: Blender-like capability, optimized for 4 GB minimum / 6 GB baseline / high-tier phones; UI-only requests stay in Extra UI tasks.

## 11. Session entry template

```md
## YYYY-MM-DD — Short feature name
- Goal:
- Implementation:
- Files:
- Tests / CI evidence:
- Limitations:
- Roadmap items updated:
- Next:
```


### Knife tool — interactive release
- Added a validated geometry operation for cutting one convex planar face along a chord between two boundary edges. Intersection vertices are inserted; face-corner UVs are interpolated; material indices and surviving UV seams are retained; topology is rebuilt and validated.
- Added pointer/touch drag capture in Face edit mode, a live dashed preview, a pending cut preview, and explicit confirm/cancel controls. Confirmation creates one undo-history entry; cancel and pointer-cancel leave geometry unchanged.
- Camera orbit is suspended during the active Knife gesture. Shared-edge faces, concave faces, multi-face strokes and multi-cut networks remain unsupported and are rejected rather than leaving T-junctions.
- Full GitHub Actions validation is required before marking the feature complete. Browser viewport checks are not physical Android-device validation.


### Knife validation correction — 2026-12-22
- The initial full CI run on the interactive Knife integration failed at TypeScript validation: the triangle-to-face mapper can return `null`, and the confirm handler was referenced before its declaration.
- Both source issues have been corrected on the active feature branch. The next full Actions run must pass before the Knife release is marked validated.
- Do not describe the current single-face Knife as Blender-equivalent: connected multi-face path traversal and multi-cut topology remain unimplemented.


### Knife tool — sampled multi-segment face strokes (in progress)
- Added a sampled polyline cut for one strictly convex face, with boundary-to-boundary endpoints, interior samples, UV interpolation, material retention, seam subdivision, immutable source data, topology validation, and bounded self-intersection/invalid-input rejection.
- The viewport captures up to 128 stroke samples and displays a live path preview with confirm/cancel and one undo-history commit. Straight strokes continue to use the connected coplanar convex-patch operation.
- Knife current scope: sampled curved paths across connected coplanar convex faces and surface-following paths across connected folded planar convex faces are implemented and passed full CI run #939. Remaining parity work includes non-planar/concave face support, robust branching/path-graph reconstruction, complex multi-cut networks and broader stress coverage. Do not describe this bounded implementation as full Blender Knife parity.


## 2026-12-22 — Knife surface-following milestone

- Validated in GitHub Actions run #939 (run ID 51105634479): TypeScript, geometry tests, production build and Android-sized browser smoke tests all passed.
- Supported paths: one-face straight/curved strokes; straight cuts through connected coplanar convex patches; sampled curved paths across coplanar convex faces; sampled surface-following paths across connected folded planar convex faces.
- Geometry safety: planar-face guard, adjacency and transition validation, bounded samples, source immutability, topology validation, one shared welded vertex per crossed shared edge, UV corner interpolation, material retention and seam subdivision.
- UI coverage: face-index tracking, live/pending stroke state, explicit confirm/cancel, undo integration and Android-sized E2E checks for Knife controls and safe cancellation.
- Not supported: warped/non-planar or concave faces, ambiguous/corner transitions, revisiting a face within one stroke, branching/non-manifold path networks and arbitrary multi-cut arrangements. Do not describe this as full Blender Knife parity.
- No physical Android device test is claimed. PR #17 remains open/draft/unmerged and main remains untouched.

## 2026-12-22 — Solidify modifier foundation
- [x] Solidify modifier integrated into the non-destructive modifier stack.
- [x] Thickness, offset, boundary rim toggle, UV/material retention, seam propagation and safety checks.
- [x] Geometry tests for open and closed meshes, one-sided offsets, disabled state and invalid settings.
- [ ] Advanced parity: self-intersection prevention, even-thickness correction, vertex-group weighting, custom rim material and complex non-manifold workflows.


### 2026-12-22 — 3D cursor pivot foundation
- Added a visible 3D cursor marker in the viewport with editable X/Y/Z coordinates in the numeric transform panel.
- Added Object Origin / 3D Cursor pivot selection. Numeric rotation and scale can now orbit the selected object's position around the cursor; direct position edits remain absolute.
- Kept transform changes as one undoable scene commit. Added Android-sized browser coverage for a 90-degree rotation around the cursor.
- Scope boundary: this first cursor pivot applies to numeric transforms on one selected object. Multi-object median/individual pivots, gizmo attachment to the cursor, click-to-place cursor and full modal gizmo preview remain pending.
- No physical Android-device test is claimed.


### 2026-12-22 — 3D cursor pivot numerical precision fix
- The duplicate-label E2E issue was resolved; the next browser run reached the rotation result and exposed harmless IEEE-754 residue (`1.1102230246251565e-16`) instead of exact zero.
- Pivot-computed coordinates now normalize values with absolute magnitude below `1e-10` to zero. The fix is intentionally limited to near-zero numerical noise.
- Await full latest-head CI before advancing the transform workstream.


### 2026-12-22 — Interactive 3D cursor placement (CI pending)
- Added an explicit **Place 3D cursor** viewport action. While active, tapping a visible mesh places the cursor at the exact world-space hit point; tapping empty viewport ground places it on the ground plane.
- Placement is a one-tap mode: it exits after a successful placement, does not change object selection, and temporarily suspends camera orbit so the touch gesture is not interpreted as navigation.
- Knife and Sculpt modes disable the placement control to avoid competing pointer workflows. Numeric cursor coordinates remain editable and are updated by viewport placement.
- Added an Android-sized Playwright regression test for ground-plane placement and the mode's automatic exit.
- The two source/test commits are newer than the last validated head; await a complete latest-head Actions run before calling this milestone verified. No physical Android device test is claimed.
- Next: attach the Transform gizmo to the cursor pivot without corrupting the object's world transform, then add snapping targets and modal preview/cancel.


- Cursor placement E2E follow-up: the first run showed the mobile transform panel overlays the center of the canvas, so Playwright's physical hit-tested `canvas.click()` could not reach it. The regression now dispatches a touch PointerEvent directly to the canvas at the same viewport coordinate, exercising React Three Fiber's raycast path without confusing panel hit-testing with the 3D placement behavior. The app still needs the full latest-head CI run.
