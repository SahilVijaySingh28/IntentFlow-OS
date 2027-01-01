import { describe, expect, it, vi } from 'vitest'
import { OAuth2Client } from 'google-auth-library'
import { createAccountMailer } from './accountMail.service.js'
import { authorize, withSettings } from '../../scripts/setupGmail.js'

const credentials = { clientId: 'desktop.apps.googleusercontent.com', clientSecret: 'sample-secret' }
const config = {
  clientUrl: 'https://app.example.org',
  gmailClientId: credentials.clientId,
  gmailClientSecret: credentials.clientSecret,
  gmailSender: 'sender@example.org',
  gmailRefreshToken: 'sample-refresh',
}

describe('Gmail account delivery', () => {
  it('refreshes with the OAuth client and sends correctly encoded single-recipient messages', async () => {
    const client = new OAuth2Client(credentials)
    const requests = vi
      .spyOn(client.transporter, 'request')
      .mockResolvedValueOnce({ data: { access_token: 'sample-access', expires_in: 3600, token_type: 'Bearer' } })
      .mockResolvedValue({ data: { id: 'message-id' } })
    const mailer = createAccountMailer(config, client)
    await mailer.reset('user@example.org', 'example-token')
    await mailer.changed('user@example.org')
    expect(requests).toHaveBeenCalledTimes(3)
    expect(requests.mock.calls[0][0].url.toString()).toContain('oauth2.googleapis.com/token')
    const send = requests.mock.calls[1][0]
    expect(send.method).toBe('POST')
    expect(send.headers.get('authorization')).toBe('Bearer sample-access')
    expect(send.data.raw).toMatch(/^[a-zA-Z0-9_-]+$/)
    const [headers, body] = Buffer.from(send.data.raw, 'base64url').toString().split('\r\n\r\n')
    expect(headers).toContain('To: user@example.org')
    expect(headers).toContain('From: IntentFlow OS <sender@example.org>')
    expect(Buffer.from(body, 'base64').toString()).toContain(
      'https://app.example.org/reset-password#example-token',
    )
    await expect(mailer.reset('user@example.org\r\nBcc: other@example.org', 'token')).rejects.toMatchObject({
      code: 'EMAIL_FAILED',
    })
    expect(requests).toHaveBeenCalledTimes(3)
  })

  it('disables mail without a complete configuration', async () => {
    const mailer = createAccountMailer({ ...config, nodeEnv: 'test', gmailClientSecret: undefined })
    expect(mailer.enabled).toBe(false)
    await expect(mailer.changed('someone@example.org')).rejects.toMatchObject({ code: 'EMAIL_DISABLED' })
  })

  it('keeps unrelated env settings and replaces existing Gmail credentials on reauthorization', () => {
    const source = 'OTHER=unchanged\r\nGMAIL_CLIENT_ID=old\r\n# comment\r\n'
    const next = withSettings(source, { GMAIL_CLIENT_ID: 'new', GMAIL_SENDER: 'me@example.org' })
    expect(next).toContain('OTHER=unchanged\r\nGMAIL_CLIENT_ID=new\r\n# comment')
    expect(next).not.toContain('old')
    expect(next).toContain('GMAIL_SENDER=me@example.org')
    expect(() => withSettings(source, { GMAIL_SENDER: 'test\nOTHER=changed' })).toThrow()
  })

  it('runs the local OAuth callback, rejects bad state, and stores only verified sender settings', async () => {
    const save = vi.fn()
    let show
    const ready = new Promise((resolve) => {
      show = resolve
    })
    let client
    const setup = authorize(
      credentials,
      save,
      (options) => {
        client = new OAuth2Client(options)
        vi.spyOn(client, 'getToken').mockResolvedValue({
          tokens: {
            id_token: 'id',
            refresh_token: 'refresh',
            scope: 'openid email https://www.googleapis.com/auth/gmail.send',
          },
        })
        vi.spyOn(client, 'verifyIdToken').mockResolvedValue({
          getPayload: () => ({ email_verified: true, email: 'owner@example.org' }),
        })
        return client
      },
      show,
    )
    const start = (await ready).split('\n').at(-1)
    const redirect = await fetch(start, { redirect: 'manual' })
    const params = new URL(redirect.headers.get('location')).searchParams
    expect(params.get('access_type')).toBe('offline')
    expect(params.get('code_challenge_method')).toBe('S256')
    expect(params.get('scope')).toContain('gmail.send')
    const callback = new URL(params.get('redirect_uri'))
    expect(callback.hostname).toBe('127.0.0.1')
    callback.searchParams.set('code', 'fake-code')
    callback.searchParams.set('state', 'bad')
    expect((await fetch(callback)).status).toBe(400)
    expect(save).not.toHaveBeenCalled()
    callback.searchParams.set('state', params.get('state'))
    expect((await fetch(callback)).status).toBe(200)
    await setup
    expect(client.getToken).toHaveBeenCalledWith({ code: 'fake-code', codeVerifier: expect.any(String) })
    expect(save).toHaveBeenCalledWith({
      GMAIL_CLIENT_ID: credentials.clientId,
      GMAIL_CLIENT_SECRET: credentials.clientSecret,
      GMAIL_SENDER: 'owner@example.org',
      GMAIL_REFRESH_TOKEN: 'refresh',
    })
  })
})
