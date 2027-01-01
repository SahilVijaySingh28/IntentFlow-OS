import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { fetchCustomers } from '../services/customer.service.js'
import { fetchProducts, fetchProduct } from '../services/product.service.js'
import { createOrder } from '../services/order.service.js'
import NewOrder from './NewOrder.jsx'

vi.mock('../services/customer.service.js', () => ({ fetchCustomers: vi.fn() }))
vi.mock('../services/product.service.js', () => ({ fetchProducts: vi.fn(), fetchProduct: vi.fn() }))
vi.mock('../services/order.service.js', () => ({ createOrder: vi.fn() }))

const product = { id: 'p1', name: 'Adapter', sku: 'AC-001', stock: 3, expectedVersion: 2, pricePaise: 1234 }
const customer = { id: 'c1', name: 'Test buyer', customerCode: 'IFC-001', city: 'Delhi' }
const button = (name) => screen.getByRole('button', { name })
const fill = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

beforeEach(() => {
  vi.resetAllMocks()
  HTMLDialogElement.prototype.showModal ??= function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close ??= function () {
    this.open = false
  }
  fetchCustomers.mockResolvedValue({ customers: [customer] })
  fetchProducts.mockResolvedValue({ products: [product, { ...product, id: 'p2', name: 'Sold out', stock: 0 }] })
})

async function open() {
  const onSaved = vi.fn()
  render(
    <MemoryRouter initialEntries={['/orders']}>
      <NewOrder onClose={vi.fn()} onSaved={onSaved} />
    </MemoryRouter>,
  )
  fireEvent.click(await screen.findByRole('button', { name: /Test buyer/ }))
  fireEvent.click(await screen.findByRole('button', { name: /Adapter/ }))
  fill('Payment method', 'upi')
  return onSaved
}

it('blocks invalid quantities, duplicates, unavailable items and excessive discounts', async () => {
  await open()
  expect(button(/Sold out/)).toBeDisabled()
  expect(button(/Adapter.*Added/)).toBeDisabled()
  for (const value of ['0', '4', '']) {
    fill('Quantity for Adapter', value)
    expect(button('Review order')).toBeDisabled()
  }
  fill('Quantity for Adapter', '3')
  expect(button('Increase Adapter')).toBeDisabled()
  fireEvent.click(screen.getByText('Discount, shipping and tax'))
  fill('Discount (₹)', '40')
  expect(screen.getByRole('alert')).toHaveTextContent('discount cannot exceed')
  fill('Discount (₹)', '0.012')
  expect(button('Review order')).toBeDisabled()
  fill('Discount (₹)', '0.01')
  expect(button('Review order')).toBeEnabled()
  fireEvent.click(button('Remove Adapter'))
  expect(button('Review order')).toBeDisabled()
  expect(createOrder).not.toHaveBeenCalled()
})

it('shows exact totals and only submits after review, with the same key on retry', async () => {
  const onSaved = await open()
  fireEvent.click(button('Increase Adapter'))
  fireEvent.click(screen.getByText('Discount, shipping and tax'))
  fill('Discount (₹)', '0.25')
  fill('Shipping (₹)', '1')
  fill('Tax (₹)', '0.22')
  fireEvent.click(button('Review order'))
  expect(screen.getByText('₹25.65')).toBeInTheDocument()
  expect(createOrder).not.toHaveBeenCalled()
  createOrder.mockRejectedValueOnce(new Error('Offline')).mockResolvedValueOnce({ id: 'order' })
  fireEvent.click(button('Create order'))
  await screen.findByRole('alert')
  fireEvent.click(button('Create order'))
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ id: 'order' }))
  const first = createOrder.mock.calls[0][0]
  expect(first).toEqual({
    customerId: 'c1',
    paymentMethod: 'upi',
    idempotencyKey: expect.any(String),
    items: [{ productId: 'p1', quantity: 2, expectedVersion: 2 }],
    discountPaise: 25,
    shippingPaise: 100,
    taxPaise: 22,
  })
  expect(createOrder.mock.calls[1][0]).toEqual(first)
})

it('requires a new review after a price change', async () => {
  await open()
  createOrder.mockRejectedValueOnce({
    response: {
      status: 409,
      data: {
        code: 'PRODUCT_STATE_CONFLICT',
        message: 'Price changed.',
        details: { productId: 'p1' },
      },
    },
  })
  fetchProduct.mockResolvedValue({ ...product, expectedVersion: 3, pricePaise: 1531 })
  fireEvent.click(button('Review order'))
  fireEvent.click(button('Create order'))
  expect(await screen.findByRole('alert')).toHaveTextContent('refreshed')
  expect(screen.queryByRole('button', { name: 'Create order' })).not.toBeInTheDocument()
  fireEvent.click(button('Review order'))
  expect(screen.getAllByText('₹15.31').length).toBeGreaterThan(0)
  expect(createOrder).toHaveBeenCalledTimes(1)
})
