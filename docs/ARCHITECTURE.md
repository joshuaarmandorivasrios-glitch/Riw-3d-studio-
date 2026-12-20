# RIW 3D Studio — Architecture

## Product shape
Mobile-first PWA/editor with a desktop layout planned as a responsive expansion. The browser renderer is Three.js via React Three Fiber; it is not by itself a full Blender-equivalent modeling kernel.

## Core layers
- **Editor UI:** React components, responsive panels, touch interactions.
- **Viewport:** Three.js scene graph, cameras, lights, render loop, picking and controls.
- **Geometry:** primitive and mesh operations; Sculta adapter is optional and isolated behind an engine interface.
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