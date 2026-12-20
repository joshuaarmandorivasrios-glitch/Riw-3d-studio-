export type Vec2 = [number, number]
export type Vec3 = [number, number, number]
export type Edge = [number, number]

export type MeshFace = {
  vertices: number[]
  /** One UV coordinate per face corner, not per shared vertex. */
  uvs: Vec2[]
  materialIndex: number
}

export type MeshData = {
  name: string
  vertices: Vec3[]
  edges: Edge[]
  faces: MeshFace[]
}

export type MeshValidation = {
  valid: boolean
  errors: string[]
}

const edgeKey = (a: number, b: number) => a < b ? `${a}:${b}` : `${b}:${a}`

/** Rebuild unique undirected edges from the face loops. */
export function rebuildEdges(faces: MeshFace[]): Edge[] {
  const unique = new Map<string, Edge>()
  for (const face of faces) {
    for (let i = 0; i < face.vertices.length; i += 1) {
      const a = face.vertices[i]
      const b = face.vertices[(i + 1) % face.vertices.length]
      if (a !== b) unique.set(edgeKey(a, b), a < b ? [a, b] : [b, a])
    }
  }
  return [...unique.values()]
}

/** Validate topology and face-corner UV alignment before geometry evaluation. */
export function validateMeshData(mesh: MeshData): MeshValidation {
  const errors: string[] = []
  const candidate = mesh as unknown as Record<string, unknown> | null
  if (!candidate || typeof candidate !== 'object') {
    return { valid: false, errors: ['Mesh data must be an object'] }
  }
  if (typeof candidate.name !== 'string' || !candidate.name.trim()) errors.push('Mesh name is empty')
  if (!Array.isArray(candidate.vertices)) errors.push('Mesh vertices must be an array')
  if (!Array.isArray(candidate.edges)) errors.push('Mesh edges must be an array')
  if (!Array.isArray(candidate.faces)) errors.push('Mesh faces must be an array')
  if (errors.length) return { valid: false, errors }

  const vertices = candidate.vertices as unknown[]
  const edges = candidate.edges as unknown[]
  const faces = candidate.faces as unknown[]
  if (vertices.length < 3) errors.push('Mesh must contain at least three vertices')
  if (faces.length < 1) errors.push('Mesh must contain at least one face')
  vertices.forEach((raw, index) => {
    if (!Array.isArray(raw) || raw.length !== 3 || raw.some(value => typeof value !== 'number' || !Number.isFinite(value))) {
      errors.push(`Vertex ${index} contains invalid coordinates`)
    }
  })

  const edgeKeys = new Set<string>()
  edges.forEach((raw, index) => {
    if (!Array.isArray(raw) || raw.length !== 2) {
      errors.push(`Edge ${index} must contain two vertex indices`)
      return
    }
    const [a, b] = raw
    if (!Number.isInteger(a) || !Number.isInteger(b) || (a as number) < 0 || (b as number) < 0 || (a as number) >= vertices.length || (b as number) >= vertices.length || a === b) {
      errors.push(`Edge ${index} has invalid vertex indices`)
      return
    }
    const key = edgeKey(a as number, b as number)
    if (edgeKeys.has(key)) errors.push(`Edge ${index} duplicates an existing edge`)
    edgeKeys.add(key)
  })

  const expectedEdges = new Set<string>()
  faces.forEach((raw, faceIndex) => {
    if (!raw || typeof raw !== 'object') {
      errors.push(`Face ${faceIndex} must be an object`)
      return
    }
    const face = raw as Record<string, unknown>
    if (!Array.isArray(face.vertices) || face.vertices.length < 3) {
      errors.push(`Face ${faceIndex} has fewer than three corners`)
      return
    }
    const corners = face.vertices as unknown[]
    const uvs = Array.isArray(face.uvs) ? face.uvs as unknown[] : []
    if (uvs.length !== corners.length) errors.push(`Face ${faceIndex} UV count does not match its corners`)
    if (!Number.isInteger(face.materialIndex) || (face.materialIndex as number) < 0) errors.push(`Face ${faceIndex} has an invalid material index`)
    if (new Set(corners).size !== corners.length) errors.push(`Face ${faceIndex} repeats a vertex`)
    corners.forEach((vertexIndex, cornerIndex) => {
      if (!Number.isInteger(vertexIndex) || (vertexIndex as number) < 0 || (vertexIndex as number) >= vertices.length) {
        errors.push(`Face ${faceIndex} corner ${cornerIndex} references a missing vertex`)
      }
      const uv = uvs[cornerIndex]
      if (!Array.isArray(uv) || uv.length !== 2 || uv.some(value => typeof value !== 'number' || !Number.isFinite(value))) {
        errors.push(`Face ${faceIndex} corner ${cornerIndex} has invalid UV coordinates`)
      }
    })
    for (let i = 0; i < corners.length; i += 1) {
      const a = corners[i]
      const b = corners[(i + 1) % corners.length]
      if (Number.isInteger(a) && Number.isInteger(b) && (a as number) >= 0 && (b as number) >= 0 && (a as number) < vertices.length && (b as number) < vertices.length && a !== b) {
        expectedEdges.add(edgeKey(a as number, b as number))
        if (!edgeKeys.has(edgeKey(a as number, b as number))) errors.push(`Face ${faceIndex} uses an edge missing from the edge list`)
      }
    }
  })
  for (const key of edgeKeys) {
    if (!expectedEdges.has(key)) errors.push(`Edge ${key} is not used by any face`)
  }
  return { valid: errors.length === 0, errors }
}
const squareUVs = (): Vec2[] => [[0, 0], [1, 0], [1, 1], [0, 1]]

/** Create a closed six-sided box in editable face-loop topology. */
export function createBoxMesh(width = 1, height = 1, depth = 1, name = 'Box'): MeshData {
  if (![width, height, depth].every(value => Number.isFinite(value) && value > 0)) {
    throw new Error('Box dimensions must be finite positive numbers')
  }
  const x = width / 2
  const y = height / 2
  const z = depth / 2
  const vertices: Vec3[] = [
    [-x, -y, -z], [x, -y, -z], [x, y, -z], [-x, y, -z],
    [-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z],
  ]
  const loops = [
    [4, 5, 6, 7], [1, 0, 3, 2], [5, 1, 2, 6],
    [0, 4, 7, 3], [3, 7, 6, 2], [0, 1, 5, 4],
  ]
  const faces: MeshFace[] = loops.map(indices => ({
    vertices: indices,
    uvs: squareUVs(),
    materialIndex: 0,
  }))
  const mesh = { name, vertices, edges: rebuildEdges(faces), faces }
  const result = validateMeshData(mesh)
  if (!result.valid) throw new Error(`Generated box mesh is invalid: ${result.errors.join('; ')}`)
  return mesh
}

function faceNormal(mesh: MeshData, face: MeshFace): Vec3 {
  let nx = 0
  let ny = 0
  let nz = 0
  for (let i = 0; i < face.vertices.length; i += 1) {
    const current = mesh.vertices[face.vertices[i]]
    const next = mesh.vertices[face.vertices[(i + 1) % face.vertices.length]]
    nx += (current[1] - next[1]) * (current[2] + next[2])
    ny += (current[2] - next[2]) * (current[0] + next[0])
    nz += (current[0] - next[0]) * (current[1] + next[1])
  }
  const length = Math.hypot(nx, ny, nz)
  if (length < 1e-10) throw new Error('Cannot extrude a degenerate face')
  return [nx / length, ny / length, nz / length]
}

/**
 * Extrude one face along its normal. The source face becomes the cap and
 * side quads are created around its boundary. The input mesh is never mutated.
 */
export function extrudeFace(mesh: MeshData, faceIndex: number, distance: number): MeshData {
  const sourceValidation = validateMeshData(mesh)
  if (!sourceValidation.valid) throw new Error(`Cannot extrude invalid mesh: ${sourceValidation.errors.join('; ')}`)
  if (!Number.isInteger(faceIndex) || faceIndex < 0 || faceIndex >= mesh.faces.length) {
    throw new Error('Face index is out of range')
  }
  if (!Number.isFinite(distance) || Math.abs(distance) < 1e-8) {
    throw new Error('Extrusion distance must be finite and non-zero')
  }

  const sourceFace = mesh.faces[faceIndex]
  const normal = faceNormal(mesh, sourceFace)
  const vertices = mesh.vertices.map(vertex => [...vertex] as Vec3)
  const newIndices = sourceFace.vertices.map(vertexIndex => {
    const point = mesh.vertices[vertexIndex]
    vertices.push([
      point[0] + normal[0] * distance,
      point[1] + normal[1] * distance,
      point[2] + normal[2] * distance,
    ])
    return vertices.length - 1
  })

  const faces = mesh.faces.filter((_, index) => index !== faceIndex).map(face => ({
    vertices: [...face.vertices],
    uvs: face.uvs.map(uv => [...uv] as Vec2),
    materialIndex: face.materialIndex,
  }))
  faces.push({
    vertices: newIndices,
    uvs: sourceFace.uvs.map(uv => [...uv] as Vec2),
    materialIndex: sourceFace.materialIndex,
  })

  for (let i = 0; i < sourceFace.vertices.length; i += 1) {
    const next = (i + 1) % sourceFace.vertices.length
    faces.push({
      vertices: [sourceFace.vertices[i], sourceFace.vertices[next], newIndices[next], newIndices[i]],
      uvs: [[0, 0], [1, 0], [1, 1], [0, 1]],
      materialIndex: sourceFace.materialIndex,
    })
  }

  const result: MeshData = { name: mesh.name, vertices, edges: rebuildEdges(faces), faces }
  const validation = validateMeshData(result)
  if (!validation.valid) throw new Error(`Extrusion produced invalid topology: ${validation.errors.join('; ')}`)
  return result
}

/**
 * Inset one polygon face. A new inner loop is created and connected to the
 * original boundary with quads. The source mesh remains unchanged.
 */
export function insetFace(mesh: MeshData, faceIndex: number, amount: number): MeshData {
  const validation = validateMeshData(mesh)
  if (!validation.valid) throw new Error(`Cannot inset invalid mesh: ${validation.errors.join('; ')}`)
  if (!Number.isInteger(faceIndex) || faceIndex < 0 || faceIndex >= mesh.faces.length) throw new Error('Face index is out of range')
  if (!Number.isFinite(amount) || amount <= 0 || amount >= 0.49) throw new Error('Inset amount must be greater than zero and less than 0.49')
  const source = mesh.faces[faceIndex]
  const points = source.vertices.map(index => mesh.vertices[index])
  const center: Vec3 = [0, 0, 0]
  for (const point of points) {
    center[0] += point[0] / points.length
    center[1] += point[1] / points.length
    center[2] += point[2] / points.length
  }
  const vertices = mesh.vertices.map(point => [...point] as Vec3)
  const innerIndices = points.map(point => {
    vertices.push([
      point[0] + (center[0] - point[0]) * amount,
      point[1] + (center[1] - point[1]) * amount,
      point[2] + (center[2] - point[2]) * amount,
    ])
    return vertices.length - 1
  })
  const faces = mesh.faces.filter((_, index) => index !== faceIndex).map(face => ({
    vertices: [...face.vertices], uvs: face.uvs.map(uv => [...uv] as Vec2), materialIndex: face.materialIndex,
  }))
  faces.push({ vertices: innerIndices, uvs: source.uvs.map(uv => [...uv] as Vec2), materialIndex: source.materialIndex })
  for (let i = 0; i < source.vertices.length; i += 1) {
    const next = (i + 1) % source.vertices.length
    faces.push({
      vertices: [source.vertices[i], source.vertices[next], innerIndices[next], innerIndices[i]],
      uvs: [[0, 0], [1, 0], [1, 1], [0, 1]],
      materialIndex: source.materialIndex,
    })
  }
  const result: MeshData = { name: mesh.name, vertices, edges: rebuildEdges(faces), faces }
  const resultValidation = validateMeshData(result)
  if (!resultValidation.valid) throw new Error(`Inset produced invalid topology: ${resultValidation.errors.join('; ')}`)
  return result
}

/** Move a set of vertices by a world-local delta without mutating the source mesh. */
export function moveVertices(mesh: MeshData, vertexIndices: number[], delta: Vec3): MeshData {
  const validation = validateMeshData(mesh)
  if (!validation.valid) throw new Error(`Cannot move vertices on invalid mesh: ${validation.errors.join('; ')}`)
  if (!delta.every(Number.isFinite)) throw new Error('Vertex movement delta must contain finite values')
  if (!vertexIndices.length || vertexIndices.some(index => !Number.isInteger(index) || index < 0 || index >= mesh.vertices.length)) {
    throw new Error('Vertex selection is empty or contains an invalid index')
  }
  const selected = new Set(vertexIndices)
  const vertices = mesh.vertices.map((point, index) => selected.has(index)
    ? [point[0] + delta[0], point[1] + delta[1], point[2] + delta[2]] as Vec3
    : [...point] as Vec3)
  const result: MeshData = { ...mesh, vertices }
  const resultValidation = validateMeshData(result)
  if (!resultValidation.valid) throw new Error(`Vertex movement produced invalid topology: ${resultValidation.errors.join('; ')}`)
  return result
}

/** Split an existing edge by inserting a midpoint into every incident face loop. */
export function splitEdge(mesh: MeshData, edgeIndex: number): MeshData {
  const validation = validateMeshData(mesh)
  if (!validation.valid) throw new Error(`Cannot split edge on invalid mesh: ${validation.errors.join('; ')}`)
  if (!Number.isInteger(edgeIndex) || edgeIndex < 0 || edgeIndex >= mesh.edges.length) throw new Error('Edge index is out of range')
  const [a, b] = mesh.edges[edgeIndex]
  const pa = mesh.vertices[a]
  const pb = mesh.vertices[b]
  const midpoint: Vec3 = [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2, (pa[2] + pb[2]) / 2]
  const vertices = mesh.vertices.map(point => [...point] as Vec3)
  vertices.push(midpoint)
  const midpointIndex = vertices.length - 1
  const faces = mesh.faces.map(face => {
    const corners: number[] = []
    const uvs: Vec2[] = []
    for (let i = 0; i < face.vertices.length; i += 1) {
      const current = face.vertices[i]
      const nextIndex = (i + 1) % face.vertices.length
      const next = face.vertices[nextIndex]
      corners.push(current)
      uvs.push([...face.uvs[i]] as Vec2)
      if ((current === a && next === b) || (current === b && next === a)) {
        corners.push(midpointIndex)
        uvs.push([
          (face.uvs[i][0] + face.uvs[nextIndex][0]) / 2,
          (face.uvs[i][1] + face.uvs[nextIndex][1]) / 2,
        ])
      }
    }
    return { vertices: corners, uvs, materialIndex: face.materialIndex }
  })
  const result: MeshData = { name: mesh.name, vertices, edges: rebuildEdges(faces), faces }
  const resultValidation = validateMeshData(result)
  if (!resultValidation.valid) throw new Error(`Edge split produced invalid topology: ${resultValidation.errors.join('; ')}`)
  return result
}

/** Resolve the polygon face for a Three.js triangle index in the non-indexed buffer. */
export function faceIdForTriangle(faceIds: number[], triangleIndex: number): number | null {
  if (!Number.isInteger(triangleIndex) || triangleIndex < 0) return null
  const faceId = faceIds[triangleIndex * 3]
  return Number.isInteger(faceId) && faceId >= 0 ? faceId : null
}

/** Convert editable polygon loops into a non-indexed Three.js-friendly buffer payload. */
export function triangulateMesh(mesh: MeshData): { positions: number[]; uvs: number[]; faceIds: number[] } {
  const validation = validateMeshData(mesh)
  if (!validation.valid) throw new Error(`Cannot triangulate invalid mesh: ${validation.errors.join('; ')}`)
  const positions: number[] = []
  const uvs: number[] = []
  const faceIds: number[] = []
  mesh.faces.forEach((face, faceIndex) => {
    for (let corner = 1; corner < face.vertices.length - 1; corner += 1) {
      for (const index of [0, corner, corner + 1]) {
        positions.push(...mesh.vertices[face.vertices[index]])
        uvs.push(...face.uvs[index])
        faceIds.push(faceIndex)
      }
    }
  })
  return { positions, uvs, faceIds }
}

/** Create a shallow face bevel by insetting the polygon and offsetting its cap along the face normal. */
export function bevelFace(mesh: MeshData, faceIndex: number, width: number, depth: number): MeshData {
  if (!Number.isFinite(depth)) throw new Error('Bevel depth must be finite')
  const sourceValidation = validateMeshData(mesh)
  if (!sourceValidation.valid) throw new Error(`Cannot bevel invalid mesh: ${sourceValidation.errors.join('; ')}`)
  if (!Number.isInteger(faceIndex) || faceIndex < 0 || faceIndex >= mesh.faces.length) throw new Error('Face index is out of range')
  const normal = faceNormal(mesh, mesh.faces[faceIndex])
  const result = insetFace(mesh, faceIndex, width)
  const capIndex = mesh.faces.length - 1
  const cap = result.faces[capIndex]
  const vertices = result.vertices.map(point => [...point] as Vec3)
  for (const vertexIndex of cap.vertices) {
    vertices[vertexIndex] = [
      vertices[vertexIndex][0] + normal[0] * depth,
      vertices[vertexIndex][1] + normal[1] * depth,
      vertices[vertexIndex][2] + normal[2] * depth,
    ]
  }
  const beveled: MeshData = { ...result, vertices, edges: rebuildEdges(result.faces) }
  const validation = validateMeshData(beveled)
  if (!validation.valid) throw new Error(`Bevel produced invalid topology: ${validation.errors.join('; ')}`)
  return beveled
}
