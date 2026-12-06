import { create } from 'zustand'

export const useProductSelectionStore = create((set, get) => ({
  selectedIds: new Set(),
  comparisonOpen: false,
  toggleSelected: (id) => set((state) => {
    const next = new Set(state.selectedIds)
    if (next.has(id)) next.delete(id)
    else if (next.size < 5) next.add(id)
    return { selectedIds: next }
  }),
  clearSelection: () => set({ selectedIds: new Set(), comparisonOpen: false }),
  setSelectedIds: (ids) => set({ selectedIds: new Set(ids.slice(0, 5)) }),
  setComparisonOpen: (comparisonOpen) => set({ comparisonOpen }),
  selectedCount: () => get().selectedIds.size,
}))
