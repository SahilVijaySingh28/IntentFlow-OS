import fs from 'node:fs'

const text = fs.readFileSync('.env', 'utf8')
const env = Object.fromEntries(
  text
    .split(/\r?\n/)
    .filter((line) => line.includes('='))
    .map((line) => {
      const separator = line.indexOf('=')
      return [line.slice(0, separator), line.slice(separator + 1).trim()]
    }),
)

const cases = [
  ['admin', 'admin@intentflow.example', env.SEED_ADMIN_PASSWORD],
  ['manager', 'manager@intentflow.example', env.SEED_MANAGER_PASSWORD],
  ['employee', 'employee@intentflow.example', env.SEED_EMPLOYEE_PASSWORD],
]

const results = []
for (const [role, email, password] of cases) {
  const login = await fetch('http://localhost:5000/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })

  const loginBody = await login.json()
  if (!login.ok) {
    results.push({ role, login: login.status, profile: null })
    continue
  }

  const me = await fetch('http://localhost:5000/api/auth/me', {
    headers: { authorization: `Bearer ${loginBody.data.accessToken}` },
  })
  const meBody = await me.json()
  results.push({
    role,
    login: login.status,
    profile: me.status,
    returnedRole: meBody.data?.user?.role || null,
    permissionCount: meBody.data?.user?.permissions?.length || 0,
  })
}

console.log(JSON.stringify(results))
