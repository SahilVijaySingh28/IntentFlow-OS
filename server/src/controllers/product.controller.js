import * as productService from '../services/product.service.js'

export async function getProducts(request, response, next) {
  try {
    const data = await productService.listProducts(request.validatedQuery, request.auth)
    response.status(200).json({ success: true, data })
  } catch (error) { next(error) }
}

export async function getProduct(request, response, next) {
  try {
    const data = await productService.getProductById(request.params.id, request.auth)
    response.status(200).json({ success: true, data: { product: data } })
  } catch (error) { next(error) }
}

export async function compareProducts(request, response, next) {
  try {
    const data = await productService.compareProducts(request.body.productIds, request.auth)
    response.status(200).json({ success: true, data })
  } catch (error) { next(error) }
}

export async function updateStock(request, response, next) {
  try {
    const data = await productService.updateProductStock(request.params.id, request.body, request.auth)
    response.status(200).json({ success: true, data })
  } catch (error) { next(error) }
}
