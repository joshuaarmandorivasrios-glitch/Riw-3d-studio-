# RIW 3D Studio

RIW 3D Studio is a mobile-first web 3D editor. The first milestone delivers a working viewport, primitive creation, object selection, scene outline, transform and color editing, local project persistence, and GLB export.

## Run locally

```bash
npm install
npm run dev -- --host 0.0.0.0
```

Open the local Vite address from your phone browser. For Termux, use the address printed by Vite and keep the dev server running.

## Current milestone: Editor Foundation

- React + TypeScript + Vite
- Three.js rendered through React Three Fiber
- Touch-friendly orbit/zoom viewport
- Primitive mesh creation and selection
- Scene outline and visibility toggles
- Position, rotation, scale and base-color controls
- Local device autosave and manual save
- GLB binary export

## Next milestones

1. Complete transform gizmos, undo/redo, project file format and robust tests.
2. Modeling tools, mesh editing, modifiers, materials and texture workflow.
3. MCP server with strict schemas, safe operations, event log, checkpoints and live viewport updates.
4. Google sign-in and cloud project/context sync; connect ChatGPT and Claude as separate MCP clients.
5. Desktop layout, asset library, advanced import/export and large-scene performance.

## Important

Google sign-in will identify the same RIW account across devices. It does not automatically merge private ChatGPT or Claude chat histories. RIW stores its own project context and exposes authorized context through the MCP integration. AI provider/API credentials are separate from Google sign-in.