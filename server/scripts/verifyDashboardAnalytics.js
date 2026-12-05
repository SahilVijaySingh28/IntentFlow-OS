import fs from 'node:fs'

const env = Object.fromEntries(
  fs.readFileSync('.env', 'utf8').split(/\r?\n/)
    .filter((line) => line.includes('='))
    .map((line) => { const separator = line.indexOf('='); return [line.slice(0, separator), line.slice(separator + 1).trim()] }),
)

const roles = ['admin', 'manager', 'employee']
const ranges = [
  ['all_time', null, null],
  ['last_30_days', null, null],
  ['last_7_days', null, null],
  ['last_month', null, null],
  ['custom', '2026-11-01', '2026-11-30'],
]

for (const role of roles) {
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

  for (const [range, startDate, endDate] of ranges) {
    const params = new URLSearchParams({ range })
    if (range === 'custom') {
      params.set('startDate', startDate)
      params.set('endDate', endDate)
    }
    const response = await fetch(`http://localhost:5000/api/dashboard/overview?${params}`, {
      headers: { authorization: `Bearer ${loginBody.data.accessToken}` },
    })
    const body = await response.json()
    if (!response.ok) {
      console.log(JSON.stringify({ role, range, status: response.status, code: body.code }))
      continue
    }
    console.log(JSON.stringify({
      role,
      range,
      status: response.status,
      totalOrders: body.data.summary.orders?.total ?? null,
      realizedSalesPaise: body.data.summary.sales?.realizedSalesPaise ?? null,
      failed: body.data.summary.orders?.statuses?.failed ?? null,
      inventory: body.data.summary.inventory,
      omitted: body.data.omittedSections,
      topCount: body.data.topProducts.length,
      recentCount: body.data.recentOrders.length,
    }))
  }
}
