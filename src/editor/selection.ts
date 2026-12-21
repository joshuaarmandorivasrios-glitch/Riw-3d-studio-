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


/**
 * Select a connected edge loop through regular quad vertices.
 * At each vertex, the face fan must form an unambiguous four-edge cycle;
 * poles, boundaries, non-quad faces and non-manifold fans stop traversal.
 */
export function getEdgeLoopSelection(mesh: MeshData, seedEdgeIndices: readonly number[]): number[] {
  const edgeIndexByKey = new Map<string, number>()
  const incidentEdges = mesh.vertices.map(() => new Set<number>())
  mesh.edges.forEach(([a, b], index) => {
    edgeIndexByKey.set(edgeKey(a, b), index)
    incidentEdges[a]?.add(index)
    incidentEdges[b]?.add(index)
  })

  const faceFanLinks = mesh.vertices.map(() => new Map<number, Set<number>>())
  const invalidFans = new Set<number>()
  mesh.faces.forEach(face => {
    if (face.vertices.length !== 4) {
      face.vertices.forEach(vertex => invalidFans.add(vertex))
      return
    }
    face.vertices.forEach((vertex, corner) => {
      const previous = face.vertices[(corner + 3) % 4]
      const next = face.vertices[(corner + 1) % 4]
      const links = faceFanLinks[vertex]
      if (!links) return
      const previousLinks = links.get(previous) ?? new Set<number>()
      previousLinks.add(next)
      links.set(previous, previousLinks)
      const nextLinks = links.get(next) ?? new Set<number>()
      nextLinks.add(previous)
      links.set(next, nextLinks)
    })
  })

  const oppositeEdgeAtVertex = (vertex: number, incoming: number): number | undefined => {
    if (invalidFans.has(vertex) || incidentEdges[vertex]?.size !== 4) return undefined
    const links = faceFanLinks[vertex]
    if (!links || links.size !== 4 || [...links.values()].some(neighbors => neighbors.size !== 2)) return undefined
    const ordered = [...links.keys()]
    const start = ordered[0]
    const cycle = [start]
    let previous = -1
    let current = start
    while (cycle.length <= 4) {
      const next = [...(links.get(current) ?? [])].find(candidate => candidate !== previous)
      if (next === undefined) return undefined
      if (next === start) break
      if (cycle.includes(next)) return undefined
      cycle.push(next)
      previous = current
      current = next
    }
    if (cycle.length !== 4) return undefined
    const incomingIndex = cycle.indexOf(incoming)
    if (incomingIndex < 0) return undefined
    const opposite = cycle[(incomingIndex + 2) % 4]
    return edgeIndexByKey.get(edgeKey(vertex, opposite))
  }

  const validSeeds = [...new Set(seedEdgeIndices.filter(index =>
    Number.isInteger(index) && index >= 0 && index < mesh.edges.length,
  ))]
  const selected = new Set<number>(validSeeds)
  const queue = [...validSeeds]
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const [a, b] = mesh.edges[queue[cursor]]
    for (const [vertex, incoming] of [[a, b], [b, a]] as const) {
      const nextEdge = oppositeEdgeAtVertex(vertex, incoming)
      if (nextEdge === undefined || selected.has(nextEdge)) continue
      selected.add(nextEdge)
      queue.push(nextEdge)
    }
  }
  return [...selected].sort((a, b) => a - b)
}


/** Select faces whose 3D surface area is similar to the selected seed faces. */
export function getSimilarFaceAreaSelection(mesh: MeshData, seedFaceIndices: readonly number[], tolerance = 0.01): number[] {
  if (!Number.isFinite(tolerance) || tolerance < 0 || tolerance >= 1) {
    throw new RangeError('Face-area tolerance must be between 0 (inclusive) and 1 (exclusive)')
  }
  const areaOf = (faceIndex: number): number => {
    const face = mesh.faces[faceIndex]
    if (!face || face.vertices.length < 3) return 0
    const origin = mesh.vertices[face.vertices[0]]
    if (!origin) return 0
    let area = 0
    for (let corner = 1; corner < face.vertices.length - 1; corner += 1) {
      const a = mesh.vertices[face.vertices[corner]], b = mesh.vertices[face.vertices[corner + 1]]
      if (!a || !b) return 0
      const ax=a[0]-origin[0], ay=a[1]-origin[1], az=a[2]-origin[2]
      const bx=b[0]-origin[0], by=b[1]-origin[1], bz=b[2]-origin[2]
      area += Math.hypot(ay*bz-az*by, az*bx-ax*bz, ax*by-ay*bx) * 0.5
    }
    return Number.isFinite(area) ? area : 0
  }
  const seeds = [...new Set(seedFaceIndices.filter(index => Number.isInteger(index) && index >= 0 && index < mesh.faces.length))]
    .map(areaOf).filter(area => area > 1e-12)
  if (!seeds.length) return []
  return mesh.faces.flatMap((_, index) => {
    const area = areaOf(index)
    if (area <= 1e-12) return []
    return seeds.some(seedArea => Math.abs(area - seedArea) / Math.max(area, seedArea) <= tolerance) ? [index] : []
  })
}

/** Select faces whose normals are within an angular tolerance of any seed face normal. */
export function getSimilarFaceNormalSelection(mesh: MeshData, seedFaceIndices: readonly number[], angleDegrees = 5): number[] {
  if (!Number.isFinite(angleDegrees) || angleDegrees < 0 || angleDegrees > 180) {
    throw new RangeError('Face-normal angle must be between 0 and 180 degrees')
  }
  const normalOf = (faceIndex: number): [number, number, number] | null => {
    const face = mesh.faces[faceIndex]
    if (!face || face.vertices.length < 3) return null
    const origin = mesh.vertices[face.vertices[0]]
    if (!origin) return null
    let nx=0, ny=0, nz=0
    for (let i=1;i<face.vertices.length-1;i+=1) {
      const p=mesh.vertices[face.vertices[i]], q=mesh.vertices[face.vertices[i+1]]
      if (!p || !q) return null
      const ax=p[0]-origin[0], ay=p[1]-origin[1], az=p[2]-origin[2]
      const bx=q[0]-origin[0], by=q[1]-origin[1], bz=q[2]-origin[2]
      nx+=ay*bz-az*by; ny+=az*bx-ax*bz; nz+=ax*by-ay*bx
    }
    const length=Math.hypot(nx,ny,nz)
    return length>1e-12 ? [nx/length,ny/length,nz/length] : null
  }
  const seeds=[...new Set(seedFaceIndices.filter(index=>Number.isInteger(index)&&index>=0&&index<mesh.faces.length))]
    .map(normalOf).filter((normal): normal is [number,number,number]=>normal!==null)
  if(!seeds.length)return []
  const threshold=Math.cos(angleDegrees*Math.PI/180)
  return mesh.faces.flatMap((_,index)=>{
    const normal=normalOf(index)
    if(!normal)return []
    const matches=seeds.some(seed=>seed[0]*normal[0]+seed[1]*normal[1]+seed[2]*normal[2]>=threshold-1e-10)
    return matches?[index]:[]
  })
}

/** Select every face that shares a material index with any valid seed face. */
export function getSimilarFaceMaterialSelection(mesh: MeshData, seedFaceIndices: readonly number[]): number[] {
  const materials=new Set(seedFaceIndices.filter(index=>Number.isInteger(index)&&index>=0&&index<mesh.faces.length)
    .map(index=>mesh.faces[index].materialIndex))
  if(!materials.size)return []
  return mesh.faces.flatMap((face,index)=>materials.has(face.materialIndex)?[index]:[])
}

/** Select vertices by the number of unique incident mesh edges (topological valence). */
export function getVertexValenceSelection(mesh: MeshData, minimum: number, maximum = minimum): number[] {
  if (!Number.isInteger(minimum) || !Number.isInteger(maximum) || minimum < 0 || maximum < minimum) {
    throw new RangeError('Vertex valence range must be non-negative integers with maximum >= minimum')
  }
  const neighbors = mesh.vertices.map(() => new Set<number>())
  mesh.edges.forEach(([a, b]) => {
    if (Number.isInteger(a) && Number.isInteger(b) && a >= 0 && b >= 0 && a < neighbors.length && b < neighbors.length && a !== b) {
      neighbors[a].add(b)
      neighbors[b].add(a)
    }
  })
  return neighbors.flatMap((adjacent, index) => adjacent.size >= minimum && adjacent.size <= maximum ? [index] : [])
}

/** Select vertices that are not referenced by any face (including wire-only vertices). */
export function getLooseVertexSelection(mesh: MeshData): number[] {
  const usedByFace = new Set<number>()
  mesh.faces.forEach(face => face.vertices.forEach(vertex => usedByFace.add(vertex)))
  return mesh.vertices.flatMap((_, index) => usedByFace.has(index) ? [] : [index])
}

/** Select every vertex touching an open boundary edge (used by exactly one face). */
export function getBoundaryVertexSelection(mesh: MeshData): number[] {
  const faceUseCount = new Map<string, number>()
  mesh.faces.forEach(face => {
    for (let corner = 0; corner < face.vertices.length; corner += 1) {
      const key = edgeKey(face.vertices[corner], face.vertices[(corner + 1) % face.vertices.length])
      faceUseCount.set(key, (faceUseCount.get(key) ?? 0) + 1)
    }
  })
  const selected = new Set<number>()
  mesh.edges.forEach(([a, b]) => {
    if (faceUseCount.get(edgeKey(a, b)) === 1) { selected.add(a); selected.add(b) }
  })
  return [...selected].sort((a, b) => a - b)
}

/** Select vertices incident to at least one edge shared by more than two faces. */
export function getNonManifoldVertexSelection(mesh: MeshData): number[] {
  const faceUseCount = new Map<string, number>()
  mesh.faces.forEach(face => {
    for (let corner = 0; corner < face.vertices.length; corner += 1) {
      const key = edgeKey(face.vertices[corner], face.vertices[(corner + 1) % face.vertices.length])
      faceUseCount.set(key, (faceUseCount.get(key) ?? 0) + 1)
    }
  })
  const selected = new Set<number>()
  mesh.edges.forEach(([a, b]) => {
    if ((faceUseCount.get(edgeKey(a, b)) ?? 0) > 2) { selected.add(a); selected.add(b) }
  })
  return [...selected].sort((a, b) => a - b)
}

/** Select edges used by exactly one face (open mesh boundaries). */
export function getBoundaryEdgeSelection(mesh: MeshData): number[] {
  const faceUseCount = new Map<string, number>()
  mesh.faces.forEach(face => {
    for (let corner = 0; corner < face.vertices.length; corner += 1) {
      const key = edgeKey(face.vertices[corner], face.vertices[(corner + 1) % face.vertices.length])
      faceUseCount.set(key, (faceUseCount.get(key) ?? 0) + 1)
    }
  })
  return mesh.edges.flatMap(([a, b], index) => faceUseCount.get(edgeKey(a, b)) === 1 ? [index] : [])
}

/** Select mesh edges currently marked as UV seams. */
export function getSeamEdgeSelection(mesh: MeshData): number[] {
  const seams = new Set((mesh.seams ?? []).map(([a, b]) => edgeKey(a, b)))
  return mesh.edges.flatMap(([a, b], index) => seams.has(edgeKey(a, b)) ? [index] : [])
}

/** Select edges shared by more than two faces (non-manifold topology). */
export function getNonManifoldEdgeSelection(mesh: MeshData): number[] {
  const faceUseCount = new Map<string, number>()
  mesh.faces.forEach(face => {
    for (let corner = 0; corner < face.vertices.length; corner += 1) {
      const key = edgeKey(face.vertices[corner], face.vertices[(corner + 1) % face.vertices.length])
      faceUseCount.set(key, (faceUseCount.get(key) ?? 0) + 1)
    }
  })
  return mesh.edges.flatMap(([a, b], index) => (faceUseCount.get(edgeKey(a, b)) ?? 0) > 2 ? [index] : [])
}


/** Select manifold edges whose adjacent face normals exceed the angle threshold. */
export function getSharpEdgeSelection(mesh: MeshData, angleDegrees = 30): number[] {
  if (!Number.isFinite(angleDegrees) || angleDegrees < 0 || angleDegrees > 180) throw new RangeError('Sharp-edge angle must be between 0 and 180 degrees')
  const normals = mesh.faces.map(face => {
    if (face.vertices.length < 3) return null
    const origin = mesh.vertices[face.vertices[0]]
    if (!origin) return null
    let nx = 0, ny = 0, nz = 0
    for (let i = 1; i < face.vertices.length - 1; i += 1) {
      const p = mesh.vertices[face.vertices[i]], q = mesh.vertices[face.vertices[i + 1]]
      if (!p || !q) return null
      const ax=p[0]-origin[0], ay=p[1]-origin[1], az=p[2]-origin[2]
      const bx=q[0]-origin[0], by=q[1]-origin[1], bz=q[2]-origin[2]
      nx += ay*bz-az*by; ny += az*bx-ax*bz; nz += ax*by-ay*bx
    }
    const length=Math.hypot(nx,ny,nz)
    return length>1e-12 ? [nx/length,ny/length,nz/length] as const : null
  })
  const edgeFaces = new Map<string, number[]>()
  mesh.faces.forEach((face, faceIndex) => {
    for(let i=0;i<face.vertices.length;i+=1){const key=edgeKey(face.vertices[i],face.vertices[(i+1)%face.vertices.length]);const list=edgeFaces.get(key)??[];list.push(faceIndex);edgeFaces.set(key,list)}
  })
  const threshold=Math.cos(angleDegrees*Math.PI/180)
  return mesh.edges.flatMap(([a,b],index)=>{
    const attached=edgeFaces.get(edgeKey(a,b))??[]
    if(attached.length!==2)return []
    const first=normals[attached[0]],second=normals[attached[1]]
    if(!first||!second)return []
    const dot=Math.max(-1,Math.min(1,first[0]*second[0]+first[1]*second[1]+first[2]*second[2]))
    return dot<threshold-1e-10?[index]:[]
  })
}


/** Select the complete edge-connected vertex component reachable from seed vertices. */
export function getConnectedVertexSelection(mesh: MeshData, seedVertexIndices: readonly number[]): number[] {
  const seeds=[...new Set(seedVertexIndices.filter(index=>Number.isInteger(index)&&index>=0&&index<mesh.vertices.length))]
  if(!seeds.length)return []
  const neighbors=mesh.vertices.map(()=>new Set<number>())
  for(const [a,b] of mesh.edges){
    if(!Number.isInteger(a)||!Number.isInteger(b)||a<0||b<0||a>=neighbors.length||b>=neighbors.length||a===b)continue
    neighbors[a].add(b);neighbors[b].add(a)
  }
  const visited=new Set(seeds),queue=[...seeds]
  for(let cursor=0;cursor<queue.length;cursor+=1){
    for(const neighbor of neighbors[queue[cursor]]){
      if(visited.has(neighbor))continue
      visited.add(neighbor);queue.push(neighbor)
    }
  }
  return [...visited].sort((a,b)=>a-b)
}

/** Select the complete edge component reachable through shared endpoints. */
export function getConnectedEdgeSelection(mesh: MeshData, seedEdgeIndices: readonly number[]): number[] {
  const seeds=[...new Set(seedEdgeIndices.filter(index=>Number.isInteger(index)&&index>=0&&index<mesh.edges.length))]
  if(!seeds.length)return []
  const incident=mesh.vertices.map(()=>new Set<number>())
  mesh.edges.forEach(([a,b],index)=>{
    if(!Number.isInteger(a)||!Number.isInteger(b)||a<0||b<0||a>=incident.length||b>=incident.length||a===b)return
    incident[a].add(index);incident[b].add(index)
  })
  const visited=new Set(seeds),queue=[...seeds]
  for(let cursor=0;cursor<queue.length;cursor+=1){
    const [a,b]=mesh.edges[queue[cursor]]
    for(const vertex of [a,b]){
      for(const neighbor of incident[vertex]??[]){
        if(visited.has(neighbor))continue
        visited.add(neighbor);queue.push(neighbor)
      }
    }
  }
  return [...visited].sort((a,b)=>a-b)
}


/** Expand a vertex selection by one edge-connected vertex ring. */
export function growVertexSelection(mesh: MeshData, selection: readonly number[]): number[] {
  const selected = new Set(selection.filter(index => Number.isInteger(index) && index >= 0 && index < mesh.vertices.length))
  if (!selected.size) return []
  const neighbors = mesh.vertices.map(() => new Set<number>())
  for (const [a, b] of mesh.edges) {
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0 || a >= mesh.vertices.length || b >= mesh.vertices.length || a === b) continue
    neighbors[a].add(b)
    neighbors[b].add(a)
  }
  for (const vertex of [...selected]) for (const neighbor of neighbors[vertex]) selected.add(neighbor)
  return [...selected].sort((a, b) => a - b)
}

/** Contract a vertex selection by removing its outer one-ring; isolated vertices remain selected. */
export function shrinkVertexSelection(mesh: MeshData, selection: readonly number[]): number[] {
  const selected = new Set(selection.filter(index => Number.isInteger(index) && index >= 0 && index < mesh.vertices.length))
  if (!selected.size) return []
  const neighbors = mesh.vertices.map(() => new Set<number>())
  for (const [a, b] of mesh.edges) {
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0 || a >= mesh.vertices.length || b >= mesh.vertices.length || a === b) continue
    neighbors[a].add(b)
    neighbors[b].add(a)
  }
  return [...selected].filter(vertex => neighbors[vertex].size === 0 || [...neighbors[vertex]].every(neighbor => selected.has(neighbor))).sort((a, b) => a - b)
}

/** Expand an edge selection by one edge-sharing ring. */
export function growEdgeSelection(mesh: MeshData, selection: readonly number[]): number[] {
  const selected = new Set(selection.filter(index => Number.isInteger(index) && index >= 0 && index < mesh.edges.length))
  if (!selected.size) return []
  const incident = mesh.vertices.map(() => new Set<number>())
  mesh.edges.forEach(([a, b], index) => {
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0 || a >= mesh.vertices.length || b >= mesh.vertices.length || a === b) return
    incident[a].add(index)
    incident[b].add(index)
  })
  for (const edgeIndex of [...selected]) {
    const [a, b] = mesh.edges[edgeIndex]
    for (const neighbor of incident[a] ?? []) selected.add(neighbor)
    for (const neighbor of incident[b] ?? []) selected.add(neighbor)
  }
  return [...selected].sort((a, b) => a - b)
}

/** Contract an edge selection by removing its outer ring at either endpoint. */
export function shrinkEdgeSelection(mesh: MeshData, selection: readonly number[]): number[] {
  const selected = new Set(selection.filter(index => Number.isInteger(index) && index >= 0 && index < mesh.edges.length))
  if (!selected.size) return []
  const incident = mesh.vertices.map(() => new Set<number>())
  mesh.edges.forEach(([a, b], index) => {
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0 || a >= mesh.vertices.length || b >= mesh.vertices.length || a === b) return
    incident[a].add(index)
    incident[b].add(index)
  })
  return [...selected].filter(index => {
    const [a, b] = mesh.edges[index]
    const atA = incident[a] ?? new Set<number>()
    const atB = incident[b] ?? new Set<number>()
    return [...atA].every(edge => selected.has(edge)) && [...atB].every(edge => selected.has(edge))
  }).sort((a, b) => a - b)
}
