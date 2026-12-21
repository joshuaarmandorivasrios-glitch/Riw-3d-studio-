import type { MeshData } from '../geometry/mesh'

/** Toggle an indexed element in the current selection. Non-additive input starts a fresh selection. */
export function toggleIndexSelection(current: number[], index: number, additive: boolean): number[] {
  if (!Number.isInteger(index) || index < 0) return current
  if (!additive) return [index]
  return current.includes(index) ? current.filter(value => value !== index) : [...current, index]
}

function validFaceIndices(mesh: MeshData, indices: readonly number[]): number[] {
  return [...new Set(indices.filter(index => Number.isInteger(index) && index >= 0 && index < mesh.faces.length))].sort((a, b) => a - b)
}

function edgeKey(a: number, b: number): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`
}

/** Build face adjacency using shared mesh edges (not merely shared vertices). */
export function getFaceNeighbors(mesh: MeshData): number[][] {
  const neighbors = mesh.faces.map(() => new Set<number>())
  const edgeFaces = new Map<string, number[]>()

  mesh.faces.forEach((face, faceIndex) => {
    for (let corner = 0; corner < face.vertices.length; corner += 1) {
      const a = face.vertices[corner]
      const b = face.vertices[(corner + 1) % face.vertices.length]
      if (!Number.isInteger(a) || !Number.isInteger(b) || a === b) continue
      const key = edgeKey(a, b)
      const attached = edgeFaces.get(key) ?? []
      attached.push(faceIndex)
      edgeFaces.set(key, attached)
    }
  })

  for (const attached of edgeFaces.values()) {
    for (let i = 0; i < attached.length; i += 1) {
      for (let j = i + 1; j < attached.length; j += 1) {
        neighbors[attached[i]].add(attached[j])
        neighbors[attached[j]].add(attached[i])
      }
    }
  }

  return neighbors.map(set => [...set].sort((a, b) => a - b))
}

/** Grow a face selection by one edge-connected ring. */
export function growFaceSelection(mesh: MeshData, selection: readonly number[]): number[] {
  const selected = new Set(validFaceIndices(mesh, selection))
  if (!selected.size) return []
  const neighbors = getFaceNeighbors(mesh)
  for (const faceIndex of [...selected]) {
    for (const neighbor of neighbors[faceIndex]) selected.add(neighbor)
  }
  return [...selected].sort((a, b) => a - b)
}

/**
 * Shrink a face selection by removing its boundary ring.
 * Faces with no adjacent faces are retained so isolated single-face meshes remain selectable.
 */
export function shrinkFaceSelection(mesh: MeshData, selection: readonly number[]): number[] {
  const selected = new Set(validFaceIndices(mesh, selection))
  if (!selected.size) return []
  const neighbors = getFaceNeighbors(mesh)
  return [...selected]
    .filter(faceIndex => neighbors[faceIndex].length === 0 || neighbors[faceIndex].every(neighbor => selected.has(neighbor)))
    .sort((a, b) => a - b)
}

/** Select the full edge-connected region reachable from one or more selected seed faces. */
export function selectConnectedFaces(mesh: MeshData, seeds: readonly number[]): number[] {
  const validSeeds = validFaceIndices(mesh, seeds)
  if (!validSeeds.length) return []
  const neighbors = getFaceNeighbors(mesh)
  const visited = new Set<number>(validSeeds)
  const queue = [...validSeeds]

  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    for (const neighbor of neighbors[queue[cursor]]) {
      if (visited.has(neighbor)) continue
      visited.add(neighbor)
      queue.push(neighbor)
    }
  }

  return [...visited].sort((a, b) => a - b)
}

/**
 * Walk an edge ring through opposite edges of adjacent quad faces.
 * Stops at boundaries, non-quad faces and ambiguous/non-manifold topology.
 */
export function getEdgeRingSelection(mesh: MeshData, seedEdgeIndices: readonly number[]): number[] {
  const validSeeds = [...new Set(seedEdgeIndices.filter(index =>
    Number.isInteger(index) && index >= 0 && index < mesh.edges.length,
  ))]
  if (!validSeeds.length) return []

  const edgeIndexByKey = new Map<string, number>()
  mesh.edges.forEach(([a, b], index) => edgeIndexByKey.set(edgeKey(a, b), index))

  const edgeFaces = new Map<string, number[]>()
  mesh.faces.forEach((face, faceIndex) => {
    for (let corner = 0; corner < face.vertices.length; corner += 1) {
      const a = face.vertices[corner]
      const b = face.vertices[(corner + 1) % face.vertices.length]
      if (!Number.isInteger(a) || !Number.isInteger(b) || a === b) continue
      const key = edgeKey(a, b)
      const attached = edgeFaces.get(key) ?? []
      attached.push(faceIndex)
      edgeFaces.set(key, attached)
    }
  })

  const selected = new Set<number>(validSeeds)
  const queue = [...validSeeds]
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const [a, b] = mesh.edges[queue[cursor]]
    const attached = edgeFaces.get(edgeKey(a, b)) ?? []
    // A non-manifold edge has no unambiguous loop continuation.
    if (attached.length > 2) continue
    for (const faceIndex of attached) {
      const face = mesh.faces[faceIndex]
      if (face.vertices.length !== 4) continue
      const corner = face.vertices.findIndex((vertex, index) =>
        edgeKey(vertex, face.vertices[(index + 1) % face.vertices.length]) === edgeKey(a, b),
      )
      if (corner < 0) continue
      const oppositeA = face.vertices[(corner + 2) % 4]
      const oppositeB = face.vertices[(corner + 3) % 4]
      const oppositeIndex = edgeIndexByKey.get(edgeKey(oppositeA, oppositeB))
      if (oppositeIndex === undefined || selected.has(oppositeIndex)) continue
      const oppositeFaces = edgeFaces.get(edgeKey(oppositeA, oppositeB)) ?? []
      if (oppositeFaces.length > 2) continue
      selected.add(oppositeIndex)
      queue.push(oppositeIndex)
    }
  }

  return [...selected].sort((a, b) => a - b)
}
