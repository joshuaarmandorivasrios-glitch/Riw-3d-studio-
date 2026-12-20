/** Toggle a mesh vertex in the current selection. Non-additive input starts a fresh selection. */
export function toggleIndexSelection(current: number[], index: number, additive: boolean): number[] {
  if (!Number.isInteger(index) || index < 0) return current
  if (!additive) return [index]
  return current.includes(index) ? current.filter(value => value !== index) : [...current, index]
}
