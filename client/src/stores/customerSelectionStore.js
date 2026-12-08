import { create } from 'zustand'
import { isRecordId } from '../engine/workspaceRoutes.js'

export const useCustomerSelectionStore = create((set) => ({
  selectedIds: [],
  toggleSelected: (id) => set(({ selectedIds }) => {
    if (!isRecordId(id)) return { selectedIds }
    const normalized = id.toLowerCase()
    if (selectedIds.includes(normalized)) return { selectedIds: selectedIds.filter((value) => value !== normalized) }
    return { selectedIds: selectedIds.length < 5 ? [...selectedIds, normalized] : selectedIds }
  }),
  clearSelection: () => set({ selectedIds: [] }),
}))
