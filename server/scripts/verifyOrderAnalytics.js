import fs from 'node:fs'

const env = Object.fromEntries(
  fs.readFileSync('.env', 'utf8').split(/\r?\n/)
    .filter((line) => line.includes('='))
    .map((line) => { const separator = line.indexOf('='); return [line.slice(0, separator), line.slice(separator + 1).trim()] }),
)

for (const role of ['admin', 'manager', 'employee']) {
  const login = await fetch('http://localhost:5000/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: `${role}@intentflow.example`, password: env[`SEED_${role.toUpperCase()}_PASSWORD`] }),
  })
  const loginBody = await login.json()
  if (!login.ok) {
    console.log(JSON.stringify({ role, login: login.status }))
    continue
  }
  const auth = { authorization: `Bearer ${loginBody.data.accessToken}` }

  const allResponse = await fetch('http://localhost:5000/api/orders?limit=1', { headers: auth })
  const allBody = await allResponse.json()
  if (allResponse.ok && allBody.data.orders[0]) {
    const orderId = allBody.data.orders[0].id
    const detailResponse = await fetch(`http://localhost:5000/api/orders/${orderId}`, { headers: auth })
    const detailBody = await detailResponse.json()
    if (detailResponse.ok) {
      const hasEmail = Boolean(detailBody.data.order.customer?.email)
      console.log(JSON.stringify({ role, detailStatus: detailResponse.status, customerEmailReturned: hasEmail }))
    }
    if (role === 'employee') {
      const updateResponse = await fetch(`http://localhost:5000/api/orders/${orderId}/status`, { method: 'PATCH', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ status: 'processing', expectedVersion: detailBody.data?.order?.expectedVersion ?? 0 }) })
      const updateBody = await updateResponse.json()
      console.log(JSON.stringify({ role, mutation: 'status', status: updateResponse.status, code: updateBody.code }))
    }
    if (role === 'manager') {
      const cancelResponse = await fetch(`http://localhost:5000/api/orders/${orderId}/cancel`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ reason: 'Live permission verification', expectedVersion: detailBody.data?.order?.expectedVersion ?? 0 }) })
      const cancelBody = await cancelResponse.json()
      console.log(JSON.stringify({ role, mutation: 'cancel', status: cancelResponse.status, code: cancelBody.code }))
    }
  }

  for (const params of ['limit=1', 'status=failed&limit=20', 'status=failed&failureCode=INSUFFICIENT_STOCK&limit=20']) {
    const response = await fetch(`http://localhost:5000/api/orders?${params}`, { headers: auth })
    const body = await response.json()
    if (!response.ok) {
      console.log(JSON.stringify({ role, params, status: response.status, code: body.code }))
    } else {
      console.log(JSON.stringify({ role, params, status: response.status, totalRecords: body.data.pagination.totalRecords, returned: body.data.orders.length, failedSummary: body.data.summary.matchingFailedOrders }))
    }
  }
}
