import { bevelFaces, rebuildEdges, validateMeshData, type MeshData, type Vec3 } from './mesh'

export type ArrayModifier = {
  id: string
  type: 'array'
  enabled: boolean
  count: number
  axis: 'x' | 'y' | 'z'
  offset: number
}

export type MirrorModifier = {
  id: string
  type: 'mirror'
  enabled: boolean
  axis: 'x' | 'y' | 'z'
  merge: boolean
  mergeDistance: number
}

export type BevelModifier = {
  id: string
  type: 'bevel'
  enabled: boolean
  faces: number[]
  width: number
  depth: number
}

export type ObjectModifier = ArrayModifier | MirrorModifier | BevelModifier

const axisIndex: Record<'x' | 'y' | 'z', 0 | 1 | 2> = { x: 0, y: 1, z: 2 }

/** Return a reordered copy of a modifier stack; boundary moves preserve identity. */
export function moveModifierInStack(modifiers: readonly ObjectModifier[], modifierId: string, direction: -1 | 1): ObjectModifier[] {
  const index = modifiers.findIndex(modifier => modifier.id === modifierId)
  const target = index + direction
  if (index < 0 || target < 0 || target >= modifiers.length) return modifiers as ObjectModifier[]
  const next = [...modifiers]
  ;[next[index], next[target]] = [next[target], next[index]]
  return next
}

function validateModifier(modifier: ObjectModifier) {
  if (!modifier || typeof modifier.id !== 'string' || !modifier.id || typeof modifier.enabled !== 'boolean') throw new Error('Invalid modifier data')
  if ((modifier.type === 'array' || modifier.type === 'mirror') && !['x', 'y', 'z'].includes(modifier.axis)) throw new Error('Invalid modifier axis')
  if (modifier.type === 'array') {
    if (!Number.isInteger(modifier.count) || modifier.count < 1 || modifier.count > 100) throw new Error('Array count must be an integer from 1 to 100')
    if (!Number.isFinite(modifier.offset) || Math.abs(modifier.offset) > 1000) throw new Error('Array offset must be finite and within ±1000')
    return
  }
  if (modifier.type === 'mirror') {
    if (typeof modifier.merge !== 'boolean') throw new Error('Mirror merge must be boolean')
    if (!Number.isFinite(modifier.mergeDistance) || modifier.mergeDistance < 0 || modifier.mergeDistance > 1) throw new Error('Mirror merge distance must be between 0 and 1')
    return
  }
  if (modifier.type === 'bevel') {
    if (!Array.isArray(modifier.faces) || modifier.faces.length < 1 || modifier.faces.length > 1000 || modifier.faces.some(index => !Number.isInteger(index) || index < 0) || new Set(modifier.faces).size !== modifier.faces.length) throw new Error('Bevel faces must be a non-empty list of unique non-negative indices')
    if (!Number.isFinite(modifier.width) || modifier.width <= 0 || modifier.width >= .49) throw new Error('Bevel width must be greater than zero and less than 0.49')
    if (!Number.isFinite(modifier.depth) || Math.abs(modifier.depth) > 100) throw new Error('Bevel depth must be finite and within ±100')
    return
  }
  throw new Error('Unsupported modifier type')
}

/** Evaluate the non-destructive modifier stack as bounded local-space array offsets. */
export function evaluateModifierOffsets(modifiers: readonly ObjectModifier[] = []): Vec3[] {
  let offsets: Vec3[] = [[0, 0, 0]]
  if (modifiers.length > 8) throw new Error('Modifier stack supports at most 8 modifiers')
  const ids = new Set<string>()
  for (const modifier of modifiers) {
    validateModifier(modifier)
    if (ids.has(modifier.id)) throw new Error('Modifier IDs must be unique within a stack')
    ids.add(modifier.id)
  }
  for (const modifier of modifiers) {
    validateModifier(modifier)
    if (!modifier.enabled || modifier.type !== 'array') continue
    const axis = axisIndex[modifier.axis]
    const next: Vec3[] = []
    for (let index = 0; index < modifier.count; index++) {
      for (const current of offsets) {
        const offset: Vec3 = [...current]
        offset[axis] += index * modifier.offset
        next.push(offset)
        if (next.length > 2000) throw new Error('Modifier stack exceeds 2000 instances')
      }
    }
    offsets = next
  }
  return offsets
}

/** Reflect editable polygon topology across a local axis without changing the source mesh. */
export function mirrorMesh(mesh: MeshData, modifier: MirrorModifier): MeshData {
  validateModifier(modifier)
  if (modifier.type !== 'mirror') throw new Error('Expected a Mirror modifier')
  const validation = validateMeshData(mesh)
  if (!validation.valid) throw new Error('Cannot mirror invalid mesh: ' + validation.errors.join('; '))
  const axis = axisIndex[modifier.axis]
  const vertices: Vec3[] = mesh.vertices.map(vertex => [...vertex] as Vec3)
  const reflectedIndex: number[] = mesh.vertices.map((vertex, index) => {
    if (modifier.merge && Math.abs(vertex[axis]) <= modifier.mergeDistance) return index
    const reflected: Vec3 = [...vertex]
    reflected[axis] *= -1
    const result = vertices.length
    vertices.push(reflected)
    return result
  })
  const reflectedFaces = mesh.faces.flatMap(face => {
    if (modifier.merge && face.vertices.every(index => Math.abs(mesh.vertices[index][axis]) <= modifier.mergeDistance)) return []
    const mirroredVertices = face.vertices.slice().reverse().map(index => reflectedIndex[index])
    if (new Set(mirroredVertices).size < 3) return []
    const uvs = face.uvs.slice().reverse().map(([u, v]) => [1 - u, v] as [number, number])
    return [{ vertices: mirroredVertices, uvs, materialIndex: face.materialIndex }]
  })
  const result: MeshData = {
    name: mesh.name,
    vertices,
    edges: rebuildEdges([...mesh.faces, ...reflectedFaces]),
    faces: [...mesh.faces.map(face => ({ ...face, vertices: [...face.vertices], uvs: face.uvs.map(([u, v]) => [u, v] as [number, number]) })), ...reflectedFaces],
  }
  const resultValidation = validateMeshData(result)
  if (!resultValidation.valid) throw new Error('Mirror produced invalid mesh: ' + resultValidation.errors.join('; '))
  return result
}

/** Apply geometric modifiers in order; instance modifiers are evaluated separately. */
export function evaluateMeshModifiers(mesh: MeshData, modifiers: readonly ObjectModifier[] = []): MeshData {
  if (modifiers.length > 8) throw new Error('Modifier stack supports at most 8 modifiers')
  const ids = new Set<string>()
  for (const modifier of modifiers) {
    validateModifier(modifier)
    if (ids.has(modifier.id)) throw new Error('Modifier IDs must be unique within a stack')
    ids.add(modifier.id)
  }
  return modifiers.reduce((current, modifier) => {
    validateModifier(modifier)
    if (!modifier.enabled) return current
    if (modifier.type === 'mirror') return mirrorMesh(current, modifier)
    if (modifier.type === 'bevel') return bevelFaces(current, modifier.faces, modifier.width, modifier.depth)
    return current
  }, mesh)
}
