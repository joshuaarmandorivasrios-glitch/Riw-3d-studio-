import { describe, expect, it } from 'vitest'
import { toggleIndexSelection } from './selection'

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
