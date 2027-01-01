import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import ProductEditor from './ProductEditor.jsx'
import { createProduct, editProduct } from '../services/product.service.js'

vi.mock('../services/product.service.js', () => ({
  createProduct: vi.fn(),
  editProduct: vi.fn(),
}))

const product = {
  id: 'product-1',
  sku: 'KB-1',
  name: 'Keyboard',
  category: 'Accessories',
  description: 'Wireless keyboard',
  pricePaise: 49995,
  stock: 6,
  reorderLevel: 4,
  expectedVersion: 7,
}

beforeEach(() => {
  vi.resetAllMocks()
  HTMLDialogElement.prototype.showModal ??= function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close ??= function () {
    this.open = false
  }
})

function fill(label, value) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

function click(name) {
  fireEvent.click(screen.getByRole('button', { name }))
}

it('validates decimal amounts, previews exact paise and keeps form values after a duplicate SKU', async () => {
  createProduct
    .mockRejectedValueOnce({
      response: {
        status: 409,
        data: {
          code: 'SKU_ALREADY_EXISTS',
          message: 'SKU already taken.',
        },
      },
    })
    .mockResolvedValueOnce(product)
  const onSaved = vi.fn()
  render(<ProductEditor onSaved={onSaved} />)
  fill('Product name', 'Keyboard')
  fill('SKU', 'kb-2')
  fill('Category', 'Accessories')
  fill('Description', 'Wireless keyboard')
  fill('Selling price (₹)', '499.955')
  fill('Unit cost (₹)', '290.05')
  fill('Opening stock', '0')
  fill('Reorder level', '4')
  click('Review changes')
  expect(screen.getByRole('alert')).toHaveTextContent('two decimal places')
  fill('Selling price (₹)', '499.95')
  click('Review changes')
  expect(createProduct).not.toHaveBeenCalled()
  click('Create product')
  expect(await screen.findByRole('alert')).toHaveTextContent('SKU already taken')
  expect(screen.getByLabelText('Product name')).toHaveValue('Keyboard')
  fill('SKU', 'kb-1')
  click('Review changes')
  click('Create product')
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(product))
  expect(createProduct).toHaveBeenLastCalledWith(
    expect.objectContaining({
      sku: 'KB-1',
      pricePaise: 49995,
      costPricePaise: 29005,
      stock: 0,
    }),
    expect.any(AbortSignal),
  )
})

it('edits only changed fields and offers reload after a conflict', async () => {
  const onReload = vi.fn()
  editProduct.mockRejectedValueOnce({
    response: {
      status: 409,
      data: {
        code: 'PRODUCT_STATE_CONFLICT',
        message: 'Reload to continue.',
      },
    },
  })
  render(<ProductEditor product={product} onReload={onReload} />)
  expect(screen.queryByLabelText('SKU')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Opening stock')).not.toBeInTheDocument()
  click('Review changes')
  expect(screen.getByRole('alert')).toHaveTextContent('Make a change')
  fill('Reorder level', '6')
  click('Review changes')
  click('Save changes')
  expect(await screen.findByRole('alert')).toHaveTextContent('Reload to continue')
  expect(editProduct).toHaveBeenCalledWith(
    product.id,
    { expectedVersion: 7, reorderLevel: 6 },
    expect.any(AbortSignal),
  )
  click('Reload product')
  expect(onReload).toHaveBeenCalledOnce()
})
