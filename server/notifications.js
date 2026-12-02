import { pool } from './db.js'

const clean = (value, max) => String(value ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, max)

export const notifyQuoteRequested = async (executor, { clientId, serviceId, eventName, quoteId }) => {
  const [rows] = await executor.query('SELECT provider_id, title FROM services WHERE id = ? LIMIT 1', [serviceId])
  const service = rows[0]
  if (!service || Number(service.provider_id) === Number(clientId)) return
  await createNotification(executor, {
    userId: service.provider_id,
    type: 'quote_requested',
    title: 'Nueva solicitud de cotización',
    body: `${eventName}: ${service.title}`,
    href: '/proveedor/cotizaciones',
    quoteId,
  })
}

export const createNotification = async (executor, { userId, type, title, body, href, quoteId }) => {
  const recipientId = Number(userId)
  if (!Number.isInteger(recipientId) || recipientId < 1) return
  const payload = JSON.stringify({
    quoteId: quoteId ? Number(quoteId) : null,
    href: href || null,
  })
  await executor.query(
    `INSERT INTO notifications (user_id, type, title, body, payload_json) VALUES (?, ?, ?, ?, ?)`,
    [recipientId, clean(type, 40), clean(title, 160), clean(body, 500), payload],
  )
}

const toNotification = (row) => {
  let payload = { quoteId: null, href: null }
  try {
    payload = row.payload_json ? JSON.parse(row.payload_json) : payload
  } catch {
    payload = { quoteId: null, href: null }
  }
  return {
    id: Number(row.id),
    type: row.type,
    title: row.title,
    body: row.body,
    href: typeof payload.href === 'string' ? payload.href : null,
    quoteId: payload.quoteId ? Number(payload.quoteId) : null,
    isRead: Boolean(row.read_at),
    createdAt: row.created_at,
  }
}

export const registerNotifications = (app, { requireUser }) => {
  app.get('/api/notifications', requireUser, async (request, response) => {
    const [rows] = await pool.query(
      `SELECT id, type, title, body, payload_json, read_at, created_at
       FROM notifications
       WHERE user_id = ?
       ORDER BY id DESC
       LIMIT 50`,
      [request.account.id],
    )
    const [counts] = await pool.query(
      'SELECT COUNT(*) AS unread_count FROM notifications WHERE user_id = ? AND read_at IS NULL',
      [request.account.id],
    )
    response.json({
      notifications: rows.map(toNotification),
      unreadCount: Number(counts[0]?.unread_count || 0),
    })
  })

  app.post('/api/notifications/read-all', requireUser, async (request, response) => {
    await pool.query(
      'UPDATE notifications SET read_at = CURRENT_TIMESTAMP WHERE user_id = ? AND read_at IS NULL',
      [request.account.id],
    )
    response.json({ ok: true })
  })

  app.post('/api/notifications/:id/read', requireUser, async (request, response) => {
    const id = Number(request.params.id)
    if (!Number.isInteger(id) || id < 1) {
      response.status(400).json({ message: 'El aviso no es válido.' })
      return
    }
    const [result] = await pool.query(
      'UPDATE notifications SET read_at = COALESCE(read_at, CURRENT_TIMESTAMP) WHERE id = ? AND user_id = ?',
      [id, request.account.id],
    )
    if (!result.affectedRows) {
      response.status(404).json({ message: 'No encontramos ese aviso.' })
      return
    }
    response.json({ ok: true })
  })
}
