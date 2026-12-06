import { describe, expect, it } from 'vitest'
import { canTransition, getAvailableTransitions } from './orderTransitions.js'
import { orderListQuerySchema } from '../validators/order.validators.js'

describe('order status transitions', () => {
  it('normalizes blank optional order query parameters', () => {
    const parsed = orderListQuerySchema.safeParse({ page:'1', limit:'20', search:'', status:'', paymentStatus:'', failureCode:'', range:'', startDate:'', endDate:'', sortBy:'orderDate', sortOrder:'desc' })
    expect(parsed.success).toBe(true)
  })

  it('allows the fulfillment sequence', () => {
    expect(canTransition('pending', 'confirmed')).toBe(true)
    expect(canTransition('confirmed', 'processing')).toBe(true)
    expect(canTransition('processing', 'shipped')).toBe(true)
    expect(canTransition('shipped', 'delivered')).toBe(true)
  })

  it('blocks reopened terminal states', () => {
    expect(canTransition('delivered', 'processing')).toBe(false)
    expect(canTransition('failed', 'pending')).toBe(false)
    expect(canTransition('cancelled', 'confirmed')).toBe(false)
  })

  it('does not allow cancellation through general status transitions', () => {
    expect(getAvailableTransitions('pending')).toContain('confirmed')
    expect(canTransition('pending', 'cancelled')).toBe(false)
  })
})
