import { Router } from 'express'
import { authenticate } from '../middleware/authenticate.js'
import { requirePermissions } from '../middleware/authorize.js'
import { validateRequest } from '../middleware/validate.js'
import { orderListQuerySchema, orderStatusSchema, orderCancelSchema, orderCreateSchema } from '../validators/order.validators.js'
import { getOrders, getOrder, patchOrderStatus, postOrderCancellation, postOrder } from '../controllers/order.controller.js'

const router = Router()

router.post('/', authenticate, requirePermissions('orders:create', 'orders:read', 'customers:read', 'inventory:read'),
  validateRequest(orderCreateSchema), postOrder)
router.get('/', authenticate, requirePermissions('orders:read'), validateRequest(orderListQuerySchema, 'query'), getOrders)
router.get('/:id', authenticate, requirePermissions('orders:read'), getOrder)
router.patch('/:id/status', authenticate, requirePermissions('orders:update'), validateRequest(orderStatusSchema), patchOrderStatus)
router.post('/:id/cancel', authenticate, requirePermissions('orders:cancel'), validateRequest(orderCancelSchema), postOrderCancellation)

export default router
