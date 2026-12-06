import { Router } from 'express'
import { authenticate } from '../middleware/authenticate.js'
import { requirePermissions } from '../middleware/authorize.js'
import { validateRequest } from '../middleware/validate.js'
import { productListQuerySchema, productCompareSchema, productStockSchema } from '../validators/product.validators.js'
import { getProducts, getProduct, compareProducts, updateStock } from '../controllers/product.controller.js'

const router = Router()

router.get('/', authenticate, requirePermissions('inventory:read'), validateRequest(productListQuerySchema, 'query'), getProducts)
router.post('/compare', authenticate, requirePermissions('inventory:read', 'inventory:compare'), validateRequest(productCompareSchema), compareProducts)
router.get('/:id', authenticate, requirePermissions('inventory:read'), getProduct)
router.patch('/:id/stock', authenticate, requirePermissions('inventory:update'), validateRequest(productStockSchema), updateStock)

export default router
