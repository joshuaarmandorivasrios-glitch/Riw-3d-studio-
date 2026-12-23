# RIW 3D Studio — Architecture

## Product shape
Mobile-first PWA/editor with a desktop layout planned as a responsive expansion. The browser renderer is Three.js via React Three Fiber; it is not by itself a full Blender-equivalent modeling kernel.

## Core layers
- **Editor UI:** React components, responsive panels, touch interactions.
- **Viewport:** Three.js scene graph, cameras, lights, render loop, picking and controls.
- **Geometry:** primitive and mesh operations; editable polygon loops are the source of truth for topology, while Three.js buffers are generated for display/export. Sculta adapter is optional and isolated behind an engine interface.
- **Materials:** per-object PBR base color, roughness and metalness; planned reusable material assets and texture/UV workflows.
- **Project model:** versioned scene document, object IDs, transforms, materials, references and metadata.
- **Persistence:** local autosave first, then authenticated cloud sync.
- **AI bridge:** remote MCP server with validated tools; ChatGPT and Claude are independent clients.
- **Context store:** per-user/project instructions, decisions, asset references, conversation summaries and operation history.

## Identity and context
Google OAuth identifies a RIW user. ChatGPT and Claude do not share their private chat histories through Google login. Instead, each authorized MCP client reads/writes a common RIW project context with explicit permissions.

## MCP safety
Use a narrow allowlist of editor operations, schema validation, bounded numeric inputs, per-user authorization, rate limits, operation audit log, undo/checkpoints and sandboxed file access. Never expose arbitrary shell or unrestricted filesystem tools.

## Sculta
Sculta is evaluated as an optional geometry/export engine adapter, not assumed to be the whole editor. Its GPL-3.0-or-later license requires a deliberate distribution/compliance decision before bundling or modifying its source in a shipped product.

## Performance
Keep the editor usable on mid-range Android: cap device pixel ratio, use instancing and LOD for large scenes, lazy-load heavy panels, and provide a WebGL fallback where WebGPU is unavailable.
## Blender-inspired engineering references
- Study Blender's `Mesh` and `BMesh` separation: compact array-oriented mesh storage for evaluation/rendering, plus a topology-editing representation for local vertex/edge/face operations.
- Keep RIW's editor tools separate from the geometry kernel. UI actions should call typed, reversible geometry commands rather than mutate renderer objects as the source of truth.
- Study Blender's dependency graph as a model for invalidation and ordered evaluation of modifiers, constraints and generated assets.
- Treat Blender source as GPL-licensed reference material. Prefer independently implemented behavior and compatible third-party libraries unless a deliberate GPL distribution strategy is approved. Track provenance and licenses for any copied code.


## Editable mesh kernel contract
- `MeshData` is the editor-owned topology source: positions, undirected edges, polygon loops, per-corner UVs and material indices.
- UI tools call pure operations that return a new validated `MeshData`; the renderer triangulates polygon loops into non-indexed Three.js buffers.
- Project JSON stores the editable topology, and GLB export evaluates it into renderable triangles. The editor must not treat transient Three.js buffers as the authoritative topology.


## Multi-face operation safety
- Multi-face extrude, inset and bevel are composed from pure single-face operations in descending source-face index order.
- These batch operations currently accept only non-adjacent faces. Shared-edge selections are rejected explicitly to avoid overlapping generated side geometry until a topology-aware connected-region implementation is added.
- Face highlighting is derived from the selected polygon loops and is not stored in the project document; selection state remains editor-only.


## Multi-edge editing
- Batch edge subdivision stores selected edges as stable endpoint pairs before applying operations. It resolves each pair against the updated edge list after each split because edge indices are not stable across topology rebuilds.
- Adjacent selected edges are supported; every affected face loop receives midpoint vertices and interpolated corner UV coordinates.
- Loop Cut is restricted to a single selected edge until multi-path loop-cut conflict handling is implemented.


## Viewport camera controls
- The viewport camera rig uses the active Drei OrbitControls instance and changes the camera position and orbit target for perspective, front, side and top presets.
- Focus Selected updates the orbit target to the active object's scene position while preserving viewing distance.
- Top view sets a non-parallel camera up vector to keep orbit controls stable.


## PWA and offline behavior
- Production builds register the first-party service worker at `/sw.js` with root scope.
- The worker precaches the application shell and manifest/icons, uses network-first navigation with cached-shell fallback, and cache-first delivery for same-origin build assets with background refresh.
- Local scene autosave remains browser storage. Offline support does not imply cloud synchronization or cross-device project sync.


## GLB import pipeline
- Binary GLB files are parsed with Three.js GLTFLoader, then each static mesh is converted into RIW-owned polygon topology.
- World transforms are decomposed into RIW object transforms; the first material slot contributes base color and basic roughness/metalness values.
- Imported mesh geometry is cloned before conversion. Skinned meshes and unsupported/invalid mesh data are skipped rather than inserted as non-editable transient renderer objects.
- Current limits: 50 MB per file and 100 imported meshes. External-resource glTF, skinning, morph targets, texture maps and advanced material graphs are not yet supported.

- The browser integration suite verifies a binary GLB can be exported, read from the download stream and re-imported into the same scene as editable mesh data.


## UV editing
- UV coordinates are stored per face corner, not per shared mesh vertex, so adjacent faces can maintain independent seams.
- The basic UV editor previews one selected polygon and commits numeric U/V edits through the immutable `setFaceUVs` geometry operation.
- Automatic UV unwrap, seam marking, texture slots, image texture authoring and painting are not implemented yet.


## Multi-view image references
- Reference planes carry a `referenceView` category: front, side, rear, top or interior.
- Each category supplies a default plane transform to place the image around the modeling origin; users can further align it through ordinary object transforms.
- Category metadata is persisted with the scene item and project JSON. Alignment guides and calibrated orthographic overlays are not implemented yet.


## Scene collections
- Each scene item carries an optional `collection` string, normalized to `Scene` for legacy project data.
- The Outliner groups items by collection and allows moving the active object to a newly named collection; the inspector can assign an existing collection.
- Collection names and memberships are part of the RIW project JSON and are checked during import.
- Current implementation is flat; nested collection trees and batch operations are deferred.


## Non-destructive modifier evaluation
- Object modifiers are stored separately from source mesh topology and evaluated deterministically at render/export time.
- The initial `Array` modifier expands local-space offsets along X, Y or Z, with bounded count and offset values.
- Multiple Array operations compose in stack order; the evaluator caps output at 2,000 instances to protect mobile performance.
- Viewport copies remain part of the same scene object. GLB export bakes the evaluated instances into separate mesh nodes.
- The modifier stack currently contains Array only; additional geometric modifiers will be introduced with dedicated kernel tests.


## Non-destructive modifiers
- Scene objects can store a bounded modifier stack in project data.
- Array modifiers generate bounded local-space instance offsets and are evaluated in the viewport and GLB export.
- Mirror modifiers operate on editable polygon topology, reflect vertices and face loops across a local axis, optionally merge vertices on the mirror plane, and validate the generated mesh.
- Modifier evaluation does not overwrite the source mesh; mesh-edit mode continues to expose the original editable topology.
- Current supported modifiers: Array, Mirror and Bevel. Subdivision remains planned.
- The stack is limited to eight entries, modifier IDs must be unique, and the UI supports immutable up/down reordering through scene history.
- Array evaluation is bounded to 2,000 generated instances. Mesh modifiers are evaluated in stored stack order, and the same evaluated mesh data is used by viewport rendering and GLB export.


## Modifier UV seam propagation
- Mirror evaluation carries each marked source edge to its reflected counterpart when that edge exists in the evaluated topology.
- Catmull–Clark subdivision splits each marked seam edge at its generated edge point and records both child edges for the next level.
- Per-face-corner UV values remain independently interpolated; seam metadata is editor-owned and survives modifier evaluation without welding UV corners.
- This is not a weighted crease system: explicit crease/sharpness weights and Blender's full edge attribute model remain future work.
