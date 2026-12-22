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

export type SubdivisionModifier = { id: string; type: 'subdivision'; enabled: boolean; levels: number }
export type SolidifyModifier = { id: string; type: 'solidify'; enabled: boolean; thickness: number; offset: number; rim: boolean }
export type ObjectModifier = ArrayModifier | MirrorModifier | BevelModifier | SubdivisionModifier | SolidifyModifier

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
  if (modifier.type === 'subdivision') {
    if (!Number.isInteger(modifier.levels) || modifier.levels < 1 || modifier.levels > 3) throw new Error('Subdivision levels must be an integer from 1 to 3')
    return
  }
  if (modifier.type === 'solidify') {
    if (!Number.isFinite(modifier.thickness) || modifier.thickness <= 0 || modifier.thickness > 100) throw new Error('Solidify thickness must be greater than zero and at most 100')
    if (!Number.isFinite(modifier.offset) || modifier.offset < -1 || modifier.offset > 1) throw new Error('Solidify offset must be between -1 and 1')
    if (typeof modifier.rim !== 'boolean') throw new Error('Solidify rim setting must be boolean')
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
  const faces = [...mesh.faces.map(face => ({ ...face, vertices: [...face.vertices], uvs: face.uvs.map(([u, v]) => [u, v] as [number, number]) })), ...reflectedFaces]
  const edges = rebuildEdges(faces)
  const edgeSet = new Set(edges.map(([a,b]) => a < b ? `${a}:${b}` : `${b}:${a}`))
  const seams = new Set<string>()
  for (const [a,b] of mesh.seams ?? []) {
    for (const [start,end] of [[a,b],[reflectedIndex[a],reflectedIndex[b]]] as const) {
      const key = start < end ? `${start}:${end}` : `${end}:${start}`
      if (edgeSet.has(key)) seams.add(key)
    }
  }
  const result: MeshData = {
    name: mesh.name,
    vertices,
    edges,
    faces,
    seams: [...seams].map(key => key.split(':').map(Number) as [number,number]),
  }
  const resultValidation = validateMeshData(result)
  if (!resultValidation.valid) throw new Error('Mirror produced invalid mesh: ' + resultValidation.errors.join('; '))
  return result
}


/** Catmull-Clark subdivision. Face-corner UVs are interpolated independently to preserve seams. */
export function subdivideCatmullClark(mesh: MeshData, levels = 1): MeshData {
  if (!Number.isInteger(levels) || levels < 1 || levels > 3) throw new Error('Subdivision levels must be an integer from 1 to 3')
  const initial = validateMeshData(mesh)
  if (!initial.valid) throw new Error('Cannot subdivide invalid mesh: ' + initial.errors.join('; '))
  let current = mesh
  for (let level = 0; level < levels; level++) {
    const cornerCount = current.faces.reduce((sum, face) => sum + face.vertices.length, 0)
    if (cornerCount > 100000 || current.faces.length * 4 > 100000) throw new Error('Subdivision would exceed the 100,000 face safety limit')
    const edgeFaces = new Map<string, number[]>()
    const edgeVertices = new Map<string, [number, number]>()
    const vertexFaces = current.vertices.map(() => [] as number[])
    const neighbors = current.vertices.map(() => new Set<number>())
    const facePoints: Vec3[] = current.faces.map((face, faceIndex) => {
      const p: Vec3 = [0, 0, 0]
      for (const vi of face.vertices) {
        const v = current.vertices[vi]
        p[0] += v[0] / face.vertices.length; p[1] += v[1] / face.vertices.length; p[2] += v[2] / face.vertices.length
        vertexFaces[vi].push(faceIndex)
      }
      return p
    })
    current.faces.forEach((face, fi) => {
      for (let i = 0; i < face.vertices.length; i++) {
        const a = face.vertices[i], b = face.vertices[(i + 1) % face.vertices.length]
        const key = a < b ? `${a}:${b}` : `${b}:${a}`
        const fs = edgeFaces.get(key) ?? []; fs.push(fi); edgeFaces.set(key, fs)
        edgeVertices.set(key, a < b ? [a, b] : [b, a])
        neighbors[a].add(b); neighbors[b].add(a)
      }
    })
    const vertices: Vec3[] = current.vertices.map((p, vi) => {
      const ns = [...neighbors[vi]]
      const boundary = ns.filter(n => { const k = vi < n ? `${vi}:${n}` : `${n}:${vi}`; return edgeFaces.get(k)?.length === 1 })
      if (boundary.length >= 2) {
        const a = current.vertices[boundary[0]], b = current.vertices[boundary[1]]
        return [p[0]*.75+(a[0]+b[0])*.125,p[1]*.75+(a[1]+b[1])*.125,p[2]*.75+(a[2]+b[2])*.125]
      }
      const n = ns.length, fs = vertexFaces[vi]
      if (!n || fs.length !== n) return [...p] as Vec3
      const F: Vec3 = [0,0,0], R: Vec3 = [0,0,0]
      for (const fi of fs) { const q=facePoints[fi]; F[0]+=q[0]/n;F[1]+=q[1]/n;F[2]+=q[2]/n }
      for (const ni of ns) { const q=current.vertices[ni];R[0]+=(p[0]+q[0])/(2*n);R[1]+=(p[1]+q[1])/(2*n);R[2]+=(p[2]+q[2])/(2*n) }
      return [(F[0]+2*R[0]+(n-3)*p[0])/n,(F[1]+2*R[1]+(n-3)*p[1])/n,(F[2]+2*R[2]+(n-3)*p[2])/n]
    })
    const edgeIndices = new Map<string, number>()
    for (const [key,[a,b]] of edgeVertices) {
      const va=current.vertices[a],vb=current.vertices[b],adj=edgeFaces.get(key)??[]
      const p: Vec3=[(va[0]+vb[0])/2,(va[1]+vb[1])/2,(va[2]+vb[2])/2]
      if(adj.length===2){const f=facePoints[adj[0]],g=facePoints[adj[1]];p[0]=(va[0]+vb[0]+f[0]+g[0])/4;p[1]=(va[1]+vb[1]+f[1]+g[1])/4;p[2]=(va[2]+vb[2]+f[2]+g[2])/4}
      edgeIndices.set(key,vertices.length);vertices.push(p)
    }
    const faceIndices=facePoints.map(p=>{const i=vertices.length;vertices.push(p);return i})
    const faces: MeshData['faces']=[]
    current.faces.forEach((face,fi)=>{
      const n=face.vertices.length,uvCenter: [number,number]=[0,0]
      face.uvs.forEach(([u,v])=>{uvCenter[0]+=u/n;uvCenter[1]+=v/n})
      for(let i=0;i<n;i++){
        const next=(i+1)%n,prev=(i+n-1)%n,a=face.vertices[i],b=face.vertices[next],p=face.vertices[prev]
        const key1=a<b?`${a}:${b}`:`${b}:${a}`,key2=p<a?`${p}:${a}`:`${a}:${p}`
        const ua=face.uvs[i],ub=face.uvs[next],up=face.uvs[prev]
        faces.push({vertices:[a,edgeIndices.get(key1)!,faceIndices[fi],edgeIndices.get(key2)!],uvs:[[...ua],[(ua[0]+ub[0])/2,(ua[1]+ub[1])/2],[...uvCenter],[(up[0]+ua[0])/2,(up[1]+ua[1])/2]],materialIndex:face.materialIndex})
      }
    })
    const edges = rebuildEdges(faces)
    const edgeSet = new Set(edges.map(([a,b]) => a < b ? `${a}:${b}` : `${b}:${a}`))
    const seams = new Set<string>()
    for (const [a,b] of current.seams ?? []) {
      const midpoint = edgeIndices.get(a < b ? `${a}:${b}` : `${b}:${a}`)
      if (midpoint === undefined) throw new Error('Subdivision could not resolve a marked seam edge')
      for (const [start,end] of [[a,midpoint],[midpoint,b]]) {
        const key = start < end ? `${start}:${end}` : `${end}:${start}`
        if (edgeSet.has(key)) seams.add(key)
      }
    }
    const result: MeshData={name:current.name,vertices,edges,faces,seams:[...seams].map(key=>key.split(':').map(Number) as [number,number])}
    const validation=validateMeshData(result)
    if(!validation.valid)throw new Error('Subdivision produced invalid topology: '+validation.errors.join('; '))
    current=result
  }
  return current
}

export function solidifyMesh(mesh: MeshData, modifier: SolidifyModifier): MeshData {
  validateModifier(modifier)
  if (modifier.type !== 'solidify') throw new Error('Expected a Solidify modifier')
  const sourceValidation=validateMeshData(mesh)
  if(!sourceValidation.valid)throw new Error('Cannot solidify invalid mesh: '+sourceValidation.errors.join('; '))
  if(mesh.vertices.length>25000||mesh.faces.length>25000)throw new Error('Solidify input exceeds the 25,000 vertex/face safety limit')
  const edgeFaces=new Map<string,{face:number;a:number;b:number}[]>(),normals:Vec3[]=mesh.vertices.map(()=>[0,0,0])
  const cross=(a:Vec3,b:Vec3):Vec3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
  const unit=(v:Vec3):Vec3=>{const length=Math.hypot(...v);if(length<1e-12)throw new Error('Solidify cannot process degenerate face normals');return[v[0]/length,v[1]/length,v[2]/length]}
  mesh.faces.forEach((face,faceIndex)=>{const origin=mesh.vertices[face.vertices[0]],sum:Vec3=[0,0,0];for(let i=1;i<face.vertices.length-1;i++){const p=mesh.vertices[face.vertices[i]],q=mesh.vertices[face.vertices[i+1]],n=cross([p[0]-origin[0],p[1]-origin[1],p[2]-origin[2]],[q[0]-origin[0],q[1]-origin[1],q[2]-origin[2]]);sum[0]+=n[0];sum[1]+=n[1];sum[2]+=n[2]}unit(sum);face.vertices.forEach(index=>{normals[index][0]+=sum[0];normals[index][1]+=sum[1];normals[index][2]+=sum[2]});for(let i=0;i<face.vertices.length;i++){const a=face.vertices[i],b=face.vertices[(i+1)%face.vertices.length],key=a<b?String(a)+':'+b:String(b)+':'+a,uses=edgeFaces.get(key)??[];uses.push({face:faceIndex,a,b});edgeFaces.set(key,uses);if(uses.length>2)throw new Error('Solidify does not support non-manifold edges')}})
  const vertexNormals=normals.map(unit),outerDistance=modifier.thickness*(1+modifier.offset)/2,innerDistance=-modifier.thickness*(1-modifier.offset)/2,count=mesh.vertices.length
  const vertices:Vec3[]=[...mesh.vertices.map((p,i)=>[p[0]+vertexNormals[i][0]*outerDistance,p[1]+vertexNormals[i][1]*outerDistance,p[2]+vertexNormals[i][2]*outerDistance] as Vec3),...mesh.vertices.map((p,i)=>[p[0]+vertexNormals[i][0]*innerDistance,p[1]+vertexNormals[i][1]*innerDistance,p[2]+vertexNormals[i][2]*innerDistance] as Vec3)]
  const faces:MeshData['faces']=[]
  for(const face of mesh.faces){faces.push({vertices:[...face.vertices],uvs:face.uvs.map(([u,v])=>[u,v] as [number,number]),materialIndex:face.materialIndex});faces.push({vertices:face.vertices.slice().reverse().map(index=>index+count),uvs:face.uvs.slice().reverse().map(([u,v])=>[u,v] as [number,number]),materialIndex:face.materialIndex})}
  if(modifier.rim)for(const uses of edgeFaces.values())if(uses.length===1){const {a,b,face}=uses[0],pa=mesh.vertices[a],pb=mesh.vertices[b],length=Math.hypot(pb[0]-pa[0],pb[1]-pa[1],pb[2]-pa[2]);if(length<1e-10)throw new Error('Solidify encountered a degenerate boundary edge');faces.push({vertices:[a,b,b+count,a+count],uvs:[[0,0],[length,0],[length,modifier.thickness],[0,modifier.thickness]],materialIndex:mesh.faces[face].materialIndex})}
  if(vertices.length>100000||faces.length>100000)throw new Error('Solidify result exceeds the 100,000 vertex/face safety limit')
  const edges=rebuildEdges(faces),edgeSet=new Set(edges.map(([a,b])=>a<b?String(a)+':'+b:String(b)+':'+a)),seams=new Set<string>()
  for(const [a,b] of mesh.seams??[])for(const [x,y] of [[a,b],[a+count,b+count]] as const){const key=x<y?String(x)+':'+y:String(y)+':'+x;if(edgeSet.has(key))seams.add(key)}
  const result:MeshData={name:mesh.name,vertices,edges,faces,seams:[...seams].map(key=>key.split(':').map(Number) as [number,number])},validation=validateMeshData(result)
  if(!validation.valid)throw new Error('Solidify produced invalid topology: '+validation.errors.join('; '))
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
    if (modifier.type === 'subdivision') return subdivideCatmullClark(current, modifier.levels)
    if (modifier.type === 'solidify') return solidifyMesh(current, modifier)
    return current
  }, mesh)
}
