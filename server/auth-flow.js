import crypto from 'node:crypto'
import bcrypt from 'bcryptjs'
import { pool, toPublicUser } from './db.js'
import { verifyGoogleIdToken } from './google-auth.js'

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const phonePattern = /^[0-9+\s()-]{7,40}$/
const states = [
  'Aguascalientes', 'Baja California', 'Baja California Sur', 'Campeche', 'Chiapas', 'Chihuahua',
  'Ciudad de México', 'Coahuila', 'Colima', 'Durango', 'Estado de México', 'Guanajuato', 'Guerrero',
  'Hidalgo', 'Jalisco', 'Michoacán', 'Morelos', 'Nayarit', 'Nuevo León', 'Oaxaca', 'Puebla',
  'Querétaro', 'Quintana Roo', 'San Luis Potosí', 'Sinaloa', 'Sonora', 'Tabasco', 'Tamaulipas',
  'Tlaxcala', 'Veracruz', 'Yucatán', 'Zacatecas',
]

const clean = (value, max) => String(value ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, max)

const publicDraft = (draft) => draft ? {
  method: draft.method,
  email: draft.email,
  firstName: draft.firstName || '',
  lastName: draft.lastName || '',
  avatarUrl: draft.avatarUrl || '',
  emailVerified: Boolean(draft.emailVerified),
} : null

const uniqueUsername = async (email) => {
  const base = email.split('@')[0].replace(/[^a-zA-Z0-9._]/g, '').slice(0, 24) || 'cuenta'
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const suffix = attempt === 0 ? '' : crypto.randomBytes(2).toString('hex')
    const username = `${base}${suffix}`.slice(0, 40)
    const [rows] = await pool.query('SELECT id FROM users WHERE username = ? LIMIT 1', [username])
    if (!rows[0]) return username
  }
  return `cuenta${crypto.randomBytes(4).toString('hex')}`
}

const openSession = async (request, userId, { regenerateSession, saveSession }) => {
  await regenerateSession(request)
  request.session.userId = userId
  delete request.session.signup
  await saveSession(request)
}

export const registerAuthFlow = (app, { findUser, regenerateSession, saveSession, requireUser, isLimited, recordAttempt, clientKey }) => {
  const clientId = () => process.env.GOOGLE_CLIENT_ID || ''

  app.get('/api/auth/providers', (_request, response) => {
    response.json({ googleClientId: clientId() || null })
  })

  app.post('/api/auth/google/nonce', async (request, response) => {
    const nonce = crypto.randomBytes(24).toString('base64url')
    request.session.googleNonce = nonce
    await saveSession(request)
    response.json({ nonce })
  })

  app.get('/api/auth/signup', (request, response) => {
    response.json({ draft: publicDraft(request.session.signup) })
  })

  app.post('/api/auth/signup/account', async (request, response) => {
    const key = clientKey(request, 'register')
    if (isLimited(key)) {
      response.status(429).json({ message: 'Demasiados intentos. Espera unos minutos.' })
      return
    }
    recordAttempt(key)
    const email = clean(request.body?.email, 190).toLowerCase()
    const password = String(request.body?.password || '')
    const confirmPassword = String(request.body?.confirmPassword || '')
    const acceptedTerms = request.body?.acceptedTerms === true
    const fields = {}
    if (!emailPattern.test(email)) fields.email = 'Escribe un correo válido.'
    if (password.length < 8) fields.password = 'La contraseña debe tener al menos 8 caracteres.'
    if (password !== confirmPassword) fields.confirmPassword = 'Las contraseñas no coinciden.'
    if (!acceptedTerms) fields.acceptedTerms = 'Acepta los términos y el aviso de privacidad.'
    if (Object.keys(fields).length) {
      response.status(400).json({ message: 'Revisa los datos de la cuenta.', fields })
      return
    }
    const [existing] = await pool.query('SELECT id, google_sub FROM users WHERE email = ? LIMIT 1', [email])
    if (existing[0]) {
      response.status(409).json({
        message: existing[0].google_sub
          ? 'Ese correo ya entra con Google. Continúa con Google.'
          : 'Ese correo ya está registrado. Inicia sesión.',
        fields: { email: 'Ese correo ya está registrado.' },
      })
      return
    }
    request.session.signup = {
      method: 'password',
      email,
      passwordHash: await bcrypt.hash(password, 12),
      googleSub: null,
      firstName: '',
      lastName: '',
      avatarUrl: '',
      emailVerified: false,
    }
    await saveSession(request)
    response.json({ draft: publicDraft(request.session.signup) })
  })

  app.post('/api/auth/google', async (request, response) => {
    const key = clientKey(request, 'google')
    if (isLimited(key)) {
      response.status(429).json({ message: 'Demasiados intentos. Espera unos minutos.' })
      return
    }
    try {
      const identity = await verifyGoogleIdToken(request.body?.credential, {
        clientId: clientId(),
        nonce: request.session.googleNonce,
      })
      delete request.session.googleNonce
      const [bySub] = await pool.query('SELECT id FROM users WHERE google_sub = ? LIMIT 1', [identity.sub])
      if (bySub[0]) {
        await openSession(request, bySub[0].id, { regenerateSession, saveSession })
        const row = await findUser('u.id = ?', bySub[0].id)
        response.json({ status: 'authenticated', user: toPublicUser(row) })
        return
      }
      const [byEmail] = await pool.query('SELECT id FROM users WHERE email = ? LIMIT 1', [identity.email])
      if (byEmail[0]) {
        request.session.pendingGoogle = { sub: identity.sub, email: identity.email, expiresAt: Date.now() + 10 * 60 * 1000 }
        await saveSession(request)
        response.status(409).json({
          code: 'link_required',
          message: 'Ya existe una cuenta con ese correo. Entra con tu contraseña y vincula Google desde Mi perfil. No vinculamos las cuentas solo porque el correo coincide.',
        })
        return
      }
      request.session.signup = {
        method: 'google',
        email: identity.email,
        passwordHash: null,
        googleSub: identity.sub,
        firstName: identity.givenName,
        lastName: identity.familyName,
        avatarUrl: identity.picture,
        emailVerified: identity.emailVerified,
      }
      await saveSession(request)
      response.json({ status: 'choose_role', draft: publicDraft(request.session.signup) })
    } catch (error) {
      recordAttempt(key)
      response.status(error.status || 401).json({ message: error.message || 'No se pudo comprobar Google.' })
    }
  })

  app.post('/api/auth/google/link', requireUser, async (request, response) => {
    try {
      const identity = await verifyGoogleIdToken(request.body?.credential, {
        clientId: clientId(),
        nonce: request.session.googleNonce,
      })
      delete request.session.googleNonce
      if (identity.email !== request.account.email) {
        response.status(409).json({ message: 'El correo de Google no coincide con el de esta cuenta. No se vinculó.' })
        return
      }
      const [owner] = await pool.query('SELECT id FROM users WHERE google_sub = ? AND id <> ? LIMIT 1', [identity.sub, request.account.id])
      if (owner[0]) {
        response.status(409).json({ message: 'Esa cuenta de Google ya está vinculada a otro usuario.' })
        return
      }
      await pool.query('UPDATE users SET google_sub = ?, email_verified = IF(email_verified = 1, 1, ?) WHERE id = ?', [
        identity.sub,
        identity.emailVerified ? 1 : 0,
        request.account.id,
      ])
      delete request.session.pendingGoogle
      const row = await findUser('u.id = ?', request.account.id)
      response.json({ user: toPublicUser(row) })
    } catch (error) {
      response.status(error.status || 401).json({ message: error.message || 'No se pudo vincular Google.' })
    }
  })

  app.post('/api/auth/signup/role', async (request, response) => {
    const role = request.body?.role
    if (role !== 'cliente' && role !== 'proveedor') {
      response.status(400).json({ message: 'Elige si vas a organizar un evento o a ofrecer servicios.', fields: { role: 'Elige un tipo de cuenta.' } })
      return
    }
    if (request.session.userId) {
      const current = await findUser('u.id = ?', request.session.userId)
      const user = toPublicUser(current)
      if (user && !user.profileComplete) {
        await pool.query('UPDATE users SET role = ? WHERE id = ?', [role, user.id])
        if (role === 'proveedor') {
          await pool.query('INSERT IGNORE INTO provider_profiles (user_id, business_name, city, description, is_complete) VALUES (?, ?, ?, ?, 0)', [user.id, '', '', ''])
        }
        const row = await findUser('u.id = ?', user.id)
        response.json({ user: toPublicUser(row) })
        return
      }
    }
    const draft = request.session.signup
    if (!draft?.email) {
      response.status(400).json({ message: 'Primero crea la cuenta o continúa con Google.' })
      return
    }
    const [existing] = await pool.query('SELECT id FROM users WHERE email = ? LIMIT 1', [draft.email])
    if (existing[0]) {
      response.status(409).json({ message: 'Ese correo ya está registrado. Inicia sesión.' })
      return
    }
    const username = await uniqueUsername(draft.email)
    const fullName = `${draft.firstName || ''} ${draft.lastName || ''}`.trim() || 'Cuenta Eventia'
    const [created] = await pool.query(
      `INSERT INTO users (full_name, first_name, last_name, email, username, password_hash, role, avatar_url, google_sub, email_verified, profile_complete)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
      [fullName, draft.firstName || null, draft.lastName || null, draft.email, username, draft.passwordHash, role, draft.avatarUrl || null, draft.googleSub, draft.emailVerified ? 1 : 0],
    )
    if (role === 'proveedor') {
      await pool.query('INSERT INTO provider_profiles (user_id, business_name, city, description, is_complete) VALUES (?, ?, ?, ?, 0)', [created.insertId, '', '', ''])
    }
    await openSession(request, created.insertId, { regenerateSession, saveSession })
    const row = await findUser('u.id = ?', created.insertId)
    response.status(201).json({ user: toPublicUser(row) })
  })

  app.post('/api/auth/signup/profile', requireUser, async (request, response) => {
    if (request.account.profileComplete) {
      response.json({ user: request.account })
      return
    }
    const firstName = clean(request.body?.firstName, 80)
    const lastName = clean(request.body?.lastName, 80)
    const phone = clean(request.body?.phone, 40)
    const stateName = clean(request.body?.stateName, 80)
    const municipality = clean(request.body?.municipality, 120)
    const avatarUrl = clean(request.body?.avatarUrl, 500)
    const fields = {}
    if (firstName.length < 2) fields.firstName = 'Escribe tu nombre.'
    if (lastName.length < 2) fields.lastName = 'Escribe tus apellidos.'
    if (!phonePattern.test(phone)) fields.phone = 'Escribe un teléfono válido.'
    if (!states.includes(stateName)) fields.stateName = 'Elige un estado.'
    if (municipality.length < 2) fields.municipality = 'Escribe tu municipio.'
    if (avatarUrl && !/^https:\/\//i.test(avatarUrl)) fields.avatarUrl = 'La foto debe ser una URL https.'
    const businessName = clean(request.body?.businessName, 160)
    const categorySlug = clean(request.body?.categorySlug, 40)
    const description = clean(request.body?.description, 500)
    const address = clean(request.body?.address, 200)
    const logoUrl = clean(request.body?.logoUrl, 500)
    const socials = {
      instagram: clean(request.body?.instagram, 120),
      facebook: clean(request.body?.facebook, 120),
      website: clean(request.body?.website, 200),
    }
    if (request.account.role === 'proveedor') {
      if (businessName.length < 2) fields.businessName = 'Escribe el nombre comercial.'
      if (!categorySlug) fields.categorySlug = 'Elige la categoría principal.'
      if (description.length < 10) fields.description = 'Describe tu negocio en al menos 10 caracteres.'
      if (logoUrl && !/^https:\/\//i.test(logoUrl)) fields.logoUrl = 'El logotipo debe ser una URL https.'
      if (socials.website && !/^https?:\/\//i.test(socials.website)) fields.website = 'El sitio debe empezar con http:// o https://.'
    }
    if (Object.keys(fields).length) {
      response.status(400).json({ message: 'Revisa tu perfil.', fields })
      return
    }
    if (request.account.role === 'proveedor') {
      const [category] = await pool.query('SELECT slug FROM categories WHERE slug = ? LIMIT 1', [categorySlug])
      if (!category[0]) {
        response.status(400).json({ message: 'Esa categoría no existe.', fields: { categorySlug: 'Elige una categoría del catálogo.' } })
        return
      }
    }
    const fullName = `${firstName} ${lastName}`
    await pool.query(
      `UPDATE users SET full_name = ?, first_name = ?, last_name = ?, phone = ?, state_name = ?, municipality = ?, avatar_url = ?, profile_complete = 1
       WHERE id = ?`,
      [fullName, firstName, lastName, phone, stateName, municipality, avatarUrl || request.account.avatarUrl || null, request.account.id],
    )
    if (request.account.role === 'proveedor') {
      await pool.query(
        `INSERT INTO provider_profiles (user_id, business_name, city, description, is_complete, category_slug, address, logo_url, socials_json)
         VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE business_name = VALUES(business_name), city = VALUES(city), description = VALUES(description),
           is_complete = 1, category_slug = VALUES(category_slug), address = VALUES(address), logo_url = VALUES(logo_url), socials_json = VALUES(socials_json)`,
        [request.account.id, businessName, municipality, description, categorySlug, address, logoUrl || null, JSON.stringify(socials)],
      )
    }
    const row = await findUser('u.id = ?', request.account.id)
    response.json({ user: toPublicUser(row) })
  })

  app.get('/api/auth/verify-email/:token', async (request, response) => {
    const tokenHash = crypto.createHash('sha256').update(String(request.params.token || '')).digest('hex')
    const [rows] = await pool.query(
      'SELECT id, user_id, new_email, expires_at, used_at FROM email_changes WHERE token_hash = ? LIMIT 1',
      [tokenHash],
    )
    const change = rows[0]
    if (!change || change.used_at || new Date(change.expires_at).getTime() < Date.now()) {
      response.status(400).json({ message: 'El enlace caducó o ya se usó.' })
      return
    }
    const [taken] = await pool.query('SELECT id FROM users WHERE email = ? AND id <> ? LIMIT 1', [change.new_email, change.user_id])
    if (taken[0]) {
      response.status(409).json({ message: 'Ese correo ya está en uso.' })
      return
    }
    await pool.query('UPDATE users SET email = ?, email_verified = 0 WHERE id = ?', [change.new_email, change.user_id])
    await pool.query('UPDATE email_changes SET used_at = NOW() WHERE id = ?', [change.id])
    response.json({ ok: true, message: 'Correo actualizado. Vuelve a iniciar sesión si hace falta.' })
  })
}

export const issueEmailChange = async (userId, newEmail) => {
  const token = crypto.randomBytes(32).toString('base64url')
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex')
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000)
  await pool.query('UPDATE email_changes SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL', [userId])
  await pool.query('INSERT INTO email_changes (user_id, new_email, token_hash, expires_at) VALUES (?, ?, ?, ?)', [userId, newEmail, tokenHash, expiresAt])
  return token
}

export const mexicanStates = states
