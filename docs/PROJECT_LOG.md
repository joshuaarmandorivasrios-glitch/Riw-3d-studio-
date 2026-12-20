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


## 2026-12-20 — Editing workflow milestone
- Added bounded 60-state undo/redo history for scene edits.
- Added duplicate and rename operations for objects.
- Added a versioned RIW JSON project file format with import validation and project name persistence in the file.
- Added project open/save controls and retained GLB model export.
- Made visibility toggles participate in undo history.
- Added mobile-oriented controls for these workflows.
- Build and device testing remain pending; do not treat this milestone as validated until npm typecheck/build and hands-on mobile checks pass.


## 2026-12-20 — Blender architecture study and transform gizmo
- Reviewed official Blender developer documentation for Mesh, BMesh and code layout; documented the separation between persistent mesh storage, topology editing, editor tools and dependency evaluation.
- Added a selected-object transform gizmo with Move, Rotate and Scale modes; transform values are committed back into the RIW scene and undo/redo history when the gizmo drag ends.
- Added mobile-accessible gizmo mode controls.
- Removed an accidental duplicate Duplicate Object button found during source inspection.
- Not yet build-tested. Drei TransformControls behavior and mobile touch interaction still require device verification.


## 2026-12-20 — Image reference foundation
- Added image-reference planes to the scene from local PNG, JPEG, WEBP and GIF files (2 MB per image guard for browser storage safety).
- Reference planes preserve the source image aspect ratio, can be selected and transformed with the existing gizmo, and are included in versioned RIW project JSON and GLB export.
- Added import validation for embedded reference image data and a mobile-friendly Create-sheet entry point.
- This is the first reference-image layer only; multi-view boards, reference alignment tools, model-image matching and AI-assisted reconstruction remain planned.
- Build/typecheck and Android runtime checks are still pending; this feature is not marked tested.


## 2026-12-20 — Editable mesh kernel foundation
- Added `src/geometry/mesh.ts` with RIW-owned mesh topology types for vertices, undirected edges, polygon face loops and per-corner UVs/material indices.
- Added topology validation, unique edge rebuilding, a validated six-face box mesh generator and immutable face extrusion that generates side quads and validates the result.
- This is geometry-kernel groundwork, not yet connected to the visible editor: custom mesh rendering, face selection, UI extrusion, undo integration, inset, bevel and loop cut remain future tasks.
- Typecheck/build and runtime verification are pending.


## 2026-12-20 — Interactive mesh editing milestone (in progress)
- Connected RIW's editable polygon mesh data to the Three.js viewport and GLB exporter.
- Added face picking and selected-face highlighting in mesh edit mode for cube-based meshes.
- Added editor controls for face extrusion, inset and bevel; operations create new mesh data and enter the existing bounded undo/redo history.
- Added Vitest and geometry-kernel tests for box topology, extrusion, inset, bevel, triangulation and invalid topology handling.
- Added mesh-data validation to imported RIW project files and mobile/desktop styling for the edit controls.
- This is not the full editing milestone yet: edge/vertex selection, loop cut, grouping/collections, modifier stack, material library and GLB import remain outstanding. CI and real Android touch testing are still required.


## 2026-12-20 — Primitive mesh conversion and PBR material controls
- Mesh edit mode now converts all built-in solid primitives (cube, sphere, cylinder, cone, torus and plane) into RIW editable triangle/face-loop topology; image reference planes remain non-editable guides.
- Added base PBR roughness and metalness controls, plus Matte, Metal, Plastic and Rubber presets, persisted in the RIW project and used in GLB export.
- Mesh editing remains in progress: edge/vertex selection, loop cut, grouping/collections, reusable material assets, texture slots and GLB import are not complete.
- CI has been unreliable/inaccessible through the current log retrieval path; a diagnostic artifact workflow was added so the next run can expose install/typecheck/test/build logs. Do not mark this phase as validated until the checks and Android interaction pass.


## 2026-12-20 — Face picking correctness fix
- Corrected the mapping between Three.js raycast triangle indices and RIW polygon face IDs. The viewport uses non-indexed geometry, so a triangle index must resolve through the first vertex entry for that triangle rather than directly indexing the per-vertex face-ID array.
- Added a small geometry helper and regression tests for first/second triangle mapping plus invalid indices.
- GitHub Actions runs were triggered for these commits; recent runs were still queued at the time of this log update. Build, typecheck, tests and Android touch behavior remain unverified until a successful run and device test are observed.


## 2026-12-20 — Mesh validation hardening
- Hardened the editable mesh validator so malformed project data is rejected as a validation result rather than causing unsafe property access.
- Validation now checks required arrays, non-empty mesh structure, vertex coordinates, edge indices/duplicates, face loops, UVs, material indices, missing face edges and unused/stale edges.
- Added regression tests for malformed and empty mesh documents and stale edges. Automated CI and Android testing are still pending; this work is not marked as fully validated.


## 2026-12-20 — CI runner investigation
- Inspected the latest GitHub Actions workflow-run and job records after repeated failures. The failed jobs report an empty `steps` array, `runner_id: 0`, and no runner name; the job log download endpoint returns a missing-blob response and no diagnostic artifact is published.
- This indicates the current runs are failing before a usable runner/step log is available, so the failure cannot be attributed to TypeScript, Vitest or Vite from the available evidence.
- Do not treat the project as validated. Keep local/device checks pending until GitHub provisions a runner and exposes step results, or the project can be tested from the user's Termux checkout at the agreed phase boundary.


## 2026-12-20 — Vertex and edge kernel operations
- Added immutable `moveVertices` for validated multi-vertex translation.
- Added `splitEdge`, which inserts a shared midpoint into every incident face loop and interpolates face-corner UVs before rebuilding the unique edge set.
- Added tests for non-mutation, shared-face propagation, UV-safe topology validation and invalid selections.
- At the time of this entry the UI exposed face-level editing only; the later viewport-controls entry below supersedes that status.


## 2026-12-20 — Viewport vertex and edge editing controls
- Added vertex, edge and face selection modes to the mesh-edit panel.
- Vertex mode renders selectable point handles; selected vertices can be translated along +Y and the operation is recorded in scene history.
- Edge mode renders selectable topology edges; the selected edge can be subdivided, with the geometry kernel updating both incident face loops.
- Added responsive styling for the three selection modes. Full transform gizmos, multi-select and touch ergonomics remain unverified pending a successful build and Android test.


## 2026-12-20 — Isolating GitHub Actions startup failures
- Changed the validation workflow to use a pinned Ubuntu 22.04 image, explicit read-only repository permissions, no npm cache/lockfile assumptions, and direct visible validation steps.
- Added a minimal independent runner probe. Both the full validation workflow and the probe fail before any step executes; GitHub reports `runner_id: 0`, blank runner name and an empty `steps` array. This reproduces independently of checkout, npm, TypeScript, Vitest or Vite, so it is not a source-code compilation error.
- The manual probe is retained for a later retry after hosted-runner availability is restored. It no longer runs on every push, avoiding duplicate jobs.
- The current evidence points to hosted-runner/account availability or Actions billing/usage configuration. Repository file changes cannot override an account-level runner restriction. Do not mark the phase complete while this remains unresolved.


## 2026-12-20 — CI recovery, TypeScript fixes and vendor chunking
- The repository was switched to public by the owner, and GitHub Actions successfully provisioned a hosted runner again.
- Fixed the nullable Three.js raycast face index guard and changed the face-edit command handlers to function declarations so they are available before the panel JSX references them.
- Successful validation run: `50672399794` passed TypeScript validation, all 13 geometry tests and the Vite production build.
- Split the application, React, icons, Three.js core, React Three Fiber and Drei dependencies into separate build chunks to reduce the main application chunk and improve cacheability.
- Successful validation run after bundle splitting: `50672522471` passed TypeScript validation, all 13 geometry tests and the production build. The Three.js core chunk remains 724.03 kB raw / 187.09 kB gzip; this is a known performance target, not a build failure.
- A lightweight scan of the current public source/docs files found no obvious private-key, GitHub-token, API-key or JWT patterns. This is not a substitute for GitHub's full secret scanning/history review.
- The CI portion is validated. Hands-on Android touch behavior, transform gizmo use and GLB export still need device verification before the full editing milestone can be closed.


## 2026-12-20 — Android-sized browser smoke tests
- Added Playwright and an Android-sized Chromium project to the validation workflow.
- Added smoke coverage for editor startup, primitive creation, access to vertex/edge/face editing controls, and binary GLB download.
- Fixed test discovery so Vitest only runs geometry unit tests and Playwright owns the dedicated `.e2e.ts` suite.
- Fixed a strict-locator ambiguity in the mobile test by targeting the visible mobile-panel hint.
- Successful end-to-end validation run: `50673225564`. TypeScript validation passed, all 13 geometry tests passed, the production build passed, and all 3 Android-sized browser tests passed.
- Browser emulation is not a substitute for testing on the actual Android phone. Physical touch-gizmo, orbit/pinch gestures and device GLB export remain to be checked before closing the complete editing milestone.


## 2026-12-20 — Quad edge-loop cut
- Added immutable `loopCutEdge` to follow the opposite edge across connected quad faces, stopping at a boundary or non-quad face.
- The operation interpolates vertex positions and per-corner UVs, splits crossed quads into two quads, rebuilds unique edges and validates the resulting topology.
- Added an Edge-mode Loop cut command alongside Subdivide edge; the operation is committed through the scene history.
- Added regression tests for closed-loop topology, off-center interpolation, source immutability and invalid parameters.
- Successful validation run: `50673657839` passed TypeScript, all 15 geometry tests, production build and all 3 Android-sized browser smoke tests.
- Physical Android touch-gizmo and camera-gesture verification remains open; the browser viewport tests are emulation only.


## 2026-12-20 — Touch-input browser verification
- Updated the Android-sized Playwright flows to use actual touch `tap()` interactions for creation, mesh mode selection and GLB export, rather than mouse clicks.
- Added a viewport canvas visibility and size assertion.
- Successful validation run: `50673987453` passed TypeScript, all 15 geometry tests, production build and all 3 Android-sized touch/browser tests.
- This remains browser-level touch emulation; final physical-device checks are still pending.


## 2026-12-20 — Multi-vertex selection and axis movement
- Added additive vertex selection: tap additional vertices to add them, tap a selected vertex again to remove it; Shift+tap also toggles selection on desktop.
- Added a shared selection-state helper with unit tests for replace, add, remove and invalid indices.
- Replaced the single-vertex +Y-only action with six axis movement controls (±X, ±Y, ±Z), moving all selected vertices by 0.25 local units per action.
- All edits continue through immutable mesh operations and the scene undo history.
- Successful validation run: `50674344006` passed TypeScript, geometry/editor unit tests, production build and all 3 Android-sized browser tests after the multi-selection changes. Successful validation run: `50674527655` passed TypeScript, all 18 unit tests, production build and all 3 Android-sized browser smoke tests, including visibility of the six axis movement controls.


## 2026-12-20 — Multi-face mesh editing
- Added touch/Shift-toggle selection for multiple polygon faces, with simultaneous viewport highlighting.
- Added batch extrude, inset and bevel for independent faces. Operations process original face indices in descending order so earlier face IDs remain stable during evaluation.
- Added a topology safety guard that rejects adjacent face selections for these independent operations rather than generating overlapping side walls.
- Selected-face overlay is excluded from raycasting so taps reach the underlying editable mesh and can toggle selected faces off.
- Successful validation run: `50674945591` passed TypeScript, all 21 unit tests, production build and all 3 Android-sized browser smoke tests.


## 2026-12-20 — Multi-edge selection and batch subdivision
- Added touch/Shift-toggle selection for multiple edges with simultaneous viewport highlighting and wider line hit targets.
- Added a batch subdivision operation that remembers original selected edges by endpoint identity, then resolves each edge again after previous splits change edge-list indices.
- Adjacent selected edges can be subdivided together; each shared face loop receives all relevant midpoint vertices and interpolated UVs.
- Loop Cut remains available only when exactly one edge is selected, preventing ambiguous overlapping loop paths.
- Geometry tests cover batch subdivision, stable endpoint resolution, source immutability and invalid selections. Browser tests cover the mobile multi-edge controls.


## 2026-12-20 — Multi-edge editing validation
- Completed touch/Shift-toggle multi-edge selection, batch subdivision by stable endpoint identity and wider viewport line targets.
- Loop Cut remains intentionally limited to one selected edge; multi-edge subdivision supports adjacent selected edges.
- Successful validation run: `50675321075` passed TypeScript, all 23 unit tests, production build and all 3 Android-sized browser smoke tests.
- The browser suite verifies that multi-edge selection controls are reachable in the Android-sized layout. Actual phone touch feel and camera/gizmo behavior still require hands-on device testing.


## 2026-12-20 — Viewport camera presets and focus
- Added Perspective, Front, Side and Top camera presets to the viewport toolbar.
- Added Focus Selected to move the orbit target to the active object's position while preserving the selected camera orientation and current viewing distance.
- Top view adjusts camera up orientation to avoid the vertical-axis singularity.
- Added Android-sized browser checks for all four view controls and focus action.
- Successful validation run: `50675603816` passed TypeScript, all 23 unit tests, production build and all 3 Android-sized browser smoke tests.
- Camera behavior is browser-emulated; physical Android orbit/pinch and view-preset ergonomics remain pending device verification.


## 2026-12-20 — Installable PWA and offline shell
- Added a standalone RIW 3D Studio web app manifest with app identity, theme colors, orientation and SVG any/maskable icons.
- Added a production service worker that precaches the app shell, caches same-origin hashed assets, serves navigation network-first and falls back to the cached shell offline.
- Registered the service worker only in production builds and linked manifest, favicon and Apple touch icon metadata.
- Added an Android-sized browser test that verifies manifest metadata, active service worker registration, a controlled reload and successful offline reload.
- Successful validation run: `50676048017` passed TypeScript, all 23 unit tests, production build and all 4 Android-sized browser tests, including offline reload.
- Offline browser validation does not yet verify cloud sync (not implemented) or physical Android install prompts across manufacturers.


## 2026-12-20 — GLB model import
- Added local GLB import from the Create sheet, with a 50 MB file limit and a 100-mesh scene limit.
- Each imported mesh becomes a normal RIW scene object with editable polygon topology, world transform, visibility and basic PBR base color/roughness/metalness.
- Geometry is cloned and converted into RIW-owned mesh topology; the imported source scene is not retained as a live Three.js object.
- Invalid/unconvertible meshes are skipped individually; the importer reports how many valid meshes were added.
- Added a generated minimal GLB fixture and an Android-sized browser test that imports it and enters mesh-edit mode.
- Successful validation run: `50676359576` passed TypeScript, all 23 unit tests, production build and all 5 Android-sized browser smoke tests.
- Current importer intentionally handles binary GLB only. External-resource .gltf, textures, skinning, morph targets and advanced material graphs remain future work.


## 2026-12-20 — GLB round-trip validation
- Added a browser round-trip test that exports the active editor scene to a binary GLB, reads the download bytes and imports the generated file back into the same scene.
- Successful validation run: `50676548958` passed TypeScript, all 23 unit tests, production build and all 6 Android-sized browser tests, including GLB import, export and round-trip.


## 2026-12-20 — Per-face UV editor
- Added an immutable geometry-kernel operation for editing per-corner UV coordinates on an individual polygon, with finite-value and corner-count validation.
- Added a 2D UV polygon preview and numeric U/V controls for each selected face corner.
- UV changes flow through the same scene history and project mesh data, preserving other faces' UVs and shared vertex topology.
- Added unit coverage for immutable updates and invalid UV data; Android-sized browser coverage verifies the UV editor prompt in face-edit mode.
- Successful validation run: `50677094420` passed TypeScript, all 25 unit tests, production build and all 6 Android-sized browser tests.
- This is basic per-face coordinate editing only; automatic unwrap, seam marking, texture slots and texture painting remain future work.


## 2026-12-20 — Multi-view image reference board
- Added reference-view categories: Front, Side, Rear, Top and Interior.
- Each category places the image plane with a matching orientation and starting position around the scene, while retaining transform controls for manual alignment.
- Reference category is stored in the scene item/project JSON and shown in the object inspector.
- Added an Android-sized browser test that uploads a PNG under the Side category and verifies the created reference label.
- Successful validation run: `50677438706` passed TypeScript, all 25 unit tests, production build and all 7 Android-sized browser tests.
- Reference alignment guides and calibration overlays remain future work.


## 2026-12-20 — Named scene collections
- Added flat named collections to organize objects and reference planes in the Outliner.
- Objects can be moved into a named collection from the mobile scene hierarchy; the inspector also allows reassignment among existing collections.
- New primitives default to Scene, image references to References, and imported GLB objects to Imported.
- Collection membership is stored with scene objects, survives local save and RIW project JSON export/import, and is validated on import.
- Added an Android-sized Playwright test for moving the selected object into a new collection.
- Successful validation run: `50690709458` passed TypeScript, all 25 geometry/unit tests, production build and all 8 Android-sized browser tests.
- This milestone provides flat grouping; nested collections, collapse/expand and batch collection operations remain future work.


## 2026-12-20 — Non-destructive Array modifier
- Added a deterministic modifier evaluator that expands an object's local-space instance offsets without mutating its source mesh.
- Added an Array modifier with count, X/Y/Z axis, offset and enable/disable controls in the mobile and desktop properties panels.
- Viewport instances remain part of one editable scene object; modifier data is preserved in local scene storage and RIW project JSON.
- GLB export evaluates the modifier stack and writes each generated instance into the exported scene; the browser test exports and reimports the result to verify all instances.
- Added geometry-kernel tests for axis offsets, disabled modifiers, multi-modifier composition, malformed settings and a 2,000-instance safety cap.
- Successful validation run: `50691632458` passed TypeScript, all 29 unit tests, production build and all 9 Android-sized browser tests.
- Current stack supports Array and Mirror; Bevel and subdivision modifiers remain future work.


## 2026-12-20 — Non-destructive Mirror modifier and mobile export
- Added a Mirror modifier for editable mesh topology with X/Y/Z axis selection, optional seam merging and configurable merge distance.
- Mirror evaluation creates a new validated mesh and preserves the source topology; the viewport displays evaluated geometry outside mesh-edit mode.
- GLB export evaluates Mirror geometry before exporting, and the mobile Tools panel now exposes GLB export directly.
- Added geometry tests for mirrored topology, source immutability, disabled modifiers and invalid merge settings.
- Added Android-sized browser coverage for adding a Mirror modifier, changing its axis and exporting the evaluated model.
- Successful validation run: `50693151066` passed TypeScript validation, all 31 unit tests, production build and all 10 Android-sized browser tests.
- Physical Android touch/gizmo and export verification is still required; browser emulation does not replace testing on the actual phone.


## 2026-12-20 — Mirror setup workflow (implementation part 1)
- Added a shared primitive-to-editable-mesh conversion helper and reused it in Mesh Edit mode.
- Mirror can now be added directly to supported primitives from the modifier panel; conversion and modifier creation are committed together as one scene update.
- Kept reference images excluded from mesh modifiers and retained duplicate-modifier guards.
- Added Android-sized browser coverage for direct primitive conversion, Mirror axis selection and seam merge toggling.
- Successful validation run: `50694517179` on commit `a9f3fdd19d4a3b4325c6914d9e0de70fc7773890`; TypeScript validation, geometry tests, production build and all Android-sized browser tests passed.
- This closes the implementation slice; the next slice can focus on modifier workflow polish and stack behavior before the dedicated validation pass.


## 2026-12-20 — Modifier stack workflow (implementation part 2)
- Added explicit up/down controls to reorder modifiers in the active object's non-destructive stack; boundary controls are disabled and moves preserve the source stack until committed through scene history.
- Added a pure immutable stack-reorder helper with unit coverage for order changes, boundaries, missing IDs and source immutability.
- Hardened both mesh and instance evaluators against duplicate modifier IDs before evaluating untrusted project data.
- Existing Array, Mirror and Bevel evaluation and GLB export paths remain in place; dedicated end-to-end validation and real Android checks are still required in part 3.


## 2026-12-20 — Modifier validation pass (implementation part 3)
- Reviewed the first pull-request CI run: TypeScript, all 35 unit tests and the production build passed; one browser test failed because its locator selected the hidden desktop modifier panel instead of the visible Android panel.
- Corrected the browser test to scope assertions to the visible mobile panel and expanded it to verify modifier reordering plus Undo/Redo restoration.
- Added an Android-sized GLB export/import round-trip test for evaluated Mirror geometry.
- The corrected full CI run is pending. Physical Android device checks remain separate from browser emulation and must be performed before declaring the entire phase fully verified.
