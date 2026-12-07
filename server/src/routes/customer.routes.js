import { Router } from 'express'
import { authenticate } from '../middleware/authenticate.js'
import { requirePermissions } from '../middleware/authorize.js'
import { validateRequest } from '../middleware/validate.js'
import {
  customerRead, customerOrdersRead, customerActivityRead, customerCompare,
  customerCreate, customerUpdate, customerStatus,
} from '../policies/customer.policy.js'
import {
  customerIdParams, customerListSchema, customerOrdersSchema, customerActivitySchema,
  customerCompareSchema, customerCreateSchema, customerUpdateSchema, customerStatusSchema,
} from '../validators/customer.validators.js'
import {
  getCustomers, getCustomer, getOrders, getActivity, postComparison, postCustomer,
  patchCustomer, patchCustomerStatus,
} from '../controllers/customer.controller.js'

const router = Router()
const id = validateRequest(customerIdParams, 'params')

router.use(authenticate)
router.get('/', requirePermissions(...customerRead), validateRequest(customerListSchema, 'query'), getCustomers)
router.post('/', requirePermissions(...customerCreate), validateRequest(customerCreateSchema), postCustomer)
router.post('/compare', requirePermissions(...customerCompare), validateRequest(customerCompareSchema), postComparison)
router.get('/:id', requirePermissions(...customerRead), id, getCustomer)
router.get('/:id/orders', requirePermissions(...customerOrdersRead), id, validateRequest(customerOrdersSchema, 'query'), getOrders)
router.get('/:id/activity', requirePermissions(...customerActivityRead), id, validateRequest(customerActivitySchema, 'query'), getActivity)
router.patch('/:id', requirePermissions(...customerUpdate), id, validateRequest(customerUpdateSchema), patchCustomer)
router.patch('/:id/status', requirePermissions(...customerStatus), id, validateRequest(customerStatusSchema), patchCustomerStatus)

export default router
