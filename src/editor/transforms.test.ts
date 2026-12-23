import { describe, expect, it } from 'vitest'
import { applyMultiObjectTransform, findNearestGeometryPoint, shouldCommitTransformDrag, type TransformableObject } from './transforms'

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


describe('world-space geometry snapping', () => {
  it('projects onto the closest point of a non-uniformly scaled edge in world space', () => {
    const mesh = {
      name: 'edge',
      vertices: [[0, 0, 0], [1, 1, 0]] as [number, number, number][],
      edges: [[0, 1]] as [number, number][],
      faces: [],
    }
    const point = findNearestGeometryPoint(
      [5, 0, 0],
      mesh,
      { id: 'target', position: [0, 0, 0], rotation: [0, 0, 0], scale: [10, 1, 1] },
      'edge',
    )
    expect(point?.[0]).toBeCloseTo(500 / 101, 8)
    expect(point?.[1]).toBeCloseTo(50 / 101, 8)
    expect(point?.[2]).toBeCloseTo(0, 8)
  })

  it('projects onto the closest point of a non-uniformly scaled face in world space', () => {
    const mesh = {
      name: 'triangle',
      vertices: [[0, 0, 0], [1, 0, 0], [0, 1, 0]] as [number, number, number][],
      edges: [[0, 1], [1, 2], [2, 0]] as [number, number][],
      faces: [{ vertices: [0, 1, 2], uvs: [[0, 0], [1, 0], [0, 1]] as [number, number][], materialIndex: 0 }],
    }
    const point = findNearestGeometryPoint(
      [8, 2, 1],
      mesh,
      { id: 'target', position: [0, 0, 0], rotation: [0, 0, 0], scale: [10, 1, 1] },
      'face',
    )
    expect(point?.[0]).toBeCloseTo(790 / 101, 8)
    expect(point?.[1]).toBeCloseTo(22 / 101, 8)
    expect(point?.[2]).toBeCloseTo(0, 8)
  })

  it('honors target rotation and translation and returns null for an empty target', () => {
    const mesh = {
      name: 'single vertex',
      vertices: [[1, 0, 0]] as [number, number, number][],
      edges: [],
      faces: [],
    }
    const point = findNearestGeometryPoint(
      [2, 4, 0],
      mesh,
      { id: 'target', position: [2, 3, 0], rotation: [0, 0, Math.PI / 2], scale: [1, 1, 1] },
      'vertex',
    )
    expect(point?.[0]).toBeCloseTo(2, 8)
    expect(point?.[1]).toBeCloseTo(4, 8)
    expect(findNearestGeometryPoint(
      [0, 0, 0],
      { name: 'empty', vertices: [], edges: [], faces: [] },
      { id: 'empty', position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      'vertex',
    )).toBeNull()
  })

  it('does not snap into the empty notch of a concave polygon', () => {
    const vertices: [number, number, number][] = [
      [0, 0, 0], [3, 0, 0], [3, 3, 0], [2, 3, 0],
      [2, 1, 0], [1, 1, 0], [1, 3, 0], [0, 3, 0],
    ]
    const mesh = {
      name: 'concave U',
      vertices,
      edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 0]] as [number, number][],
      faces: [{
        vertices: [0, 1, 2, 3, 4, 5, 6, 7],
        uvs: vertices.map(([x, y]) => [x / 3, y / 3] as [number, number]),
        materialIndex: 0,
      }],
    }
    const point = findNearestGeometryPoint(
      [1.5, 2, 0.1],
      mesh,
      { id: 'target', position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      'face',
    )
    expect(point).not.toBeNull()
    expect([1, 2].some(x => Math.abs(point![0] - x) < 1e-6)).toBe(true)
    expect(point?.[1]).toBeCloseTo(2, 8)
    expect(point?.[2]).toBeCloseTo(0, 8)
  })

  it('rejects singular or non-finite target transforms', () => {
    const mesh = { name: 'single vertex', vertices: [[0, 0, 0]] as [number, number, number][], edges: [], faces: [] }
    expect(() => findNearestGeometryPoint(
      [0, 0, 0], mesh,
      { id: 'target', position: [0, 0, 0], rotation: [0, 0, 0], scale: [0, 1, 1] },
      'vertex',
    )).toThrow(/scale/)
    expect(() => findNearestGeometryPoint(
      [0, 0, 0], mesh,
      { id: 'target', position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, Infinity, 1] },
      'vertex',
    )).toThrow(/finite/)
  })
})
