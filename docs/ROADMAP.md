# Roadmap

## Milestone 1 — Editor Foundation
- [x] Mobile-first dark interface
- [x] Interactive 3D viewport
- [x] Installable PWA manifest, app icons and offline app-shell/asset caching
- [x] Perspective, front, side and top camera presets with focus-selected-object control
- [x] Create primitive objects
- [x] Select objects and inspect scene
- [x] Edit transforms and base color
- [x] Hide/show and delete objects
- [x] Local scene persistence
- [x] GLB export
- [x] Automated GitHub CI typecheck, geometry tests and production build
- [x] Android-sized Playwright smoke tests for app loading, primitive creation, mesh-edit controls and GLB download
- [ ] Hands-on physical Android device verification of touch gizmo behavior, camera gestures and GLB export

## Milestone 2 — Editing workflow
- [x] Real transform gizmo attached to selected mesh (move/rotate/scale; commits to scene history on release)
- [x] Undo/redo command history (60-state bounded history)
- [x] Versioned JSON project save/open format
- [x] Duplicate and rename objects; scene hierarchy and visibility controls
- [x] Flat named collections, object assignment, grouped Outliner display and project JSON persistence
- [ ] Nested collections, collapse/expand groups and multi-object collection operations
- [x] Mesh edit mode for editable primitive meshes with face picking and selected-face highlighting
- [x] Face extrusion, inset and bevel operations connected to the editor and undo history
- [x] Correct raycast triangle-to-polygon mapping for face selection in non-indexed viewport geometry
- [x] Harden imported mesh validation against malformed structures, empty meshes, stale/unused edges and invalid UV/index data
- [x] Add pure geometry-kernel operations for moving vertex selections and subdividing shared edges with UV interpolation
- [x] Custom editable mesh rendering, topology validation on project import and GLB export
- [x] Vertex/edge/face selection modes with touch-friendly multi-vertex/multi-edge selection, axis translation and batch edge subdivision
- [x] Spatially hashed merge-by-distance welding with transitive clustering, compact topology, UV/material preservation and seam remapping
- [x] Linked vertex and edge component selection with multi-seed graph traversal
- [x] One-ring Grow and boundary-ring Shrink for vertex and edge selections
- [x] Constrained vertex slide along valence-two edge-chain tangents with UV/material/seam preservation and signed touch slider
- [ ] Full interactive edge slide with quad-strip constraints and continuous preview
- [x] Quad edge-loop cut through connected faces with UV interpolation and undo history
- [x] Multi-face selection with batch extrude, inset and bevel for non-adjacent faces
- [x] Non-destructive Array and Mirror modifier stack with evaluated viewport and GLB output
- [x] Mirror modifier automatically converts supported primitives into editable mesh data before adding the modifier
- [x] Base PBR controls for roughness and metalness, plus Matte/Metal/Plastic/Rubber presets
- [x] Basic per-face UV preview and numeric corner-coordinate editing
- [ ] UV unwrap/seam tools, reusable material library, texture slots and texture painting
- [x] Import GLB files as editable meshes, preserving transforms and basic PBR material values; export/import round-trip verified
- [ ] Full glTF JSON import with external resource resolution, skinning and morph targets
- [x] Add image reference planes from PNG/JPEG/WEBP/GIF files, with transform controls, project JSON persistence and GLB export
- [x] Multi-view reference planes with front/side/rear/top/interior category and placement presets
- [ ] Reference alignment guides, image scaling calibration and synchronized view overlays

## Milestone 3 — AI/MCP
- [ ] MCP server with tools for inspect/create/update/delete/transform/material/export
- [ ] Live operation events and viewport sync
- [ ] Project checkpoints and rollback
- [ ] Context memory shared by authorized AI clients
- [ ] ChatGPT and Claude client setup guides

## Milestone 4 — Account and cloud
- [ ] Google OAuth
- [ ] Cloud project storage and version history
- [ ] Per-project access control and device sync
- [ ] Secure credential handling

## Milestone 5 — Advanced creation
- [ ] Vehicle construction workflow
- [ ] Architecture and city procedural tools
- [ ] Asset/reference browser with source and license metadata
- [ ] LOD, instancing and scene chunking
- [ ] Desktop workspace and expanded PWA update UX

## Blender study track
- [x] Identify BMesh topology model and Mesh storage model as primary geometry-kernel references
- [x] Define RIW's own mesh topology schema (vertices, edges, faces, per-corner UVs)
- [x] Add topology validation, edge rebuilding and a closed box mesh generator
- [x] Implement immutable face extrusion in the geometry core with post-operation validation
- [x] Connect custom mesh data to the viewport, project format, undo stack and GLB export
- [x] Add face picking, extrusion, inset and bevel controls to the editor UI
- [x] Add inset and bevel commands
- [x] Add loop cut command
- [x] Add deterministic non-destructive Array modifier with local-axis offsets, enable/disable, count and offset controls
- [x] Add non-destructive Mirror modifier with X/Y/Z reflection, optional seam merge and merge-distance controls
- [x] Non-destructive Bevel and Catmull–Clark Subdivision modifiers with bounded levels, editable source mesh, viewport/GLB evaluation, and per-corner UV interpolation
- [x] Preserve marked UV seam metadata through Mirror and multi-level Catmull–Clark Subdivision
- [ ] Study dependency-graph invalidation for efficient modifier updates


## Validation infrastructure
- The CI workflow targets Ubuntu 22.04 and runs typecheck, geometry tests, production build and Playwright browser smoke tests at an Android-sized viewport.
- The validation workflow has completed successfully on a public-repository hosted runner; see the project log for the run and commit.
- A separate manual runner probe is available at `.github/workflows/runner-probe.yml` to distinguish hosted-runner/account availability from source-code failures.
- CI success does not replace hands-on Android interaction, touch-gizmo and GLB export verification; those checks remain open.
