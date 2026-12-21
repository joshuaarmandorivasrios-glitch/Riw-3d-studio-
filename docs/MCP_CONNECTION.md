# RIW 3D Studio · ChatGPT MCP bridge

This branch introduces the first, read-only connection milestone between the editor and an MCP client.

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

## Initial MCP tools

- `riw3d_connection_status`: reports whether the editor's local bridge is connected.
- `riw3d_scene_inspect`: reads object names, IDs, visibility, transforms, material base colors, topology counts, modifier summaries, selection and viewport counters.

The first milestone is intentionally read-only. It does not create, modify, delete, export or save scene objects.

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
- Tool calls time out after eight seconds.
- This milestone is read-only. Write tools must be added separately with explicit validation, undo/history integration and user-visible confirmation.
- Keep the MCP server and editor open on the same device for the local bridge to work.
