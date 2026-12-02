import crypto from 'node:crypto'

const certsUrl = 'https://www.googleapis.com/oauth2/v3/certs'
let cachedKeys = { keys: [], expiresAt: 0 }

const decodePart = (value) => JSON.parse(Buffer.from(value, 'base64url').toString('utf8'))

const fail = (status, message) => {
  const error = new Error(message)
  error.status = status
  return error
}

const loadKeys = async () => {
  if (cachedKeys.keys.length > 0 && cachedKeys.expiresAt > Date.now()) return cachedKeys.keys
  const response = await fetch(certsUrl)
  if (!response.ok) throw fail(503, 'No se pudieron comprobar las claves de Google.')
  const body = await response.json()
  const maxAge = Number(/max-age=(\d+)/.exec(response.headers.get('cache-control') || '')?.[1] || 3600)
  cachedKeys = { keys: body.keys || [], expiresAt: Date.now() + maxAge * 1000 }
  return cachedKeys.keys
}

export const verifyGoogleIdToken = async (token, { clientId, nonce }) => {
  const parts = String(token || '').split('.')
  if (parts.length !== 3) throw fail(401, 'El token de Google no es válido.')
  if (!clientId) throw fail(503, 'El inicio de sesión con Google no está configurado.')
  let header
  let payload
  try {
    header = decodePart(parts[0])
    payload = decodePart(parts[1])
  } catch {
    throw fail(401, 'El token de Google no es válido.')
  }
  if (header.alg !== 'RS256' || !header.kid) throw fail(401, 'El token de Google no es válido.')
  const keys = await loadKeys()
  const jwk = keys.find((item) => item.kid === header.kid)
  if (!jwk) throw fail(401, 'El token de Google no es válido.')
  const key = crypto.createPublicKey({ key: jwk, format: 'jwk' })
  const validSignature = crypto.verify(
    'RSA-SHA256',
    Buffer.from(`${parts[0]}.${parts[1]}`),
    key,
    Buffer.from(parts[2], 'base64url'),
  )
  if (!validSignature) throw fail(401, 'El token de Google no es válido.')
  const now = Math.floor(Date.now() / 1000)
  const issuerOk = payload.iss === 'accounts.google.com' || payload.iss === 'https://accounts.google.com'
  if (!issuerOk || payload.aud !== clientId || !payload.exp || payload.exp < now) {
    throw fail(401, 'El token de Google venció o no corresponde a esta aplicación.')
  }
  if (nonce && payload.nonce !== nonce) throw fail(401, 'La solicitud de Google no coincide con esta sesión.')
  if (!payload.sub || !payload.email) throw fail(401, 'Google no entregó el correo de la cuenta.')
  const picture = typeof payload.picture === 'string' && payload.picture.startsWith('https://') ? payload.picture : ''
  return {
    sub: String(payload.sub),
    email: String(payload.email).toLowerCase(),
    emailVerified: payload.email_verified === true,
    givenName: String(payload.given_name || '').slice(0, 80),
    familyName: String(payload.family_name || '').slice(0, 80),
    picture,
  }
}
