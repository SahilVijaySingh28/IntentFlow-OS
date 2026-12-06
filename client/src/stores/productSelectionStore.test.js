import { beforeEach, describe, expect, it } from 'vitest'
import { useProductSelectionStore } from './productSelectionStore.js'

describe('product selection state', () => {
  beforeEach(() => useProductSelectionStore.getState().clearSelection())

  it('selects up to five products and clears protected state', () => {
    const store = useProductSelectionStore.getState()
    for (const id of ['p1', 'p2', 'p3', 'p4', 'p5', 'p6']) store.toggleSelected(id)
    expect(useProductSelectionStore.getState().selectedIds.size).toBe(5)
    useProductSelectionStore.getState().clearSelection()
    expect(useProductSelectionStore.getState().selectedIds.size).toBe(0)
  })

  it('toggles a selected product off', () => {
    useProductSelectionStore.getState().toggleSelected('p1')
    useProductSelectionStore.getState().toggleSelected('p1')
    expect(useProductSelectionStore.getState().selectedIds.has('p1')).toBe(false)
  })
})
