import { describe, expect, it } from 'vitest'
import { applyMultiObjectTransform, shouldCommitTransformDrag, type TransformableObject } from './transforms'

const scene: TransformableObject[] = [
  { id: 'left', position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
  { id: 'right', position: [2, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
  { id: 'untouched', position: [8, 3, -2], rotation: [0.1, 0.2, 0.3], scale: [2, 3, 4] },
]

describe('multi-object transform', () => {
  it('rotates and scales the group around its median position', () => {
    const result = applyMultiObjectTransform(scene, ['left', 'right'], 'median', [0, 0, 90], 2)
    expect(result[0].position[0]).toBeCloseTo(1, 8)
    expect(result[0].position[1]).toBeCloseTo(-2, 8)
    expect(result[1].position[0]).toBeCloseTo(1, 8)
    expect(result[1].position[1]).toBeCloseTo(2, 8)
    expect(result[0].scale).toEqual([2, 2, 2])
    expect(result[1].scale).toEqual([2, 2, 2])
  })

  it('keeps each object origin fixed when using individual pivots', () => {
    const result = applyMultiObjectTransform(scene, ['left', 'right'], 'individual', [0, 0, 90], 2)
    expect(result[0].position).toEqual([0, 0, 0])
    expect(result[1].position).toEqual([2, 0, 0])
    expect(result[0].rotation[2]).toBeCloseTo(Math.PI / 2, 8)
    expect(result[1].rotation[2]).toBeCloseTo(Math.PI / 2, 8)
    expect(result[0].scale).toEqual([2, 2, 2])
  })

  it('leaves unselected objects and the source scene unchanged', () => {
    const before = structuredClone(scene)
    const result = applyMultiObjectTransform(scene, ['left', 'right'], 'median', [0, 0, 45], 1.5)
    expect(result[2]).toBe(scene[2])
    expect(scene).toEqual(before)
  })

  it('rejects unsafe selection, rotation and scale values', () => {
    expect(() => applyMultiObjectTransform(scene, ['left'], 'median', [0, 0, 0], 1)).toThrow(/at least two/)
    expect(() => applyMultiObjectTransform(scene, ['left', 'right'], 'median', [0, 0, 36001], 1)).toThrow(/Rotation/)
    expect(() => applyMultiObjectTransform(scene, ['left', 'right'], 'median', [0, 0, 0], 0)).toThrow(/scale/)
  })
})

describe('gizmo drag transaction', () => {
  it('does not commit a drag cancelled with Escape before pointer release', () => {
    expect(shouldCommitTransformDrag(true)).toBe(false)
  })

  it('commits a drag when it ends normally', () => {
    expect(shouldCommitTransformDrag(false)).toBe(true)
  })
})
