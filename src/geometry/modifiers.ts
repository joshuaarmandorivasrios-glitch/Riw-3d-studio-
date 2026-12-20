import type { Vec3 } from './mesh'

export type ArrayModifier = {
  id: string
  type: 'array'
  enabled: boolean
  count: number
  axis: 'x' | 'y' | 'z'
  offset: number
}

export type ObjectModifier = ArrayModifier

const axisIndex: Record<ArrayModifier['axis'], 0 | 1 | 2> = { x: 0, y: 1, z: 2 }

/**
 * Evaluate the non-destructive object modifier stack as local-space instance
 * offsets. Each Array modifier expands every instance produced before it.
 */
export function evaluateModifierOffsets(modifiers: readonly ObjectModifier[] = []): Vec3[] {
  let offsets: Vec3[] = [[0, 0, 0]]
  if (modifiers.length > 8) throw new Error('Modifier stack supports at most 8 modifiers')
  for (const modifier of modifiers) {
    if (!modifier || typeof modifier.id !== 'string' || !modifier.id || modifier.type !== 'array' || typeof modifier.enabled !== 'boolean') throw new Error('Invalid modifier data')
    if (!['x', 'y', 'z'].includes(modifier.axis)) throw new Error('Invalid array axis')
    if (!modifier.enabled) continue
    if (!Number.isInteger(modifier.count) || modifier.count < 1 || modifier.count > 100) {
      throw new Error('Array count must be an integer from 1 to 100')
    }
    if (!Number.isFinite(modifier.offset) || Math.abs(modifier.offset) > 1000) {
      throw new Error('Array offset must be finite and within ±1000')
    }
    const axis = axisIndex[modifier.axis]
    const next: Vec3[] = []
    for (let index = 0; index < modifier.count; index++) {
      for (const current of offsets) {
        const offset: Vec3 = [...current]
        offset[axis] += index * modifier.offset
        next.push(offset)
        if (next.length > 10000) throw new Error('Modifier stack exceeds 10000 instances')
      }
    }
    offsets = next
  }
  return offsets
}
