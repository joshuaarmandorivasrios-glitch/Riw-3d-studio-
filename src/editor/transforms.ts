import * as THREE from 'three'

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
