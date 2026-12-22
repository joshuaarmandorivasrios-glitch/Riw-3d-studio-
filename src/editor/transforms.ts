import * as THREE from 'three'
import { triangulateMesh, type MeshData } from '../geometry/mesh'

export type TransformableObject = {
  id: string
  position: [number, number, number]
  rotation: [number, number, number]
  scale: [number, number, number]
}

export type MultiObjectPivot = 'median' | 'individual'

/**
 * Apply a uniform multi-object transform without mutating the input scene.
 * Median pivot moves object origins around the selected group center.
 * Individual pivot keeps each origin fixed while changing its orientation/scale.
 */
export function applyMultiObjectTransform<T extends TransformableObject>(
  items: T[],
  selectedIds: string[],
  pivotMode: MultiObjectPivot,
  rotationDegrees: [number, number, number],
  uniformScale: number,
): T[] {
  const selected = new Set(selectedIds)
  const targets = items.filter(item => selected.has(item.id))
  if (targets.length < 2) throw new Error('Select at least two objects')
  if (pivotMode !== 'median' && pivotMode !== 'individual') throw new Error('Unsupported pivot mode')
  if (!Number.isFinite(uniformScale) || uniformScale < 0.001 || uniformScale > 1000) {
    throw new Error('Uniform scale must be between 0.001 and 1000')
  }
  if (rotationDegrees.some(value => !Number.isFinite(value) || Math.abs(value) > 36000)) {
    throw new Error('Rotation must be finite and within ±36000 degrees')
  }

  const center = targets.reduce(
    (sum, item) => sum.add(new THREE.Vector3(...item.position)),
    new THREE.Vector3(),
  ).multiplyScalar(1 / targets.length)
  const delta = new THREE.Quaternion().setFromEuler(new THREE.Euler(
    ...rotationDegrees.map(value => THREE.MathUtils.degToRad(value)) as [number, number, number],
  ))

  return items.map(item => {
    if (!selected.has(item.id)) return item
    const position = new THREE.Vector3(...item.position)
    if (pivotMode === 'median') {
      position.sub(center).multiplyScalar(uniformScale).applyQuaternion(delta).add(center)
    }
    const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(...item.rotation))
    rotation.premultiply(delta)
    const nextRotation = new THREE.Euler().setFromQuaternion(rotation, 'XYZ')
    const nextScale = item.scale.map(value => value * uniformScale) as [number, number, number]
    const nextPosition = position.toArray() as [number, number, number]
    const nextEuler = [nextRotation.x, nextRotation.y, nextRotation.z] as [number, number, number]
    if (![...nextPosition, ...nextEuler, ...nextScale].every(Number.isFinite) || nextScale.some(value => Math.abs(value) < 0.001)) {
      throw new Error('Transform result is outside the supported numeric range')
    }
    return { ...item, position: nextPosition, rotation: nextEuler, scale: nextScale }
  })
}

/** A cancelled gizmo drag must never be committed on pointer release. */
export function shouldCommitTransformDrag(cancelled: boolean): boolean {
  return !cancelled
}


export type GeometrySnapTarget = 'vertex' | 'edge' | 'face'
export type GeometrySnapMesh = MeshData

/**
 * Find the nearest point on a mesh in world space. Edge and triangle
 * projections must happen after transforming their endpoints; projecting
 * in local space is incorrect when the target has non-uniform scale.
 */
export function findNearestGeometryPoint(
  originWorld: [number, number, number],
  mesh: GeometrySnapMesh,
  transform: TransformableObject,
  target: GeometrySnapTarget,
): [number, number, number] | null {
  if (!originWorld.every(Number.isFinite)) throw new Error('Snap origin must be finite')
  if (![...transform.position, ...transform.rotation, ...transform.scale].every(Number.isFinite)) {
    throw new Error('Snap target transform must be finite')
  }
  if (transform.scale.some(value => Math.abs(value) < 0.001)) {
    throw new Error('Snap target scale is too close to zero')
  }

  const matrix = new THREE.Matrix4().compose(
    new THREE.Vector3(...transform.position),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...transform.rotation)),
    new THREE.Vector3(...transform.scale),
  )
  const origin = new THREE.Vector3(...originWorld)
  const nearest: { point: THREE.Vector3 | null; distance: number } = { point: null, distance: Infinity }

  const consider = (candidate: THREE.Vector3) => {
    if (!candidate.toArray().every(Number.isFinite)) return
    const distance = candidate.distanceToSquared(origin)
    if (distance < nearest.distance) {
      nearest.distance = distance
      nearest.point = candidate.clone()
    }
  }
  const worldVertex = (index: number) => {
    const vertex = mesh.vertices[index]
    if (!vertex || !vertex.every(Number.isFinite)) return null
    return new THREE.Vector3(...vertex).applyMatrix4(matrix)
  }

  if (target === 'vertex') {
    mesh.vertices.forEach((_, index) => {
      const point = worldVertex(index)
      if (point) consider(point)
    })
  } else if (target === 'edge') {
    for (const [a, b] of mesh.edges) {
      const start = worldVertex(a)
      const end = worldVertex(b)
      if (!start || !end) continue
      const segment = end.clone().sub(start)
      const lengthSq = segment.lengthSq()
      const t = lengthSq > 1e-12
        ? THREE.MathUtils.clamp(origin.clone().sub(start).dot(segment) / lengthSq, 0, 1)
        : 0
      consider(start.add(segment.multiplyScalar(t)))
    }
  } else {
    // Use the mesh kernel's ear-clipping triangulation so concave polygons
    // never produce snap candidates in the empty space outside their surface.
    const triangles = triangulateMesh(mesh).positions
    for (let index = 0; index + 8 < triangles.length; index += 9) {
      const first = new THREE.Vector3(...triangles.slice(index, index + 3) as [number, number, number]).applyMatrix4(matrix)
      const second = new THREE.Vector3(...triangles.slice(index + 3, index + 6) as [number, number, number]).applyMatrix4(matrix)
      const third = new THREE.Vector3(...triangles.slice(index + 6, index + 9) as [number, number, number]).applyMatrix4(matrix)
      const triangle = new THREE.Triangle(first, second, third)
      consider(triangle.closestPointToPoint(origin, new THREE.Vector3()))
    }
  }

  return nearest.point ? nearest.point.toArray() as [number, number, number] : null
}
