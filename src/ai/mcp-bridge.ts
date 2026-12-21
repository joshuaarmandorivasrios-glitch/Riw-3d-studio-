import { useEffect, useRef, useState } from 'react'

type Snapshot = {
  items: Array<{
    id: string; name: string; kind: string; visible: boolean
    position: [number, number, number]; rotation: [number, number, number]
    scale: [number, number, number]; color: string; collection?: string
    meshData?: { vertices: unknown[]; edges: unknown[]; faces: unknown[] }
    modifiers?: Array<{ type: string; enabled: boolean }>
  }>
  selected: string | null
  performance: { fps: number; calls: number; triangles: number; geometries: number; textures: number }
}

export function useRiwMcpBridge(snapshot: Snapshot): boolean {
  const latest = useRef(snapshot)
  const [connected, setConnected] = useState(false)
  latest.current = snapshot

  useEffect(() => {
    let socket: WebSocket | null = null
    let retry: ReturnType<typeof setTimeout> | undefined
    let stopped = false
    const connect = () => {
      if (stopped) return
      socket = new WebSocket('ws://127.0.0.1:8787/bridge')
      socket.onopen = () => setConnected(true)
      socket.onmessage = event => {
        try {
          const message = JSON.parse(String(event.data)) as { type?: string; id?: string; method?: string; params?: Record<string, unknown> }
          if (message.type !== 'request' || !message.id) return
          if (message.method === 'scene.inspect') {
            const current = latest.current
            const result = {
              application: 'RIW 3D Studio',
              readOnly: false,
              objectCount: current.items.length,
              selectedObjectId: current.selected,
              selectedObject: current.items.find(item => item.id === current.selected)?.name ?? null,
              objects: current.items.map(item => ({
                id: item.id, name: item.name, kind: item.kind, visible: item.visible,
                position: item.position, rotation: item.rotation, scale: item.scale,
                color: item.color, collection: item.collection ?? 'Scene',
                vertexCount: item.meshData?.vertices.length ?? null,
                edgeCount: item.meshData?.edges.length ?? null,
                faceCount: item.meshData?.faces.length ?? null,
                modifiers: (item.modifiers ?? []).map(modifier => ({ type: modifier.type, enabled: modifier.enabled })),
              })),
              viewport: current.performance,
            }
            socket?.send(JSON.stringify({ type: 'response', id: message.id, result }))
            return
          }
          const respond = (result: unknown, error?: string) => {
            socket?.send(JSON.stringify({ type: 'response', id: message.id, ...(error ? { error } : { result }) }))
          }
          window.dispatchEvent(new CustomEvent('riw3d:mcp-command', {
            detail: { id: message.id, method: message.method, params: message.params ?? {}, respond },
          }))
        } catch { /* Ignore malformed bridge messages. */ }
      }
      socket.onclose = () => {
        setConnected(false)
        if (!stopped) retry = setTimeout(connect, 2500)
      }
      socket.onerror = () => socket?.close()
    }
    try { connect() } catch { setConnected(false) }
    return () => {
      stopped = true
      if (retry) clearTimeout(retry)
      socket?.close()
    }
  }, [])
  return connected
}
