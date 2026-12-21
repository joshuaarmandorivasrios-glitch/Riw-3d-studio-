import { describe, expect, it } from 'vitest'
import { getFaceNeighbors, growFaceSelection, selectConnectedFaces, shrinkFaceSelection, toggleIndexSelection } from './selection'
import type { MeshData } from '../geometry/mesh'

describe('mesh selection state', () => {
  it('starts a fresh selection when additive mode is off', () => {
    expect(toggleIndexSelection([1, 3], 4, false)).toEqual([4])
  })

  it('adds and toggles vertices in additive mode', () => {
    expect(toggleIndexSelection([1], 3, true)).toEqual([1, 3])
    expect(toggleIndexSelection([1, 3], 1, true)).toEqual([3])
  })

  it('ignores invalid vertex indices', () => {
    const current = [2]
    expect(toggleIndexSelection(current, -1, true)).toBe(current)
    expect(toggleIndexSelection(current, 1.5, false)).toBe(current)
  })
})


const connectedMesh: MeshData = {
  name: 'selection-test',
  vertices: [[0,0,0],[1,0,0],[1,1,0],[0,1,0],[2,0,0],[2,1,0],[4,0,0],[5,0,0],[4,1,0]],
  edges: [[0,1],[1,2],[2,3],[3,0],[0,2],[1,4],[4,5],[5,2],[6,7],[7,8],[8,6]],
  faces: [
    { vertices:[0,1,2], uvs:[[0,0],[1,0],[1,1]], materialIndex:0 },
    { vertices:[0,2,3], uvs:[[0,0],[1,1],[0,1]], materialIndex:0 },
    { vertices:[1,4,5,2], uvs:[[0,0],[1,0],[1,1],[0,1]], materialIndex:0 },
    { vertices:[6,7,8], uvs:[[0,0],[1,0],[0,1]], materialIndex:0 },
  ],
}

describe('edge-connected face selection', () => {
  it('finds neighbors only through shared edges', () => {
    expect(getFaceNeighbors(connectedMesh)).toEqual([[1,2],[0],[0],[]])
  })
  it('grows one ring and filters invalid or duplicate indices', () => {
    expect(growFaceSelection(connectedMesh,[1,1,99,-1])).toEqual([0,1])
  })
  it('shrinks by removing selected boundary faces', () => {
    expect(shrinkFaceSelection(connectedMesh,[0,1])).toEqual([1])
  })
  it('preserves isolated faces during shrink', () => {
    expect(shrinkFaceSelection(connectedMesh,[3])).toEqual([3])
  })
  it('selects the complete edge-connected region', () => {
    expect(selectConnectedFaces(connectedMesh,[1])).toEqual([0,1,2])
    expect(selectConnectedFaces(connectedMesh,[1,3])).toEqual([0,1,2,3])
  })
  it('returns an empty result for invalid seeds', () => {
    expect(selectConnectedFaces(connectedMesh,[99,-1])).toEqual([])
  })
})

const quadStripMesh: MeshData = {
  name: 'quad-strip',
  vertices: [[0,0,0],[1,0,0],[0,1,0],[1,1,0],[0,2,0],[1,2,0]],
  edges: [[0,1],[1,3],[3,2],[2,0],[2,3],[3,5],[5,4],[4,2]],
  faces: [
    { vertices:[0,1,3,2], uvs:[[0,0],[1,0],[1,1],[0,1]], materialIndex:0 },
    { vertices:[2,3,5,4], uvs:[[0,0],[1,0],[1,1],[0,1]], materialIndex:0 },
  ],
}

describe('quad edge-loop selection', () => {
  it('walks through opposite edges across connected quads', async () => {
    const { getEdgeLoopSelection } = await import('./selection')
    expect(getEdgeLoopSelection(quadStripMesh, [0])).toEqual([0,4,6])
  })

  it('keeps valid seed edges and ignores invalid indices', async () => {
    const { getEdgeLoopSelection } = await import('./selection')
    expect(getEdgeLoopSelection(quadStripMesh, [0,0,99,-1])).toEqual([0,4,6])
    expect(getEdgeLoopSelection(quadStripMesh, [99,-1])).toEqual([])
  })

  it('stops when the opposite edge belongs to a non-quad face', async () => {
    const { getEdgeLoopSelection } = await import('./selection')
    const mesh: MeshData = {
      ...quadStripMesh,
      faces: [
        quadStripMesh.faces[0],
        { vertices:[2,3,5], uvs:[[0,0],[1,0],[1,1]], materialIndex:0 },
      ],
    }
    expect(getEdgeLoopSelection(mesh, [0])).toEqual([0,4])
  })
})
