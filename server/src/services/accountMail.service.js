import { OAuth2Client } from 'google-auth-library'
import { z } from 'zod'
import AppError from '../utils/AppError.js'

const address = z.string().email().max(254)

function encodeMail(from, to, subject, text) {
  // Gmail accepts an RFC 5322 message wrapped in base64url. Keep untrusted values out of headers.
  address.parse(from)
  address.parse(to)
  if (/[\r\n]/.test(subject)) throw new Error('Invalid subject')
  const content = Buffer.from(text.replace(/\r?\n/g, '\r\n'), 'utf8').toString('base64')
  const message = [
    'From: IntentFlow OS <' + from + '>',
    'To: ' + to,
    'Subject: ' + subject,
    'Date: ' + new Date().toUTCString(),
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    ...content.match(/.{1,76}/g),
    '',
  ].join('\r\n')
  return Buffer.from(message).toString('base64url')
}

export function createAccountMailer(config, client) {
  const { clientUrl, gmailClientId, gmailClientSecret, gmailRefreshToken, gmailSender } = config
  const settings = [gmailClientId, gmailClientSecret, gmailRefreshToken, gmailSender]
  const enabled = settings.every(Boolean)
  const auth = client ?? new OAuth2Client({ clientId: gmailClientId, clientSecret: gmailClientSecret })
  if (enabled) auth.setCredentials({ refresh_token: gmailRefreshToken })
  else if (config.nodeEnv !== 'test' && settings.some(Boolean)) {
    console.warn('Email disabled. Complete Gmail setup before sending account emails.')
  }

  async function send(to, subject, text) {
    if (!enabled) throw new AppError(503, 'EMAIL_DISABLED', 'Email is unavailable. Contact your workspace admin.')
    try {
      const response = await auth.request({
        url: 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
        method: 'POST',
        timeout: 6500,
        retry: false,
        data: { raw: encodeMail(gmailSender, to, subject, text) },
      })
      if (!response.data?.id) throw new Error()
    } catch (error) {
      if (error.response?.data?.error === 'invalid_grant') {
        console.warn('Gmail authorization expired or was revoked. Run gmail:setup again.')
      }
      // Never expose the provider error object. It can include tokens or email content.
      throw new AppError(502, 'EMAIL_FAILED', 'Email delivery could not be confirmed.')
    }
  }

  return {
    enabled,
    invitation(email, token, expiresAt) {
      return send(
        email,
        'Join your team on IntentFlow OS',
        [
          'Your workspace admin invited you to IntentFlow OS.',
          'Open the link below and enter this email address to choose your password.',
          clientUrl + '/accept-invite#' + token,
          'This invitation can be used once and expires on ' + expiresAt.toUTCString() + '.',
          'If you weren’t expecting an invitation, you can ignore this email.',
        ].join('\n\n'),
      )
    },
    reset(email, token) {
      return send(
        email,
        'Reset your IntentFlow OS password',
        [
          'We received a request to reset your password.',
          'Use this private link within 20 minutes to choose a new password.',
          clientUrl + '/reset-password#' + token,
          'If you didn’t request this, ignore this email. Your password will stay the same.',
        ].join('\n\n'),
      )
    },
    changed(email) {
      return send(
        email,
        'Your IntentFlow OS password was reset',
        'Your password was reset and all sessions have been signed out. If this wasn’t you, contact your workspace admin immediately.',
      )
    },
  }
}
