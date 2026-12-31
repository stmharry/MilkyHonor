import { createHash } from 'node:crypto'
import { createRemoteJWKSet, customFetch, jwtVerify } from 'jose'
import { safePicture, type AccountUser } from '../src/account-types.ts'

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

  async exchange(code: string, nonce: string, verifier: string): Promise<AccountUser> {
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
    const label =
      typeof name === 'string' && !name.includes('@') && name !== sub && name !== payload.email
        ? [...name.replace(/[\p{Cc}\p{Cs}\p{Bidi_Control}]/gu, '').trim()].slice(0, 80).join('')
        : ''
    return {
      id: createHash('sha256')
        .update('google:' + sub)
        .digest('hex')
        .slice(0, 24),
      name: label || 'Player',
      picture: safePicture(picture),
    }
  }
}
