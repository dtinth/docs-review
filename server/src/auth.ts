// Firebase ID token verification and the API's own session tokens.

import { createRemoteJWKSet, decodeJwt, jwtVerify, SignJWT, type JWTPayload } from 'jose'

export type Identity = { email: string; name: string }

export type IdTokenVerifier = (idToken: string) => Promise<Identity>

const GOOGLE_JWKS = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'

/**
 * Verifies Firebase Auth ID tokens for `projectId`.
 * With `emulator: true`, accepts the unsigned tokens the Auth emulator issues
 * (still checking issuer, audience and expiry). Never enable that in production.
 */
export function firebaseVerifier(projectId: string, options: { emulator?: boolean } = {}): IdTokenVerifier {
  const issuer = `https://securetoken.google.com/${projectId}`
  const jwks = options.emulator ? null : createRemoteJWKSet(new URL(GOOGLE_JWKS))
  return async (idToken) => {
    let payload: JWTPayload
    if (jwks) {
      payload = (await jwtVerify(idToken, jwks, { issuer, audience: projectId })).payload
    } else {
      payload = decodeJwt(idToken)
      if (payload.iss !== issuer || payload.aud !== projectId) throw new Error('Wrong issuer or audience')
      if (typeof payload.exp !== 'number' || payload.exp * 1000 < Date.now()) throw new Error('Expired')
    }
    const email = payload.email
    if (typeof email !== 'string' || payload.email_verified !== true) {
      throw new Error('Token has no verified email')
    }
    const name = typeof payload.name === 'string' && payload.name ? payload.name : email
    return { email: email.toLowerCase(), name }
  }
}

export const SESSION_TTL_SECONDS = 14 * 24 * 60 * 60

export class Sessions {
  private key: Uint8Array

  constructor(secret: string) {
    if (secret.length < 32) throw new Error('SESSION_SECRET must be at least 32 characters')
    this.key = new TextEncoder().encode(secret)
  }

  async issue(identity: Identity, now = Date.now()): Promise<{ token: string; expiresAt: number }> {
    const iat = Math.floor(now / 1000)
    const exp = iat + SESSION_TTL_SECONDS
    const token = await new SignJWT({ email: identity.email, name: identity.name })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer('docs-review')
      .setIssuedAt(iat)
      .setExpirationTime(exp)
      .sign(this.key)
    return { token, expiresAt: exp * 1000 }
  }

  async verify(token: string): Promise<Identity> {
    const { payload } = await jwtVerify(token, this.key, { issuer: 'docs-review', algorithms: ['HS256'] })
    if (typeof payload.email !== 'string' || typeof payload.name !== 'string') throw new Error('Bad session')
    return { email: payload.email, name: payload.name }
  }
}
