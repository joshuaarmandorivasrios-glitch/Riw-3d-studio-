import { createServer, type IncomingMessage } from 'node:http'
import { timingSafeEqual, randomUUID } from 'node:crypto'
import { WebSocketServer, WebSocket } from 'ws'
import { McpServer } from '@modelcontextprotocol/server'
import { NodeStreamableHTTPServerTransport } from '@modelcontextprotocol/node'
import { z } from 'zod'

const HOST = process.env.RIW_MCP_HOST || '127.0.0.1'
const PORT = Number(process.env.RIW_MCP_PORT || 8787)
const TOKEN = process.env.RIW_MCP_TOKEN || ''

if (!TOKEN) {
  process.stderr.write('RIW_MCP_TOKEN is required. Set a long random token before starting.\n')
  process.exit(1)
}

let editor: WebSocket | null = null
const pending = new Map<string, { socket: WebSocket; resolve: (value: unknown) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>()

function authorized(req: IncomingMessage): boolean {
  const supplied = Buffer.from(req.headers.authorization || '')
  const expected = Buffer.from('Bearer ' + TOKEN)
  return supplied.length === expected.length && timingSafeEqual(supplied, expected)
}

function askEditor(method: string, params: Record<string, unknown> = {}): Promise<unknown> {
  if (!editor || editor.readyState !== WebSocket.OPEN) {
    throw new Error('RIW 3D Studio editor is offline. Open the editor on this device and start the local bridge.')
  }
  const targetEditor = editor
  const id = randomUUID()
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id)
      reject(new Error('Editor response timed out'))
    }, method === 'project.exportGLB' ? 30000 : 8000)
    pending.set(id, { socket: targetEditor!, resolve, reject, timer })
    targetEditor!.send(JSON.stringify({ type: 'request', id, method, params }))
  })
}

function createMcpServer() {
  const server = new McpServer({ name: 'riw-3d-studio', version: '0.1.0' })
  server.registerTool('riw3d_connection_status', {
    description: 'Check whether the RIW 3D Studio editor is connected to its local bridge.',
    inputSchema: z.object({}),
  }, async () => ({
    content: [{ type: 'text', text: JSON.stringify({ editorConnected: Boolean(editor && editor.readyState === WebSocket.OPEN) }) }],
  }))
  server.registerTool('riw3d_scene_inspect', {
    description: 'Read the current RIW 3D Studio scene, selected object and viewport counters.',
    inputSchema: z.object({}),
  }, async () => {
    const result = await askEditor('scene.inspect')
    return { content: [{ type: 'text', text: JSON.stringify(result) }] }
  })
  server.registerTool('riw3d_project_save', {
    description: 'Save the current RIW project to the editor device local storage and return a save receipt.',
    inputSchema: z.object({}),
  }, async () => ({ content: [{ type: 'text', text: JSON.stringify(await askEditor('project.save')) }] }))
  server.registerTool('riw3d_project_export', {
    description: 'Download the current project from the editor device as a native RIW project JSON or binary GLB model.',
    inputSchema: z.object({ format: z.enum(['riw3d-json', 'glb']) }),
  }, async args => ({ content: [{ type: 'text', text: JSON.stringify(await askEditor(args.format === 'glb' ? 'project.exportGLB' : 'project.export')) }] }))
  server.registerTool('riw3d_history_undo', {
    description: 'Undo the most recent scene edit in the connected RIW editor.',
    inputSchema: z.object({}),
  }, async () => ({ content: [{ type: 'text', text: JSON.stringify(await askEditor('history.undo')) }] }))
  server.registerTool('riw3d_history_redo', {
    description: 'Redo the next scene edit in the connected RIW editor.',
    inputSchema: z.object({}),
  }, async () => ({ content: [{ type: 'text', text: JSON.stringify(await askEditor('history.redo')) }] }))
  const objectId = z.string().min(1).max(80)
  const vector = z.tuple([z.number().finite().min(-100000).max(100000), z.number().finite().min(-100000).max(100000), z.number().finite().min(-100000).max(100000)])
  server.registerTool('riw3d_object_create', {
    description: 'Create a supported primitive in the active RIW 3D Studio scene.',
    inputSchema: z.object({ kind: z.enum(['box', 'sphere', 'cylinder', 'cone', 'torus', 'plane']) }),
  }, async args => ({ content: [{ type: 'text', text: JSON.stringify(await askEditor('scene.create', args)) }] }))
  server.registerTool('riw3d_object_rename', {
    description: 'Rename an existing scene object.',
    inputSchema: z.object({ objectId, name: z.string().trim().min(1).max(48) }),
  }, async args => ({ content: [{ type: 'text', text: JSON.stringify(await askEditor('scene.rename', args)) }] }))
  server.registerTool('riw3d_object_transform', {
    description: 'Set one or more position, rotation or scale vectors for an existing object.',
    inputSchema: z.object({ objectId, position: vector.optional(), rotation: vector.optional(), scale: vector.optional() }).refine(args => Boolean(args.position || args.rotation || args.scale), 'At least one transform vector is required'),
  }, async args => ({ content: [{ type: 'text', text: JSON.stringify(await askEditor('scene.transform', args)) }] }))
  server.registerTool('riw3d_object_visibility', {
    description: 'Set the visibility of an existing scene object.',
    inputSchema: z.object({ objectId, visible: z.boolean() }),
  }, async args => ({ content: [{ type: 'text', text: JSON.stringify(await askEditor('scene.visibility', args)) }] }))
  server.registerTool('riw3d_object_duplicate', {
    description: 'Duplicate an existing scene object.',
    inputSchema: z.object({ objectId }),
  }, async args => ({ content: [{ type: 'text', text: JSON.stringify(await askEditor('scene.duplicate', args)) }] }))
  server.registerTool('riw3d_object_delete', {
    description: 'Delete an existing scene object. The caller must explicitly pass confirm=true.',
    inputSchema: z.object({ objectId, confirm: z.literal(true) }),
  }, async args => ({ content: [{ type: 'text', text: JSON.stringify(await askEditor('scene.delete', args)) }] }))
  server.registerTool('riw3d_material_set', {
    description: 'Set an existing object material base color, roughness and/or metalness.',
    inputSchema: z.object({
      objectId,
      color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
      roughness: z.number().finite().min(0).max(1).optional(),
      metalness: z.number().finite().min(0).max(1).optional(),
    }).refine(args => args.color !== undefined || args.roughness !== undefined || args.metalness !== undefined, 'At least one material property is required'),
  }, async args => ({ content: [{ type: 'text', text: JSON.stringify(await askEditor('material.set', args)) }] }))
  const indices = z.array(z.number().int().min(0).max(100000)).min(1).max(10000)
  const amount = z.number().finite().min(-1000).max(1000)
  server.registerTool('riw3d_mesh_extrude_faces', {
    description: 'Extrude selected polygon faces by a bounded distance.',
    inputSchema: z.object({ objectId, faceIndices: indices, distance: z.number().finite().min(-100).max(100) }),
  }, async args => ({ content: [{ type: 'text', text: JSON.stringify(await askEditor('mesh.extrudeFaces', args)) }] }))
  server.registerTool('riw3d_mesh_inset_faces', {
    description: 'Inset selected polygon faces by a bounded amount.',
    inputSchema: z.object({ objectId, faceIndices: indices, amount: z.number().finite().min(0.001).max(10) }),
  }, async args => ({ content: [{ type: 'text', text: JSON.stringify(await askEditor('mesh.insetFaces', args)) }] }))
  server.registerTool('riw3d_mesh_bevel_faces', {
    description: 'Apply a bevel operation to selected polygon faces.',
    inputSchema: z.object({ objectId, faceIndices: indices, width: z.number().finite().min(0.001).max(0.489), depth: amount }),
  }, async args => ({ content: [{ type: 'text', text: JSON.stringify(await askEditor('mesh.bevelFaces', args)) }] }))
  server.registerTool('riw3d_mesh_move_vertices', {
    description: 'Move selected mesh vertices by a bounded XYZ delta.',
    inputSchema: z.object({ objectId, vertexIndices: indices, delta: vector }),
  }, async args => ({ content: [{ type: 'text', text: JSON.stringify(await askEditor('mesh.moveVertices', args)) }] }))
  server.registerTool('riw3d_mesh_dissolve_coplanar_edges', {
    description: 'Dissolve selected internal edges when adjacent faces are coplanar within a bounded tolerance.',
    inputSchema: z.object({ objectId, edgeIndices: indices, tolerance: z.number().finite().positive().max(0.01).default(0.000001) }),
  }, async args => ({ content: [{ type: 'text', text: JSON.stringify(await askEditor('mesh.dissolveCoplanarEdges', args)) }] }))
  server.registerTool('riw3d_mesh_fill_boundary_loop', {
    description: 'Create a polygon face from one closed boundary edge loop. Requires at least three selected boundary edges.',
    inputSchema: z.object({ objectId, edgeIndices: z.array(z.number().int().min(0).max(100000)).min(3).max(10000) }),
  }, async args => ({ content: [{ type: 'text', text: JSON.stringify(await askEditor('mesh.fillBoundaryLoop', args)) }] }))
  server.registerTool('riw3d_mesh_bridge_boundary_loops', {
    description: 'Bridge two selected closed boundary edge loops with connecting faces. Requires at least six selected boundary edges.',
    inputSchema: z.object({ objectId, edgeIndices: z.array(z.number().int().min(0).max(100000)).min(6).max(10000) }),
  }, async args => ({ content: [{ type: 'text', text: JSON.stringify(await askEditor('mesh.bridgeBoundaryLoops', args)) }] }))
  server.registerTool('riw3d_mesh_merge_by_distance', {
    description: 'Weld mesh vertices within a bounded local-space distance using spatial hashing. Returns the number of vertices merged and validates the resulting topology.',
    inputSchema: z.object({ objectId, distance: z.number().finite().positive().max(1).default(0.001) }),
  }, async args => ({ content: [{ type: 'text', text: JSON.stringify(await askEditor('mesh.mergeByDistance', args)) }] }))
  server.registerTool('riw3d_mesh_subdivide_edges', {
    description: 'Subdivide selected mesh edges by inserting midpoints.',
    inputSchema: z.object({ objectId, edgeIndices: indices }),
  }, async args => ({ content: [{ type: 'text', text: JSON.stringify(await askEditor('mesh.splitEdges', args)) }] }))
  server.registerTool('riw3d_mesh_set_face_uvs', {
    description: 'Set UV coordinates for each corner of one polygon face.',
    inputSchema: z.object({
      objectId,
      faceIndex: z.number().int().min(0).max(100000),
      uvs: z.array(z.tuple([z.number().finite().min(-10000).max(10000), z.number().finite().min(-10000).max(10000)])).min(3).max(10000),
    }),
  }, async args => ({ content: [{ type: 'text', text: JSON.stringify(await askEditor('mesh.setFaceUVs', args)) }] }))
  server.registerTool('riw3d_mesh_loop_cut', {
    description: 'Perform a topology-aware loop cut from a selected edge.',
    inputSchema: z.object({ objectId, edgeIndex: z.number().int().min(0).max(100000), factor: z.number().finite().min(0.002).max(0.998).default(0.5) }),
  }, async args => ({ content: [{ type: 'text', text: JSON.stringify(await askEditor('mesh.loopCut', args)) }] }))
  server.registerTool('riw3d_mesh_select_edge_loop', {
    description: 'Select the connected edge loop(s) reachable from one or more seed edges on a mesh. Traversal stops at irregular poles, boundaries and ambiguous topology.',
    inputSchema: z.object({ objectId, edgeIndices: indices }),
  }, async args => ({ content: [{ type: 'text', text: JSON.stringify(await askEditor('mesh.selectEdgeLoop', args)) }] }))
  server.registerTool('riw3d_mesh_select_edge_ring', {
    description: 'Select opposite edges across connected quad faces starting from one or more seed edges. Traversal stops at boundaries and non-quad or ambiguous topology.',
    inputSchema: z.object({ objectId, edgeIndices: indices }),
  }, async args => ({ content: [{ type: 'text', text: JSON.stringify(await askEditor('mesh.selectEdgeRing', args)) }] }))
  server.registerTool('riw3d_mesh_slide_edges', {
    description: 'Slide one connected selected edge chain or closed loop across manifold quad faces. The signed amount must be non-zero and between -1 and 1.',
    inputSchema: z.object({ objectId, edgeIndices: indices, amount: z.number().finite().min(-1).max(1).refine(value => Math.abs(value) >= 0.0000000001, 'Slide amount must be non-zero') }),
  }, async args => ({ content: [{ type: 'text', text: JSON.stringify(await askEditor('mesh.slideEdges', args)) }] }))
  return server
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(Buffer.from(chunk))
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : undefined
}

const httpServer = createServer(async (req, res) => {
  if (req.url === '/health' && req.method === 'GET') {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ service: 'riw-3d-studio-mcp', editorConnected: Boolean(editor && editor.readyState === WebSocket.OPEN) }))
    return
  }
  if (req.url !== '/mcp') {
    res.writeHead(404).end('Not found')
    return
  }
  if (!authorized(req)) {
    res.writeHead(401, { 'content-type': 'application/json', 'www-authenticate': 'Bearer' })
    res.end(JSON.stringify({ error: 'Unauthorized' }))
    return
  }
  try {
    const body = req.method === 'POST' ? await readJson(req) : undefined
    const mcp = createMcpServer()
    const transport = new NodeStreamableHTTPServerTransport({ sessionIdGenerator: undefined })
    res.on('close', () => { void transport.close(); void mcp.close() })
    await mcp.connect(transport)
    await transport.handleRequest(req, res, body)
  } catch (error) {
    if (!res.headersSent) {
      res.writeHead(400, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ error: error instanceof Error ? error.message : 'MCP request failed' }))
    }
  }
})

const wsServer = new WebSocketServer({ server: httpServer, path: '/bridge' })
wsServer.on('connection', socket => {
  if (editor && editor.readyState === WebSocket.OPEN) editor.close(4001, 'Replaced by a newer editor connection')
  editor = socket
  socket.on('message', raw => {
    try {
      const message = JSON.parse(raw.toString()) as { type?: string; id?: string; result?: unknown; error?: string }
      if (message.type !== 'response' || !message.id) return
      const request = pending.get(message.id)
      if (!request) return
      clearTimeout(request.timer)
      pending.delete(message.id)
      if (message.error) request.reject(new Error(message.error))
      else request.resolve(message.result)
    } catch { /* Ignore malformed messages. */ }
  })
  socket.on('close', () => {
    // A replaced editor socket must not reject requests already sent to its successor.
    if (editor === socket) editor = null
    for (const [id, request] of pending) {
      if (request.socket !== socket) continue
      clearTimeout(request.timer)
      request.reject(new Error('Editor disconnected'))
      pending.delete(id)
    }
  })
})

httpServer.listen(PORT, HOST, () => {
  process.stdout.write('RIW 3D Studio MCP listening on http://' + HOST + ':' + PORT + '/mcp\n')
})
