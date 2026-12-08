import AppError from '../utils/AppError.js'

export function selectRankedProducts(snapshot, count) {
  if (snapshot.query.investigationType !== 'product_performance' || snapshot.query.filters.rankBy !== 'merchandiseSalesPaise') throw new AppError(400, 'SELECTION_TYPE_INVALID', 'This selection requires merchandise sales rankings.')
  const rows = snapshot.tables.find((table) => table.key === 'productPerformance')?.rows || []
  if (!Number.isInteger(count) || count < 2 || count > 5 || rows.length < count) throw new AppError(409, 'SELECTION_CARDINALITY', 'The verified result has too few products for the requested comparison.')
  if (rows[count] && rows[count - 1].merchandiseSalesPaise === rows[count].merchandiseSalesPaise) throw new AppError(409, 'SELECTION_AMBIGUOUS', 'Products tie at the selection boundary. Select the products explicitly.')
  const productIds = rows.slice(0, count).map((row) => row.productId)
  if (new Set(productIds).size !== count) throw new AppError(409, 'SELECTION_AMBIGUOUS', 'Comparison requires distinct products.')
  return { productIds }
}
