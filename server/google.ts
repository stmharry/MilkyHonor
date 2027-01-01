import { createHash, createHmac } from 'node:crypto'
import { createRemoteJWKSet, customFetch, jwtVerify } from 'jose'
import { safePicture } from '../src/account-types.ts'
import type { SessionIdentity } from './session-store.ts'

export function emailDigest(secret: string, email: string): string {
  return createHmac('sha256', secret).update('milky-honor:email:v1\0' + email.trim().toLowerCase()).digest('hex')
}

function validEmail(email: string) {
  const [local, domain, ...extra] = email.split('@')
  return email.length <= 254 && local.length <= 64 && !extra.length &&
    /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/i.test(local) &&
    domain?.includes('.') && domain.split('.').every(part => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part))
}

export function challenge(value: string) {
  return createHash('sha256').update(value).digest('base64url')
}

function identityToken(data: unknown): string {
  const token = data && typeof data === 'object' && 'id_token' in data && data.id_token
  if (typeof token !== 'string' || token.length > 16_384) throw Error('Missing identity')
  return token
}

export class GoogleLogin {
  private keys: ReturnType<typeof createRemoteJWKSet>

  constructor(
    private clientId: string,
    private secret: string,
    private callback: string,
    private request = fetch,
    private clock = Date.now,
  ) {
    // Neither a request nor an unverified token can nominate a key URL.
    this.keys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'), {
      [customFetch]: (url, options) => request(url, { ...options, redirect: 'error' }),
      timeoutDuration: 6_000,
      cacheMaxAge: 60 * 60_000,
    })
  }

  authorize(state: string, nonce: string, verifier: string) {
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
    url.search = new URLSearchParams({
      response_type: 'code',
      client_id: this.clientId,
      redirect_uri: this.callback,
      scope: 'openid profile email',
      state,
      nonce,
      code_challenge: challenge(verifier),
      code_challenge_method: 'S256',
    }).toString()
    return url.href
  }

  async exchange(code: string, nonce: string, verifier: string, signing?: string): Promise<SessionIdentity> {
    const response = await this.request('https://oauth2.googleapis.com/token', {
      method: 'POST',
      body: new URLSearchParams({
        code,
        client_id: this.clientId,
        client_secret: this.secret,
        redirect_uri: this.callback,
        grant_type: 'authorization_code',
        code_verifier: verifier,
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(8_000),
    })
    if (!response.ok) throw Error('Sign-in declined')
    const token = identityToken(await response.json())
    // The signed identity already covers the requested profile. Never persist
    // the Google tokens, email, subject or the callback parameters.
    const { payload } = await jwtVerify(token, this.keys, {
      issuer: ['https://accounts.google.com', 'accounts.google.com'],
      algorithms: ['RS256'],
      audience: this.clientId,
      requiredClaims: ['iat', 'exp', 'sub', 'nonce'],
      maxTokenAge: '10m',
      currentDate: new Date(this.clock()),
      clockTolerance: 10,
    })
    const { sub, picture, azp } = payload
    // A private suggestion should use the given name even with family-name-first display order.
    const name =
      typeof payload.given_name === 'string' && payload.given_name.trim() ? payload.given_name : payload.name
    if (
      payload.nonce !== nonce ||
      payload.aud !== this.clientId ||
      (azp !== undefined && azp !== this.clientId) ||
      typeof sub !== 'string' ||
      !/^[\x21-\x7e]{1,255}$/.test(sub)
    )
      throw Error('Unverified identity')
    const email = typeof payload.email === 'string' ? payload.email.trim() : ''
    const avatar = safePicture(picture)
    const label =
      typeof name === 'string' && !/@|%(?:25)*40/.test(name) && name !== sub && name !== payload.email
        ? [...name.replace(/[\p{Cc}\p{Cs}\p{Bidi_Control}]/gu, '').trim()].slice(0, 80).join('')
        : ''
    return {
      id: createHash('sha256')
        .update('google:' + sub)
        .digest('hex')
        .slice(0, 24),
      name: label || 'Player',
      picture: /@|%(?:25)*40/.test(avatar) ? '' : avatar,
      ...(signing && payload.email_verified === true && validEmail(email)
        ? { emailDigest: emailDigest(signing, email) }
        : {}),
    }
  }
}
