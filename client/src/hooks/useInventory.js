import { fetchProducts, fetchProduct } from '../services/product.service.js'
import { useProductSelectionStore } from '../stores/productSelectionStore.js'
import { useWorkspaceList } from './useWorkspaceList.js'

const defaults = { search: '', category: '', status: '', stockStatus: '', minPricePaise: '', maxPricePaise: '', page: 1, limit: 20, sortBy: 'name', sortOrder: 'asc' }

export function useInventory() {
  const clearSelection = useProductSelectionStore((state) => state.clearSelection)
  return useWorkspaceList('/inventory', fetchProducts, defaults, 'productId', fetchProduct, clearSelection)
}
