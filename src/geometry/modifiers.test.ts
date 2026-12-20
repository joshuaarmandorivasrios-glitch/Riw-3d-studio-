import { describe, expect, it } from 'vitest'
import { evaluateModifierOffsets, type ArrayModifier } from './modifiers'

const array = (overrides: Partial<ArrayModifier> = {}): ArrayModifier => ({
  id: 'array-1', type: 'array', enabled: true, count: 3, axis: 'x', offset: 2, ...overrides,
})

describe('non-destructive modifier evaluation', () => {
  it('creates the requested array instances along the chosen local axis', () => {
    expect(evaluateModifierOffsets([array()])).toEqual([[0,0,0],[2,0,0],[4,0,0]])
    expect(evaluateModifierOffsets([array({ axis: 'z', offset: -1 })])).toEqual([[0,0,0],[0,0,-1],[0,0,-2]])
  })

  it('skips disabled modifiers and keeps the source instance', () => {
    expect(evaluateModifierOffsets([array({ enabled: false })])).toEqual([[0,0,0]])
  })

  it('composes multiple modifiers as a cartesian stack', () => {
    expect(evaluateModifierOffsets([
      array({ count: 2, axis: 'x', offset: 3 }),
      array({ id: 'array-2', count: 2, axis: 'z', offset: 4 }),
    ])).toEqual([[0,0,0],[3,0,0],[0,0,4],[3,0,4]])
  })

  it('rejects unsafe counts, offsets and excessive evaluated instances', () => {
    expect(() => evaluateModifierOffsets([array({ count: 0 })])).toThrow('integer from 1 to 100')
    expect(() => evaluateModifierOffsets([array({ offset: Number.NaN })])).toThrow('finite')
    expect(() => evaluateModifierOffsets([array({ enabled: false, count: 0 })])).toThrow('integer from 1 to 100')
    expect(() => evaluateModifierOffsets([array({ count: 100 }), array({ id: 'second', count: 100 })])).toThrow('2000')
  })
})
