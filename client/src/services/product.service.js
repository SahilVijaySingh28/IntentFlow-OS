import { api } from './api.js'

export async function createProduct(input, signal) {
  const response = await api.post('/products', input, { signal })
  return response.data.data.product
}

export async function editProduct(id, input, signal) {
  const response = await api.patch(`/products/${id}`, input, { signal })
  return response.data.data.product
}

export async function fetchProducts(params, signal) {
  const cleanParams = Object.fromEntries(Object.entries(params || {}).filter(([, value]) => value !== '' && value !== null && value !== undefined))
  const response = await api.get('/products', { params: cleanParams, signal })
  return response.data.data
}

export async function fetchProduct(productId, signal) {
  const response = await api.get(`/products/${productId}`, { signal })
  return response.data.data.product
}

export async function compareProducts(productIds, signal) {
  const response = await api.post('/products/compare', { productIds }, { signal })
  return response.data.data
}

export async function updateProductStock(productId, input) {
  const response = await api.patch(`/products/${productId}/stock`, input)
  return response.data.data
}
