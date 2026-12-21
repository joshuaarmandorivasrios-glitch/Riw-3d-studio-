# RIW 3D Studio · ChatGPT MCP bridge

This branch introduces an authenticated MCP connection with scene inspection, controlled scene editing, mesh modeling, material/UV controls, project save/export and history controls.

## Architecture

- The React editor opens a local WebSocket connection to `ws://127.0.0.1:8787/bridge`.
- The Node MCP service exposes a Streamable HTTP endpoint at `/mcp`.
- MCP tools ask the open editor for scene information over the local WebSocket.
- The MCP HTTP endpoint requires a Bearer token. The service binds to loopback by default.
- No scene data is sent anywhere until an MCP client calls an inspection tool.

## Termux setup

Use Node.js 24 or newer (the MCP SDK v2 runtime requirement) and npm. From the project directory:

```sh
npm install
export RIW_MCP_TOKEN="$(node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))")"
npm run mcp
```

Keep this process running. In another Termux session, start the editor:

```sh
npm run dev -- --host 0.0.0.0
```

Open the editor in the browser on the same Android device. The header should show **AI LINKED** once the local WebSocket connects. If the MCP server is not running, the editor remains usable and shows **AI OFFLINE**.

## MCP tools

- `riw3d_connection_status`: reports whether the editor's local bridge is connected.
- `riw3d_scene_inspect`: reads object names, IDs, visibility, transforms, material base colors, topology counts, modifier summaries, selection and viewport counters.
- `riw3d_project_save`: writes the current scene snapshot to the editor device's `localStorage` and returns a save receipt.
- `riw3d_project_export`: downloads the native `.riw3d.json` project or a `.glb` model on the editor device (`format: riw3d-json|glb`).
- `riw3d_history_undo` / `riw3d_history_redo`: step through the editor's existing bounded scene history.
- `riw3d_object_create`: creates a supported primitive (`box`, `sphere`, `cylinder`, `cone`, `torus`, `plane`).
- `riw3d_object_rename`: renames an existing object.
- `riw3d_object_transform`: sets position, rotation and/or scale using finite, bounded 3D vectors.
- `riw3d_object_visibility`: sets object visibility.
- `riw3d_object_duplicate`: duplicates an existing object.
- `riw3d_object_delete`: deletes an object only when the caller explicitly supplies `confirm=true`.
- `riw3d_mesh_extrude_faces`: extrudes selected polygon faces.
- `riw3d_mesh_inset_faces`: insets selected polygon faces.
- `riw3d_mesh_bevel_faces`: applies a bevel operation to selected faces.
- `riw3d_mesh_move_vertices`: moves selected vertices by an XYZ delta.
- `riw3d_mesh_subdivide_edges`: splits selected edges at their midpoints.
- `riw3d_mesh_loop_cut`: performs a topology-aware loop cut from an edge.\n- `riw3d_material_set`: sets base color, roughness and/or metalness on an existing object.\n- `riw3d_mesh_set_face_uvs`: updates the UV coordinate for each corner of one polygon face.

Scene changes are applied by the editor through its normal scene-history path, so they participate in undo/redo. The editor validates object IDs and parameters again rather than trusting the MCP client. Mesh editing currently supports face extrude/inset/bevel, vertex movement, edge subdivision, loop cut and per-corner UV assignment. Save writes the current object array to local browser storage; export initiates a download in the connected editor's browser. The MCP client receives an operation receipt, not a file attachment.

## Connecting a remote MCP client

The MCP endpoint is local-only by default. To connect a remote client such as ChatGPT, expose the service through a trusted HTTPS tunnel from the same Android device, then configure the remote MCP URL as:

```
https://YOUR-TUNNEL-HOST/mcp
```

Configure Bearer authentication with the exact value of `RIW_MCP_TOKEN`. Never commit the token, paste it into repository files, or expose the endpoint without authentication. Do not change `RIW_MCP_HOST` to `0.0.0.0` for public access.

**Critical tunnel rule:** route only the exact `/mcp` path (and only the HTTP methods required by the MCP Streamable HTTP transport) to port 8787. Reject every other path at the tunnel/proxy layer. In particular, never publish `/bridge` (the editor WebSocket) or `/health`; those are local-device endpoints. Do not use a generic `cloudflared tunnel --url http://localhost:8787` public route unless a front proxy restricts paths first. The editor-to-server WebSocket must remain on `127.0.0.1` on the Android device.

A tunnel and ChatGPT connector still need to be configured separately; adding this server does not automatically attach it to a ChatGPT conversation.

## Safety and limitations

- The bridge only accepts requests from the local editor socket; a missing editor produces a clear tool error.
- Only one editor socket is active at a time; a newer connection replaces the previous one.
- Inspection excludes embedded image data and other large binary resources.
- Ordinary bridge calls time out after eight seconds; GLB export is allowed up to 30 seconds.
- Write operations are restricted to the registered scene, mesh, material, project and history commands. Delete requires explicit `confirm=true`; all operation parameters are validated in both the MCP schema and editor command handler.
- Project save writes scene objects to local browser storage. Native project/GLB export downloads locally from the editor browser; it does not upload the file to ChatGPT or a cloud service.
- Keep the MCP server and editor open on the same device for the local bridge to work.
