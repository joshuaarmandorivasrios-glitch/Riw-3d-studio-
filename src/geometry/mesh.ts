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
  /** Undirected edge pairs marked as UV seams. New topology starts unmarked. */
  seams?: Edge[]
}

/** Mark or clear selected mesh edges as UV seams without mutating the source mesh. */
export function setEdgeSeams(mesh: MeshData, edgeIndices: number[], marked: boolean): MeshData {
  const validation = validateMeshData(mesh)
  if (!validation.valid) throw new Error(`Cannot edit UV seams on invalid mesh: ${validation.errors.join('; ')}`)
  if (!Array.isArray(edgeIndices) || edgeIndices.length === 0) throw new Error('Select at least one edge to edit UV seams')
  if (new Set(edgeIndices).size !== edgeIndices.length || edgeIndices.some(index => !Number.isInteger(index) || index < 0 || index >= mesh.edges.length)) {
    throw new Error('Edge selection contains duplicate or out-of-range indices')
  }
  const seams = new Map<string, Edge>((mesh.seams ?? []).map(([a, b]): [string, Edge] => [edgeKey(a, b), a < b ? [a, b] : [b, a]]))
  for (const index of edgeIndices) {
    const [a, b] = mesh.edges[index]
    const key = edgeKey(a, b)
    if (marked) seams.set(key, a < b ? [a, b] : [b, a])
    else seams.delete(key)
  }
  const result: MeshData = {
    ...mesh,
    vertices: mesh.vertices.map(vertex => [...vertex] as Vec3),
    edges: mesh.edges.map(edge => [...edge] as Edge),
    faces: mesh.faces.map(face => ({ ...face, vertices: [...face.vertices], uvs: face.uvs.map(([u, v]) => [u, v] as Vec2) })),
    seams: [...seams.values()],
  }
  const resultValidation = validateMeshData(result)
  if (!resultValidation.valid) throw new Error(`UV seam edit produced invalid mesh data: ${resultValidation.errors.join('; ')}`)
  return result
}

/** Keep only seam pairs that still exist after a topology operation. */
export function preserveEdgeSeams(previous: MeshData | undefined, next: MeshData): MeshData {
  const candidates = next.seams ?? previous?.seams ?? []
  const available = new Set(next.edges.map(([a, b]) => edgeKey(a, b)))
  const unique = new Map<string, Edge>()
  for (const [a, b] of candidates) {
    const key = edgeKey(a, b)
    if (available.has(key)) unique.set(key, a < b ? [a, b] : [b, a])
  }
  return { ...next, seams: [...unique.values()] }
}

export type MeshValidation = {
  valid: boolean
  errors: string[]
}

/** Assign one existing material slot to selected faces without mutating the source mesh. */
export function assignFaceMaterial(mesh: MeshData, faceIndices: number[], materialIndex: number): MeshData {
  const validation = validateMeshData(mesh)
  if (!validation.valid) throw new Error(`Cannot assign materials on invalid mesh: ${validation.errors.join('; ')}`)
  if (!Array.isArray(faceIndices) || faceIndices.length === 0) throw new Error('Select at least one face to assign a material')
  if (new Set(faceIndices).size !== faceIndices.length || faceIndices.some(index => !Number.isInteger(index) || index < 0 || index >= mesh.faces.length)) {
    throw new Error('Face selection contains duplicate or out-of-range indices')
  }
  if (!Number.isInteger(materialIndex) || materialIndex < 0 || materialIndex > 31) throw new Error('Material slot index must be between 0 and 31')
  const faces = mesh.faces.map((face, index) => ({
    ...face,
    vertices: [...face.vertices],
    uvs: face.uvs.map(([u, v]) => [u, v] as Vec2),
    materialIndex: faceIndices.includes(index) ? materialIndex : face.materialIndex,
  }))
  const result = { ...mesh, faces }
  const resultValidation = validateMeshData(result)
  if (!resultValidation.valid) throw new Error(`Material assignment produced invalid mesh data: ${resultValidation.errors.join('; ')}`)
  return result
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

  const seamKeys = new Set<string>()
  if (candidate.seams !== undefined) {
    if (!Array.isArray(candidate.seams)) errors.push('Mesh seams must be an array')
    else (candidate.seams as unknown[]).forEach((raw, index) => {
      if (!Array.isArray(raw) || raw.length !== 2) {
        errors.push(`Seam ${index} must contain two vertex indices`)
        return
      }
      const [a, b] = raw
      if (!Number.isInteger(a) || !Number.isInteger(b) || (a as number) < 0 || (b as number) < 0 || (a as number) >= vertices.length || (b as number) >= vertices.length || a === b) {
        errors.push(`Seam ${index} has invalid vertex indices`)
        return
      }
      const key = edgeKey(a as number, b as number)
      if (seamKeys.has(key)) errors.push(`Seam ${index} duplicates an existing seam`)
      seamKeys.add(key)
      if (!edgeKeys.has(key)) errors.push(`Seam ${index} does not reference an existing mesh edge`)
    })
  }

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

/**
 * Move selected vertices with a smooth distance-based falloff, like Blender's
 * proportional editing. The radius is measured in mesh-local units.
 */
export function moveVerticesProportionally(
  mesh: MeshData,
  vertexIndices: number[],
  delta: Vec3,
  radius: number,
): MeshData {
  const validation = validateMeshData(mesh)
  if (!validation.valid) throw new Error(`Cannot proportionally move vertices on invalid mesh: ${validation.errors.join('; ')}`)
  if (!delta.every(Number.isFinite)) throw new Error('Vertex movement delta must contain finite values')
  if (!Number.isFinite(radius) || radius <= 0) throw new Error('Proportional editing radius must be greater than zero')
  if (!Array.isArray(vertexIndices) || !vertexIndices.length ||
      vertexIndices.some(index => !Number.isInteger(index) || index < 0 || index >= mesh.vertices.length)) {
    throw new Error('Vertex selection is empty or contains an invalid index')
  }
  const selected = new Set(vertexIndices)
  if (selected.size !== vertexIndices.length) throw new Error('Vertex selection contains duplicate indices')
  const anchors = [...selected].map(index => mesh.vertices[index])
  const vertices = mesh.vertices.map((point, index) => {
    let weight = selected.has(index) ? 1 : 0
    if (!selected.has(index)) {
      let nearest = Number.POSITIVE_INFINITY
      for (const anchor of anchors) {
        nearest = Math.min(nearest, Math.hypot(
          point[0] - anchor[0], point[1] - anchor[1], point[2] - anchor[2],
        ))
      }
      if (nearest < radius) {
        const t = 1 - nearest / radius
        weight = t * t * (3 - 2 * t)
      }
    }
    return [
      point[0] + delta[0] * weight,
      point[1] + delta[1] * weight,
      point[2] + delta[2] * weight,
    ] as Vec3
  })
  const result: MeshData = { ...mesh, vertices }
  const resultValidation = validateMeshData(result)
  if (!resultValidation.valid) throw new Error(`Proportional movement produced invalid topology: ${resultValidation.errors.join('; ')}`)
  return result
}


/**
 * Slide valence-two vertices along their local edge-chain tangent.
 * The signed amount is a fraction of the shorter incident edge length,
 * bounded to [-1, 1]. Topology, face-corner UVs, materials and seam metadata
 * are retained; only selected vertex coordinates change.
 */
export function slideVertices(mesh: MeshData, vertexIndices: number[], amount: number): MeshData {
  const validation = validateMeshData(mesh)
  if (!validation.valid) throw new Error(`Cannot slide vertices on invalid mesh: ${validation.errors.join('; ')}`)
  if (!Array.isArray(vertexIndices) || vertexIndices.length === 0) throw new Error('Vertex slide requires at least one selected vertex')
  if (new Set(vertexIndices).size !== vertexIndices.length) throw new Error('Vertex slide selection contains duplicate indices')
  if (vertexIndices.some(index => !Number.isInteger(index) || index < 0 || index >= mesh.vertices.length)) throw new Error('Vertex slide selection contains an invalid index')
  if (!Number.isFinite(amount) || amount < -1 || amount > 1) throw new Error('Vertex slide amount must be between -1 and 1')

  const neighbors = mesh.vertices.map(() => new Set<number>())
  for (const [a, b] of mesh.edges) {
    neighbors[a].add(b)
    neighbors[b].add(a)
  }
  const selected = new Set(vertexIndices)
  const vertices = mesh.vertices.map(point => [...point] as Vec3)

  for (const index of selected) {
    const adjacent = [...neighbors[index]]
    if (adjacent.length !== 2) {
      throw new Error(`Vertex ${index} cannot slide: exactly two connected edges are required`)
    }
    const current = mesh.vertices[index]
    const previous = mesh.vertices[adjacent[0]]
    const next = mesh.vertices[adjacent[1]]
    const incoming: Vec3 = [current[0] - previous[0], current[1] - previous[1], current[2] - previous[2]]
    const outgoing: Vec3 = [next[0] - current[0], next[1] - current[1], next[2] - current[2]]
    const incomingLength = Math.hypot(...incoming)
    const outgoingLength = Math.hypot(...outgoing)
    if (incomingLength <= 1e-10 || outgoingLength <= 1e-10) throw new Error(`Vertex ${index} cannot slide along a zero-length edge`)
    const tangent: Vec3 = [
      incoming[0] / incomingLength + outgoing[0] / outgoingLength,
      incoming[1] / incomingLength + outgoing[1] / outgoingLength,
      incoming[2] / incomingLength + outgoing[2] / outgoingLength,
    ]
    const tangentLength = Math.hypot(...tangent)
    if (tangentLength <= 1e-10) throw new Error(`Vertex ${index} has an ambiguous slide direction`)
    const distance = Math.min(incomingLength, outgoingLength) * amount / tangentLength
    vertices[index] = [
      current[0] + tangent[0] * distance,
      current[1] + tangent[1] * distance,
      current[2] + tangent[2] * distance,
    ]
  }

  const result: MeshData = { ...mesh, vertices }
  const resultValidation = validateMeshData(result)
  if (!resultValidation.valid) throw new Error(`Vertex slide produced invalid topology: ${resultValidation.errors.join('; ')}`)
  return result
}

/**
 * Slide one connected edge chain across its adjacent quad strip.
 * Positive and negative offsets choose opposite sides of the oriented chain.
 * Only vertex positions change; face winding, corner UVs, materials and seams
 * are preserved. Unsupported/non-manifold topology is rejected.
 */
export function slideEdgeLoop(mesh: MeshData, edgeIndices: number[], amount: number): MeshData {
  const validation = validateMeshData(mesh)
  if (!validation.valid) throw new Error(`Cannot slide edges on invalid mesh: ${validation.errors.join('; ')}`)
  if (!Array.isArray(edgeIndices) || edgeIndices.length === 0) throw new Error('Edge slide requires at least one selected edge')
  if (new Set(edgeIndices).size !== edgeIndices.length) throw new Error('Edge slide selection contains duplicate indices')
  if (edgeIndices.some(index => !Number.isInteger(index) || index < 0 || index >= mesh.edges.length)) throw new Error('Edge slide selection contains an invalid index')
  if (!Number.isFinite(amount) || amount < -1 || amount > 1 || Math.abs(amount) < 1e-10) throw new Error('Edge slide amount must be non-zero and between -1 and 1')

  const selected = new Set(edgeIndices)
  const vertexEdges = new Map<number, number[]>()
  for (const index of selected) {
    const [a, b] = mesh.edges[index]
    vertexEdges.set(a, [...(vertexEdges.get(a) ?? []), index])
    vertexEdges.set(b, [...(vertexEdges.get(b) ?? []), index])
  }
  for (const [vertex, incident] of vertexEdges) {
    if (incident.length > 2 || incident.length === 0) throw new Error(`Edge slide selection branches at vertex ${vertex}`)
  }
  const endpoints = [...vertexEdges].filter(([, incident]) => incident.length === 1).map(([vertex]) => vertex)
  if (endpoints.length !== 0 && endpoints.length !== 2) throw new Error('Edge slide requires one open chain or one closed loop')
  const start = endpoints.length ? Math.min(...endpoints) : Math.min(...vertexEdges.keys())
  const ordered: Array<{ edge: number; from: number; to: number }> = []
  const visited = new Set<number>()
  let current = start
  let previousEdge = -1
  while (true) {
    const nextEdge = (vertexEdges.get(current) ?? []).find(index => index !== previousEdge && !visited.has(index))
    if (nextEdge === undefined) break
    const [a, b] = mesh.edges[nextEdge]
    const next = a === current ? b : a
    ordered.push({ edge: nextEdge, from: current, to: next })
    visited.add(nextEdge)
    previousEdge = nextEdge
    current = next
    if (current === start) break
  }
  if (visited.size !== selected.size) throw new Error('Edge slide supports one connected edge chain at a time')

  const edgeKey = (a: number, b: number) => a < b ? `${a}:${b}` : `${b}:${a}`
  const edgeIndexByKey = new Map(mesh.edges.map(([a, b], index) => [edgeKey(a, b), index]))
  const selectedEdgeKeys = new Set(edgeIndices.map(index => edgeKey(...mesh.edges[index])))
  const incidentFaces = mesh.edges.map(() => [] as number[])
  mesh.faces.forEach((face, faceIndex) => {
    for (let corner = 0; corner < face.vertices.length; corner += 1) {
      const a = face.vertices[corner]
      const b = face.vertices[(corner + 1) % face.vertices.length]
      const edgeIndex = edgeIndexByKey.get(edgeKey(a, b))
      if (edgeIndex !== undefined) incidentFaces[edgeIndex].push(faceIndex)
    }
    let selectedOnFace = 0
    for (let corner = 0; corner < face.vertices.length; corner += 1) {
      if (selectedEdgeKeys.has(edgeKey(face.vertices[corner], face.vertices[(corner + 1) % face.vertices.length]))) selectedOnFace += 1
    }
    if (selectedOnFace > 1) throw new Error('Edge slide chain must cross each quad strip face through a single selected edge')
  })
  const proposals = new Map<number, Vec3[]>()
  for (const item of ordered) {
    const faces = incidentFaces[item.edge]
    if (faces.length !== 2) throw new Error('Edge slide requires manifold edges shared by exactly two faces')
    const directedFace = faces.find(faceIndex => {
      const loop = mesh.faces[faceIndex].vertices
      return loop.some((vertex, corner) => vertex === item.from && loop[(corner + 1) % loop.length] === item.to)
    })
    if (directedFace === undefined) throw new Error('Edge slide could not orient the selected edge chain')
    const chosenFace = mesh.faces[amount > 0 ? directedFace : faces.find(faceIndex => faceIndex !== directedFace)!]
    if (chosenFace.vertices.length !== 4) throw new Error('Edge slide currently supports quad faces only')
    const corner = chosenFace.vertices.findIndex((vertex, index) => vertex === item.from && chosenFace.vertices[(index + 1) % 4] === item.to)
    const reverseCorner = chosenFace.vertices.findIndex((vertex, index) => vertex === item.to && chosenFace.vertices[(index + 1) % 4] === item.from)
    const face = chosenFace
    const fromTarget = amount > 0 ? face.vertices[(corner + 3) % 4] : face.vertices[(reverseCorner + 3) % 4]
    const toTarget = amount > 0 ? face.vertices[(corner + 2) % 4] : face.vertices[(reverseCorner + 2) % 4]
    if (fromTarget === undefined || toTarget === undefined) throw new Error('Edge slide encountered an ambiguous quad correspondence')
    proposals.set(item.from, [...(proposals.get(item.from) ?? []), mesh.vertices[fromTarget]])
    proposals.set(item.to, [...(proposals.get(item.to) ?? []), mesh.vertices[toTarget]])
  }

  const vertices = mesh.vertices.map(point => [...point] as Vec3)
  for (const [index, targets] of proposals) {
    const current = mesh.vertices[index]
    const target: Vec3 = [0, 0, 0]
    for (const point of targets) for (let axis = 0; axis < 3; axis += 1) target[axis] += point[axis] / targets.length
    vertices[index] = [
      current[0] + (target[0] - current[0]) * Math.abs(amount),
      current[1] + (target[1] - current[1]) * Math.abs(amount),
      current[2] + (target[2] - current[2]) * Math.abs(amount),
    ]
  }
  const result: MeshData = { ...mesh, vertices }
  const resultValidation = validateMeshData(result)
  if (!resultValidation.valid) throw new Error(`Edge slide produced invalid mesh data: ${resultValidation.errors.join('; ')}`)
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


/** Split multiple original edges, resolving each by its stable endpoint IDs after every edit. */
export function splitEdges(mesh: MeshData, edgeIndices: number[]): MeshData {
  const validation = validateMeshData(mesh)
  if (!validation.valid) throw new Error(`Cannot split edges on invalid mesh: ${validation.errors.join('; ')}`)
  if (!Array.isArray(edgeIndices) || edgeIndices.length === 0) throw new Error('Edge selection is empty')
  if (edgeIndices.some(index => !Number.isInteger(index) || index < 0 || index >= mesh.edges.length)) throw new Error('Edge selection contains an out-of-range index')
  if (new Set(edgeIndices).size !== edgeIndices.length) throw new Error('Edge selection contains duplicate indices')
  const selectedPairs = edgeIndices.map(index => [...mesh.edges[index]] as Edge)
  let result = mesh
  for (const [a, b] of selectedPairs) {
    const currentIndex = result.edges.findIndex(edge => edgeKey(edge[0], edge[1]) === edgeKey(a, b))
    if (currentIndex < 0) throw new Error('An original selected edge no longer exists')
    result = splitEdge(result, currentIndex)
  }
  return result
}




/**
 * Project each selected polygon onto its own local 2D plane and pack the
 * resulting rectangular islands into a deterministic square grid atlas.
 * This is a per-face planar unwrap, not an angle-based global smart unwrap.
 */
/**
 * Project each selected polygon onto its own local 2D plane, then pack the
 * resulting rectangles with a deterministic, rotation-aware shelf packer.
 * Island scale is shared, so relative texel density is consistent.
 */
export function planarUnwrapFaces(mesh: MeshData, faceIndices: number[], margin = 0.04): MeshData {
  const validation = validateMeshData(mesh)
  if (!validation.valid) throw new Error(`Cannot unwrap invalid mesh: ${validation.errors.join('; ')}`)
  if (!Array.isArray(faceIndices) || faceIndices.length === 0) throw new Error('Select at least one face to unwrap')
  if (new Set(faceIndices).size !== faceIndices.length || faceIndices.some(index => !Number.isInteger(index) || index < 0 || index >= mesh.faces.length)) {
    throw new Error('Face selection contains duplicate or out-of-range indices')
  }
  if (!Number.isFinite(margin) || margin < 0 || margin >= 0.25) throw new Error('UV island margin must be between 0 and 0.25')

  const islands = faceIndices.map(faceIndex => {
    const face = mesh.faces[faceIndex]
    const points = face.vertices.map(index => mesh.vertices[index])
    let nx = 0, ny = 0, nz = 0
    for (let i = 0; i < points.length; i += 1) {
      const a = points[i], b = points[(i + 1) % points.length]
      nx += (a[1] - b[1]) * (a[2] + b[2])
      ny += (a[2] - b[2]) * (a[0] + b[0])
      nz += (a[0] - b[0]) * (a[1] + b[1])
    }
    const normalLength = Math.hypot(nx, ny, nz)
    if (!Number.isFinite(normalLength) || normalLength < 1e-10) throw new Error(`Face ${faceIndex} is degenerate and cannot be unwrapped`)
    nx /= normalLength; ny /= normalLength; nz /= normalLength

    let tx = 0, ty = 0, tz = 0, longest = 0
    for (let i = 0; i < points.length; i += 1) {
      const a = points[i], b = points[(i + 1) % points.length]
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]
      const projection = dx * nx + dy * ny + dz * nz
      const px = dx - nx * projection, py = dy - ny * projection, pz = dz - nz * projection
      const length = px * px + py * py + pz * pz
      if (length > longest) { longest = length; tx = px; ty = py; tz = pz }
    }
    if (longest < 1e-12) throw new Error(`Face ${faceIndex} has no stable tangent for UV projection`)
    const tangentLength = Math.sqrt(longest)
    tx /= tangentLength; ty /= tangentLength; tz /= tangentLength
    const bx = ny * tz - nz * ty
    const by = nz * tx - nx * tz
    const bz = nx * ty - ny * tx

    const projected = points.map(point => [
      point[0] * tx + point[1] * ty + point[2] * tz,
      point[0] * bx + point[1] * by + point[2] * bz,
    ] as Vec2)
    const minU = Math.min(...projected.map(point => point[0]))
    const maxU = Math.max(...projected.map(point => point[0]))
    const minV = Math.min(...projected.map(point => point[1]))
    const maxV = Math.max(...projected.map(point => point[1]))
    const width = maxU - minU, height = maxV - minV
    if (width < 1e-10 || height < 1e-10) throw new Error(`Face ${faceIndex} has zero projected area`)
    return { faceIndex, projected, minU, maxU, minV, maxV, width, height }
  })

  type Placement = { x: number; y: number; rotated: boolean }
  const gutter = margin
  const ordered = [...islands].sort((a, b) =>
    Math.max(b.width, b.height) - Math.max(a.width, a.height) ||
    b.width * b.height - a.width * a.height ||
    a.faceIndex - b.faceIndex,
  )
  const pack = (scale: number): Map<number, Placement> | null => {
    let shelfX = 0, shelfY = 0, shelfHeight = 0
    const placements = new Map<number, Placement>()
    for (const island of ordered) {
      const options = [
        { width: island.width * scale + gutter * 2, height: island.height * scale + gutter * 2, rotated: false },
        { width: island.height * scale + gutter * 2, height: island.width * scale + gutter * 2, rotated: true },
      ].filter(option => option.width <= 1 + 1e-10 && option.height <= 1 + 1e-10)
      if (!options.length) return null
      let chosen = options
        .filter(option => shelfX + option.width <= 1 + 1e-10)
        .sort((a, b) => Math.max(shelfHeight, a.height) - Math.max(shelfHeight, b.height) || a.width - b.width)[0]
      if (!chosen) {
        if (shelfHeight > 0) shelfY += shelfHeight
        shelfX = 0
        shelfHeight = 0
        chosen = [...options].sort((a, b) => a.height - b.height || a.width - b.width)[0]
      }
      if (shelfY + chosen.height > 1 + 1e-10) return null
      placements.set(island.faceIndex, { x: shelfX + gutter, y: shelfY + gutter, rotated: chosen.rotated })
      shelfX += chosen.width
      shelfHeight = Math.max(shelfHeight, chosen.height)
    }
    return placements
  }

  if (!pack(0)) throw new Error('UV island margins are too large to fit the selected faces in a 0–1 atlas')
  let low = 0, high = 1
  for (let iteration = 0; iteration < 52; iteration += 1) {
    const middle = (low + high) / 2
    if (pack(middle)) low = middle
    else high = middle
  }
  const placements = pack(low)
  if (!placements) throw new Error('UV island packing failed validation')

  const faces = mesh.faces.map((face, index) => ({
    ...face,
    vertices: [...face.vertices],
    uvs: face.uvs.map(([u, v]) => [u, v] as Vec2),
  }))
  for (const island of islands) {
    const placement = placements.get(island.faceIndex)
    if (!placement) throw new Error(`UV island ${island.faceIndex} has no packing placement`)
    faces[island.faceIndex].uvs = island.projected.map(([u, v]) => {
      const localU = u - island.minU
      const localV = v - island.minV
      const packedU = placement.rotated
        ? placement.x + localV * low
        : placement.x + localU * low
      const packedV = placement.rotated
        ? 1 - (placement.y + (island.maxU - u) * low)
        : 1 - (placement.y + localV * low)
      return [packedU, packedV] as Vec2
    })
  }

  const result = { ...mesh, faces }
  const resultValidation = validateMeshData(result)
  if (!resultValidation.valid) throw new Error(`UV unwrap produced invalid mesh data: ${resultValidation.errors.join('; ')}`)
  return result
}

/** Update per-corner UV coordinates for one polygon without changing shared vertex topology. */
export function setFaceUVs(mesh: MeshData, faceIndex: number, uvs: Vec2[]): MeshData {
  const validation = validateMeshData(mesh)
  if (!validation.valid) throw new Error(`Cannot edit UVs on invalid mesh: ${validation.errors.join('; ')}`)
  if (!Number.isInteger(faceIndex) || faceIndex < 0 || faceIndex >= mesh.faces.length) throw new Error('Face index is out of range')
  const face = mesh.faces[faceIndex]
  if (!Array.isArray(uvs) || uvs.length !== face.vertices.length) throw new Error('UV count must match face corner count')
  if (uvs.some(uv => !Array.isArray(uv) || uv.length !== 2 || !uv.every(value => Number.isFinite(value) && Math.abs(value) <= 10000))) throw new Error('UV coordinates must be finite bounded pairs')
  const faces = mesh.faces.map((current, index) => index === faceIndex
    ? { ...current, uvs: uvs.map(([u, v]) => [u, v] as Vec2) }
    : { ...current, vertices: [...current.vertices], uvs: current.uvs.map(([u, v]) => [u, v] as Vec2) })
  const result = { ...mesh, faces }
  const resultValidation = validateMeshData(result)
  if (!resultValidation.valid) throw new Error(`UV edit produced invalid mesh: ${resultValidation.errors.join('; ')}`)
  return result
}

/**
 * Cut a quad edge loop through adjacent faces. The operation follows the
 * opposite edge of each quad and stops at a boundary or non-quad face.
 * Each crossed face is split into two quads; the source mesh is immutable.
 */
export function loopCutEdge(mesh: MeshData, edgeIndex: number, factor = 0.5): MeshData {
  const validation = validateMeshData(mesh)
  if (!validation.valid) throw new Error(`Cannot loop cut invalid mesh: ${validation.errors.join('; ')}`)
  if (!Number.isInteger(edgeIndex) || edgeIndex < 0 || edgeIndex >= mesh.edges.length) throw new Error('Edge index is out of range')
  if (!Number.isFinite(factor) || factor <= 0.001 || factor >= 0.999) throw new Error('Loop cut factor must be between 0.001 and 0.999')

  const splitFactors = new Map<string, { edge: Edge; factor: number }>()
  let currentEdge: Edge = [...mesh.edges[edgeIndex]] as Edge
  let currentFactor = factor
  let faceIndex = mesh.faces.findIndex(face => face.vertices.some((vertex, i) => {
    const next = face.vertices[(i + 1) % face.vertices.length]
    return (vertex === currentEdge[0] && next === currentEdge[1]) || (vertex === currentEdge[1] && next === currentEdge[0])
  }))
  if (faceIndex < 0) throw new Error('Selected edge is not connected to a face')

  const visited = new Set<string>()
  while (faceIndex >= 0) {
    const key = edgeKey(currentEdge[0], currentEdge[1])
    if (visited.has(key)) break
    visited.add(key)
    const face = mesh.faces[faceIndex]
    const position = face.vertices.findIndex((vertex, i) => {
      const next = face.vertices[(i + 1) % face.vertices.length]
      return (vertex === currentEdge[0] && next === currentEdge[1]) || (vertex === currentEdge[1] && next === currentEdge[0])
    })
    if (position < 0) break
    splitFactors.set(key, { edge: currentEdge, factor: currentFactor })
    if (face.vertices.length !== 4) break

    const orientedStart = face.vertices[position]
    const orientedEnd = face.vertices[(position + 1) % 4]
    const factorAlongFace = orientedStart === currentEdge[0] && orientedEnd === currentEdge[1] ? currentFactor : 1 - currentFactor
    const oppositeStart = face.vertices[(position + 2) % 4]
    const oppositeEnd = face.vertices[(position + 3) % 4]
    const oppositeFactorAlongFace = 1 - factorAlongFace
    const oppositeFactor = oppositeStart < oppositeEnd ? oppositeFactorAlongFace : 1 - oppositeFactorAlongFace
    const oppositeEdge: Edge = oppositeStart < oppositeEnd ? [oppositeStart, oppositeEnd] : [oppositeEnd, oppositeStart]
    const oppositeKey = edgeKey(oppositeEdge[0], oppositeEdge[1])
    splitFactors.set(oppositeKey, { edge: oppositeEdge, factor: oppositeFactor })

    const nextFace = mesh.faces.findIndex((candidate, index) => index !== faceIndex && candidate.vertices.some((vertex, i) => {
      const next = candidate.vertices[(i + 1) % candidate.vertices.length]
      return (vertex === oppositeEdge[0] && next === oppositeEdge[1]) || (vertex === oppositeEdge[1] && next === oppositeEdge[0])
    }))
    if (nextFace < 0 || visited.has(oppositeKey)) break
    currentEdge = oppositeEdge
    currentFactor = oppositeFactor
    faceIndex = nextFace
  }

  const vertices = mesh.vertices.map(point => [...point] as Vec3)
  const splitVertices = new Map<string, number>()
  for (const [key, split] of splitFactors) {
    const [a, b] = split.edge
    const pa = mesh.vertices[a]
    const pb = mesh.vertices[b]
    vertices.push([
      pa[0] + (pb[0] - pa[0]) * split.factor,
      pa[1] + (pb[1] - pa[1]) * split.factor,
      pa[2] + (pb[2] - pa[2]) * split.factor,
    ])
    splitVertices.set(key, vertices.length - 1)
  }

  const faces: MeshFace[] = []
  for (const face of mesh.faces) {
    const cutPositions = face.vertices.map((vertex, i) => splitFactors.has(edgeKey(vertex, face.vertices[(i + 1) % face.vertices.length])) ? i : -1).filter(i => i >= 0)
    if (face.vertices.length === 4 && cutPositions.length === 2 && (cutPositions[0] + 2) % 4 === cutPositions[1] || face.vertices.length === 4 && cutPositions.length === 2 && (cutPositions[1] + 2) % 4 === cutPositions[0]) {
      const i = cutPositions[0]
      const j = (i + 2) % 4
      const a = face.vertices[i]
      const b = face.vertices[(i + 1) % 4]
      const c = face.vertices[(i + 2) % 4]
      const d = face.vertices[(i + 3) % 4]
      const pKey = edgeKey(a, b)
      const qKey = edgeKey(c, d)
      const pIndex = splitVertices.get(pKey)!
      const qIndex = splitVertices.get(qKey)!
      const pSplit = splitFactors.get(pKey)!
      const qSplit = splitFactors.get(qKey)!
      const pT = a === pSplit.edge[0] ? pSplit.factor : 1 - pSplit.factor
      const qT = c === qSplit.edge[0] ? qSplit.factor : 1 - qSplit.factor
      const pUV: Vec2 = [
        face.uvs[i][0] + (face.uvs[(i + 1) % 4][0] - face.uvs[i][0]) * pT,
        face.uvs[i][1] + (face.uvs[(i + 1) % 4][1] - face.uvs[i][1]) * pT,
      ]
      const qUV: Vec2 = [
        face.uvs[(i + 2) % 4][0] + (face.uvs[(i + 3) % 4][0] - face.uvs[(i + 2) % 4][0]) * qT,
        face.uvs[(i + 2) % 4][1] + (face.uvs[(i + 3) % 4][1] - face.uvs[(i + 2) % 4][1]) * qT,
      ]
      faces.push({
        vertices: [pIndex, b, c, qIndex],
        uvs: [pUV, [...face.uvs[(i + 1) % 4]], [...face.uvs[(i + 2) % 4]], qUV],
        materialIndex: face.materialIndex,
      })
      faces.push({
        vertices: [qIndex, d, a, pIndex],
        uvs: [qUV, [...face.uvs[(i + 3) % 4]], [...face.uvs[i]], pUV],
        materialIndex: face.materialIndex,
      })
      continue
    }

    const corners: number[] = []
    const uvs: Vec2[] = []
    for (let i = 0; i < face.vertices.length; i += 1) {
      const current = face.vertices[i]
      const next = face.vertices[(i + 1) % face.vertices.length]
      corners.push(current)
      uvs.push([...face.uvs[i]] as Vec2)
      const key = edgeKey(current, next)
      const splitIndex = splitVertices.get(key)
      if (splitIndex !== undefined) {
        const split = splitFactors.get(key)!
        const t = current === split.edge[0] ? split.factor : 1 - split.factor
        const nextUV = face.uvs[(i + 1) % face.vertices.length]
        uvs.push([
          face.uvs[i][0] + (nextUV[0] - face.uvs[i][0]) * t,
          face.uvs[i][1] + (nextUV[1] - face.uvs[i][1]) * t,
        ])
        corners.push(splitIndex)
      }
    }
    faces.push({ vertices: corners, uvs, materialIndex: face.materialIndex })
  }

  const result: MeshData = { name: mesh.name, vertices, edges: rebuildEdges(faces), faces }
  const resultValidation = validateMeshData(result)
  if (!resultValidation.valid) throw new Error(`Loop cut produced invalid topology: ${resultValidation.errors.join('; ')}`)
  return result
}

/** Validate a set of non-adjacent faces for independent topology operations. */
function independentFaceIndices(mesh: MeshData, faceIndices: number[]): number[] {
  const validation = validateMeshData(mesh)
  if (!validation.valid) throw new Error(`Cannot edit invalid mesh: ${validation.errors.join('; ')}`)
  if (!Array.isArray(faceIndices) || faceIndices.length === 0) throw new Error('Face selection is empty')
  if (faceIndices.some(index => !Number.isInteger(index) || index < 0 || index >= mesh.faces.length)) throw new Error('Face selection contains an out-of-range index')
  const unique = [...new Set(faceIndices)]
  if (unique.length !== faceIndices.length) throw new Error('Face selection contains duplicate indices')
  const usedEdges = new Set<string>()
  for (const index of unique) {
    const face = mesh.faces[index]
    const faceEdges = face.vertices.map((vertex, i) => edgeKey(vertex, face.vertices[(i + 1) % face.vertices.length]))
    if (faceEdges.some(key => usedEdges.has(key))) throw new Error('Selected faces share an edge; select non-adjacent faces')
    faceEdges.forEach(key => usedEdges.add(key))
  }
  return unique.sort((a, b) => b - a)
}

/** Extrude multiple non-adjacent faces, preserving independent caps and side walls. */
export function extrudeFaces(mesh: MeshData, faceIndices: number[], distance: number): MeshData {
  const ordered = independentFaceIndices(mesh, faceIndices)
  let result = mesh
  for (const index of ordered) result = extrudeFace(result, index, distance)
  return result
}

/** Inset multiple non-adjacent faces without mutating the source mesh. */
export function insetFaces(mesh: MeshData, faceIndices: number[], amount: number): MeshData {
  const ordered = independentFaceIndices(mesh, faceIndices)
  let result = mesh
  for (const index of ordered) result = insetFace(result, index, amount)
  return result
}

/** Bevel multiple non-adjacent faces without mutating the source mesh. */
export function bevelFaces(mesh: MeshData, faceIndices: number[], width: number, depth: number): MeshData {
  const ordered = independentFaceIndices(mesh, faceIndices)
  let result = mesh
  for (const index of ordered) result = bevelFace(result, index, width, depth)
  return result
}

/** Resolve the polygon face for a Three.js triangle index in the non-indexed buffer. */
export function faceIdForTriangle(faceIds: number[], triangleIndex: number): number | null {
  if (!Number.isInteger(triangleIndex) || triangleIndex < 0) return null
  const faceId = faceIds[triangleIndex * 3]
  return Number.isInteger(faceId) && faceId >= 0 ? faceId : null
}

export type MeshDiagnostics = {
  boundaryEdges: number
  nonManifoldEdges: number
  looseVertices: number
  degenerateFaces: number
}

/**
 * Read-only topology and surface-integrity report for an editable mesh.
 * Degenerate faces are detected from their 3D triangulated surface area.
 */
export function inspectMeshDiagnostics(mesh: MeshData): MeshDiagnostics {
  const validation = validateMeshData(mesh)
  if (!validation.valid) throw new Error(`Cannot inspect invalid mesh: ${validation.errors.join('; ')}`)

  const edgeUseCounts = new Map<string, number>()
  const usedVertices = new Set<number>()
  for (const face of mesh.faces) {
    for (let corner = 0; corner < face.vertices.length; corner += 1) {
      const a = face.vertices[corner]
      const b = face.vertices[(corner + 1) % face.vertices.length]
      const key = edgeKey(a, b)
      edgeUseCounts.set(key, (edgeUseCounts.get(key) ?? 0) + 1)
      usedVertices.add(a)
    }
  }

  const boundaryEdges = [...edgeUseCounts.values()].filter(count => count === 1).length
  const nonManifoldEdges = [...edgeUseCounts.values()].filter(count => count > 2).length
  const looseVertices = mesh.vertices.length - usedVertices.size

  const bounds = mesh.vertices.reduce((acc, vertex) => ({
    min: acc.min.map((value, axis) => Math.min(value, vertex[axis])) as Vec3,
    max: acc.max.map((value, axis) => Math.max(value, vertex[axis])) as Vec3,
  }), { min: [...mesh.vertices[0]] as Vec3, max: [...mesh.vertices[0]] as Vec3 })
  const diagonal = Math.hypot(
    bounds.max[0] - bounds.min[0],
    bounds.max[1] - bounds.min[1],
    bounds.max[2] - bounds.min[2],
  )
  const areaEpsilon = Math.max(1e-24, diagonal * diagonal * 1e-12)
  let degenerateFaces = 0

  for (const face of mesh.faces) {
    const origin = mesh.vertices[face.vertices[0]]
    let doubledArea = 0
    for (let corner = 1; corner < face.vertices.length - 1; corner += 1) {
      const b = mesh.vertices[face.vertices[corner]]
      const c = mesh.vertices[face.vertices[corner + 1]]
      const ab: Vec3 = [b[0] - origin[0], b[1] - origin[1], b[2] - origin[2]]
      const ac: Vec3 = [c[0] - origin[0], c[1] - origin[1], c[2] - origin[2]]
      const cross: Vec3 = [
        ab[1] * ac[2] - ab[2] * ac[1],
        ab[2] * ac[0] - ab[0] * ac[2],
        ab[0] * ac[1] - ab[1] * ac[0],
      ]
      doubledArea += Math.hypot(cross[0], cross[1], cross[2])
    }
    if (!Number.isFinite(doubledArea) || doubledArea <= areaEpsilon) degenerateFaces += 1
  }

  return { boundaryEdges, nonManifoldEdges, looseVertices, degenerateFaces }
}

/**
 * Ear-clip a simple polygon after projecting it onto its dominant plane.
 * Returned entries are source-corner indices, so UVs and winding stay aligned.
 * Degenerate or self-intersecting polygons are rejected instead of producing
 * overlapping triangles.
 */
function triangulatePolygonCorners(mesh: MeshData, face: MeshFace): number[][] {
  const points = face.vertices.map(index => mesh.vertices[index])
  if (points.length === 3) return [[0, 1, 2]]

  const normal: Vec3 = [0, 0, 0]
  for (let i = 0; i < points.length; i += 1) {
    const current = points[i]
    const next = points[(i + 1) % points.length]
    normal[0] += (current[1] - next[1]) * (current[2] + next[2])
    normal[1] += (current[2] - next[2]) * (current[0] + next[0])
    normal[2] += (current[0] - next[0]) * (current[1] + next[1])
  }
  const magnitude = Math.hypot(...normal)
  if (!Number.isFinite(magnitude) || magnitude <= 1e-12) {
    throw new Error('Cannot triangulate a degenerate polygon with zero projected area')
  }
  const axis = Math.abs(normal[0]) >= Math.abs(normal[1]) && Math.abs(normal[0]) >= Math.abs(normal[2])
    ? 0
    : Math.abs(normal[1]) >= Math.abs(normal[2]) ? 1 : 2
  const projected = points.map(point => axis === 0
    ? [point[1], point[2]] as Vec2
    : axis === 1 ? [point[0], point[2]] as Vec2 : [point[0], point[1]] as Vec2)
  const extent = Math.max(
    Math.max(...projected.map(point => point[0])) - Math.min(...projected.map(point => point[0])),
    Math.max(...projected.map(point => point[1])) - Math.min(...projected.map(point => point[1])),
  )
  const epsilon = Math.max(1e-14, extent * extent * 1e-10)
  const cross = (a: Vec2, b: Vec2, c: Vec2) =>
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
  let signedArea = 0
  for (let i = 0; i < projected.length; i += 1) {
    const current = projected[i]
    const next = projected[(i + 1) % projected.length]
    signedArea += current[0] * next[1] - next[0] * current[1]
  }
  if (Math.abs(signedArea) <= epsilon) throw new Error('Cannot triangulate a degenerate polygon with zero projected area')
  const orientation = Math.sign(signedArea)
  const pointInTriangle = (point: Vec2, a: Vec2, b: Vec2, c: Vec2) =>
    cross(a, b, point) * orientation >= -epsilon &&
    cross(b, c, point) * orientation >= -epsilon &&
    cross(c, a, point) * orientation >= -epsilon

  const remaining = projected.map((_, index) => index)
  const triangles: number[][] = []
  let guard = remaining.length * remaining.length
  while (remaining.length > 3 && guard-- > 0) {
    let clipped = false
    // Start at corner 1 to retain the editor's familiar fan result for convex quads.
    for (let cursor = 1; cursor < remaining.length; cursor += 1) {
      const previous = remaining[(cursor - 1 + remaining.length) % remaining.length]
      const current = remaining[cursor]
      const next = remaining[(cursor + 1) % remaining.length]
      const a = projected[previous]
      const b = projected[current]
      const c = projected[next]
      if (cross(a, b, c) * orientation <= epsilon) continue
      let containsCorner = false
      for (const candidate of remaining) {
        if (candidate === previous || candidate === current || candidate === next) continue
        if (pointInTriangle(projected[candidate], a, b, c)) {
          containsCorner = true
          break
        }
      }
      if (containsCorner) continue
      triangles.push([previous, current, next])
      remaining.splice(cursor, 1)
      clipped = true
      break
    }
    if (!clipped) throw new Error('Cannot triangulate this polygon: it may be self-intersecting or degenerate')
  }
  if (remaining.length !== 3 || Math.abs(cross(
    projected[remaining[0]], projected[remaining[1]], projected[remaining[2]],
  )) <= epsilon) {
    throw new Error('Cannot triangulate this polygon: remaining corners are degenerate')
  }
  triangles.push([...remaining])
  return triangles
}

/**
 * Triangulate only the requested polygon faces using robust ear clipping.
 * Returns the new face indices for selection.
 */
export function triangulateSelectedFaces(
  mesh: MeshData,
  faceIndices: number[],
): { mesh: MeshData; selectedFaceIndices: number[] } {
  const validation = validateMeshData(mesh)
  if (!validation.valid) throw new Error(`Cannot triangulate invalid mesh: ${validation.errors.join('; ')}`)
  if (!Array.isArray(faceIndices) || faceIndices.length === 0) {
    throw new Error('Select at least one face to triangulate')
  }
  if (new Set(faceIndices).size !== faceIndices.length) {
    throw new Error('Face selection contains duplicate indices')
  }
  for (const index of faceIndices) {
    if (!Number.isInteger(index) || index < 0 || index >= mesh.faces.length) {
      throw new Error('Selected face index is out of range')
    }
  }

  const selected = new Set(faceIndices)
  const faces: MeshFace[] = []
  const selectedFaceIndices: number[] = []
  mesh.faces.forEach((face, faceIndex) => {
    if (!selected.has(faceIndex) || face.vertices.length === 3) {
      const nextIndex = faces.length
      faces.push({
        vertices: [...face.vertices],
        uvs: face.uvs.map(uv => [...uv] as Vec2),
        materialIndex: face.materialIndex,
      })
      if (selected.has(faceIndex)) selectedFaceIndices.push(nextIndex)
      return
    }

    for (const triangle of triangulatePolygonCorners(mesh, face)) {
      selectedFaceIndices.push(faces.length)
      faces.push({
        vertices: triangle.map(corner => face.vertices[corner]),
        uvs: triangle.map(corner => [...face.uvs[corner]] as Vec2),
        materialIndex: face.materialIndex,
      })
    }
  })

  const result: MeshData = {
    name: mesh.name,
    vertices: mesh.vertices.map(vertex => [...vertex] as Vec3),
    edges: rebuildEdges(faces),
    faces,
  }
  const resultValidation = validateMeshData(result)
  if (!resultValidation.valid) {
    throw new Error(`Triangulation produced invalid topology: ${resultValidation.errors.join('; ')}`)
  }
  return { mesh: result, selectedFaceIndices }
}

/** Convert editable polygon loops into a non-indexed Three.js-friendly buffer payload. */
export function triangulateMesh(mesh: MeshData): { positions: number[]; uvs: number[]; uv2s: number[]; faceIds: number[] } {
  const validation = validateMeshData(mesh)
  if (!validation.valid) throw new Error(`Cannot triangulate invalid mesh: ${validation.errors.join('; ')}`)
  const positions: number[] = []
  const uvs: number[] = []
  const uv2s: number[] = []
  const faceIds: number[] = []
  const triangles = mesh.faces.flatMap((face, faceIndex) => triangulatePolygonCorners(mesh, face).map(corners => ({ face, faceIndex, corners })))
  const grid = Math.max(1, Math.ceil(Math.sqrt(triangles.length)))
  const cell = 1 / grid
  const padding = cell * 0.08
  triangles.forEach(({ face, faceIndex, corners }, triangleIndex) => {
    const column = triangleIndex % grid
    const row = Math.floor(triangleIndex / grid)
    const u = column * cell + padding
    const v = row * cell + padding
    const extent = cell - padding * 2
    const atlasTriangle: [number, number][] = [[u, v], [u + extent, v], [u, v + extent]]
    corners.forEach((corner, cornerIndex) => {
      positions.push(...mesh.vertices[face.vertices[corner]])
      uvs.push(...face.uvs[corner])
      uv2s.push(...atlasTriangle[cornerIndex])
      faceIds.push(faceIndex)
    })
  })
  return { positions, uvs, uv2s, faceIds }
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


/**
 * Remove redundant collinear face corners without moving the surface.
 * A corner is removable only when every incident face agrees geometrically
 * and its per-corner UV is linearly interpolated. This conservative cleanup
 * preserves boundaries, material assignments, UV interpolation and shape.
 */
export function simplifyCollinearVertices(mesh: MeshData, tolerance = 1e-7): MeshData {
  const sourceValidation = validateMeshData(mesh)
  if (!sourceValidation.valid) throw new Error(`Cannot simplify invalid mesh: ${sourceValidation.errors.join('; ')}`)
  if (!Number.isFinite(tolerance) || tolerance <= 0 || tolerance > 0.01) throw new Error('Simplification tolerance must be between 0 and 0.01')

  let faces: MeshFace[] = mesh.faces.map(face => ({
    vertices: [...face.vertices],
    uvs: face.uvs.map(([u, v]) => [u, v] as Vec2),
    materialIndex: face.materialIndex,
  }))
  let changed = true
  while (changed) {
    changed = false
    const candidates = new Set<number>()
    for (const face of faces) {
      if (face.vertices.length <= 3) continue
      for (const vertex of face.vertices) candidates.add(vertex)
    }
    for (const vertexIndex of candidates) {
      const incident = faces.map((face, index) => ({ face, index, corner: face.vertices.indexOf(vertexIndex) })).filter(entry => entry.corner >= 0)
      if (!incident.length || incident.some(({ face }) => face.vertices.length <= 3)) continue
      const safe = incident.every(({ face, corner }) => {
        const previous = (corner + face.vertices.length - 1) % face.vertices.length
        const next = (corner + 1) % face.vertices.length
        const a = mesh.vertices[face.vertices[previous]]
        const b = mesh.vertices[vertexIndex]
        const c = mesh.vertices[face.vertices[next]]
        const ab: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
        const ac: Vec3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
        const lengthSquared = ac[0] ** 2 + ac[1] ** 2 + ac[2] ** 2
        if (lengthSquared <= tolerance * tolerance) return false
        const t = (ab[0] * ac[0] + ab[1] * ac[1] + ab[2] * ac[2]) / lengthSquared
        if (t <= tolerance || t >= 1 - tolerance) return false
        const distance = Math.hypot(ab[0] - ac[0] * t, ab[1] - ac[1] * t, ab[2] - ac[2] * t)
        if (distance > tolerance) return false
        const uvA = face.uvs[previous]
        const uvB = face.uvs[corner]
        const uvC = face.uvs[next]
        return Math.abs(uvB[0] - (uvA[0] + (uvC[0] - uvA[0]) * t)) <= tolerance
          && Math.abs(uvB[1] - (uvA[1] + (uvC[1] - uvA[1]) * t)) <= tolerance
      })
      if (!safe) continue
      faces = faces.map(face => {
        const corner = face.vertices.indexOf(vertexIndex)
        if (corner < 0) return face
        return {
          ...face,
          vertices: face.vertices.filter((_, index) => index !== corner),
          uvs: face.uvs.filter((_, index) => index !== corner),
        }
      })
      changed = true
      break
    }
  }

  const used = [...new Set(faces.flatMap(face => face.vertices))].sort((a, b) => a - b)
  const remap = new Map(used.map((oldIndex, newIndex) => [oldIndex, newIndex]))
  const vertices = used.map(index => [...mesh.vertices[index]] as Vec3)
  faces = faces.map(face => ({ ...face, vertices: face.vertices.map(index => remap.get(index)!) }))
  const result: MeshData = { name: mesh.name, vertices, edges: rebuildEdges(faces), faces }
  const resultValidation = validateMeshData(result)
  if (!resultValidation.valid) throw new Error(`Simplification produced invalid topology: ${resultValidation.errors.join('; ')}`)
  return result
}


/**
 * Dissolve explicitly selected internal edges when their two faces can be
 * safely represented by one convex, coplanar polygon with continuous UVs.
 * Selection is resolved by stable endpoint identity as earlier edges merge.
 */
export function dissolveCoplanarEdges(mesh: MeshData, edgeIndices: number[], tolerance = 1e-6): MeshData {
  const validation = validateMeshData(mesh)
  if (!validation.valid) throw new Error(`Cannot dissolve edges on invalid mesh: ${validation.errors.join('; ')}`)
  if (!Array.isArray(edgeIndices) || edgeIndices.length === 0) throw new Error('Edge selection is empty')
  if (edgeIndices.some(index => !Number.isInteger(index) || index < 0 || index >= mesh.edges.length)) throw new Error('Edge selection contains an out-of-range index')
  if (new Set(edgeIndices).size !== edgeIndices.length) throw new Error('Edge selection contains duplicate indices')
  if (!Number.isFinite(tolerance) || tolerance <= 0 || tolerance > 0.01) throw new Error('Dissolve tolerance must be between 0 and 0.01')

  const selectedPairs = edgeIndices.map(index => [...mesh.edges[index]] as Edge)
  let result: MeshData = mesh
  for (const [edgeA, edgeB] of selectedPairs) {
    const selectedKey = edgeKey(edgeA, edgeB)
    if (!result.edges.some(([a, b]) => edgeKey(a, b) === selectedKey)) {
      throw new Error('A selected edge no longer exists after the previous dissolve')
    }
    const incident: number[] = []
    for (let faceIndex = 0; faceIndex < result.faces.length; faceIndex += 1) {
      const face = result.faces[faceIndex]
      if (face.vertices.some((vertex, corner) => edgeKey(vertex, face.vertices[(corner + 1) % face.vertices.length]) === selectedKey)) incident.push(faceIndex)
    }
    if (incident.length !== 2) throw new Error('Dissolve requires an internal edge shared by exactly two faces')
    const [firstIndex, secondIndex] = incident
    const first = result.faces[firstIndex]
    const second = result.faces[secondIndex]
    if (first.materialIndex !== second.materialIndex) throw new Error('Dissolve requires matching face materials')

    const normal = faceNormal(result, first)
    const secondNormal = faceNormal(result, second)
    const normalDot = normal[0] * secondNormal[0] + normal[1] * secondNormal[1] + normal[2] * secondNormal[2]
    if (normalDot < 1 - tolerance) throw new Error('Dissolve requires coplanar faces with matching orientation')
    const origin = result.vertices[first.vertices[0]]
    for (const vertexIndex of second.vertices) {
      const point = result.vertices[vertexIndex]
      const distance = (point[0] - origin[0]) * normal[0] + (point[1] - origin[1]) * normal[1] + (point[2] - origin[2]) * normal[2]
      if (Math.abs(distance) > tolerance) throw new Error('Dissolve requires coplanar faces')
    }

    const uvAt = (face: MeshFace, vertex: number) => face.uvs[face.vertices.indexOf(vertex)]
    for (const vertex of [edgeA, edgeB]) {
      const firstUv = uvAt(first, vertex)
      const secondUv = uvAt(second, vertex)
      if (!firstUv || !secondUv || Math.abs(firstUv[0] - secondUv[0]) > tolerance || Math.abs(firstUv[1] - secondUv[1]) > tolerance) {
        throw new Error('Dissolve would break a UV seam')
      }
    }

    const boundary = new Map<number, number>()
    const boundaryUvs = new Map<number, Vec2>()
    for (const face of [first, second]) {
      for (let corner = 0; corner < face.vertices.length; corner += 1) {
        const from = face.vertices[corner]
        const to = face.vertices[(corner + 1) % face.vertices.length]
        if (edgeKey(from, to) === selectedKey) continue
        if (boundary.has(from)) throw new Error('Dissolve would create a non-simple polygon boundary')
        boundary.set(from, to)
        boundaryUvs.set(from, [...face.uvs[corner]] as Vec2)
      }
    }
    if (boundary.size < 3 || boundary.size !== boundaryUvs.size) throw new Error('Dissolve could not build a valid polygon boundary')
    const start = Math.min(...boundary.keys())
    const loop = [start]
    let cursor = boundary.get(start)
    while (cursor !== undefined && cursor !== start && loop.length <= boundary.size) {
      if (loop.includes(cursor)) throw new Error('Dissolve would create a self-intersecting polygon boundary')
      loop.push(cursor)
      cursor = boundary.get(cursor)
    }
    if (cursor !== start || loop.length !== boundary.size) throw new Error('Dissolve requires one closed polygon boundary')

    let turnSign = 0
    for (let corner = 0; corner < loop.length; corner += 1) {
      const p = result.vertices[loop[corner]]
      const q = result.vertices[loop[(corner + 1) % loop.length]]
      const r = result.vertices[loop[(corner + 2) % loop.length]]
      const u: Vec3 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]]
      const v: Vec3 = [r[0] - q[0], r[1] - q[1], r[2] - q[2]]
      const cross: Vec3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
      const turn = cross[0] * normal[0] + cross[1] * normal[1] + cross[2] * normal[2]
      if (Math.abs(turn) <= tolerance) throw new Error('Dissolve requires a strictly convex polygon')
      if (turnSign === 0) turnSign = Math.sign(turn)
      else if (Math.sign(turn) !== turnSign) throw new Error('Dissolve requires a convex polygon')
    }

    const mergedFace: MeshFace = {
      vertices: loop,
      uvs: loop.map(vertex => boundaryUvs.get(vertex)!),
      materialIndex: first.materialIndex,
    }
    const insertAt = Math.min(firstIndex, secondIndex)
    const faces = result.faces.filter((_, index) => index !== firstIndex && index !== secondIndex).map(face => ({
      vertices: [...face.vertices],
      uvs: face.uvs.map(([u, v]) => [u, v] as Vec2),
      materialIndex: face.materialIndex,
    }))
    faces.splice(insertAt, 0, mergedFace)
    const next: MeshData = { name: result.name, vertices: result.vertices.map(point => [...point] as Vec3), edges: rebuildEdges(faces), faces }
    const nextValidation = validateMeshData(next)
    if (!nextValidation.valid) throw new Error(`Dissolve produced invalid topology: ${nextValidation.errors.join('; ')}`)
    result = next
  }
  return result
}

/** Merge coplanar adjacent triangles into convex polygons when material and UVs agree. */
export function mergeCoplanarTriangles(mesh: MeshData, tolerance = 1e-6): MeshData {
  const sourceValidation = validateMeshData(mesh)
  if (!sourceValidation.valid) throw new Error(`Cannot merge invalid mesh: ${sourceValidation.errors.join('; ')}`)
  if (!Number.isFinite(tolerance) || tolerance <= 0 || tolerance > 0.01) throw new Error('Merge tolerance must be between 0 and 0.01')
  let faces: MeshFace[] = mesh.faces.map(face => ({ ...face, vertices: [...face.vertices], uvs: face.uvs.map(([u,v]) => [u,v] as Vec2) }))
  const point = (index: number) => mesh.vertices[index]
  const normal = (face: MeshFace): Vec3 => {
    const a=point(face.vertices[0]),b=point(face.vertices[1]),c=point(face.vertices[2])
    const ab:Vec3=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],ac:Vec3=[c[0]-a[0],c[1]-a[1],c[2]-a[2]]
    const n:Vec3=[ab[1]*ac[2]-ab[2]*ac[1],ab[2]*ac[0]-ab[0]*ac[2],ab[0]*ac[1]-ab[1]*ac[0]]
    const length=Math.hypot(...n)
    return length>tolerance?[n[0]/length,n[1]/length,n[2]/length]:[0,0,0]
  }
  let changed=true
  while(changed){
    changed=false
    outer: for(let i=0;i<faces.length;i++){
      const aFace=faces[i]
      if(aFace.vertices.length!==3)continue
      for(let j=i+1;j<faces.length;j++){
        const bFace=faces[j]
        if(bFace.vertices.length!==3||aFace.materialIndex!==bFace.materialIndex)continue
        const shared=aFace.vertices.filter(v=>bFace.vertices.includes(v))
        if(shared.length!==2)continue
        const na=normal(aFace),nb=normal(bFace)
        if(na[0]*nb[0]+na[1]*nb[1]+na[2]*nb[2]<1-tolerance)continue
        const origin=point(aFace.vertices[0])
        if(bFace.vertices.some(k=>Math.abs((point(k)[0]-origin[0])*na[0]+(point(k)[1]-origin[1])*na[1]+(point(k)[2]-origin[2])*na[2])>tolerance))continue
        const uv=(face:MeshFace,k:number)=>face.uvs[face.vertices.indexOf(k)]
        if(shared.some(k=>{const x=uv(aFace,k),y=uv(bFace,k);return !x||!y||Math.abs(x[0]-y[0])>tolerance||Math.abs(x[1]-y[1])>tolerance}))continue
        const boundary=new Map<number,number>()
        for(const face of [aFace,bFace])for(let k=0;k<3;k++){const x=face.vertices[k],y=face.vertices[(k+1)%3];if(!(shared.includes(x)&&shared.includes(y)))boundary.set(x,y)}
        if(boundary.size!==4)continue
        const start=[...boundary.keys()][0],loop=[start]
        let cursor=boundary.get(start)
        while(cursor!==undefined&&cursor!==start&&loop.length<=4){loop.push(cursor);cursor=boundary.get(cursor)}
        if(cursor!==start||loop.length!==4)continue
        let sign=0,convex=true
        for(let k=0;k<4;k++){
          const p=point(loop[k]),q=point(loop[(k+1)%4]),r=point(loop[(k+2)%4])
          const u:Vec3=[q[0]-p[0],q[1]-p[1],q[2]-p[2]],v:Vec3=[r[0]-q[0],r[1]-q[1],r[2]-q[2]]
          const cross:Vec3=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]]
          const turn=cross[0]*na[0]+cross[1]*na[1]+cross[2]*na[2]
          if(Math.abs(turn)<=tolerance){convex=false;break}
          if(sign===0)sign=Math.sign(turn);else if(Math.sign(turn)!==sign){convex=false;break}
        }
        if(!convex)continue
        const uvMap=new Map<number,Vec2>()
        for(const face of [aFace,bFace])face.vertices.forEach((k,n)=>{if(!uvMap.has(k))uvMap.set(k,[...face.uvs[n]] as Vec2)})
        const merged:MeshFace={vertices:loop,uvs:loop.map(k=>uvMap.get(k)!),materialIndex:aFace.materialIndex}
        faces=[...faces.slice(0,i),merged,...faces.slice(i+1,j),...faces.slice(j+1)]
        changed=true
        break outer
      }
    }
  }
  const used=[...new Set(faces.flatMap(face=>face.vertices))].sort((a,b)=>a-b)
  const remap=new Map(used.map((old,index)=>[old,index]))
  const compact=faces.map(face=>({...face,vertices:face.vertices.map(index=>remap.get(index)!)}))
  const result:MeshData={name:mesh.name,vertices:used.map(index=>[...mesh.vertices[index]] as Vec3),edges:rebuildEdges(compact),faces:compact}
  const validation=validateMeshData(result)
  if(!validation.valid)throw new Error(`Triangle merge produced invalid topology: ${validation.errors.join('; ')}`)
  return result
}


/**
 * Merge two or more selected vertices into their centroid.
 * Face-corner UVs are retained for surviving corners; collapsed/degenerate
 * polygons are removed, and the returned mesh is compact and revalidated.
 */
export function mergeVertices(mesh: MeshData, vertexIndices: number[]): MeshData {
  const sourceValidation = validateMeshData(mesh)
  if (!sourceValidation.valid) throw new Error(`Cannot merge vertices on invalid mesh: ${sourceValidation.errors.join('; ')}`)
  if (!Array.isArray(vertexIndices) || vertexIndices.length < 2) throw new Error('Select at least two vertices to merge')
  if (vertexIndices.some(index => !Number.isInteger(index) || index < 0 || index >= mesh.vertices.length)) {
    throw new Error('Vertex selection contains an out-of-range index')
  }
  if (new Set(vertexIndices).size !== vertexIndices.length) throw new Error('Vertex selection contains duplicate indices')

  const selected = new Set(vertexIndices)
  const survivor = Math.min(...vertexIndices)
  const center: Vec3 = [0, 0, 0]
  for (const index of vertexIndices) {
    const point = mesh.vertices[index]
    center[0] += point[0] / vertexIndices.length
    center[1] += point[1] / vertexIndices.length
    center[2] += point[2] / vertexIndices.length
  }

  const mergedVertices = mesh.vertices.map((point, index) => index === survivor
    ? [...center] as Vec3
    : [...point] as Vec3)
  const remapSelected = (index: number) => selected.has(index) ? survivor : index
  const areaMagnitude = (indices: number[]): number => {
    let nx = 0
    let ny = 0
    let nz = 0
    for (let i = 0; i < indices.length; i += 1) {
      const a = mergedVertices[indices[i]]
      const b = mergedVertices[indices[(i + 1) % indices.length]]
      nx += (a[1] - b[1]) * (a[2] + b[2])
      ny += (a[2] - b[2]) * (a[0] + b[0])
      nz += (a[0] - b[0]) * (a[1] + b[1])
    }
    return Math.hypot(nx, ny, nz)
  }

  const seenFaces = new Set<string>()
  const faces: MeshFace[] = []
  for (const face of mesh.faces) {
    const corners: Array<{ vertex: number; uv: Vec2 }> = []
    face.vertices.forEach((oldIndex, cornerIndex) => {
      const vertex = remapSelected(oldIndex)
      const previous = corners[corners.length - 1]
      if (previous?.vertex !== vertex) corners.push({ vertex, uv: [...face.uvs[cornerIndex]] as Vec2 })
    })
    if (corners.length > 1 && corners[0].vertex === corners[corners.length - 1].vertex) corners.pop()

    const uniqueCorners = corners.filter((corner, index) => corners.findIndex(candidate => candidate.vertex === corner.vertex) === index)
    const indices = uniqueCorners.map(corner => corner.vertex)
    if (indices.length < 3 || areaMagnitude(indices) <= 1e-10) continue

    const faceKey = [...indices].sort((a, b) => a - b).join(':')
    if (seenFaces.has(faceKey)) continue
    seenFaces.add(faceKey)
    faces.push({
      vertices: indices,
      uvs: uniqueCorners.map(corner => corner.uv),
      materialIndex: face.materialIndex,
    })
  }

  if (!faces.length) throw new Error('Vertex merge would remove every face')
  const used = [...new Set(faces.flatMap(face => face.vertices))].sort((a, b) => a - b)
  const compactIndex = new Map(used.map((oldIndex, newIndex) => [oldIndex, newIndex]))
  const compactFaces = faces.map(face => ({
    ...face,
    vertices: face.vertices.map(index => compactIndex.get(index)!),
  }))
  const result: MeshData = {
    name: mesh.name,
    vertices: used.map(index => [...mergedVertices[index]] as Vec3),
    edges: rebuildEdges(compactFaces),
    faces: compactFaces,
  }
  const resultValidation = validateMeshData(result)
  if (!resultValidation.valid) throw new Error(`Vertex merge produced invalid topology: ${resultValidation.errors.join('; ')}`)
  return result
}


/**
 * Fill one explicitly selected, closed boundary edge loop.
 * Every selected edge must be a one-face boundary edge and the loop must be
 * a single consistently oriented cycle. The source mesh is never mutated.
 */
export function fillBoundaryLoop(mesh: MeshData, edgeIndices: number[]): MeshData {
  const sourceValidation = validateMeshData(mesh)
  if (!sourceValidation.valid) throw new Error(`Cannot fill invalid mesh: ${sourceValidation.errors.join('; ')}`)
  if (!Array.isArray(edgeIndices) || edgeIndices.length < 3) throw new Error('Select at least three boundary edges to fill')
  if (edgeIndices.some(index => !Number.isInteger(index) || index < 0 || index >= mesh.edges.length)) throw new Error('Edge selection contains an out-of-range index')
  if (new Set(edgeIndices).size !== edgeIndices.length) throw new Error('Edge selection contains duplicate indices')

  const directed = new Map<number, number>()
  const incoming = new Map<number, number>()
  const materials = new Set<number>()
  const selectedKeys = new Set<string>()
  for (const edgeIndex of edgeIndices) {
    const [a, b] = mesh.edges[edgeIndex]
    const key = edgeKey(a, b)
    if (selectedKeys.has(key)) throw new Error('Edge selection contains duplicate edges')
    selectedKeys.add(key)
    const incident: Array<{ from: number; to: number; materialIndex: number }> = []
    for (const face of mesh.faces) {
      for (let corner = 0; corner < face.vertices.length; corner += 1) {
        const from = face.vertices[corner]
        const to = face.vertices[(corner + 1) % face.vertices.length]
        if (edgeKey(from, to) === key) incident.push({ from, to, materialIndex: face.materialIndex })
      }
    }
    if (incident.length !== 1) throw new Error('Fill requires boundary edges connected to exactly one face')
    const boundary = incident[0]
    const from = boundary.to
    const to = boundary.from
    if (directed.has(from) || incoming.has(to)) throw new Error('Selected boundary edges do not form one simple loop')
    directed.set(from, to)
    incoming.set(to, from)
    materials.add(boundary.materialIndex)
  }
  if (materials.size !== 1) throw new Error('Selected boundary edges must share one material')
  const vertices = [...directed.keys()]
  if (vertices.length !== edgeIndices.length || vertices.some(vertex => !directed.has(vertex) || !incoming.has(vertex))) {
    throw new Error('Selected boundary edges do not form a closed loop')
  }
  const start = Math.min(...vertices)
  const loop = [start]
  let cursor = directed.get(start)
  while (cursor !== undefined && cursor !== start && loop.length <= edgeIndices.length) {
    if (loop.includes(cursor)) throw new Error('Selected boundary edges form multiple or intersecting loops')
    loop.push(cursor)
    cursor = directed.get(cursor)
  }
  if (cursor !== start || loop.length !== edgeIndices.length) throw new Error('Selected boundary edges must form exactly one closed loop')

  const points = loop.map(index => mesh.vertices[index])
  const normal: Vec3 = [0, 0, 0]
  for (let i = 0; i < points.length; i += 1) {
    const current = points[i]
    const next = points[(i + 1) % points.length]
    normal[0] += (current[1] - next[1]) * (current[2] + next[2])
    normal[1] += (current[2] - next[2]) * (current[0] + next[0])
    normal[2] += (current[0] - next[0]) * (current[1] + next[1])
  }
  const magnitude = Math.hypot(...normal)
  if (magnitude <= 1e-10) throw new Error('Selected boundary loop has zero area')
  const axis = Math.abs(normal[0]) >= Math.abs(normal[1]) && Math.abs(normal[0]) >= Math.abs(normal[2]) ? 0 : Math.abs(normal[1]) >= Math.abs(normal[2]) ? 1 : 2
  const uvAxes = axis === 0 ? [1, 2] : axis === 1 ? [0, 2] : [0, 1]
  const minU = Math.min(...points.map(point => point[uvAxes[0]]))
  const maxU = Math.max(...points.map(point => point[uvAxes[0]]))
  const minV = Math.min(...points.map(point => point[uvAxes[1]]))
  const maxV = Math.max(...points.map(point => point[uvAxes[1]]))
  const uRange = Math.max(maxU - minU, 1e-10)
  const vRange = Math.max(maxV - minV, 1e-10)
  const uvs = points.map(point => [
    (point[uvAxes[0]] - minU) / uRange,
    (point[uvAxes[1]] - minV) / vRange,
  ] as Vec2)
  const faces = [...mesh.faces.map(face => ({
    vertices: [...face.vertices],
    uvs: face.uvs.map(uv => [...uv] as Vec2),
    materialIndex: face.materialIndex,
  })), { vertices: loop, uvs, materialIndex: [...materials][0] }]
  const result: MeshData = { name: mesh.name, vertices: mesh.vertices.map(point => [...point] as Vec3), edges: rebuildEdges(faces), faces }
  const resultValidation = validateMeshData(result)
  if (!resultValidation.valid) throw new Error(`Boundary fill produced invalid topology: ${resultValidation.errors.join('; ')}`)
  return result
}


/**
 * Bridge exactly two explicitly selected, compatible boundary loops.
 * Both loops must be simple, equal-sized, and use one shared material.
 * The operation creates quads only; it never inserts or moves source vertices.
 */

/**
 * Fill one rectangular, evenly subdivided boundary with a quad grid.
 * Four strong corner turns define the patch; opposite sides must have equal
 * segment counts. A Coons patch interpolates the four existing boundary arcs.
 */
export function gridFillBoundaryLoop(mesh: MeshData, edgeIndices: number[]): MeshData {
  const validation = validateMeshData(mesh)
  if (!validation.valid) throw new Error(`Cannot grid-fill invalid mesh: ${validation.errors.join('; ')}`)
  if (!Array.isArray(edgeIndices) || edgeIndices.length < 8) throw new Error('Grid Fill requires a boundary loop with at least eight edges')
  if (edgeIndices.some(index => !Number.isInteger(index) || index < 0 || index >= mesh.edges.length)) throw new Error('Edge selection contains an out-of-range index')
  if (new Set(edgeIndices).size !== edgeIndices.length) throw new Error('Edge selection contains duplicate indices')

  const adjacency = new Map<number, number[]>()
  const materialSet = new Set<number>()
  for (const edgeIndex of edgeIndices) {
    const [a, b] = mesh.edges[edgeIndex]
    const key = edgeKey(a, b)
    const incident: Array<{ from: number; to: number; materialIndex: number }> = []
    for (const face of mesh.faces) for (let corner = 0; corner < face.vertices.length; corner++) {
      const from = face.vertices[corner], to = face.vertices[(corner + 1) % face.vertices.length]
      if (edgeKey(from, to) === key) incident.push({ from, to, materialIndex: face.materialIndex })
    }
    if (incident.length !== 1) throw new Error('Grid Fill requires boundary edges connected to exactly one face')
    materialSet.add(incident[0].materialIndex)
    adjacency.set(a, [...(adjacency.get(a) ?? []), b])
    adjacency.set(b, [...(adjacency.get(b) ?? []), a])
  }
  if (materialSet.size !== 1) throw new Error('Grid Fill boundary must use one material')
  if ([...adjacency.values()].some(neighbors => neighbors.length !== 2)) throw new Error('Grid Fill requires one simple boundary loop')

  const start = Math.min(...adjacency.keys())
  const loop = [start]
  let previous = -1, current = start
  while (loop.length <= edgeIndices.length) {
    const next = (adjacency.get(current) ?? []).find(vertex => vertex !== previous)
    if (next === undefined || next === start) break
    if (loop.includes(next)) throw new Error('Grid Fill boundary intersects itself')
    loop.push(next)
    previous = current
    current = next
  }
  if (loop.length !== edgeIndices.length || !(adjacency.get(current) ?? []).includes(start)) {
    throw new Error('Grid Fill requires exactly one closed boundary loop')
  }

  const turnScores = loop.map((vertex, index) => {
    const before = mesh.vertices[loop[(index - 1 + loop.length) % loop.length]]
    const point = mesh.vertices[vertex]
    const after = mesh.vertices[loop[(index + 1) % loop.length]]
    const incoming: Vec3 = [point[0]-before[0],point[1]-before[1],point[2]-before[2]]
    const outgoing: Vec3 = [after[0]-point[0],after[1]-point[1],after[2]-point[2]]
    const a = Math.hypot(...incoming), b = Math.hypot(...outgoing)
    if (a <= 1e-10 || b <= 1e-10) return 0
    const dot = (incoming[0]*outgoing[0]+incoming[1]*outgoing[1]+incoming[2]*outgoing[2])/(a*b)
    return 1 - Math.max(-1,Math.min(1,dot))
  })
  const corners = turnScores.map((score,index)=>({score,index})).sort((a,b)=>b.score-a.score).slice(0,4).sort((a,b)=>a.index-b.index)
  if (corners.some(corner=>corner.score<0.2)) throw new Error('Grid Fill could not identify four clear boundary corners')
  const cornerIndices = corners.map(corner=>corner.index)
  if (new Set(cornerIndices).size!==4) throw new Error('Grid Fill requires four distinct corners')
  const arcs: number[][] = []
  for(let side=0;side<4;side++){
    const arc=[loop[cornerIndices[side]]]
    let cursor=cornerIndices[side]
    const end=cornerIndices[(side+1)%4]
    while(cursor!==end){
      cursor=(cursor+1)%loop.length
      arc.push(loop[cursor])
      if(arc.length>loop.length) throw new Error('Grid Fill corner order is invalid')
    }
    arcs.push(arc)
  }
  const uSpans=arcs[0].length-1, vSpans=arcs[1].length-1
  if(uSpans<2||vSpans<2) throw new Error('Grid Fill needs at least two segments on each side')
  if(arcs[2].length-1!==uSpans||arcs[3].length-1!==vSpans) {
    throw new Error('Grid Fill requires matching segment counts on opposite sides')
  }

  const vertices=mesh.vertices.map(point=>[...point] as Vec3)
  const grid:number[][]=Array.from({length:uSpans+1},()=>Array(vSpans+1).fill(-1))
  for(let i=0;i<=uSpans;i++){
    grid[i][0]=arcs[0][i]
    grid[i][vSpans]=arcs[2][uSpans-i]
  }
  for(let j=0;j<=vSpans;j++){
    grid[0][j]=arcs[3][vSpans-j]
    grid[uSpans][j]=arcs[1][j]
  }
  const p00=mesh.vertices[arcs[0][0]],p10=mesh.vertices[arcs[0][uSpans]]
  const p11=mesh.vertices[arcs[1][vSpans]],p01=mesh.vertices[arcs[2][uSpans]]
  const mix=(a:Vec3,b:Vec3,t:number):Vec3=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t]
  for(let i=1;i<uSpans;i++) for(let j=1;j<vSpans;j++){
    const u=i/uSpans,v=j/vSpans
    const bottom=mesh.vertices[arcs[0][i]],top=mesh.vertices[arcs[2][uSpans-i]]
    const left=mesh.vertices[arcs[3][vSpans-j]],right=mesh.vertices[arcs[1][j]]
    const bilinear=mix(mix(p00,p10,u),mix(p01,p11,u),v)
    const point:Vec3=[0,0,0]
    for(let axis=0;axis<3;axis++) point[axis]=(1-v)*bottom[axis]+v*top[axis]+(1-u)*left[axis]+u*right[axis]-bilinear[axis]
    grid[i][j]=vertices.length
    vertices.push(point)
  }
  const newFaces:MeshFace[]=[]
  for(let i=0;i<uSpans;i++) for(let j=0;j<vSpans;j++){
    const ids=[grid[i][j],grid[i+1][j],grid[i+1][j+1],grid[i][j+1]]
    const points=ids.map(index=>vertices[index])
    const normal:Vec3=[0,0,0]
    for(let k=0;k<4;k++){
      const a=points[k],b=points[(k+1)%4]
      normal[0]+=(a[1]-b[1])*(a[2]+b[2])
      normal[1]+=(a[2]-b[2])*(a[0]+b[0])
      normal[2]+=(a[0]-b[0])*(a[1]+b[1])
    }
    const magnitude=Math.hypot(...normal)
    if(magnitude<=1e-10) throw new Error('Grid Fill generated a degenerate quad')
    const axis=Math.abs(normal[0])>=Math.abs(normal[1])&&Math.abs(normal[0])>=Math.abs(normal[2])?0:Math.abs(normal[1])>=Math.abs(normal[2])?1:2
    const uvAxes=axis===0?[1,2]:axis===1?[0,2]:[0,1]
    const minU=Math.min(...points.map(point=>point[uvAxes[0]])),maxU=Math.max(...points.map(point=>point[uvAxes[0]]))
    const minV=Math.min(...points.map(point=>point[uvAxes[1]])),maxV=Math.max(...points.map(point=>point[uvAxes[1]]))
    newFaces.push({vertices:ids,uvs:points.map(point=>[(point[uvAxes[0]]-minU)/Math.max(maxU-minU,1e-10),(point[uvAxes[1]]-minV)/Math.max(maxV-minV,1e-10)] as Vec2),materialIndex:[...materialSet][0]})
  }
  const faces=[...mesh.faces.map(face=>({vertices:[...face.vertices],uvs:face.uvs.map(uv=>[...uv] as Vec2),materialIndex:face.materialIndex})),...newFaces]
  const edges=rebuildEdges(faces)
  const edgeSet=new Set(edges.map(([a,b])=>edgeKey(a,b)))
  const seams=(mesh.seams??[]).filter(([a,b])=>edgeSet.has(edgeKey(a,b))).map(([a,b])=>a<b?[a,b] as Edge:[b,a] as Edge)
  const result:MeshData={name:mesh.name,vertices,edges,faces,seams}
  const resultValidation=validateMeshData(result)
  if(!resultValidation.valid) throw new Error(`Grid Fill produced invalid topology: ${resultValidation.errors.join('; ')}`)
  return result
}

export function bridgeBoundaryLoops(mesh: MeshData, edgeIndices: number[]): MeshData {
  const sourceValidation = validateMeshData(mesh)
  if (!sourceValidation.valid) throw new Error(`Cannot bridge invalid mesh: ${sourceValidation.errors.join('; ')}`)
  if (!Array.isArray(edgeIndices) || edgeIndices.length < 6) throw new Error('Select two boundary loops with at least three edges each')
  if (edgeIndices.some(index => !Number.isInteger(index) || index < 0 || index >= mesh.edges.length)) throw new Error('Edge selection contains an out-of-range index')
  if (new Set(edgeIndices).size !== edgeIndices.length) throw new Error('Edge selection contains duplicate indices')

  const directed = new Map<number, number>()
  const incoming = new Map<number, number>()
  const materialByEdge = new Map<number, number>()
  for (const edgeIndex of edgeIndices) {
    const [a, b] = mesh.edges[edgeIndex]
    const key = edgeKey(a, b)
    const incident: Array<{ from: number; to: number; materialIndex: number }> = []
    for (const face of mesh.faces) {
      for (let corner = 0; corner < face.vertices.length; corner += 1) {
        const from = face.vertices[corner]
        const to = face.vertices[(corner + 1) % face.vertices.length]
        if (edgeKey(from, to) === key) incident.push({ from, to, materialIndex: face.materialIndex })
      }
    }
    if (incident.length !== 1) throw new Error('Bridge requires boundary edges connected to exactly one face')
    const boundary = incident[0]
    const from = boundary.to
    const to = boundary.from
    if (directed.has(from) || incoming.has(to)) throw new Error('Selected edges do not form simple boundary loops')
    directed.set(from, to)
    incoming.set(to, from)
    materialByEdge.set(edgeIndex, boundary.materialIndex)
  }

  const adjacency = new Map<number, number[]>()
  for (const edgeIndex of edgeIndices) {
    const [a, b] = mesh.edges[edgeIndex]
    adjacency.set(a, [...(adjacency.get(a) ?? []), b])
    adjacency.set(b, [...(adjacency.get(b) ?? []), a])
  }
  if ([...adjacency.values()].some(neighbors => neighbors.length !== 2)) {
    throw new Error('Each selected boundary loop must be a simple cycle')
  }

  const components: number[][] = []
  const unseen = new Set(adjacency.keys())
  while (unseen.size) {
    const seed = Math.min(...unseen)
    const stack = [seed]
    const component: number[] = []
    unseen.delete(seed)
    while (stack.length) {
      const vertex = stack.pop()!
      component.push(vertex)
      for (const neighbor of adjacency.get(vertex) ?? []) {
        if (unseen.has(neighbor)) {
          unseen.delete(neighbor)
          stack.push(neighbor)
        }
      }
    }
    components.push(component)
  }
  if (components.length !== 2) throw new Error('Select exactly two separate boundary loops')

  const loops = components.map(component => {
    const start = Math.min(...component)
    const loop = [start]
    let cursor = directed.get(start)
    while (cursor !== undefined && cursor !== start && loop.length <= component.length) {
      if (loop.includes(cursor)) throw new Error('Selected boundary edges form an invalid loop')
      loop.push(cursor)
      cursor = directed.get(cursor)
    }
    if (cursor !== start || loop.length !== component.length) throw new Error('Selected edges must form two closed, consistently oriented loops')
    return loop
  }).sort((first, second) => first[0] - second[0])

  const [first, second] = loops
  if (first.length !== second.length) throw new Error('Bridge requires loops with the same number of vertices')
  if (first.length < 3) throw new Error('Each boundary loop must contain at least three vertices')
  const materials = new Set(materialByEdge.values())
  if (materials.size !== 1) throw new Error('Both boundary loops must share one material')

  // Reverse the second boundary cycle so each bridge quad follows both open
  // boundary edges in the direction needed to oppose their existing faces.
  const reversedSecond = [second[0], ...second.slice(1).reverse()]
  let bestOffset = 0
  let bestCost = Number.POSITIVE_INFINITY
  for (let offset = 0; offset < reversedSecond.length; offset += 1) {
    let cost = 0
    for (let index = 0; index < first.length; index += 1) {
      const a = mesh.vertices[first[index]]
      const b = mesh.vertices[reversedSecond[(index + offset) % reversedSecond.length]]
      cost += (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2
    }
    if (cost < bestCost) {
      bestCost = cost
      bestOffset = offset
    }
  }
  const pairedSecond = reversedSecond.map((_, index) => reversedSecond[(index + bestOffset) % reversedSecond.length])
  const bridgeFaces: MeshFace[] = first.map((vertex, index) => ({
    vertices: [vertex, first[(index + 1) % first.length], pairedSecond[(index + 1) % first.length], pairedSecond[index]],
    uvs: [[0, 0], [1, 0], [1, 1], [0, 1]],
    materialIndex: [...materials][0],
  }))
  const faces = [...mesh.faces.map(face => ({
    vertices: [...face.vertices],
    uvs: face.uvs.map(uv => [...uv] as Vec2),
    materialIndex: face.materialIndex,
  })), ...bridgeFaces]
  const result: MeshData = {
    name: mesh.name,
    vertices: mesh.vertices.map(vertex => [...vertex] as Vec3),
    edges: rebuildEdges(faces),
    faces,
  }
  const resultValidation = validateMeshData(result)
  if (!resultValidation.valid) throw new Error(`Boundary bridge produced invalid topology: ${resultValidation.errors.join('; ')}`)
  return result
}



/**
 * Split one convex, planar polygon with a straight Knife chord whose endpoints
 * lie strictly inside two boundary edges. This first safe kernel stage only
 * accepts a face whose boundary edges are open (one incident face), avoiding
 * silent T-junctions on neighboring faces. UVs are interpolated per corner;
 * the source mesh is never mutated.
 */
export function knifeCutFace(mesh: MeshData, faceIndex: number, start: Vec3, end: Vec3): MeshData {
  const sourceValidation = validateMeshData(mesh)
  if (!sourceValidation.valid) throw new Error(`Cannot knife-cut invalid mesh: ${sourceValidation.errors.join('; ')}`)
  if (!Number.isInteger(faceIndex) || faceIndex < 0 || faceIndex >= mesh.faces.length) throw new Error('Knife face index is out of range')
  if (!Array.isArray(start) || !Array.isArray(end) || start.length !== 3 || end.length !== 3 ||
      ![...start, ...end].every(Number.isFinite)) throw new Error('Knife endpoints must contain finite 3D coordinates')
  if (Math.hypot(start[0]-end[0], start[1]-end[1], start[2]-end[2]) < 1e-7) throw new Error('Knife stroke is too short')
  const face = mesh.faces[faceIndex]
  const points = face.vertices.map(index => mesh.vertices[index])
  const normal = faceNormal(mesh, face)
  const origin = points[0]
  const scale = Math.max(1, ...points.map(point => Math.hypot(point[0]-origin[0],point[1]-origin[1],point[2]-origin[2])))
  const epsilon = scale * 1e-7
  for (const point of [start, end]) {
    const distance = Math.abs((point[0]-origin[0])*normal[0] + (point[1]-origin[1])*normal[1] + (point[2]-origin[2])*normal[2])
    if (distance > epsilon) throw new Error('Knife endpoints must lie on the selected face')
  }
  const drop = Math.abs(normal[0]) > Math.abs(normal[1]) && Math.abs(normal[0]) > Math.abs(normal[2]) ? 0 :
    Math.abs(normal[1]) > Math.abs(normal[2]) ? 1 : 2
  const project = (point: Vec3): [number,number] => drop === 0 ? [point[1],point[2]] : drop === 1 ? [point[0],point[2]] : [point[0],point[1]]
  const cross2 = (a:[number,number],b:[number,number],c:[number,number]) => (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
  const projected = points.map(project)
  const isInsideFace = (point:Vec3) => {
    const [x,y]=project(point)
    let inside=false
    for(let i=0,j=projected.length-1;i<projected.length;j=i++){
      const [xi,yi]=projected[i],[xj,yj]=projected[j]
      const dx=xj-xi,dy=yj-yi
      const cross=(x-xi)*dy-(y-yi)*dx
      const dot=(x-xi)*dx+(y-yi)*dy
      const length2=dx*dx+dy*dy
      // A Knife endpoint on the polygon boundary is valid; the following
      // edge lookup will then decide whether it lies strictly inside an edge.
      if(Math.abs(cross)<=epsilon*Math.sqrt(length2)&&dot>=-epsilon&&dot<=length2+epsilon) return true
      const intersects=((yi>y)!==(yj>y))&&(x<dx*(y-yi)/dy+xi)
      if(intersects) inside=!inside
    }
    return inside
  }
  for(const point of [start,end]) if(!isInsideFace(point)) throw new Error('Knife endpoints must lie inside the selected face')
  let turn = 0
  for (let i=0;i<projected.length;i++) {
    const value = cross2(projected[i],projected[(i+1)%projected.length],projected[(i+2)%projected.length])
    if (Math.abs(value) <= epsilon*epsilon) throw new Error('Knife currently requires a strictly convex face')
    if (turn && Math.sign(value)!==turn) throw new Error('Knife currently supports convex faces only')
    turn = Math.sign(value)
  }
  const edgeIncidence = new Map<string,number>()
  for (const candidate of mesh.faces) for (let i=0;i<candidate.vertices.length;i++) {
    const key=edgeKey(candidate.vertices[i],candidate.vertices[(i+1)%candidate.vertices.length])
    edgeIncidence.set(key,(edgeIncidence.get(key)??0)+1)
  }
  for (let i=0;i<face.vertices.length;i++) {
    const a=face.vertices[i],b=face.vertices[(i+1)%face.vertices.length]
    if (edgeIncidence.get(edgeKey(a,b))!==1) throw new Error('Knife face must have open boundary edges; shared edges need connected multi-face Knife support')
  }
  const locate = (point:Vec3) => {
    const matches:Array<{edge:number;t:number}>=[]
    for(let i=0;i<points.length;i++){
      const a=points[i],b=points[(i+1)%points.length]
      const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2]
      const length2=dx*dx+dy*dy+dz*dz
      const t=((point[0]-a[0])*dx+(point[1]-a[1])*dy+(point[2]-a[2])*dz)/length2
      if(t<=1e-6||t>=1-1e-6) continue
      const projectedPoint:[number,number,number]=[a[0]+dx*t,a[1]+dy*t,a[2]+dz*t]
      if(Math.hypot(point[0]-projectedPoint[0],point[1]-projectedPoint[1],point[2]-projectedPoint[2])<=epsilon) matches.push({edge:i,t})
    }
    if(matches.length!==1) throw new Error('Knife endpoints must land inside two distinct boundary edges, not on corners or face interiors')
    return matches[0]
  }
  const startHit=locate(start),endHit=locate(end)
  if(startHit.edge===endHit.edge) throw new Error('Knife chord must cross the face between two different boundary edges')
  const vertices=mesh.vertices.map(point=>[...point] as Vec3)
  const insertions=new Map<number,number>()
  const addPoint=(point:Vec3,hit:{edge:number;t:number})=>{
    const a=points[hit.edge],b=points[(hit.edge+1)%points.length]
    const index=vertices.length
    vertices.push([...point] as Vec3)
    insertions.set(hit.edge,index)
    return index
  }
  const startIndex=addPoint(start,startHit),endIndex=addPoint(end,endHit)
  const corners:Array<{index:number;uv:Vec2}>=[]
  for(let i=0;i<face.vertices.length;i++){
    corners.push({index:face.vertices[i],uv:[...face.uvs[i]]})
    const inserted=insertions.get(i)
    if(inserted!==undefined){
      const hit=inserted===startIndex?startHit:endHit
      const nextUv=face.uvs[(i+1)%face.uvs.length]
      const uv:Vec2=[
        face.uvs[i][0]+(nextUv[0]-face.uvs[i][0])*hit.t,
        face.uvs[i][1]+(nextUv[1]-face.uvs[i][1])*hit.t,
      ]
      corners.push({index:inserted,uv})
    }
  }
  const startPosition=corners.findIndex(corner=>corner.index===startIndex)
  const endPosition=corners.findIndex(corner=>corner.index===endIndex)
  const walk=(from:number,to:number)=>{
    const result:Array<{index:number;uv:Vec2}>=[]
    let cursor=from
    while(true){
      result.push(corners[cursor])
      if(cursor===to) break
      cursor=(cursor+1)%corners.length
      if(result.length>corners.length) throw new Error('Knife chord could not split the face')
    }
    return result
  }
  const first=walk(startPosition,endPosition),second=walk(endPosition,startPosition)
  if(first.length<3||second.length<3) throw new Error('Knife chord would create a degenerate face')
  const faces=mesh.faces.flatMap((candidate,index)=>index===faceIndex?[
    {vertices:first.map(corner=>corner.index),uvs:first.map(corner=>[...corner.uv] as Vec2),materialIndex:face.materialIndex},
    {vertices:second.map(corner=>corner.index),uvs:second.map(corner=>[...corner.uv] as Vec2),materialIndex:face.materialIndex},
  ]:[{vertices:[...candidate.vertices],uvs:candidate.uvs.map(uv=>[...uv] as Vec2),materialIndex:candidate.materialIndex}])
  const splitSeams:Edge[]=[]
  for(const [a,b] of mesh.seams??[]){
    const splitEdge=face.vertices.findIndex((vertex,index)=>edgeKey(vertex,face.vertices[(index+1)%face.vertices.length])===edgeKey(a,b))
    if(splitEdge<0) splitSeams.push([a,b])
    else {
      const inserted=insertions.get(splitEdge)
      if(inserted===undefined) splitSeams.push([a,b])
      else {
        const from=face.vertices[splitEdge],to=face.vertices[(splitEdge+1)%face.vertices.length]
        splitSeams.push([from,inserted],[inserted,to])
      }
    }
  }
  const result:MeshData={name:mesh.name,vertices,faces,edges:rebuildEdges(faces),seams:splitSeams}
  const resultValidation=validateMeshData(result)
  if(!resultValidation.valid) throw new Error(`Knife cut produced invalid topology: ${resultValidation.errors.join('; ')}`)
  return result
}


/**
 * Cut one strictly convex face with a sampled, piecewise-linear Knife path.
 * The first and last samples must lie on distinct boundary edges; all middle
 * samples remain inside the face. The path must be simple and the face edges
 * must be open, so this operation cannot create a T-junction.
 */
export function knifeCutFacePolyline(mesh: MeshData, faceIndex: number, stroke: Vec3[]): MeshData {
  const validation=validateMeshData(mesh)
  if(!validation.valid) throw new Error(`Cannot knife-cut invalid mesh: ${validation.errors.join('; ')}`)
  if(!Number.isInteger(faceIndex)||faceIndex<0||faceIndex>=mesh.faces.length) throw new Error('Knife face index is out of range')
  if(!Array.isArray(stroke)||stroke.length<3||stroke.length>128) throw new Error('Knife polyline requires 3 to 128 sampled points')
  if(stroke.some(point=>!Array.isArray(point)||point.length!==3||!point.every(Number.isFinite))) throw new Error('Knife polyline contains invalid coordinates')
  const face=mesh.faces[faceIndex],points=face.vertices.map(index=>mesh.vertices[index]),normal=faceNormal(mesh,face),origin=points[0]
  const scale=Math.max(1,...points.map(point=>Math.hypot(point[0]-origin[0],point[1]-origin[1],point[2]-origin[2]))),eps=scale*1e-7
  for(const point of stroke) if(Math.abs((point[0]-origin[0])*normal[0]+(point[1]-origin[1])*normal[1]+(point[2]-origin[2])*normal[2])>eps) throw new Error('Knife polyline must remain on the selected face plane')
  const drop=Math.abs(normal[0])>Math.abs(normal[1])&&Math.abs(normal[0])>Math.abs(normal[2])?0:Math.abs(normal[1])>Math.abs(normal[2])?1:2
  const project=(point:Vec3):[number,number]=>drop===0?[point[1],point[2]]:drop===1?[point[0],point[2]]:[point[0],point[1]]
  const cross=(a:[number,number],b:[number,number],c:[number,number])=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
  const polygon=points.map(project),path=stroke.map(project)
  let turn=0
  for(let i=0;i<polygon.length;i++){const value=cross(polygon[i],polygon[(i+1)%polygon.length],polygon[(i+2)%polygon.length]);if(Math.abs(value)<=eps*eps)throw new Error('Knife polyline currently requires a strictly convex face');if(turn&&Math.sign(value)!==turn)throw new Error('Knife polyline supports convex faces only');turn=Math.sign(value)}
  const inside=(point:[number,number])=>{
    let result=false
    for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){const a=polygon[i],b=polygon[j],dx=b[0]-a[0],dy=b[1]-a[1],length2=dx*dx+dy*dy,dot=(point[0]-a[0])*dx+(point[1]-a[1])*dy,area=(point[0]-a[0])*dy-(point[1]-a[1])*dx;if(Math.abs(area)<=eps*Math.sqrt(length2)&&dot>=-eps&&dot<=length2+eps)return true;if((a[1]>point[1])!==(b[1]>point[1])&&point[0]<(b[0]-a[0])*(point[1]-a[1])/(b[1]-a[1])+a[0])result=!result}
    return result
  }
  if(Math.hypot(path[0][0]-path[path.length-1][0],path[0][1]-path[path.length-1][1])<eps)throw new Error('Knife polyline is too short')
  if(!inside(path[0])||!inside(path[path.length-1])||stroke.slice(1,-1).some(point=>!inside(project(point))))throw new Error('Knife polyline samples must stay inside the selected face')
  for(let i=1;i<path.length;i++)if(Math.hypot(path[i][0]-path[i-1][0],path[i][1]-path[i-1][1])<eps)throw new Error('Knife polyline contains duplicate consecutive points')
  const orient=(a:[number,number],b:[number,number],c:[number,number])=>cross(a,b,c)
  for(let i=0;i<path.length-1;i++)for(let j=i+2;j<path.length-1;j++){const a=path[i],b=path[i+1],c=path[j],d=path[j+1];if(orient(a,b,c)*orient(a,b,d)<-eps*eps&&orient(c,d,a)*orient(c,d,b)<-eps*eps)throw new Error('Knife polyline must not self-intersect')}
  const locate=(point:Vec3)=>{
    const p=project(point),matches:Array<{edge:number;t:number}>=[]
    for(let i=0;i<polygon.length;i++){const a=polygon[i],b=polygon[(i+1)%polygon.length],dx=b[0]-a[0],dy=b[1]-a[1],length2=dx*dx+dy*dy,t=((p[0]-a[0])*dx+(p[1]-a[1])*dy)/length2;if(t<=1e-6||t>=1-1e-6)continue;if(Math.hypot(p[0]-(a[0]+dx*t),p[1]-(a[1]+dy*t))<=eps)matches.push({edge:i,t})}
    if(matches.length!==1)throw new Error('Knife polyline endpoints must land on two distinct boundary edges, not corners or face interiors')
    return matches[0]
  }
  const startHit=locate(stroke[0]),endHit=locate(stroke[stroke.length-1])
  if(startHit.edge===endHit.edge)throw new Error('Knife polyline must enter and leave through distinct boundary edges')
  const incidence=new Map<string,number>()
  for(const candidate of mesh.faces)for(let i=0;i<candidate.vertices.length;i++){const key=edgeKey(candidate.vertices[i],candidate.vertices[(i+1)%candidate.vertices.length]);incidence.set(key,(incidence.get(key)??0)+1)}
  for(let i=0;i<face.vertices.length;i++)if(incidence.get(edgeKey(face.vertices[i],face.vertices[(i+1)%face.vertices.length]))!==1)throw new Error('Knife polyline requires open face boundary edges; shared edges need connected surface support')
  const uvAt=(point:[number,number]):Vec2=>{
    const a=polygon[0],ua=face.uvs[0]
    for(let i=1;i<polygon.length-1;i++){const b=polygon[i],c=polygon[i+1],den=cross(a,b,c);if(Math.abs(den)<eps*eps)continue;const wb=cross(a,point,c)/den,wc=cross(a,b,point)/den,wa=1-wb-wc;if(wa>=-1e-6&&wb>=-1e-6&&wc>=-1e-6){const ub=face.uvs[i],uc=face.uvs[i+1];return [ua[0]*wa+ub[0]*wb+uc[0]*wc,ua[1]*wa+ub[1]*wb+uc[1]*wc]}}
    throw new Error('Knife could not interpolate UV coordinates along the stroke')
  }
  const vertices=mesh.vertices.map(point=>[...point] as Vec3),pathIndices:number[]=[],pathUvs:Vec2[]=[]
  for(let i=0;i<stroke.length;i++){const index=vertices.length;vertices.push([...stroke[i]] as Vec3);pathIndices.push(index);pathUvs.push(uvAt(path[i]))}
  const insertions=new Map<number,{index:number;t:number}>()
  insertions.set(startHit.edge,{index:pathIndices[0],t:startHit.t});insertions.set(endHit.edge,{index:pathIndices[pathIndices.length-1],t:endHit.t})
  const corners:Array<{index:number;uv:Vec2}>=[]
  for(let i=0;i<face.vertices.length;i++){corners.push({index:face.vertices[i],uv:[...face.uvs[i]]});const insertion=insertions.get(i);if(insertion){const next=face.uvs[(i+1)%face.uvs.length];corners.push({index:insertion.index,uv:[face.uvs[i][0]+(next[0]-face.uvs[i][0])*insertion.t,face.uvs[i][1]+(next[1]-face.uvs[i][1])*insertion.t]})}}
  const startPosition=corners.findIndex(corner=>corner.index===pathIndices[0]),endPosition=corners.findIndex(corner=>corner.index===pathIndices[pathIndices.length-1])
  const walk=(from:number,to:number)=>{const out:Array<{index:number;uv:Vec2}>=[];let cursor=from;while(true){out.push(corners[cursor]);if(cursor===to)break;cursor=(cursor+1)%corners.length;if(out.length>corners.length)throw new Error('Knife polyline boundary reconstruction failed')}return out}
  const first=walk(startPosition,endPosition),second=walk(endPosition,startPosition)
  first.push(...pathIndices.slice(1,-1).reverse().map((index,i)=>({index,uv:[...pathUvs[pathUvs.length-2-i]] as Vec2})))
  second.push(...pathIndices.slice(1,-1).map((index,i)=>({index,uv:[...pathUvs[i+1]] as Vec2})))
  if(first.length<3||second.length<3)throw new Error('Knife polyline would create a degenerate face')
  const faces=mesh.faces.flatMap((candidate,index)=>index===faceIndex?[{vertices:first.map(c=>c.index),uvs:first.map(c=>[...c.uv] as Vec2),materialIndex:face.materialIndex},{vertices:second.map(c=>c.index),uvs:second.map(c=>[...c.uv] as Vec2),materialIndex:face.materialIndex}]:[{vertices:[...candidate.vertices],uvs:candidate.uvs.map(uv=>[...uv] as Vec2),materialIndex:candidate.materialIndex}])
  const seams:Edge[]=[]
  for(const [a,b] of mesh.seams??[]){const edge=face.vertices.findIndex((vertex,i)=>edgeKey(vertex,face.vertices[(i+1)%face.vertices.length])===edgeKey(a,b));if(edge<0)seams.push([a,b]);else{const inserted=insertions.get(edge);if(!inserted)seams.push([a,b]);else seams.push([face.vertices[edge],inserted.index],[inserted.index,face.vertices[(edge+1)%face.vertices.length]])}}
  const result:MeshData={name:mesh.name,vertices,faces,edges:rebuildEdges(faces),seams}
  const resultValidation=validateMeshData(result)
  if(!resultValidation.valid)throw new Error(`Knife polyline produced invalid topology: ${resultValidation.errors.join('; ')}`)
  return result
}



/**
 * Cut a sampled polyline through a connected coplanar patch of convex faces.
 * Each traversed face must be crossed once from boundary to boundary. Shared
 * edge intersections are welded and UVs are interpolated per face corner.
 */
export function knifeCutCoplanarPatchPolyline(mesh: MeshData, startFaceIndex: number, stroke: Vec3[]): MeshData {
  const validation=validateMeshData(mesh)
  if(!validation.valid)throw new Error(`Cannot knife-cut invalid mesh: ${validation.errors.join('; ')}`)
  if(!Number.isInteger(startFaceIndex)||startFaceIndex<0||startFaceIndex>=mesh.faces.length)throw new Error('Knife start face index is out of range')
  if(!Array.isArray(stroke)||stroke.length<2||stroke.length>128||stroke.some(point=>!Array.isArray(point)||point.length!==3||!point.every(Number.isFinite)))throw new Error('Knife polyline requires 2 to 128 valid samples')
  const base=mesh.faces[startFaceIndex],normal=faceNormal(mesh,base),origin=mesh.vertices[base.vertices[0]]
  const scale=Math.max(1,...mesh.vertices.map(point=>Math.hypot(point[0]-origin[0],point[1]-origin[1],point[2]-origin[2]))),eps=scale*1e-7
  const planeDistance=(point:Vec3)=>(point[0]-origin[0])*normal[0]+(point[1]-origin[1])*normal[1]+(point[2]-origin[2])*normal[2]
  if(stroke.some(point=>Math.abs(planeDistance(point))>eps))throw new Error('Knife polyline must remain on the starting face plane')
  if(stroke.some((point,i)=>i>0&&Math.hypot(point[0]-stroke[i-1][0],point[1]-stroke[i-1][1],point[2]-stroke[i-1][2])<eps))throw new Error('Knife polyline contains duplicate consecutive points')
  const drop=Math.abs(normal[0])>Math.abs(normal[1])&&Math.abs(normal[0])>Math.abs(normal[2])?0:Math.abs(normal[1])>Math.abs(normal[2])?1:2
  const project=(p:Vec3):[number,number]=>drop===0?[p[1],p[2]]:drop===1?[p[0],p[2]]:[p[0],p[1]]
  const cross=(a:[number,number],b:[number,number])=>a[0]*b[1]-a[1]*b[0]
  const distance2=(a:[number,number],b:[number,number])=>Math.hypot(a[0]-b[0],a[1]-b[1])
  const edgeFaces=new Map<string,number[]>()
  mesh.faces.forEach((face,fi)=>face.vertices.forEach((a,i)=>{const key=edgeKey(a,face.vertices[(i+1)%face.vertices.length]);edgeFaces.set(key,[...(edgeFaces.get(key)??[]),fi])}))
  if([...edgeFaces.values()].some(list=>list.length>2))throw new Error('Knife cannot traverse non-manifold topology')
  const coplanar=(fi:number)=>{const face=mesh.faces[fi];let n:Vec3;try{n=faceNormal(mesh,face)}catch{return false};return Math.abs(Math.abs(n[0]*normal[0]+n[1]*normal[1]+n[2]*normal[2])-1)<=1e-6&&face.vertices.every(index=>Math.abs(planeDistance(mesh.vertices[index]))<=eps)}
  const patch=new Set<number>([startFaceIndex]),queue=[startFaceIndex]
  while(queue.length){const fi=queue.shift()!,face=mesh.faces[fi];for(let i=0;i<face.vertices.length;i++){const adjacent=edgeFaces.get(edgeKey(face.vertices[i],face.vertices[(i+1)%face.vertices.length]))??[];for(const next of adjacent)if(!patch.has(next)&&coplanar(next)){patch.add(next);queue.push(next)}}}
  const boundaryEdges=new Set<string>(),facePolygons=new Map<number,[number,number][]>(),faceSigns=new Map<number,number>()
  for(const fi of patch){const face=mesh.faces[fi],polygon=face.vertices.map(index=>project(mesh.vertices[index]));let area=0,turn=0
    for(let i=0;i<polygon.length;i++){const a=polygon[i],b=polygon[(i+1)%polygon.length],c=polygon[(i+2)%polygon.length];area+=a[0]*b[1]-a[1]*b[0];const v=(b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]);if(Math.abs(v)<=eps*eps)throw new Error('Knife patch requires strictly convex faces');if(turn&&Math.sign(v)!==turn)throw new Error('Knife patch supports convex faces only');turn=Math.sign(v)}
    if(Math.abs(area)<=eps*eps)throw new Error('Knife patch contains a degenerate face')
    facePolygons.set(fi,polygon);faceSigns.set(fi,Math.sign(area))
    for(let i=0;i<face.vertices.length;i++){const key=edgeKey(face.vertices[i],face.vertices[(i+1)%face.vertices.length]);if((edgeFaces.get(key)??[]).filter(index=>patch.has(index)).length===1)boundaryEdges.add(key)}
  }
  const projected=stroke.map(project),facePaths=new Map<number,[number,number][]>()
  for(const fi of patch){const polygon=facePolygons.get(fi)!,sign=faceSigns.get(fi)!,path:[number,number][]=[]
    for(let si=0;si<projected.length-1;si++){const a=projected[si],b=projected[si+1],delta:[number,number]=[b[0]-a[0],b[1]-a[1]];let t0=0,t1=1,visible=true
      for(let ei=0;ei<polygon.length;ei++){const p=polygon[ei],q=polygon[(ei+1)%polygon.length],edge:[number,number]=[q[0]-p[0],q[1]-p[1]],f0=sign*cross(edge,[a[0]-p[0],a[1]-p[1]]),f1=sign*cross(edge,[b[0]-p[0],b[1]-p[1]]);if(f0< -eps&&f1< -eps){visible=false;break}if(f0< -eps||f1< -eps){const t=( -eps-f0)/(f1-f0);if(f0< -eps)t0=Math.max(t0,t);else t1=Math.min(t1,t)}}
      if(!visible||t1<t0+1e-9)continue
      const from:[number,number]=[a[0]+delta[0]*t0,a[1]+delta[1]*t0],to:[number,number]=[a[0]+delta[0]*t1,a[1]+delta[1]*t1]
      if(path.length===0)path.push(from,to)
      else if(distance2(path[path.length-1],from)<=eps*3){if(distance2(path[path.length-1],to)>eps)path.push(to)}
      else throw new Error('Knife polyline enters the same face more than once; split the stroke into separate cuts')
    }
    if(path.length){if(path.length<2||distance2(path[0],path[path.length-1])<=eps)throw new Error('Knife polyline touches a face tangentially');for(const point of path.slice(1,-1))for(let edge=0;edge<polygon.length;edge++){const a=polygon[edge],b=polygon[(edge+1)%polygon.length],side=sign*cross([b[0]-a[0],b[1]-a[1]],[point[0]-a[0],point[1]-a[1]]);if(side<=eps)throw new Error('Knife path samples cannot lie along an existing face boundary')}facePaths.set(fi,path)}
  }
  if(facePaths.size===0)throw new Error('Knife polyline does not cross the coplanar patch')
  const endpointFor=(fi:number,p:[number,number])=>{const face=mesh.faces[fi],polygon=facePolygons.get(fi)!,matches:Array<{edge:number;t:number;key:string}>=[]
    for(let i=0;i<polygon.length;i++){const a=polygon[i],b=polygon[(i+1)%polygon.length],dx=b[0]-a[0],dy=b[1]-a[1],length2=dx*dx+dy*dy,t=((p[0]-a[0])*dx+(p[1]-a[1])*dy)/length2;if(t<=1e-6||t>=1-1e-6)continue;if(Math.hypot(p[0]-a[0]-dx*t,p[1]-a[1]-dy*t)<=eps*3)matches.push({edge:i,t,key:edgeKey(face.vertices[i],face.vertices[(i+1)%face.vertices.length])})}
    if(matches.length!==1)throw new Error('Knife path must cross face edges away from existing vertices')
    return matches[0]
  }
  type BoundaryHit={key:string;index:number;t:number;point:Vec3}
  const hits=new Map<string,BoundaryHit>(),faceEnds=new Map<number,[BoundaryHit,BoundaryHit]>()
  for(const [fi,path] of facePaths){const first=endpointFor(fi,path[0]),last=endpointFor(fi,path[path.length-1]);if(first.key===last.key)throw new Error('Knife path must enter and leave a face through distinct edges')
    const pair:[BoundaryHit,BoundaryHit]=[first,last].map((hit,k)=>{const face=mesh.faces[fi],a=face.vertices[hit.edge],b=face.vertices[(hit.edge+1)%face.vertices.length],canonicalT=a<b?hit.t:1-hit.t,point:Vec3=[stroke[0][0],stroke[0][1],stroke[0][2]];const source=path[k===0?0:path.length-1];point[drop===0?1:0]=source[0];point[drop===0?2:drop===1?2:1]=source[1];if(drop===0)point[0]=origin[0]-(normal[1]*(point[1]-origin[1])+normal[2]*(point[2]-origin[2]))/normal[0];else if(drop===1)point[1]=origin[1]-(normal[0]*(point[0]-origin[0])+normal[2]*(point[2]-origin[2]))/normal[1];else point[2]=origin[2]-(normal[0]*(point[0]-origin[0])+normal[1]*(point[1]-origin[1]))/normal[2];const unique=hit.key+'@'+Math.round(canonicalT*1e8);let stored=hits.get(unique);if(!stored){stored={key:hit.key,index:-1,t:canonicalT,point};hits.set(unique,stored)}return stored}) as [BoundaryHit,BoundaryHit]
    faceEnds.set(fi,pair)
  }
  const outer=[...hits.values()].filter(hit=>boundaryEdges.has(hit.key))
  if(outer.length!==2||!outer.some(hit=>distance2(project(hit.point),projected[0])<=eps*3)||!outer.some(hit=>distance2(project(hit.point),projected[projected.length-1])<=eps*3))throw new Error('Knife polyline must start and end on two distinct coplanar patch boundary edges')
  const vertices=mesh.vertices.map(point=>[...point] as Vec3)
  for(const hit of hits.values()){hit.index=vertices.length;vertices.push([...hit.point])}
  const faces:MeshFace[]=[]
  const uvAt=(fi:number,p:[number,number]):Vec2=>{const face=mesh.faces[fi],polygon=facePolygons.get(fi)!,a=polygon[0],ua=face.uvs[0];for(let i=1;i<polygon.length-1;i++){const b=polygon[i],c=polygon[i+1],den=cross([b[0]-a[0],b[1]-a[1]],[c[0]-a[0],c[1]-a[1]]);if(Math.abs(den)<=eps*eps)continue;const wb=cross([p[0]-a[0],p[1]-a[1]],[c[0]-a[0],c[1]-a[1]])/den,wc=cross([b[0]-a[0],b[1]-a[1]],[p[0]-a[0],p[1]-a[1]])/den,wa=1-wb-wc;if(wa>=-1e-6&&wb>=-1e-6&&wc>=-1e-6)return [ua[0]*wa+face.uvs[i][0]*wb+face.uvs[i+1][0]*wc,ua[1]*wa+face.uvs[i][1]*wb+face.uvs[i+1][1]*wc]}throw new Error('Knife could not interpolate face UVs')}
  for(let fi=0;fi<mesh.faces.length;fi++){const face=mesh.faces[fi],path=facePaths.get(fi);if(!path){faces.push({vertices:[...face.vertices],uvs:face.uvs.map(uv=>[...uv] as Vec2),materialIndex:face.materialIndex});continue}
    const ends=faceEnds.get(fi)!,corners:Array<{index:number;uv:Vec2}>=[]
    for(let i=0;i<face.vertices.length;i++){const a=face.vertices[i],b=face.vertices[(i+1)%face.vertices.length];corners.push({index:a,uv:[...face.uvs[i]]});const hit=[...ends].find(item=>item.key===edgeKey(a,b));if(hit){const t=a<b?hit.t:1-hit.t,next=face.uvs[(i+1)%face.uvs.length];corners.push({index:hit.index,uv:[face.uvs[i][0]+(next[0]-face.uvs[i][0])*t,face.uvs[i][1]+(next[1]-face.uvs[i][1])*t]})}}
    const first=corners.findIndex(c=>c.index===ends[0].index),last=corners.findIndex(c=>c.index===ends[1].index);if(first<0||last<0)throw new Error('Knife could not reconstruct a face boundary')
    const walk=(from:number,to:number)=>{const out:Array<{index:number;uv:Vec2}>=[];let at=from;while(true){out.push(corners[at]);if(at===to)break;at=(at+1)%corners.length;if(out.length>corners.length)throw new Error('Knife face reconstruction failed')}return out}
    const left=walk(first,last),right=walk(last,first),middle=path.slice(1,-1)
    const interiorIndices:number[]=[]
    for(const point of middle){const world:Vec3=drop===0?[0,point[0],point[1]]:drop===1?[point[0],0,point[1]]:[point[0],point[1],0];if(drop===0)world[0]=origin[0]-(normal[1]*(world[1]-origin[1])+normal[2]*(world[2]-origin[2]))/normal[0];else if(drop===1)world[1]=origin[1]-(normal[0]*(world[0]-origin[0])+normal[2]*(world[2]-origin[2]))/normal[1];else world[2]=origin[2]-(normal[0]*(world[0]-origin[0])+normal[1]*(world[1]-origin[1]))/normal[2];interiorIndices.push(vertices.length);vertices.push(world)}
    left.push(...middle.slice().reverse().map((point,i)=>({index:interiorIndices[interiorIndices.length-1-i],uv:uvAt(fi,point)})))
    right.push(...middle.map((point,i)=>({index:interiorIndices[i],uv:uvAt(fi,point)})))
    if(left.length<3||right.length<3)throw new Error('Knife path would create a degenerate face')
    faces.push({vertices:left.map(c=>c.index),uvs:left.map(c=>[...c.uv] as Vec2),materialIndex:face.materialIndex},{vertices:right.map(c=>c.index),uvs:right.map(c=>[...c.uv] as Vec2),materialIndex:face.materialIndex})
  }
  const seams:Edge[]=[]
  for(const [a,b] of mesh.seams??[]){const hit=[...hits.values()].find(item=>item.key===edgeKey(a,b));if(hit)seams.push([a,hit.index],[hit.index,b]);else seams.push([a,b])}
  const result:MeshData={name:mesh.name,vertices,faces,edges:rebuildEdges(faces),seams}
  const resultValidation=validateMeshData(result)
  if(!resultValidation.valid)throw new Error(`Knife polyline produced invalid topology: ${resultValidation.errors.join('; ')}`)
  return result
}

/**
 * Cut a straight stroke through a connected coplanar patch of convex faces.
 * Shared-edge intersections are represented by one vertex and each face keeps
 * its own interpolated corner UVs/material. Endpoints must land on the patch
 * perimeter, not on corners. The input mesh is never mutated.
 */
export function knifeCutCoplanarPatch(mesh: MeshData, startFaceIndex: number, start: Vec3, end: Vec3): MeshData {
  const validation = validateMeshData(mesh)
  if (!validation.valid) throw new Error(`Cannot knife-cut invalid mesh: ${validation.errors.join('; ')}`)
  if (!Number.isInteger(startFaceIndex) || startFaceIndex < 0 || startFaceIndex >= mesh.faces.length) throw new Error('Knife start face index is out of range')
  if (![...start, ...end].every(Number.isFinite)) throw new Error('Knife endpoints must contain finite coordinates')
  if (Math.hypot(start[0]-end[0],start[1]-end[1],start[2]-end[2]) < 1e-7) throw new Error('Knife stroke is too short')
  const baseFace=mesh.faces[startFaceIndex], baseNormal=faceNormal(mesh,baseFace), origin=mesh.vertices[baseFace.vertices[0]]
  const scale=Math.max(1,...mesh.vertices.map(point=>Math.hypot(point[0]-origin[0],point[1]-origin[1],point[2]-origin[2])))
  const eps=scale*1e-7
  const distance=(point:Vec3)=>Math.abs((point[0]-origin[0])*baseNormal[0]+(point[1]-origin[1])*baseNormal[1]+(point[2]-origin[2])*baseNormal[2])
  if(distance(start)>eps||distance(end)>eps) throw new Error('Knife stroke must remain on the starting face plane')
  const drop=Math.abs(baseNormal[0])>Math.abs(baseNormal[1])&&Math.abs(baseNormal[0])>Math.abs(baseNormal[2])?0:Math.abs(baseNormal[1])>Math.abs(baseNormal[2])?1:2
  const project=(p:Vec3):[number,number]=>drop===0?[p[1],p[2]]:drop===1?[p[0],p[2]]:[p[0],p[1]]
  const cross=(a:[number,number],b:[number,number])=>a[0]*b[1]-a[1]*b[0]
  const p=project(start),q=project(end),r:[number,number]=[q[0]-p[0],q[1]-p[1]]
  const edgeFaces=new Map<string,number[]>()
  mesh.faces.forEach((face,fi)=>face.vertices.forEach((a,i)=>{const b=face.vertices[(i+1)%face.vertices.length],key=edgeKey(a,b);edgeFaces.set(key,[...(edgeFaces.get(key)??[]),fi])}))
  if([...edgeFaces.values()].some(list=>list.length>2)) throw new Error('Knife cannot traverse non-manifold topology')
  const coplanar=(fi:number)=>{
    const face=mesh.faces[fi]
    let n:Vec3
    try{n=faceNormal(mesh,face)}catch{return false}
    if(Math.abs(Math.abs(n[0]*baseNormal[0]+n[1]*baseNormal[1]+n[2]*baseNormal[2])-1)>1e-6)return false
    return face.vertices.every(index=>distance(mesh.vertices[index])<=eps)
  }
  const patch=new Set<number>([startFaceIndex]),queue=[startFaceIndex]
  while(queue.length){const fi=queue.shift()!,face=mesh.faces[fi];for(let i=0;i<face.vertices.length;i++){const adjacent=edgeFaces.get(edgeKey(face.vertices[i],face.vertices[(i+1)%face.vertices.length]))??[];for(const next of adjacent)if(!patch.has(next)&&coplanar(next)){patch.add(next);queue.push(next)}}}
  const boundaryEdges=new Set<string>()
  for(const fi of patch){const face=mesh.faces[fi],points=face.vertices.map(index=>project(mesh.vertices[index]));let turn=0
    for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length],c=points[(i+2)%points.length],v=(b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]);if(Math.abs(v)<=eps*eps)throw new Error('Knife patch currently requires strictly convex faces');if(turn&&Math.sign(v)!==turn)throw new Error('Knife patch currently supports convex faces only');turn=Math.sign(v)}
    for(let i=0;i<face.vertices.length;i++){const key=edgeKey(face.vertices[i],face.vertices[(i+1)%face.vertices.length]);const inside=(edgeFaces.get(key)??[]).filter(index=>patch.has(index));if(inside.length===1)boundaryEdges.add(key)}
  }
  type Hit={edgeKey:string;a:number;b:number;t:number;point:Vec3;faceIndex:number;edgeIndex:number}
  const hitsByFace=new Map<number,Hit[]>(),uniqueHits=new Map<string,Hit>()
  for(const fi of patch){const face=mesh.faces[fi],hits:Hit[]=[]
    for(let i=0;i<face.vertices.length;i++){const ai=face.vertices[i],bi=face.vertices[(i+1)%face.vertices.length],a=project(mesh.vertices[ai]),b=project(mesh.vertices[bi]),s:[number,number]=[b[0]-a[0],b[1]-a[1]],den=cross(r,s),delta:[number,number]=[a[0]-p[0],a[1]-p[1]]
      if(Math.abs(den)<=eps){if(Math.abs(cross(delta,r))<=eps)throw new Error('Knife stroke cannot run along an existing mesh edge');continue}
      const t=cross(delta,s)/den,u=cross(delta,r)/den
      if(t < -1e-7 || t > 1+1e-7 || u < -1e-7 || u > 1+1e-7)continue
      if(u<=1e-6||u>=1-1e-6)throw new Error('Knife stroke cannot pass through existing vertices')
      const point:Vec3=[start[0]+(end[0]-start[0])*t,start[1]+(end[1]-start[1])*t,start[2]+(end[2]-start[2])*t]
      const key=edgeKey(ai,bi),hit:Hit={edgeKey:key,a:ai,b:bi,t:u,point,faceIndex:fi,edgeIndex:i}
      hits.push(hit)
      const canonicalT=ai<bi?u:1-u,uniqueKey=key+'@'+Math.round(canonicalT*1e8)
      if(!uniqueHits.has(uniqueKey))uniqueHits.set(uniqueKey,hit)
    }
    if(hits.length!==0&&hits.length!==2)throw new Error('Knife stroke creates an ambiguous face intersection')
    if(hits.length===2){if(Math.hypot(hits[0].point[0]-hits[1].point[0],hits[0].point[1]-hits[1].point[1],hits[0].point[2]-hits[1].point[2])<eps)throw new Error('Knife stroke touches a face tangentially');hitsByFace.set(fi,hits)}
  }
  if(hitsByFace.size===0)throw new Error('Knife stroke does not cross the coplanar patch')
  const boundaryHits=[...uniqueHits.values()].filter(hit=>boundaryEdges.has(hit.edgeKey))
  if(boundaryHits.length!==2)throw new Error('Knife endpoints must enter and leave through two distinct patch boundary edges')
  const endpointNear=(point:Vec3,hit:Hit)=>Math.hypot(point[0]-hit.point[0],point[1]-hit.point[1],point[2]-hit.point[2])<=eps*2
  if(!boundaryHits.some(hit=>endpointNear(start,hit))||!boundaryHits.some(hit=>endpointNear(end,hit)))throw new Error('Knife stroke must start and end on the coplanar patch boundary')
  const vertices=mesh.vertices.map(v=>[...v] as Vec3),edgeInsertions=new Map<string,{index:number;t:number}>()
  for(const [key,hit] of uniqueHits){const index=vertices.length;vertices.push([...hit.point] as Vec3);const canonicalT=hit.a<hit.b?hit.t:1-hit.t;edgeInsertions.set(hit.edgeKey,{index,t:canonicalT})}
  const faces:MeshFace[]=[]
  for(let fi=0;fi<mesh.faces.length;fi++){const face=mesh.faces[fi],hits=hitsByFace.get(fi)
    if(!hits){faces.push({vertices:[...face.vertices],uvs:face.uvs.map(uv=>[...uv] as Vec2),materialIndex:face.materialIndex});continue}
    const corners:Array<{index:number;uv:Vec2}>=[]
    for(let i=0;i<face.vertices.length;i++){const a=face.vertices[i],b=face.vertices[(i+1)%face.vertices.length];corners.push({index:a,uv:[...face.uvs[i]]});const insertion=edgeInsertions.get(edgeKey(a,b));if(insertion){const t=a<b?insertion.t:1-insertion.t,next=face.uvs[(i+1)%face.uvs.length];corners.push({index:insertion.index,uv:[face.uvs[i][0]+(next[0]-face.uvs[i][0])*t,face.uvs[i][1]+(next[1]-face.uvs[i][1])*t]})}}
    const hitIndices=hits.map(hit=>edgeInsertions.get(hit.edgeKey)!.index),positions=hitIndices.map(index=>corners.findIndex(corner=>corner.index===index))
    if(positions.some(index=>index<0))throw new Error('Knife could not resolve a face boundary intersection')
    const walk=(from:number,to:number)=>{const out:Array<{index:number;uv:Vec2}>=[];let at=from;while(true){out.push(corners[at]);if(at===to)break;at=(at+1)%corners.length;if(out.length>corners.length)throw new Error('Knife face split failed')}return out}
    const first=walk(positions[0],positions[1]),second=walk(positions[1],positions[0])
    if(first.length<3||second.length<3)throw new Error('Knife stroke would create a degenerate face')
    faces.push({vertices:first.map(c=>c.index),uvs:first.map(c=>[...c.uv] as Vec2),materialIndex:face.materialIndex},{vertices:second.map(c=>c.index),uvs:second.map(c=>[...c.uv] as Vec2),materialIndex:face.materialIndex})
  }
  const seams:Edge[]=[]
  for(const [a,b] of mesh.seams??[]){const insertion=edgeInsertions.get(edgeKey(a,b));if(!insertion)seams.push([a,b]);else seams.push([a,insertion.index],[insertion.index,b])}
  const result:MeshData={name:mesh.name,vertices,faces,edges:rebuildEdges(faces),seams}
  const resultValidation=validateMeshData(result)
  if(!resultValidation.valid)throw new Error(`Knife cut produced invalid topology: ${resultValidation.errors.join('; ')}`)
  return result
}

/**
 * Bisect a mesh with an axis-aligned plane and cap the resulting cut.
 * Both sides are retained. Existing face-corner UVs are interpolated at the
 * intersection; the new cap receives planar UVs. The input is never mutated.
 *
 * Deliberate first-stage limits: the plane must cross the mesh without passing
 * through existing vertices, and the intersection must be one simple loop.
 */
export function bisectMesh(mesh: MeshData, axis: 0 | 1 | 2, offset = 0): MeshData {
  const validation = validateMeshData(mesh)
  if (!validation.valid) throw new Error(`Cannot bisect invalid mesh: ${validation.errors.join('; ')}`)
  if (![0, 1, 2].includes(axis) || !Number.isFinite(offset)) throw new Error('Bisect plane axis or offset is invalid')
  const epsilon = 1e-8
  const distances = mesh.vertices.map(vertex => vertex[axis] - offset)
  if (distances.some(distance => Math.abs(distance) <= epsilon)) {
    throw new Error('Bisect plane cannot pass through existing vertices; move the plane slightly')
  }
  if (!distances.some(distance => distance < -epsilon) || !distances.some(distance => distance > epsilon)) {
    throw new Error('Bisect plane must pass through the mesh')
  }

  const vertices = mesh.vertices.map(vertex => [...vertex] as Vec3)
  const intersections = new Map<string, number>()
  const cutSegments: Array<[number, number]> = []
  const intersectionFor = (a: number, b: number): number => {
    const key = edgeKey(a, b)
    const existing = intersections.get(key)
    if (existing !== undefined) return existing
    const da = distances[a], db = distances[b]
    const t = da / (da - db)
    const point = mesh.vertices[a].map((value, component) =>
      value + (mesh.vertices[b][component] - value) * t) as Vec3
    const index = vertices.length
    vertices.push(point)
    intersections.set(key, index)
    return index
  }

  const faces: MeshFace[] = []
  for (const face of mesh.faces) {
    const positive: Array<{ index: number; uv: Vec2 }> = []
    const negative: Array<{ index: number; uv: Vec2 }> = []
    const crossings: number[] = []
    for (let corner = 0; corner < face.vertices.length; corner++) {
      const current = face.vertices[corner]
      const next = face.vertices[(corner + 1) % face.vertices.length]
      const currentUv = face.uvs[corner]
      const nextUv = face.uvs[(corner + 1) % face.vertices.length]
      const currentDistance = distances[current]
      const nextDistance = distances[next]
      if (currentDistance > epsilon) positive.push({ index: current, uv: [...currentUv] })
      else negative.push({ index: current, uv: [...currentUv] })
      if ((currentDistance > epsilon && nextDistance < -epsilon) ||
          (currentDistance < -epsilon && nextDistance > epsilon)) {
        const index = intersectionFor(current, next)
        const t = currentDistance / (currentDistance - nextDistance)
        const uv: Vec2 = [
          currentUv[0] + (nextUv[0] - currentUv[0]) * t,
          currentUv[1] + (nextUv[1] - currentUv[1]) * t,
        ]
        positive.push({ index, uv: [...uv] })
        negative.push({ index, uv: [...uv] })
        crossings.push(index)
      }
    }
    if (crossings.length === 2) cutSegments.push([crossings[0], crossings[1]])
    for (const polygon of [positive, negative]) {
      const compact: Array<{ index: number; uv: Vec2 }> = []
      for (const corner of polygon) if (compact[compact.length - 1]?.index !== corner.index) compact.push(corner)
      if (compact.length > 1 && compact[0].index === compact[compact.length - 1].index) compact.pop()
      if (new Set(compact.map(corner => corner.index)).size >= 3) {
        faces.push({
          vertices: compact.map(corner => corner.index),
          uvs: compact.map(corner => corner.uv),
          materialIndex: face.materialIndex,
        })
      }
    }
  }

  if (cutSegments.length < 3) throw new Error('Bisect did not produce a closed cut loop')
  const adjacency = new Map<number, number[]>()
  for (const [a, b] of cutSegments) {
    adjacency.set(a, [...(adjacency.get(a) ?? []), b])
    adjacency.set(b, [...(adjacency.get(b) ?? []), a])
  }
  if ([...adjacency.values()].some(neighbors => neighbors.length !== 2)) {
    throw new Error('Bisect intersection is not one simple closed loop')
  }
  const start = Math.min(...adjacency.keys())
  const loop = [start]
  let previous = -1
  let current = start
  for (let step = 0; step <= adjacency.size; step++) {
    const next = (adjacency.get(current) ?? []).find(index => index !== previous)
    if (next === undefined) break
    if (next === start) break
    if (loop.includes(next)) throw new Error('Bisect produced an intersecting cut loop')
    loop.push(next)
    previous = current
    current = next
  }
  if (loop.length !== adjacency.size || !(adjacency.get(current) ?? []).includes(start)) {
    throw new Error('Bisect supports exactly one closed intersection loop')
  }

  const uvAxes = axis === 0 ? [1, 2] : axis === 1 ? [0, 2] : [0, 1]
  const points = loop.map(index => vertices[index])
  const minU = Math.min(...points.map(point => point[uvAxes[0]]))
  const maxU = Math.max(...points.map(point => point[uvAxes[0]]))
  const minV = Math.min(...points.map(point => point[uvAxes[1]]))
  const maxV = Math.max(...points.map(point => point[uvAxes[1]]))
  const rangeU = Math.max(maxU - minU, epsilon)
  const rangeV = Math.max(maxV - minV, epsilon)
  const capUvs = points.map(point => [
    (point[uvAxes[0]] - minU) / rangeU,
    (point[uvAxes[1]] - minV) / rangeV,
  ] as Vec2)
  const materialIndex = mesh.faces[0].materialIndex
  faces.push({ vertices: loop, uvs: capUvs, materialIndex })
  const edges = rebuildEdges(faces)
  const edgeSet = new Set(edges.map(([a, b]) => edgeKey(a, b)))
  const seams = new Map<string, Edge>()
  for (const [a, b] of mesh.seams ?? []) {
    const key = edgeKey(a, b)
    if (edgeSet.has(key)) seams.set(key, a < b ? [a, b] : [b, a])
  }
  const result: MeshData = { name: mesh.name, vertices, edges, faces, seams: [...seams.values()] }
  const resultValidation = validateMeshData(result)
  if (!resultValidation.valid) throw new Error(`Bisect produced invalid topology: ${resultValidation.errors.join('; ')}`)
  return result
}

/**
 * Remove vertices that are not referenced by any face. Face loops and their
 * corner UVs/material assignments are preserved through an index remap.
 */
export function removeLooseVertices(mesh: MeshData): { mesh: MeshData; removed: number[] } {
  const validation = validateMeshData(mesh)
  if (!validation.valid) throw new Error(`Cannot remove loose vertices from invalid mesh: ${validation.errors.join('; ')}`)

  const used = new Set<number>()
  for (const face of mesh.faces) for (const vertex of face.vertices) used.add(vertex)
  const removed = mesh.vertices.map((_, index) => index).filter(index => !used.has(index))
  if (removed.length === 0) {
    return {
      mesh: {
        name: mesh.name,
        vertices: mesh.vertices.map(vertex => [...vertex] as Vec3),
        edges: mesh.edges.map(edge => [...edge] as Edge),
        faces: mesh.faces.map(face => ({
          vertices: [...face.vertices],
          uvs: face.uvs.map(uv => [...uv] as Vec2),
          materialIndex: face.materialIndex,
        })),
      },
      removed,
    }
  }

  const remap = new Map<number, number>()
  const vertices: Vec3[] = []
  mesh.vertices.forEach((vertex, oldIndex) => {
    if (!used.has(oldIndex)) return
    remap.set(oldIndex, vertices.length)
    vertices.push([...vertex] as Vec3)
  })
  const faces = mesh.faces.map(face => ({
    vertices: face.vertices.map(index => {
      const mapped = remap.get(index)
      if (mapped === undefined) throw new Error('Loose-vertex cleanup encountered an unmapped face corner')
      return mapped
    }),
    uvs: face.uvs.map(uv => [...uv] as Vec2),
    materialIndex: face.materialIndex,
  }))
  const result: MeshData = { name: mesh.name, vertices, edges: rebuildEdges(faces), faces }
  const resultValidation = validateMeshData(result)
  if (!resultValidation.valid) throw new Error(`Loose-vertex cleanup produced invalid topology: ${resultValidation.errors.join('; ')}`)
  return { mesh: result, removed }
}


/**
 * Reverse the winding of selected polygon faces while keeping each UV attached
 * to its original vertex corner. The operation is immutable and topology-safe.
 */
export function flipSelectedFaces(mesh: MeshData, faceIndices: readonly number[]): MeshData {
  const validation = validateMeshData(mesh)
  if (!validation.valid) throw new Error(`Cannot flip faces on invalid mesh: ${validation.errors.join('; ')}`)
  if (!faceIndices.length) throw new Error('Select at least one face to flip')
  const selected = new Set<number>()
  for (const index of faceIndices) {
    if (!Number.isInteger(index) || index < 0 || index >= mesh.faces.length) {
      throw new Error('Face selection contains an out-of-range index')
    }
    if (selected.has(index)) throw new Error('Face selection contains duplicate indices')
    selected.add(index)
  }
  const faces = mesh.faces.map((face, index) => selected.has(index) ? ({
    vertices: [...face.vertices].reverse(),
    uvs: face.uvs.map(uv => [...uv] as Vec2).reverse(),
    materialIndex: face.materialIndex,
  }) : ({
    vertices: [...face.vertices],
    uvs: face.uvs.map(uv => [...uv] as Vec2),
    materialIndex: face.materialIndex,
  }))
  const result: MeshData = {
    name: mesh.name,
    vertices: mesh.vertices.map(vertex => [...vertex] as Vec3),
    edges: rebuildEdges(faces),
    faces,
  }
  const resultValidation = validateMeshData(result)
  if (!resultValidation.valid) throw new Error(`Face flip produced invalid topology: ${resultValidation.errors.join('; ')}`)
  return result
}


/** Reorient each closed manifold component consistently and point it outward. */
export function recalculateClosedMeshNormals(mesh: MeshData): MeshData {
  const validation = validateMeshData(mesh)
  if (!validation.valid) throw new Error(`Cannot recalculate normals on invalid mesh: ${validation.errors.join('; ')}`)
  if (mesh.faces.length === 0) throw new Error('Mesh has no faces to orient')

  type EdgeUse = { faceIndex: number; forward: boolean }
  const edgeUses = new Map<string, EdgeUse[]>()
  mesh.faces.forEach((face, faceIndex) => {
    for (let corner = 0; corner < face.vertices.length; corner += 1) {
      const a = face.vertices[corner]
      const b = face.vertices[(corner + 1) % face.vertices.length]
      const key = edgeKey(a, b)
      const uses = edgeUses.get(key) ?? []
      uses.push({ faceIndex, forward: a < b })
      edgeUses.set(key, uses)
    }
  })

  const adjacency = mesh.faces.map(() => [] as Array<{ faceIndex: number; mustFlip: boolean }>)
  for (const uses of edgeUses.values()) {
    if (uses.length !== 2) {
      throw new Error('Outward normal recalculation requires a closed two-manifold mesh (every edge must belong to exactly two faces)')
    }
    const [a, b] = uses
    const mustFlip = a.forward === b.forward
    adjacency[a.faceIndex].push({ faceIndex: b.faceIndex, mustFlip })
    adjacency[b.faceIndex].push({ faceIndex: a.faceIndex, mustFlip })
  }

  const flips = new Array<number>(mesh.faces.length).fill(-1)
  const components: number[][] = []
  for (let seed = 0; seed < mesh.faces.length; seed += 1) {
    if (flips[seed] !== -1) continue
    flips[seed] = 0
    const component: number[] = []
    const queue = [seed]
    for (let cursor = 0; cursor < queue.length; cursor += 1) {
      const current = queue[cursor]
      component.push(current)
      for (const neighbor of adjacency[current]) {
        const expected = flips[current] ^ Number(neighbor.mustFlip)
        if (flips[neighbor.faceIndex] === -1) {
          flips[neighbor.faceIndex] = expected
          queue.push(neighbor.faceIndex)
        } else if (flips[neighbor.faceIndex] !== expected) {
          throw new Error('Mesh component is not consistently orientable')
        }
      }
    }
    components.push(component)
  }

  const orientedFaces = mesh.faces.map((face, index) => ({
    vertices: flips[index] === 1 ? [...face.vertices].reverse() : [...face.vertices],
    uvs: flips[index] === 1
      ? face.uvs.map(uv => [...uv] as Vec2).reverse()
      : face.uvs.map(uv => [...uv] as Vec2),
    materialIndex: face.materialIndex,
  }))

  const componentVolume = (component: number[]): number => {
    let volume = 0
    for (const faceIndex of component) {
      const vertices = orientedFaces[faceIndex].vertices
      const origin = mesh.vertices[vertices[0]]
      for (let corner = 1; corner < vertices.length - 1; corner += 1) {
        const b = mesh.vertices[vertices[corner]]
        const c = mesh.vertices[vertices[corner + 1]]
        volume += (
          origin[0] * (b[1] * c[2] - b[2] * c[1]) +
          origin[1] * (b[2] * c[0] - b[0] * c[2]) +
          origin[2] * (b[0] * c[1] - b[1] * c[0])
        ) / 6
      }
    }
    return volume
  }

  const bounds = mesh.vertices.reduce((acc, vertex) => ({
    min: acc.min.map((value, axis) => Math.min(value, vertex[axis])) as Vec3,
    max: acc.max.map((value, axis) => Math.max(value, vertex[axis])) as Vec3,
  }), { min: [...mesh.vertices[0]] as Vec3, max: [...mesh.vertices[0]] as Vec3 })
  const diagonal = Math.hypot(
    bounds.max[0] - bounds.min[0],
    bounds.max[1] - bounds.min[1],
    bounds.max[2] - bounds.min[2],
  )
  const volumeEpsilon = Math.max(1e-18, diagonal ** 3 * 1e-12)

  for (const component of components) {
    const volume = componentVolume(component)
    if (!Number.isFinite(volume) || Math.abs(volume) <= volumeEpsilon) {
      throw new Error('Cannot determine outward direction for a zero-volume or degenerate closed component')
    }
    if (volume < 0) {
      for (const faceIndex of component) {
        orientedFaces[faceIndex] = {
          ...orientedFaces[faceIndex],
          vertices: [...orientedFaces[faceIndex].vertices].reverse(),
          uvs: [...orientedFaces[faceIndex].uvs].reverse(),
        }
      }
    }
  }

  const result: MeshData = {
    name: mesh.name,
    vertices: mesh.vertices.map(vertex => [...vertex] as Vec3),
    edges: rebuildEdges(orientedFaces),
    faces: orientedFaces,
  }
  const resultValidation = validateMeshData(result)
  if (!resultValidation.valid) throw new Error(`Normal recalculation produced invalid topology: ${resultValidation.errors.join('; ')}`)
  return result
}


export type UVTransform = {
  offset?: Vec2
  rotation?: number
  scale?: number
}

/** Transform the UV coordinates of selected faces around their combined UV bounds center. */
/**
 * Build planar UV islands from selected faces, using marked mesh edges as cuts.
 * Faces connected across unmarked manifold edges share one UV projection.
 * This is seam-aware planar projection, not angle-based conformal unwrapping.
 */
export function unwrapSeamIslands(mesh: MeshData, faceIndices: number[], margin = 0.02): MeshData {
  const validation = validateMeshData(mesh)
  if (!validation.valid) throw new Error(`Cannot unwrap invalid mesh: ${validation.errors.join('; ')}`)
  if (!Array.isArray(faceIndices) || faceIndices.length === 0) throw new Error('Select at least one face to unwrap')
  if (new Set(faceIndices).size !== faceIndices.length || faceIndices.some(index => !Number.isInteger(index) || index < 0 || index >= mesh.faces.length)) {
    throw new Error('Face selection contains duplicate or out-of-range indices')
  }
  if (!Number.isFinite(margin) || margin < 0 || margin >= 0.25) throw new Error('UV island margin must be between 0 and 0.25')

  const selected = new Set(faceIndices)
  const seamKeys = new Set((mesh.seams ?? []).map(([a, b]) => edgeKey(a, b)))
  const edgeFaces = new Map<string, number[]>()
  for (const faceIndex of faceIndices) {
    const face = mesh.faces[faceIndex]
    for (let i = 0; i < face.vertices.length; i += 1) {
      const key = edgeKey(face.vertices[i], face.vertices[(i + 1) % face.vertices.length])
      const linked = edgeFaces.get(key) ?? []
      linked.push(faceIndex)
      edgeFaces.set(key, linked)
    }
  }

  const adjacency = new Map<number, Set<number>>(faceIndices.map(index => [index, new Set<number>()]))
  for (const [key, linked] of edgeFaces) {
    if (seamKeys.has(key) || linked.length !== 2) continue
    const [a, b] = linked
    if (selected.has(a) && selected.has(b)) {
      adjacency.get(a)?.add(b)
      adjacency.get(b)?.add(a)
    }
  }

  const islands: number[][] = []
  const visited = new Set<number>()
  for (const start of faceIndices) {
    if (visited.has(start)) continue
    const island: number[] = []
    const queue = [start]
    visited.add(start)
    while (queue.length) {
      const current = queue.shift()!
      island.push(current)
      for (const neighbor of adjacency.get(current) ?? []) {
        if (!visited.has(neighbor)) {
          visited.add(neighbor)
          queue.push(neighbor)
        }
      }
    }
    islands.push(island.sort((a, b) => a - b))
  }

  const columns = Math.ceil(Math.sqrt(islands.length))
  const rows = Math.ceil(islands.length / columns)
  const tileWidth = 1 / columns
  const tileHeight = 1 / rows
  if (margin * 2 >= Math.min(tileWidth, tileHeight)) throw new Error('UV island margin is too large for the number of seam islands')

  const faces = mesh.faces.map(face => ({
    ...face,
    vertices: [...face.vertices],
    uvs: face.uvs.map(([u, v]) => [u, v] as Vec2),
  }))

  islands.forEach((faceGroup, islandIndex) => {
    let nx = 0, ny = 0, nz = 0
    const vertexSet = new Set<number>()
    let tx = 0, ty = 0, tz = 0, longest = 0
    for (const faceIndex of faceGroup) {
      const face = mesh.faces[faceIndex]
      const points = face.vertices.map(index => mesh.vertices[index])
      for (const index of face.vertices) vertexSet.add(index)
      for (let i = 0; i < points.length; i += 1) {
        const a = points[i], b = points[(i + 1) % points.length]
        nx += (a[1] - b[1]) * (a[2] + b[2])
        ny += (a[2] - b[2]) * (a[0] + b[0])
        nz += (a[0] - b[0]) * (a[1] + b[1])
      }
    }
    const normalLength = Math.hypot(nx, ny, nz)
    if (!Number.isFinite(normalLength) || normalLength < 1e-10) throw new Error(`Seam island ${islandIndex + 1} has no stable projection normal`)
    nx /= normalLength; ny /= normalLength; nz /= normalLength

    for (const faceIndex of faceGroup) {
      const vertices = mesh.faces[faceIndex].vertices
      for (let i = 0; i < vertices.length; i += 1) {
        const a = mesh.vertices[vertices[i]], b = mesh.vertices[vertices[(i + 1) % vertices.length]]
        const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]
        const dot = dx * nx + dy * ny + dz * nz
        const px = dx - nx * dot, py = dy - ny * dot, pz = dz - nz * dot
        const length = px * px + py * py + pz * pz
        if (length > longest) { longest = length; tx = px; ty = py; tz = pz }
      }
    }
    if (longest < 1e-12) throw new Error(`Seam island ${islandIndex + 1} has no stable tangent`)
    const tangentLength = Math.sqrt(longest)
    tx /= tangentLength; ty /= tangentLength; tz /= tangentLength
    const bx = ny * tz - nz * ty
    const by = nz * tx - nx * tz
    const bz = nx * ty - ny * tx
    const projected = new Map<number, Vec2>()
    for (const vertexIndex of vertexSet) {
      const point = mesh.vertices[vertexIndex]
      projected.set(vertexIndex, [point[0] * tx + point[1] * ty + point[2] * tz, point[0] * bx + point[1] * by + point[2] * bz])
    }
    const coordinates = [...projected.values()]
    const minU = Math.min(...coordinates.map(point => point[0]))
    const maxU = Math.max(...coordinates.map(point => point[0]))
    const minV = Math.min(...coordinates.map(point => point[1]))
    const maxV = Math.max(...coordinates.map(point => point[1]))
    const width = maxU - minU, height = maxV - minV
    if (width < 1e-10 || height < 1e-10) throw new Error(`Seam island ${islandIndex + 1} has zero projected area`)
    const availableWidth = tileWidth - margin * 2
    const availableHeight = tileHeight - margin * 2
    const scale = Math.min(availableWidth / width, availableHeight / height)
    const offsetX = (tileWidth - width * scale) / 2
    const offsetY = (tileHeight - height * scale) / 2
    const column = islandIndex % columns
    const row = Math.floor(islandIndex / columns)
    for (const faceIndex of faceGroup) {
      faces[faceIndex].uvs = mesh.faces[faceIndex].vertices.map(vertexIndex => {
        const [u, v] = projected.get(vertexIndex)!
        return [
          column * tileWidth + offsetX + (u - minU) * scale,
          1 - (row * tileHeight + offsetY + (v - minV) * scale),
        ] as Vec2
      })
    }
  })

  const result = { ...mesh, faces }
  const resultValidation = validateMeshData(result)
  if (!resultValidation.valid) throw new Error(`Seam-aware UV unwrap produced invalid mesh data: ${resultValidation.errors.join('; ')}`)
  return result
}


export type UVOverlap = { faceA: number; faceB: number; area: number }

/** Return face groups whose shared edges have matching UV coordinates at both endpoints. */
export function getUvIslandFaceGroups(mesh: MeshData, faceIndices: number[] = mesh.faces.map((_, index) => index), epsilon = 1e-7): number[][] {
  const validation = validateMeshData(mesh)
  if (!validation.valid) throw new Error(`Cannot inspect UV islands on invalid mesh: ${validation.errors.join('; ')}`)
  if (!Array.isArray(faceIndices) || faceIndices.some(index => !Number.isInteger(index) || index < 0 || index >= mesh.faces.length) || new Set(faceIndices).size !== faceIndices.length) throw new Error('UV island selection contains invalid or duplicate faces')
  if (!Number.isFinite(epsilon) || epsilon < 0 || epsilon > 0.01) throw new Error('UV island epsilon must be between 0 and 0.01')
  const selected = new Set(faceIndices)
  const edgeUses = new Map<string, { face: number; a: number; b: number; uvA: Vec2; uvB: Vec2 }[]>()
  for (const faceIndex of faceIndices) {
    const face = mesh.faces[faceIndex]
    for (let corner = 0; corner < face.vertices.length; corner += 1) {
      const next = (corner + 1) % face.vertices.length
      const a = face.vertices[corner], b = face.vertices[next]
      const key = edgeKey(a, b)
      const uses = edgeUses.get(key) ?? []
      uses.push({ face: faceIndex, a, b, uvA: face.uvs[corner], uvB: face.uvs[next] })
      edgeUses.set(key, uses)
    }
  }
  const adjacency = new Map<number, Set<number>>(faceIndices.map(index => [index, new Set<number>()] as const))
  const same = (a: Vec2, b: Vec2) => Math.abs(a[0]-b[0]) <= epsilon && Math.abs(a[1]-b[1]) <= epsilon
  for (const uses of edgeUses.values()) {
    if (uses.length !== 2) continue
    const [a,b] = uses
    if (selected.has(a.face) && selected.has(b.face) &&
      same(a.uvA, b.a === a.a ? b.uvA : b.uvB) &&
      same(a.uvB, b.b === a.b ? b.uvB : b.uvA)) {
      adjacency.get(a.face)?.add(b.face)
      adjacency.get(b.face)?.add(a.face)
    }
  }
  const groups:number[][]=[]
  const visited=new Set<number>()
  for(const start of faceIndices){
    if(visited.has(start))continue
    const group:number[]=[],queue=[start];visited.add(start)
    while(queue.length){const current=queue.shift()!;group.push(current);for(const next of adjacency.get(current)??[]){if(!visited.has(next)){visited.add(next);queue.push(next)}}}
    groups.push(group.sort((a,b)=>a-b))
  }
  return groups
}

/** Detect positive-area overlaps between UV triangles. Shared borders alone are not overlaps. */
export function inspectUvOverlaps(mesh: MeshData, faceIndices: number[] = mesh.faces.map((_, index) => index)): UVOverlap[] {
  const validation=validateMeshData(mesh)
  if(!validation.valid)throw new Error(`Cannot inspect UV overlaps on invalid mesh: ${validation.errors.join('; ')}`)
  if(!Array.isArray(faceIndices)||new Set(faceIndices).size!==faceIndices.length||faceIndices.some(i=>!Number.isInteger(i)||i<0||i>=mesh.faces.length))throw new Error('UV overlap selection contains invalid or duplicate faces')
  const selected=[...faceIndices].sort((a,b)=>a-b)
  const triangles=selected.flatMap(faceIndex=>triangulatePolygonCorners(mesh,mesh.faces[faceIndex]).map(corners=>({face:faceIndex,points:corners.map(corner=>mesh.faces[faceIndex].uvs[corner]) as Vec2[]})))
  if(triangles.length>2000)throw new Error('UV overlap inspection is limited to 2,000 selected triangles for safe performance')
  const signedArea=(poly:Vec2[])=>poly.reduce((sum,p,i)=>{const q=poly[(i+1)%poly.length];return sum+p[0]*q[1]-q[0]*p[1]},0)/2
  const cross=(a:Vec2,b:Vec2,p:Vec2)=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0])
  const clip=(subject:Vec2[],clipper:Vec2[])=>{
    let output=subject
    const orientation=Math.sign(signedArea(clipper))||1
    for(let i=0;i<clipper.length;i++){
      const a=clipper[i],b=clipper[(i+1)%clipper.length],input=output;output=[]
      if(!input.length)break
      for(let j=0;j<input.length;j++){
        const current=input[j],previous=input[(j+input.length-1)%input.length]
        const ci=cross(a,b,current)*orientation>=-1e-10,pi=cross(a,b,previous)*orientation>=-1e-10
        if(ci!==pi){const dx=current[0]-previous[0],dy=current[1]-previous[1],ex=b[0]-a[0],ey=b[1]-a[1];const den=dx*ey-dy*ex;if(Math.abs(den)>1e-14){const t=((a[0]-previous[0])*ey-(a[1]-previous[1])*ex)/den;output.push([previous[0]+t*dx,previous[1]+t*dy])}}
        if(ci)output.push(current)
      }
    }
    return output
  }
  const overlaps=new Map<string,UVOverlap>()
  for(let i=0;i<triangles.length;i++)for(let j=i+1;j<triangles.length;j++){
    const a=triangles[i],b=triangles[j]
    if(a.face===b.face)continue
    const intersection=clip(a.points,b.points)
    if(intersection.length<3)continue
    const area=Math.abs(signedArea(intersection))
    if(area<=1e-9)continue
    const key=`${Math.min(a.face,b.face)}:${Math.max(a.face,b.face)}`
    const previous=overlaps.get(key)
    overlaps.set(key,{faceA:Math.min(a.face,b.face),faceB:Math.max(a.face,b.face),area:(previous?.area??0)+area})
  }
  return [...overlaps.values()].sort((a,b)=>a.faceA-b.faceA||a.faceB-b.faceB)
}

/** Pack existing UV islands into a normalized 0–1 atlas using a deterministic rotated shelf packer. */
export function packUvIslands(mesh: MeshData, faceIndices: number[] = mesh.faces.map((_, index) => index), margin = 0.015): MeshData {
  const validation=validateMeshData(mesh)
  if(!validation.valid)throw new Error(`Cannot pack UVs on invalid mesh: ${validation.errors.join('; ')}`)
  if(!Number.isFinite(margin)||margin<0||margin>=0.25)throw new Error('UV packing margin must be between 0 and 0.25')
  const groups=getUvIslandFaceGroups(mesh,faceIndices)
  if(!groups.length)throw new Error('Select at least one UV island to pack')
  const islands=groups.map((faces,index)=>{
    const points=faces.flatMap(face=>mesh.faces[face].uvs)
    const minU=Math.min(...points.map(p=>p[0])),maxU=Math.max(...points.map(p=>p[0]))
    const minV=Math.min(...points.map(p=>p[1])),maxV=Math.max(...points.map(p=>p[1]))
    if(maxU-minU<1e-10||maxV-minV<1e-10)throw new Error(`UV island ${index+1} has zero area`)
    return {faces,minU,maxU,minV,maxV,width:maxU-minU,height:maxV-minV,index}
  })
  const ordered=[...islands].sort((a,b)=>Math.max(b.width,b.height)-Math.max(a.width,a.height)||b.width*b.height-a.width*a.height||a.index-b.index)
  type Place={x:number;y:number;rotated:boolean}
  const pack=(scale:number):Map<number,Place>|null=>{
    let x=0,y=0,shelf=0;const result=new Map<number,Place>()
    for(const island of ordered){
      const options=[{w:island.width*scale+2*margin,h:island.height*scale+2*margin,rotated:false},{w:island.height*scale+2*margin,h:island.width*scale+2*margin,rotated:true}].filter(o=>o.w<=1+1e-10&&o.h<=1+1e-10)
      if(!options.length)return null
      let chosen=options.filter(o=>x+o.w<=1+1e-10).sort((a,b)=>Math.max(shelf,a.h)-Math.max(shelf,b.h)||a.w-b.w)[0]
      if(!chosen){y+=shelf;x=0;shelf=0;chosen=[...options].sort((a,b)=>a.h-b.h||a.w-b.w)[0]}
      if(y+chosen.h>1+1e-10)return null
      result.set(island.index,{x:x+margin,y:y+margin,rotated:chosen.rotated});x+=chosen.w;shelf=Math.max(shelf,chosen.h)
    }
    return result
  }
  if(!pack(0))throw new Error('UV margins are too large to fit all selected islands')
  let low=0,high=1
  for(let i=0;i<48;i++){const mid=(low+high)/2;if(pack(mid))low=mid;else high=mid}
  const placements=pack(low);if(!placements)throw new Error('UV packing failed')
  const faces=mesh.faces.map(face=>({...face,vertices:[...face.vertices],uvs:face.uvs.map(([u,v])=>[u,v] as Vec2)}))
  islands.forEach(island=>{
    const place=placements.get(island.index)!
    for(const faceIndex of island.faces)faces[faceIndex].uvs=mesh.faces[faceIndex].uvs.map(([u,v])=>{
      const x=u-island.minU,y=v-island.minV
      return (place.rotated?[place.x+y*low,1-(place.y+(island.maxU-u)*low)]:[place.x+x*low,1-(place.y+y*low)]) as Vec2
    })
  })
  const result={...mesh,faces}
  const resultValidation=validateMeshData(result)
  if(!resultValidation.valid)throw new Error(`UV packing produced invalid mesh: ${resultValidation.errors.join('; ')}`)
  return result
}

/** Project selected faces with a spherical longitude/latitude map, then pack the resulting charts. */
export function projectCurvedUVs(mesh: MeshData, faceIndices: number[], margin=0.015): MeshData {
  const validation=validateMeshData(mesh)
  if(!validation.valid)throw new Error(`Cannot project UVs on invalid mesh: ${validation.errors.join('; ')}`)
  if(!Array.isArray(faceIndices)||!faceIndices.length||new Set(faceIndices).size!==faceIndices.length||faceIndices.some(i=>!Number.isInteger(i)||i<0||i>=mesh.faces.length))throw new Error('Select valid faces for curved UV projection')
  const used=[...new Set(faceIndices.flatMap(i=>mesh.faces[i].vertices))]
  const center:Vec3=[0,0,0]
  for(const i of used){center[0]+=mesh.vertices[i][0]/used.length;center[1]+=mesh.vertices[i][1]/used.length;center[2]+=mesh.vertices[i][2]/used.length}
  const faces=mesh.faces.map((face,index)=>({...face,vertices:[...face.vertices],uvs:face.uvs.map(([u,v])=>[u,v] as Vec2)}))
  for(const faceIndex of faceIndices){
    const face=mesh.faces[faceIndex]
    const raw=face.vertices.map(index=>{const p=mesh.vertices[index],dx=p[0]-center[0],dy=p[1]-center[1],dz=p[2]-center[2],r=Math.hypot(dx,dy,dz);if(r<1e-10)throw new Error('Curved projection cannot map a vertex at the projection center');return [Math.atan2(dz,dx)/(2*Math.PI)+0.5,Math.asin(Math.max(-1,Math.min(1,dy/r)))/Math.PI+0.5] as Vec2})
    const values=raw.map(p=>[...p] as Vec2)
    if(Math.max(...values.map(p=>p[0]))-Math.min(...values.map(p=>p[0]))>0.5)for(const p of values)if(p[0]<0.5)p[0]+=1
    const width=Math.max(...values.map(p=>p[0]))-Math.min(...values.map(p=>p[0]))
    const height=Math.max(...values.map(p=>p[1]))-Math.min(...values.map(p=>p[1]))
    if(width<1e-8||height<1e-8)return planarUnwrapFaces(mesh,faceIndices,margin)
    faces[faceIndex].uvs=values
  }
  return packUvIslands({...mesh,faces},faceIndices,margin)
}

export type SculptBrush = 'draw'|'inflate'|'smooth'

/** Apply a bounded, smooth-falloff sculpt brush around a local-space point. */
export function sculptMesh(mesh: MeshData, center: Vec3, radius: number, strength: number, brush: SculptBrush='draw'): MeshData {
  const validation=validateMeshData(mesh)
  if(!validation.valid)throw new Error(`Cannot sculpt invalid mesh: ${validation.errors.join('; ')}`)
  if(!Array.isArray(center)||center.length!==3||!center.every(Number.isFinite)||!Number.isFinite(radius)||radius<=0||!Number.isFinite(strength)||strength<0||strength>1)throw new Error('Sculpt center, radius and strength are outside safe limits')
  if(!['draw','inflate','smooth'].includes(brush))throw new Error('Unknown sculpt brush')
  const normals=mesh.vertices.map(()=>[0,0,0] as Vec3),neighbors=mesh.vertices.map(()=>new Set<number>())
  for(const face of mesh.faces){const ids=face.vertices,origin=mesh.vertices[ids[0]];for(let i=1;i<ids.length-1;i++){const a=mesh.vertices[ids[i]],b=mesh.vertices[ids[i+1]],u:[number,number,number]=[a[0]-origin[0],a[1]-origin[1],a[2]-origin[2]],v:[number,number,number]=[b[0]-origin[0],b[1]-origin[1],b[2]-origin[2]],n:[number,number,number]=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];for(const id of ids){normals[id][0]+=n[0];normals[id][1]+=n[1];normals[id][2]+=n[2]}}for(let i=0;i<ids.length;i++){neighbors[ids[i]].add(ids[(i+1)%ids.length]);neighbors[ids[(i+1)%ids.length]].add(ids[i])}}
  const vertices=mesh.vertices.map(([x,y,z],index)=>{
    const dx=x-center[0],dy=y-center[1],dz=z-center[2],distance=Math.hypot(dx,dy,dz)
    if(distance>=radius)return [x,y,z] as Vec3
    const t=1-distance/radius,falloff=t*t*(3-2*t)
    if(brush==='smooth'){
      const adjacent=[...neighbors[index]]
      if(!adjacent.length)return [x,y,z] as Vec3
      const average:Vec3=[0,0,0];for(const id of adjacent){average[0]+=mesh.vertices[id][0]/adjacent.length;average[1]+=mesh.vertices[id][1]/adjacent.length;average[2]+=mesh.vertices[id][2]/adjacent.length}
      return [x+(average[0]-x)*strength*falloff,y+(average[1]-y)*strength*falloff,z+(average[2]-z)*strength*falloff] as Vec3
    }
    const normal=normals[index],length=Math.hypot(...normal)
    const direction=brush==='inflate'&&distance>1e-10?[dx/distance,dy/distance,dz/distance] as Vec3:length>1e-10?[normal[0]/length,normal[1]/length,normal[2]/length] as Vec3:[0,1,0] as Vec3
    const amount=strength*radius*0.2*falloff
    return [x+direction[0]*amount,y+direction[1]*amount,z+direction[2]*amount] as Vec3
  })
  const result:MeshData={...mesh,vertices,edges:mesh.edges.map(edge=>[...edge] as Edge),faces:mesh.faces.map(face=>({...face,vertices:[...face.vertices],uvs:face.uvs.map(([u,v])=>[u,v] as Vec2)}))}
  const resultValidation=validateMeshData(result)
  if(!resultValidation.valid)throw new Error(`Sculpt operation produced invalid mesh: ${resultValidation.errors.join('; ')}`)
  return result
}


/** Apply one continuous sculpt stroke, interpolating samples to avoid gaps. */
export function sculptMeshStroke(mesh: MeshData, centers: Vec3[], radius: number, strength: number, brush: SculptBrush='draw'): MeshData {
  if(!Array.isArray(centers)||centers.length===0||centers.length>128||centers.some(point=>!Array.isArray(point)||point.length!==3||!point.every(Number.isFinite)))throw new Error('Sculpt stroke must contain 1–128 finite local-space points')
  if(!Number.isFinite(radius)||radius<=0||!Number.isFinite(strength)||strength<0||strength>1)throw new Error('Sculpt stroke radius and strength are outside safe limits')
  const spacing=Math.max(radius*0.35,1e-4)
  const samples:Vec3[]=[centers[0]]
  for(let index=1;index<centers.length;index++){
    const from=centers[index-1],to=centers[index]
    const distance=Math.hypot(to[0]-from[0],to[1]-from[1],to[2]-from[2])
    const steps=Math.max(1,Math.ceil(distance/spacing))
    if(samples.length+steps>512)throw new Error('Sculpt stroke exceeds the 512-sample safety limit')
    for(let step=1;step<=steps;step++){
      const t=step/steps
      samples.push([from[0]+(to[0]-from[0])*t,from[1]+(to[1]-from[1])*t,from[2]+(to[2]-from[2])*t])
    }
  }
  return samples.reduce((current,point)=>sculptMesh(current,point,radius,strength,brush),mesh)
}

export function transformFaceUVs(mesh: MeshData, faceIndices: number[], transform: UVTransform): MeshData {
  const validation = validateMeshData(mesh)
  if (!validation.valid) throw new Error(`Cannot transform UVs on invalid mesh: ${validation.errors.join('; ')}`)
  if (!Array.isArray(faceIndices) || faceIndices.length === 0) throw new Error('Select at least one face for UV editing')
  if (new Set(faceIndices).size !== faceIndices.length || faceIndices.some(index => !Number.isInteger(index) || index < 0 || index >= mesh.faces.length)) {
    throw new Error('UV face selection contains duplicate or out-of-range indices')
  }
  const offset = transform.offset ?? [0, 0]
  const rotation = transform.rotation ?? 0
  const scale = transform.scale ?? 1
  if (!Array.isArray(offset) || offset.length !== 2 || !offset.every(Number.isFinite) ||
      !Number.isFinite(rotation) || !Number.isFinite(scale) || scale <= 0) {
    throw new Error('UV transform values must be finite and scale must be positive')
  }

  const selected = new Set(faceIndices)
  const points = faceIndices.flatMap(index => mesh.faces[index].uvs)
  const minU = Math.min(...points.map(point => point[0]))
  const maxU = Math.max(...points.map(point => point[0]))
  const minV = Math.min(...points.map(point => point[1]))
  const maxV = Math.max(...points.map(point => point[1]))
  const centerU = (minU + maxU) / 2
  const centerV = (minV + maxV) / 2
  const cosine = Math.cos(rotation)
  const sine = Math.sin(rotation)
  const faces = mesh.faces.map((face, index) => selected.has(index) ? {
    ...face,
    vertices: [...face.vertices],
    uvs: face.uvs.map(([u, v]) => {
      const x = (u - centerU) * scale
      const y = (v - centerV) * scale
      return [
        centerU + x * cosine - y * sine + offset[0],
        centerV + x * sine + y * cosine + offset[1],
      ] as Vec2
    }),
  } : {
    ...face,
    vertices: [...face.vertices],
    uvs: face.uvs.map(([u, v]) => [u, v] as Vec2),
  })
  const result: MeshData = { ...mesh, vertices: mesh.vertices.map(point => [...point] as Vec3), edges: mesh.edges.map(edge => [...edge] as Edge), faces }
  const resultValidation = validateMeshData(result)
  if (!resultValidation.valid) throw new Error(`UV transform produced invalid mesh data: ${resultValidation.errors.join('; ')}`)
  return result
}



/** Compact a mesh after removing faces, preserving surviving corner UVs, materials and seams. */
function compactMeshAfterFaceRemoval(mesh: MeshData, removedFaceIndices: number[], operation: string): MeshData {
  const removed = new Set(removedFaceIndices)
  const faces = mesh.faces.filter((_, index) => !removed.has(index)).map(face => ({
    ...face, vertices: [...face.vertices], uvs: face.uvs.map(([u, v]) => [u, v] as Vec2),
  }))
  if (faces.length === 0) throw new Error(`Cannot ${operation} every face from the mesh`)
  const used = [...new Set(faces.flatMap(face => face.vertices))].sort((a, b) => a - b)
  const remap = new Map(used.map((oldIndex, newIndex) => [oldIndex, newIndex]))
  const mappedFaces = faces.map(face => ({
    ...face,
    vertices: face.vertices.map(index => {
      const mapped = remap.get(index)
      if (mapped === undefined) throw new Error(`${operation} encountered an unmapped vertex`)
      return mapped
    }),
  }))
  const edges = rebuildEdges(mappedFaces)
  const edgeSet = new Set(edges.map(([a, b]) => edgeKey(a, b)))
  const seams = (mesh.seams ?? []).flatMap(([a, b]) => {
    const mappedA = remap.get(a), mappedB = remap.get(b)
    if (mappedA === undefined || mappedB === undefined) return []
    const key = edgeKey(mappedA, mappedB)
    return edgeSet.has(key) ? [[Math.min(mappedA, mappedB), Math.max(mappedA, mappedB)] as Edge] : []
  })
  const result: MeshData = {
    name: mesh.name, vertices: used.map(index => [...mesh.vertices[index]] as Vec3),
    edges, faces: mappedFaces, seams,
  }
  const resultValidation = validateMeshData(result)
  if (!resultValidation.valid) throw new Error(`${operation} produced invalid mesh data: ${resultValidation.errors.join('; ')}`)
  return result
}

/** Delete selected polygon faces, compact unused vertices and retain surviving UV/material/seam data. */
export function deleteSelectedFaces(mesh: MeshData, faceIndices: number[]): MeshData {
  const validation = validateMeshData(mesh)
  if (!validation.valid) throw new Error(`Cannot delete faces from invalid mesh: ${validation.errors.join('; ')}`)
  if (!Array.isArray(faceIndices) || faceIndices.length === 0) throw new Error('Select at least one face to delete')
  if (new Set(faceIndices).size !== faceIndices.length || faceIndices.some(index => !Number.isInteger(index) || index < 0 || index >= mesh.faces.length)) {
    throw new Error('Face selection contains duplicate or out-of-range indices')
  }
  if (faceIndices.length >= mesh.faces.length) throw new Error('Cannot delete every face from the mesh')
  return compactMeshAfterFaceRemoval(mesh, faceIndices, 'delete')
}

/** Delete selected vertices and every polygon incident to at least one of them. */
export function deleteSelectedVertices(mesh: MeshData, vertexIndices: number[]): MeshData {
  const validation = validateMeshData(mesh)
  if (!validation.valid) throw new Error(`Cannot delete vertices from invalid mesh: ${validation.errors.join('; ')}`)
  if (!Array.isArray(vertexIndices) || vertexIndices.length === 0) throw new Error('Select at least one vertex to delete')
  if (new Set(vertexIndices).size !== vertexIndices.length || vertexIndices.some(index => !Number.isInteger(index) || index < 0 || index >= mesh.vertices.length)) {
    throw new Error('Vertex selection contains duplicate or out-of-range indices')
  }
  const selected = new Set(vertexIndices)
  const affectedFaces = mesh.faces.flatMap((face, index) => face.vertices.some(vertex => selected.has(vertex)) ? [index] : [])
  if (affectedFaces.length === 0) throw new Error('Selected vertices do not belong to any face')
  return compactMeshAfterFaceRemoval(mesh, affectedFaces, 'delete selected vertices and their faces')
}

/** Delete selected edges and every polygon incident to at least one selected edge. */
export function deleteSelectedEdges(mesh: MeshData, edgeIndices: number[]): MeshData {
  const validation = validateMeshData(mesh)
  if (!validation.valid) throw new Error(`Cannot delete edges from invalid mesh: ${validation.errors.join('; ')}`)
  if (!Array.isArray(edgeIndices) || edgeIndices.length === 0) throw new Error('Select at least one edge to delete')
  if (new Set(edgeIndices).size !== edgeIndices.length || edgeIndices.some(index => !Number.isInteger(index) || index < 0 || index >= mesh.edges.length)) {
    throw new Error('Edge selection contains duplicate or out-of-range indices')
  }
  const selected = new Set(edgeIndices.map(index => edgeKey(...mesh.edges[index])))
  const affectedFaces = mesh.faces.flatMap((face, index) => {
    const touchesSelectedEdge = face.vertices.some((vertex, corner) => selected.has(edgeKey(vertex, face.vertices[(corner + 1) % face.vertices.length])))
    return touchesSelectedEdge ? [index] : []
  })
  if (affectedFaces.length === 0) throw new Error('Selected edges do not belong to any face')
  return compactMeshAfterFaceRemoval(mesh, affectedFaces, 'delete selected edges and their faces')
}

/** Split selected polygon faces into a second compact mesh while preserving face-corner data. */
export function separateSelectedFaces(mesh: MeshData, faceIndices: number[]): { remaining: MeshData; separated: MeshData } {
  const validation = validateMeshData(mesh)
  if (!validation.valid) throw new Error(`Cannot separate faces from invalid mesh: ${validation.errors.join('; ')}`)
  if (!Array.isArray(faceIndices) || faceIndices.length === 0) throw new Error('Select at least one face to separate')
  if (new Set(faceIndices).size !== faceIndices.length || faceIndices.some(index => !Number.isInteger(index) || index < 0 || index >= mesh.faces.length)) {
    throw new Error('Face selection contains duplicate or out-of-range indices')
  }
  if (faceIndices.length >= mesh.faces.length) throw new Error('Keep at least one face in the original object')

  const selected = new Set(faceIndices)
  const compact = (faces: MeshFace[], name: string): MeshData => {
    const used = [...new Set(faces.flatMap(face => face.vertices))].sort((a, b) => a - b)
    const remap = new Map(used.map((oldIndex, newIndex) => [oldIndex, newIndex]))
    const mappedFaces = faces.map(face => ({
      ...face,
      vertices: face.vertices.map(index => {
        const mapped = remap.get(index)
        if (mapped === undefined) throw new Error('Face separation encountered an unmapped vertex')
        return mapped
      }),
      uvs: face.uvs.map(([u, v]) => [u, v] as Vec2),
    }))
    const edges = rebuildEdges(mappedFaces)
    const edgeSet = new Set(edges.map(([a, b]) => edgeKey(a, b)))
    const seams = (mesh.seams ?? []).flatMap(([a, b]) => {
      const mappedA = remap.get(a)
      const mappedB = remap.get(b)
      if (mappedA === undefined || mappedB === undefined) return []
      const key = edgeKey(mappedA, mappedB)
      return edgeSet.has(key) ? [[Math.min(mappedA, mappedB), Math.max(mappedA, mappedB)] as Edge] : []
    })
    const result: MeshData = {
      name,
      vertices: used.map(index => [...mesh.vertices[index]] as Vec3),
      edges,
      faces: mappedFaces,
      seams,
    }
    const resultValidation = validateMeshData(result)
    if (!resultValidation.valid) throw new Error(`Face separation produced invalid mesh data: ${resultValidation.errors.join('; ')}`)
    return result
  }

  const remainingFaces = mesh.faces.filter((_, index) => !selected.has(index))
  const separatedFaces = mesh.faces.filter((_, index) => selected.has(index))
  return {
    remaining: compact(remainingFaces, mesh.name),
    separated: compact(separatedFaces, mesh.name + ' Part'),
  }
}


/**
 * Weld every vertex pair within a local-space distance threshold.
 * Spatial hashing keeps neighbor discovery near-linear for evenly distributed
 * meshes. Clusters are transitive; each cluster is replaced by its centroid.
 * Face-corner UVs/materials survive where faces remain valid, and seam edges
 * are remapped only when their endpoints remain distinct.
 */
export function mergeVerticesByDistance(mesh: MeshData, distance = 1e-4): { mesh: MeshData; mergedVertices: number } {
  const sourceValidation = validateMeshData(mesh)
  if (!sourceValidation.valid) throw new Error(`Cannot weld invalid mesh: ${sourceValidation.errors.join('; ')}`)
  if (!Number.isFinite(distance) || distance <= 0 || distance > 1) {
    throw new Error('Merge distance must be greater than zero and no more than 1 mesh unit')
  }

  const parent = mesh.vertices.map((_, index) => index)
  const find = (value: number): number => {
    let root = value
    while (parent[root] !== root) root = parent[root]
    while (parent[value] !== value) {
      const next = parent[value]
      parent[value] = root
      value = next
    }
    return root
  }
  const unite = (a: number, b: number) => {
    const rootA = find(a), rootB = find(b)
    if (rootA !== rootB) parent[Math.max(rootA, rootB)] = Math.min(rootA, rootB)
  }
  const cell = (value: number) => Math.floor(value / distance)
  const buckets = new Map<string, number[]>()
  const bucketKey = (x: number, y: number, z: number) => `${x},${y},${z}`
  for (let index = 0; index < mesh.vertices.length; index += 1) {
    const point = mesh.vertices[index]
    const cx = cell(point[0]), cy = cell(point[1]), cz = cell(point[2])
    for (let dx = -1; dx <= 1; dx += 1) for (let dy = -1; dy <= 1; dy += 1) for (let dz = -1; dz <= 1; dz += 1) {
      for (const candidate of buckets.get(bucketKey(cx + dx, cy + dy, cz + dz)) ?? []) {
        const other = mesh.vertices[candidate]
        if (Math.hypot(point[0] - other[0], point[1] - other[1], point[2] - other[2]) <= distance) unite(index, candidate)
      }
    }
    const key = bucketKey(cx, cy, cz)
    const bucket = buckets.get(key) ?? []
    bucket.push(index)
    buckets.set(key, bucket)
  }

  const clusters = new Map<number, number[]>()
  parent.forEach((_, index) => {
    const root = find(index)
    const members = clusters.get(root) ?? []
    members.push(index)
    clusters.set(root, members)
  })
  const mergedVertices = [...clusters.values()].reduce((sum, members) => sum + members.length - 1, 0)
  if (!mergedVertices) return { mesh, mergedVertices: 0 }

  const remap = new Map<number, number>()
  const vertices: Vec3[] = []
  for (const [root, members] of [...clusters.entries()].sort((a, b) => a[0] - b[0])) {
    const center: Vec3 = [0, 0, 0]
    for (const index of members) {
      const point = mesh.vertices[index]
      center[0] += point[0] / members.length
      center[1] += point[1] / members.length
      center[2] += point[2] / members.length
      remap.set(index, vertices.length)
    }
    vertices.push(center)
  }

  const faces: MeshFace[] = []
  const seenFaces = new Set<string>()
  for (const face of mesh.faces) {
    const corners: Array<{ vertex: number; uv: Vec2 }> = []
    face.vertices.forEach((oldIndex, cornerIndex) => {
      const vertex = remap.get(oldIndex)!
      if (corners[corners.length - 1]?.vertex !== vertex) corners.push({ vertex, uv: [...face.uvs[cornerIndex]] as Vec2 })
    })
    if (corners.length > 1 && corners[0].vertex === corners[corners.length - 1].vertex) corners.pop()
    const unique = corners.filter((corner, index) => corners.findIndex(candidate => candidate.vertex === corner.vertex) === index)
    if (unique.length < 3) continue
    const indices = unique.map(corner => corner.vertex)
    let nx = 0, ny = 0, nz = 0
    for (let i = 0; i < indices.length; i += 1) {
      const a = vertices[indices[i]], b = vertices[indices[(i + 1) % indices.length]]
      nx += (a[1] - b[1]) * (a[2] + b[2])
      ny += (a[2] - b[2]) * (a[0] + b[0])
      nz += (a[0] - b[0]) * (a[1] + b[1])
    }
    if (Math.hypot(nx, ny, nz) <= 1e-10) continue
    const key = [...indices].sort((a, b) => a - b).join(':')
    if (seenFaces.has(key)) continue
    seenFaces.add(key)
    faces.push({ vertices: indices, uvs: unique.map(corner => corner.uv), materialIndex: face.materialIndex })
  }
  if (!faces.length) throw new Error('Merge by distance would remove every face')

  const used = [...new Set(faces.flatMap(face => face.vertices))].sort((a, b) => a - b)
  const compact = new Map(used.map((index, compactIndex) => [index, compactIndex]))
  const compactFaces = faces.map(face => ({ ...face, vertices: face.vertices.map(index => compact.get(index)!) }))
  const compactVertices = used.map(index => [...vertices[index]] as Vec3)
  const edgeSet = new Set(rebuildEdges(compactFaces).map(([a, b]) => edgeKey(a, b)))
  const seams = new Map<string, Edge>()
  for (const [a, b] of mesh.seams ?? []) {
    const nextA = compact.get(remap.get(a)!), nextB = compact.get(remap.get(b)!)
    if (nextA === undefined || nextB === undefined || nextA === nextB) continue
    const key = edgeKey(nextA, nextB)
    if (edgeSet.has(key)) seams.set(key, nextA < nextB ? [nextA, nextB] : [nextB, nextA])
  }
  const result: MeshData = { name: mesh.name, vertices: compactVertices, edges: rebuildEdges(compactFaces), faces: compactFaces, seams: [...seams.values()] }
  const resultValidation = validateMeshData(result)
  if (!resultValidation.valid) throw new Error(`Merge by distance produced invalid topology: ${resultValidation.errors.join('; ')}`)
  return { mesh: result, mergedVertices }
}

export type KnifeSurfaceSample = { point: Vec3; faceIndex: number }
export type KnifeSurfaceTrace = {
  facePaths: Array<{ faceIndex: number; points: Vec3[] }>
  transitions: Array<{ fromFace: number; toFace: number; edge: Edge; point: Vec3 }>
}

/**
 * Resolve a sampled Knife stroke onto a sequence of adjacent mesh faces.
 * This is the validated surface-tracing stage; it deliberately does not
 * mutate or split topology. Every face transition must cross one shared edge
 * unambiguously, and every sample must lie on its declared face.
 */
export function traceKnifeSurfacePath(mesh: MeshData, samples: KnifeSurfaceSample[]): KnifeSurfaceTrace {
  const validation = validateMeshData(mesh)
  if (!validation.valid) throw new Error(`Cannot trace Knife on invalid mesh: ${validation.errors.join('; ')}`)
  if (!Array.isArray(samples) || samples.length < 2 || samples.length > 128) throw new Error('Surface Knife requires 2 to 128 samples')
  if (samples.some(sample => !sample || !Number.isInteger(sample.faceIndex) || sample.faceIndex < 0 || sample.faceIndex >= mesh.faces.length || !Array.isArray(sample.point) || sample.point.length !== 3 || !sample.point.every(Number.isFinite))) throw new Error('Surface Knife contains an invalid face index or point')
  const scale = Math.max(1, ...mesh.vertices.map(point => Math.hypot(...point)))
  const eps = scale * 1e-6
  const isPlanarFace = (faceIndex: number) => {
    const face = mesh.faces[faceIndex]
    const normal = faceNormal(mesh, face)
    const origin = mesh.vertices[face.vertices[0]]
    return face.vertices.every(vertexIndex => {
      const point = mesh.vertices[vertexIndex]
      const distance = Math.abs((point[0]-origin[0])*normal[0] + (point[1]-origin[1])*normal[1] + (point[2]-origin[2])*normal[2])
      return distance <= eps
    })
  }
  for (const faceIndex of new Set(samples.map(sample => sample.faceIndex))) {
    if (!isPlanarFace(faceIndex)) throw new Error('Surface Knife requires planar faces')
  }
  const edgeFaces = new Map<string, number[]>()
  mesh.faces.forEach((face, faceIndex) => face.vertices.forEach((a, corner) => {
    const key = edgeKey(a, face.vertices[(corner + 1) % face.vertices.length])
    edgeFaces.set(key, [...(edgeFaces.get(key) ?? []), faceIndex])
  }))
  if ([...edgeFaces.values()].some(owners => owners.length > 2)) throw new Error('Surface Knife cannot traverse non-manifold edges')
  const pointOnFace = (point: Vec3, faceIndex: number) => {
    const face = mesh.faces[faceIndex], normal = faceNormal(mesh, face), origin = mesh.vertices[face.vertices[0]]
    const distance = Math.abs((point[0]-origin[0])*normal[0] + (point[1]-origin[1])*normal[1] + (point[2]-origin[2])*normal[2])
    if (distance > eps) return false
    const drop = Math.abs(normal[0]) > Math.abs(normal[1]) && Math.abs(normal[0]) > Math.abs(normal[2]) ? 0 : Math.abs(normal[1]) > Math.abs(normal[2]) ? 1 : 2
    const project = (p: Vec3): [number, number] => drop === 0 ? [p[1],p[2]] : drop === 1 ? [p[0],p[2]] : [p[0],p[1]]
    const p = project(point), polygon = face.vertices.map(index => project(mesh.vertices[index]))
    let inside = false
    for (let i=0,j=polygon.length-1;i<polygon.length;j=i++) {
      const a=polygon[i],b=polygon[j],dx=b[0]-a[0],dy=b[1]-a[1]
      const cross=(p[0]-a[0])*dy-(p[1]-a[1])*dx
      const dot=(p[0]-a[0])*dx+(p[1]-a[1])*dy
      if (Math.abs(cross)<=eps*Math.hypot(dx,dy) && dot>=-eps && dot<=dx*dx+dy*dy+eps) return true
      if ((a[1]>p[1]) !== (b[1]>p[1]) && p[0] < (b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0]) inside=!inside
    }
    return inside
  }
  for (let i=0;i<samples.length;i++) {
    if (!pointOnFace(samples[i].point,samples[i].faceIndex)) throw new Error('Surface Knife sample does not lie on its declared face')
    if (i && Math.hypot(samples[i].point[0]-samples[i-1].point[0],samples[i].point[1]-samples[i-1].point[1],samples[i].point[2]-samples[i-1].point[2])<=eps) throw new Error('Surface Knife contains duplicate consecutive samples')
  }
  const facePaths = new Map<number, Vec3[]>()
  const transitions: KnifeSurfaceTrace['transitions'] = []
  const firstFace = samples[0].faceIndex
  facePaths.set(firstFace, [[...samples[0].point]])
  const closestSegmentIntersection = (p0:Vec3,p1:Vec3,q0:Vec3,q1:Vec3) => {
    const u:Vec3=[p1[0]-p0[0],p1[1]-p0[1],p1[2]-p0[2]],v:Vec3=[q1[0]-q0[0],q1[1]-q0[1],q1[2]-q0[2]],w:Vec3=[p0[0]-q0[0],p0[1]-q0[1],p0[2]-q0[2]]
    const dot=(a:Vec3,b:Vec3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
    const a=dot(u,u),b=dot(u,v),c=dot(v,v),d=dot(u,w),e=dot(v,w),den=a*c-b*b
    if (a<=eps*eps||c<=eps*eps||Math.abs(den)<=eps*eps) return null
    const t=(b*e-c*d)/den,s=(a*e-b*d)/den
    if (t<=1e-5||t>=1-1e-5||s<=1e-5||s>=1-1e-5) return null
    const onStroke:Vec3=[p0[0]+u[0]*t,p0[1]+u[1]*t,p0[2]+u[2]*t]
    const onEdge:Vec3=[q0[0]+v[0]*s,q0[1]+v[1]*s,q0[2]+v[2]*s]
    if (Math.hypot(onStroke[0]-onEdge[0],onStroke[1]-onEdge[1],onStroke[2]-onEdge[2])>eps*4) return null
    return {point:onStroke,t,s}
  }
  for (let i=1;i<samples.length;i++) {
    const previous=samples[i-1],current=samples[i],from=previous.faceIndex,to=current.faceIndex
    if (from===to) { facePaths.get(from)!.push([...current.point]); continue }
    const shared=mesh.faces[from].vertices.flatMap((a,corner) => {
      const b=mesh.faces[from].vertices[(corner+1)%mesh.faces[from].vertices.length]
      return mesh.faces[to].vertices.some((v,j)=>edgeKey(v,mesh.faces[to].vertices[(j+1)%mesh.faces[to].vertices.length])===edgeKey(a,b)) ? [{a,b,key:edgeKey(a,b)}] : []
    })
    if (shared.length!==1) throw new Error('Surface Knife transition must cross exactly one shared edge between adjacent faces')
    const edge=shared[0],edgeStart=mesh.vertices[edge.a],edgeEnd=mesh.vertices[edge.b]
    const fromNormal=faceNormal(mesh,mesh.faces[from]),toNormal=faceNormal(mesh,mesh.faces[to])
    const axisVector:Vec3=[edgeEnd[0]-edgeStart[0],edgeEnd[1]-edgeStart[1],edgeEnd[2]-edgeStart[2]]
    const axisLength=Math.hypot(...axisVector)
    const axis:Vec3=[axisVector[0]/axisLength,axisVector[1]/axisLength,axisVector[2]/axisLength]
    const cross3=(a:Vec3,b:Vec3):Vec3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
    const dot3=(a:Vec3,b:Vec3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
    const angle=Math.atan2(dot3(axis,cross3(toNormal,fromNormal)),dot3(toNormal,fromNormal))
    const unfoldedCurrent:Vec3=(()=>{const p:Vec3=[current.point[0]-edgeStart[0],current.point[1]-edgeStart[1],current.point[2]-edgeStart[2]],c=cross3(axis,p),d=dot3(axis,p),cos=Math.cos(angle),sin=Math.sin(angle);return [edgeStart[0]+p[0]*cos+c[0]*sin+axis[0]*d*(1-cos),edgeStart[1]+p[1]*cos+c[1]*sin+axis[1]*d*(1-cos),edgeStart[2]+p[2]*cos+c[2]*sin+axis[2]*d*(1-cos)]})()
    const hit=closestSegmentIntersection(previous.point,unfoldedCurrent,edgeStart,edgeEnd)
    if (!hit) throw new Error('Surface Knife stroke misses the shared edge after unfolding; add samples near the face transition')
    const fromPath=facePaths.get(from)
    if (!fromPath || fromPath.length<1) throw new Error('Surface Knife face traversal is discontinuous')
    fromPath.push([...hit.point])
    if (facePaths.has(to)) throw new Error('Surface Knife cannot revisit a face in one stroke yet')
    facePaths.set(to,[[...hit.point],[...current.point]])
    transitions.push({fromFace:from,toFace:to,edge:[Math.min(edge.a,edge.b),Math.max(edge.a,edge.b)],point:[...hit.point]})
  }
  if (transitions.length===0) throw new Error('Surface Knife trace must cross at least one non-coplanar or adjacent face boundary')
  return { facePaths:[...facePaths.entries()].map(([faceIndex,points])=>({faceIndex,points})), transitions }
}

/**
 * Split a sampled Knife path across a simple sequence of adjacent mesh faces.
 * Adjacent faces are unfolded only to resolve their shared-edge crossing; the
 * resulting cut remains on the original 3D surface. Concave faces, revisited
 * faces, corner hits, repeated edge hits and ambiguous paths are rejected.
 */
export function knifeCutSurfacePolyline(mesh: MeshData, samples: KnifeSurfaceSample[]): MeshData {
  const trace = traceKnifeSurfacePath(mesh, samples)
  const scale = Math.max(1, ...mesh.vertices.map(point => Math.hypot(...point)))
  const eps = scale * 1e-6
  type Hit = { index: number; t: number; point: Vec3 }
  const hits = new Map<string, Hit>()
  const faceEnds = new Map<number, [string, string]>()
  const vertices = mesh.vertices.map(point => [...point] as Vec3)
  const addHit = (faceIndex: number, point: Vec3): string => {
    const face = mesh.faces[faceIndex], matches: Array<{ key: string; t: number }> = []
    for (let i=0;i<face.vertices.length;i++) {
      const a=face.vertices[i],b=face.vertices[(i+1)%face.vertices.length],p=mesh.vertices[a],q=mesh.vertices[b]
      const d:Vec3=[q[0]-p[0],q[1]-p[1],q[2]-p[2]],length2=d[0]*d[0]+d[1]*d[1]+d[2]*d[2]
      const t=((point[0]-p[0])*d[0]+(point[1]-p[1])*d[1]+(point[2]-p[2])*d[2])/length2
      if(t<=1e-5||t>=1-1e-5) continue
      const projected:Vec3=[p[0]+d[0]*t,p[1]+d[1]*t,p[2]+d[2]*t]
      if(Math.hypot(point[0]-projected[0],point[1]-projected[1],point[2]-projected[2])<=eps*4) matches.push({key:edgeKey(a,b),t:a<b?t:1-t})
    }
    if(matches.length!==1) throw new Error('Surface Knife endpoints must land unambiguously inside face boundary edges, not at corners')
    const {key,t}=matches[0],existing=hits.get(key)
    if(existing) {
      if(Math.abs(existing.t-t)>1e-5) throw new Error('Surface Knife crosses one mesh edge more than once')
      return key
    }
    const index=vertices.length
    vertices.push([...point])
    hits.set(key,{index,t,point:[...point]})
    return key
  }
  for(const transition of trace.transitions) {
    const key=edgeKey(transition.edge[0],transition.edge[1])
    const fromKey=addHit(transition.fromFace,transition.point)
    const toKey=addHit(transition.toFace,transition.point)
    if(fromKey!==key||toKey!==key) throw new Error('Surface Knife transition does not resolve to its shared edge')
  }
  for(const path of trace.facePaths) {
    const first=addHit(path.faceIndex,path.points[0]),last=addHit(path.faceIndex,path.points[path.points.length-1])
    if(first===last) throw new Error('Surface Knife must enter and leave each face through distinct edges')
    faceEnds.set(path.faceIndex,[first,last])
  }
  const edgeInsertions = new Map<string, Hit[]>()
  for(const [key,hit] of hits) edgeInsertions.set(key,[hit])
  const facePathMap=new Map(trace.facePaths.map(path=>[path.faceIndex,path.points]))
  const faces:MeshFace[]=[]
  const projectFace=(faceIndex:number,point:Vec3):[number,number]=>{
    const normal=faceNormal(mesh,mesh.faces[faceIndex]),drop=Math.abs(normal[0])>Math.abs(normal[1])&&Math.abs(normal[0])>Math.abs(normal[2])?0:Math.abs(normal[1])>Math.abs(normal[2])?1:2
    return drop===0?[point[1],point[2]]:drop===1?[point[0],point[2]]:[point[0],point[1]]
  }
  const cross2=(a:[number,number],b:[number,number],c:[number,number])=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
  const uvAt=(faceIndex:number,point:Vec3):Vec2=>{
    const face=mesh.faces[faceIndex],polygon=face.vertices.map(index=>projectFace(faceIndex,mesh.vertices[index])),p=projectFace(faceIndex,point),a=polygon[0],ua=face.uvs[0]
    for(let i=1;i<polygon.length-1;i++){
      const b=polygon[i],c=polygon[i+1],den=cross2(a,b,c)
      if(Math.abs(den)<=eps*eps) continue
      const wb=cross2(a,p,c)/den,wc=cross2(a,b,p)/den,wa=1-wb-wc
      if(wa>=-1e-5&&wb>=-1e-5&&wc>=-1e-5) return [ua[0]*wa+face.uvs[i][0]*wb+face.uvs[i+1][0]*wc,ua[1]*wa+face.uvs[i][1]*wb+face.uvs[i+1][1]*wc]
    }
    throw new Error('Surface Knife could not interpolate face-corner UVs')
  }
  for(let faceIndex=0;faceIndex<mesh.faces.length;faceIndex++){
    const face=mesh.faces[faceIndex],path=facePathMap.get(faceIndex),polygon=face.vertices.map(index=>projectFace(faceIndex,mesh.vertices[index]))
    if(path){
      let turn=0
      for(let i=0;i<polygon.length;i++){const value=cross2(polygon[i],polygon[(i+1)%polygon.length],polygon[(i+2)%polygon.length]);if(Math.abs(value)<=eps*eps)throw new Error('Surface Knife requires strictly convex faces');if(turn&&Math.sign(value)!==turn)throw new Error('Surface Knife currently supports convex faces only');turn=Math.sign(value)}
      const p=path.map(point=>projectFace(faceIndex,point))
      const inside=(point:[number,number])=>{let result=false;for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){const a=polygon[i],b=polygon[j],dx=b[0]-a[0],dy=b[1]-a[1];if(Math.abs((point[0]-a[0])*dy-(point[1]-a[1])*dx)<=eps*Math.hypot(dx,dy)){const dot=(point[0]-a[0])*dx+(point[1]-a[1])*dy;if(dot>=-eps&&dot<=dx*dx+dy*dy+eps)return false}if((a[1]>point[1])!==(b[1]>point[1])&&point[0]<(b[0]-a[0])*(point[1]-a[1])/(b[1]-a[1])+a[0])result=!result}return result}
      if(p.slice(1,-1).some(point=>!inside(point))) throw new Error('Surface Knife interior samples must stay strictly inside their traversed face')
      for(let i=0;i<p.length-1;i++)for(let j=i+2;j<p.length-1;j++)if(cross2(p[i],p[i+1],p[j])*cross2(p[i],p[i+1],p[j+1])< -eps*eps&&cross2(p[j],p[j+1],p[i])*cross2(p[j],p[j+1],p[i+1])< -eps*eps)throw new Error('Surface Knife path cannot self-intersect inside a face')
    }
    const corners:Array<{index:number;uv:Vec2}>=[]
    for(let i=0;i<face.vertices.length;i++){
      const a=face.vertices[i],b=face.vertices[(i+1)%face.vertices.length]
      corners.push({index:a,uv:[...face.uvs[i]]})
      const insertions=edgeInsertions.get(edgeKey(a,b))??[]
      for(const hit of insertions.slice().sort((x,y)=>(a<b?x.t-y.t:y.t-x.t))){
        const t=a<b?hit.t:1-hit.t,next=face.uvs[(i+1)%face.uvs.length]
        corners.push({index:hit.index,uv:[face.uvs[i][0]+(next[0]-face.uvs[i][0])*t,face.uvs[i][1]+(next[1]-face.uvs[i][1])*t]})
      }
    }
    if(!path){faces.push({vertices:corners.map(c=>c.index),uvs:corners.map(c=>[...c.uv] as Vec2),materialIndex:face.materialIndex});continue}
    const ends=faceEnds.get(faceIndex)!
    const firstIndex=hits.get(ends[0])!.index,lastIndex=hits.get(ends[1])!.index
    const first=corners.findIndex(c=>c.index===firstIndex),last=corners.findIndex(c=>c.index===lastIndex)
    if(first<0||last<0) throw new Error('Surface Knife could not rebuild a traversed face boundary')
    const walk=(from:number,to:number)=>{const result:Array<{index:number;uv:Vec2}>=[];let at=from;while(true){result.push(corners[at]);if(at===to)break;at=(at+1)%corners.length;if(result.length>corners.length)throw new Error('Surface Knife face boundary reconstruction failed')}return result}
    const left=walk(first,last),right=walk(last,first),middle=path.slice(1,-1).map(point=>{const index=vertices.length;vertices.push([...point]);return {index,uv:uvAt(faceIndex,point)}})
    left.push(...middle.slice().reverse().map(c=>({index:c.index,uv:[...c.uv] as Vec2})))
    right.push(...middle.map(c=>({index:c.index,uv:[...c.uv] as Vec2})))
    if(left.length<3||right.length<3) throw new Error('Surface Knife would create a degenerate face')
    faces.push({vertices:left.map(c=>c.index),uvs:left.map(c=>[...c.uv] as Vec2),materialIndex:face.materialIndex},{vertices:right.map(c=>c.index),uvs:right.map(c=>[...c.uv] as Vec2),materialIndex:face.materialIndex})
  }
  const seams:Edge[]=[]
  for(const [a,b] of mesh.seams??[]){const key=edgeKey(a,b),insertion=hits.get(key);if(insertion)seams.push([a,insertion.index],[insertion.index,b]);else seams.push([a,b])}
  const result:MeshData={name:mesh.name,vertices,faces,edges:rebuildEdges(faces),seams}
  const resultValidation=validateMeshData(result)
  if(!resultValidation.valid) throw new Error(`Surface Knife produced invalid topology: ${resultValidation.errors.join('; ')}`)
  return result
}

