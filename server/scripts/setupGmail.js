import { randomBytes } from 'node:crypto'
import { readFile, writeFile, rename, unlink } from 'node:fs/promises'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { OAuth2Client } from 'google-auth-library'
import { z } from 'zod'

const serverPath = fileURLToPath(new URL('../', import.meta.url))
const sendScope = 'https://www.googleapis.com/auth/gmail.send'

export function withSettings(source, values) {
  const newline = source.includes('\r\n') ? '\r\n' : '\n'
  const lines = source.split(/\r?\n/)
  for (const [key, value] of Object.entries(values)) {
    if (!value || /[\r\n"#]/.test(value)) throw new Error('Invalid Gmail setting')
    const pattern = new RegExp('^\\s*(?:export\\s+)?' + key + '\\s*=')
    const replacement = key + '=' + value
    const index = lines.findIndex((line) => pattern.test(line))
    if (index === -1) lines.push(replacement)
    else {
      if (lines.slice(index + 1).some((line) => pattern.test(line))) throw new Error('Duplicate Gmail setting')
      lines[index] = replacement
    }
  }
  return lines.join(newline).trimEnd() + newline
}

async function saveSettings(settings) {
  const file = resolve(serverPath, '.env')
  const source = await readFile(file, 'utf8')
  const next = withSettings(source, settings)
  const temp = file + '.' + randomBytes(8).toString('hex') + '.tmp'
  await writeFile(temp, next, { flag: 'wx', mode: 0o600 })
  try {
    if ((await readFile(file, 'utf8')) !== source) throw new Error('Configuration changed')
    await rename(temp, file)
  } finally {
    await unlink(temp).catch(() => {})
  }
}

export async function authorize(
  { clientId, clientSecret },
  save,
  createClient = (options) => new OAuth2Client(options),
  show = console.log,
) {
  const server = createServer()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const origin = 'http://127.0.0.1:' + server.address().port
  let timer
  try {
    const client = createClient({ clientId, clientSecret, redirectUri: origin + '/' })
    const state = randomBytes(32).toString('hex')
    const start = '/authorize/' + randomBytes(16).toString('hex')
    const { codeVerifier, codeChallenge } = await client.generateCodeVerifierAsync()
    const url = client.generateAuthUrl({
      access_type: 'offline',
      prompt: 'consent select_account',
      scope: ['openid', 'email', sendScope],
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
    })
    await new Promise((done, fail) => {
      let handling = false
      timer = setTimeout(() => fail(new Error('Authorization timed out')), 5 * 60_000)
      server.on('request', async (req, res) => {
        res.setHeader('Cache-Control', 'no-store')
        res.setHeader('Referrer-Policy', 'no-referrer')
        res.setHeader('Content-Type', 'text/plain; charset=utf-8')
        if (
          req.method !== 'GET' ||
          req.headers.host !== server.address().address + ':' + server.address().port ||
          handling
        ) {
          res.writeHead(400).end('Invalid request.')
          return
        }
        if (req.url === start) {
          res.writeHead(302, { Location: url }).end()
          return
        }
        const callback = URL.parse(req.url, origin)
        if (
          callback?.origin !== origin ||
          callback.pathname !== '/' ||
          callback.searchParams.get('state') !== state
        ) {
          res.writeHead(400).end('Invalid callback. Use the link printed in your terminal.')
          return
        }
        handling = true
        clearTimeout(timer)
        try {
          const code = callback.searchParams.get('code')
          if (!code) throw new Error('No permission')
          const { tokens } = await client.getToken({ code, codeVerifier })
          if (!tokens.refresh_token || !tokens.id_token || !tokens.scope?.split(' ').includes(sendScope)) {
            throw new Error('Missing permission')
          }
          const ticket = await client.verifyIdToken({ idToken: tokens.id_token, audience: clientId })
          const profile = ticket.getPayload()
          if (!profile?.email_verified || !z.string().email().safeParse(profile.email).success)
            throw new Error('No verified sender')
          await save({
            GMAIL_CLIENT_ID: clientId,
            GMAIL_CLIENT_SECRET: clientSecret,
            GMAIL_REFRESH_TOKEN: tokens.refresh_token,
            GMAIL_SENDER: profile.email,
          })
          res.end('IntentFlow OS is connected to Gmail. Return to your terminal and restart the API.')
          done()
        } catch {
          res.writeHead(400).end('Setup failed. Return to your terminal and run setup again.')
          fail(new Error('Gmail setup failed'))
        }
      })
      show(
        'Open this local link on this computer within five minutes and choose your sender Gmail account.\n' +
          origin +
          start,
      )
    })
  } finally {
    clearTimeout(timer)
    server.close()
  }
}

async function main() {
  const file = resolve(serverPath, process.argv[2] || 'gmail-client.json')
  let installed
  try {
    installed = JSON.parse(await readFile(file, 'utf8')).installed
    if (!installed?.client_id?.endsWith('.apps.googleusercontent.com') || !installed.client_secret)
      throw new Error()
    await readFile(resolve(serverPath, '.env'), 'utf8')
  } catch {
    console.error('Save the Desktop app OAuth JSON as server/gmail-client.json and make sure server/.env exists.')
    process.exitCode = 1
    return
  }
  await authorize({ clientId: installed.client_id, clientSecret: installed.client_secret }, saveSettings)
  console.log('Gmail settings saved in server/.env. Restart the API. No email was sent.')
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(() => {
    console.error(
      'Gmail setup failed. Check the Desktop client, test user, email and send permissions, and write access to server/.env. Then retry.',
    )
    process.exitCode = 1
  })
}
