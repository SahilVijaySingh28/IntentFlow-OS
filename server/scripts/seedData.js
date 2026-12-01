import crypto from 'node:crypto'
import mongoose from 'mongoose'

export const BUSINESS_TIME_ZONE = 'Asia/Kolkata'
export const SEED_NAME = 'intentflow-os-step4-v1'
export const DEFAULT_SEED_REFERENCE_TIMESTAMP = '2026-12-01T18:29:59.000Z'

function mulberry32(seed) {
  let value = seed >>> 0
  return () => {
    value += 0x6d2b79f5
    let result = value
    result = Math.imul(result ^ (result >>> 15), result | 1)
    result ^= result + Math.imul(result ^ (result >>> 7), result | 61)
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296
  }
}

function stableObjectId(namespace, key) {
  const hex = crypto.createHash('sha1').update(`${namespace}:${key}`).digest('hex').slice(0, 24)
  return new mongoose.Types.ObjectId(hex)
}

function rupeesToPaise(rupees) {
  return Math.round(rupees * 100)
}

export function generateProducts(random = mulberry32(20261201), count = 50) {
  const categories = [
    ['Electronics', ['Smart Display', 'Portable Projector', 'Mini Speaker', 'Power Station']],
    ['Computer Accessories', ['Mechanical Keyboard', 'Ergonomic Mouse', 'USB-C Hub', 'Laptop Stand']],
    ['Mobile Accessories', ['Wireless Charger', 'Phone Case', 'Magnetic Mount', 'Power Bank']],
    ['Office Supplies', ['Wireless Scanner', 'Label Printer', 'Document Organizer', 'Desk Lamp']],
    ['Home Appliances', ['Air Purifier', 'Electric Kettle', 'Induction Plate', 'Hand Blender']],
    ['Audio Devices', ['Over-Ear Headphones', 'Wireless Earbuds', 'Studio Mic', 'Soundbar']],
  ]
  const brands = ['Nexora', 'Kavya', 'Varta', 'Aster', 'Orbiton', 'Indigo Labs']

  return Array.from({ length: count }, (_, index) => {
    const [category, names] = categories[index % categories.length]
    const name = `${brands[index % brands.length]} ${names[index % names.length]} ${String(index + 1).padStart(2, '0')}`
    const price = 499 + random() * 15000
    const cost = price * (0.55 + random() * 0.25)
    let stock = 12 + Math.floor(random() * 80)

    if (index < 5) stock = 0
    else if (index < 15) stock = 1 + (index % 5)
    else if (index === 15 || index === 16) stock = 10

    const seedKey = `${SEED_NAME}-product-${String(index + 1).padStart(3, '0')}`
    return {
      _id: stableObjectId('product', seedKey),
      name,
      sku: `IF-${category.replaceAll(' ', '').slice(0, 3).toUpperCase()}-${String(index + 1).padStart(4, '0')}`,
      description: `Synthetic ${category.toLowerCase()} product for IntentFlow OS demonstrations.`,
      category,
      brand: brands[index % brands.length],
      pricePaise: rupeesToPaise(price),
      costPricePaise: rupeesToPaise(cost),
      stock,
      reorderLevel: index < 15 ? 10 : 8,
      status: index >= 47 ? (index === 47 ? 'inactive' : 'discontinued') : 'active',
      imageUrl: undefined,
      supplier: { name: `Synthetic ${brands[index % brands.length]} Supply`, code: `SUP-${String(index % 10 + 1).padStart(2, '0')}` },
      seedKey,
    }
  })
}

export function generateCustomers(random = mulberry32(20261202), count = 40) {
  const names = ['Aarav Shah', 'Diya Mehta', 'Vihaan Rao', 'Anaya Iyer', 'Kabir Nair', 'Saanvi Verma', 'Arjun Das', 'Ishita Kapoor', 'Reyansh Bose', 'Mira Joshi']
  const locations = [
    ['Mumbai', 'Maharashtra'], ['Pune', 'Maharashtra'], ['Delhi', 'Delhi'], ['Bengaluru', 'Karnataka'],
    ['Hyderabad', 'Telangana'], ['Chennai', 'Tamil Nadu'], ['Kolkata', 'West Bengal'], ['Ahmedabad', 'Gujarat'],
    ['Jaipur', 'Rajasthan'], ['Lucknow', 'Uttar Pradesh'],
  ]
  const earliest = Date.UTC(2024, 0, 1)
  const latest = Date.UTC(2026, 10, 30)

  return Array.from({ length: count }, (_, index) => {
    const [city, state] = locations[index % locations.length]
    const seedKey = `${SEED_NAME}-customer-${String(index + 1).padStart(3, '0')}`
    const customerSince = new Date(earliest + Math.floor(random() * (latest - earliest)))
    return {
      _id: stableObjectId('customer', seedKey),
      name: `${names[index % names.length]} ${String(index + 1).padStart(2, '0')}`,
      email: `customer${String(index + 1).padStart(3, '0')}@example.com`,
      phone: `+91-90000-${String(10000 + index).padStart(5, '0')}`,
      customerCode: `IFC-${String(index + 1).padStart(4, '0')}`,
      city,
      state,
      country: 'India',
      status: index === 39 ? 'inactive' : 'active',
      customerSince,
      seedKey,
    }
  })
}

export function generateOrders(products, customers, random = mulberry32(20261203), count = 300, referenceTimestamp = DEFAULT_SEED_REFERENCE_TIMESTAMP) {
  const failureCodes = ['PAYMENT_TIMEOUT', 'PAYMENT_DECLINED', 'INSUFFICIENT_STOCK', 'INVALID_ADDRESS', 'SERVICE_UNAVAILABLE', 'UNKNOWN_ERROR']
  const failureReasons = {
    PAYMENT_TIMEOUT: 'Synthetic payment gateway timed out.',
    PAYMENT_DECLINED: 'Synthetic issuer declined the payment.',
    INSUFFICIENT_STOCK: 'Synthetic stock reservation was insufficient.',
    INVALID_ADDRESS: 'Synthetic delivery address could not be validated.',
    SERVICE_UNAVAILABLE: 'Synthetic fulfillment service was unavailable.',
    UNKNOWN_ERROR: 'Synthetic payment processing error.',
  }
  const seedDate = new Date(referenceTimestamp).getTime()
  if (!Number.isFinite(seedDate)) throw new Error('Invalid seed reference timestamp')

  return Array.from({ length: count }, (_, index) => {
    const isFailed = index < 40
    const ageDays = Math.floor(random() * 90)
    const rawOrderDate = seedDate - ageDays * 24 * 60 * 60 * 1000
    const orderDate = new Date(Math.min(rawOrderDate, seedDate))
    const customer = customers[index % customers.length]
    const itemCount = 1 + Math.floor(random() * 3)
    const items = []

    for (let itemIndex = 0; itemIndex < itemCount; itemIndex += 1) {
      const product = products[(index * 7 + itemIndex * 11) % products.length]
      const quantity = 1 + Math.floor(random() * 3)
      items.push({
        productId: product._id,
        productName: product.name,
        sku: product.sku,
        quantity,
        unitPricePaise: product.pricePaise,
        unitCostPaise: product.costPricePaise,
        lineTotalPaise: quantity * product.pricePaise,
      })
    }

    const subtotalPaise = items.reduce((sum, item) => sum + item.lineTotalPaise, 0)
    const taxPaise = Math.round(subtotalPaise * 0.18)
    const shippingPaise = subtotalPaise > 500000 ? 0 : 9900
    const discountPaise = index % 11 === 0 ? Math.round(subtotalPaise * 0.05) : 0
    const totalAmountPaise = subtotalPaise + taxPaise + shippingPaise - discountPaise

    let status
    let paymentStatus
    let completedAt
    let cancelledAt
    let failureCode
    let failureReason

    if (isFailed) {
      status = 'failed'
      paymentStatus = index % 3 === 0 ? 'pending' : 'failed'
      failureCode = failureCodes[index % failureCodes.length]
      failureReason = failureReasons[failureCode]
    } else {
      const statusIndex = index % 10
      if (statusIndex === 0) {
        status = 'pending'
        paymentStatus = 'pending'
      } else if (statusIndex === 1) {
        status = 'confirmed'
        paymentStatus = 'paid'
      } else if (statusIndex === 2) {
        status = 'processing'
        paymentStatus = 'paid'
      } else if (statusIndex === 3) {
        status = 'shipped'
        paymentStatus = 'paid'
      } else if (statusIndex === 4 || statusIndex === 5) {
        status = 'cancelled'
        paymentStatus = index % 2 === 0 ? 'refunded' : 'paid'
        cancelledAt = new Date(Math.min(orderDate.getTime() + (1 + index % 3) * 24 * 60 * 60 * 1000, seedDate))
      } else {
        status = 'delivered'
        paymentStatus = 'paid'
        completedAt = new Date(Math.min(orderDate.getTime() + (2 + index % 5) * 24 * 60 * 60 * 1000, seedDate))
      }
    }

    const paymentMethods = ['upi', 'card', 'net_banking', 'cash_on_delivery', 'wallet']
    const seedKey = `${SEED_NAME}-order-${String(index + 1).padStart(4, '0')}`

    return {
      _id: stableObjectId('order', seedKey),
      orderNumber: `IFO-${String(index + 1).padStart(6, '0')}`,
      customerId: customer._id,
      items,
      subtotalPaise,
      taxPaise,
      discountPaise,
      shippingPaise,
      totalAmountPaise,
      status,
      paymentStatus,
      paymentMethod: paymentMethods[index % paymentMethods.length],
      failureCode,
      failureReason,
      orderDate,
      completedAt,
      cancelledAt,
      seedKey,
    }
  })
}

export function generateSeedData(referenceTimestamp = DEFAULT_SEED_REFERENCE_TIMESTAMP) {
  const products = generateProducts()
  const customers = generateCustomers()
  const orders = generateOrders(products, customers, mulberry32(20261203), 300, referenceTimestamp)
  return { products, customers, orders }
}
