import { pool } from './db.js'
import { createNotification } from './notifications.js'

const cleanText = (value, max) => {
  const text = String(value ?? '').replace(/[\u0000-\u001f]/g, '').trim()
  if (!text || text.length > max) return null
  return text
}

const optionalText = (value, max) => {
  const text = String(value ?? '').replace(/[\u0000-\u001f]/g, '').trim()
  if (text.length > max) return null
  return text
}

const readGuests = (value) => {
  if (value === undefined || value === null || value === '') return null
  const guests = Number(value)
  if (!Number.isInteger(guests) || guests < 1 || guests > 20000) return undefined
  return guests
}

const readDate = (value) => {
  if (value === undefined || value === null || value === '') return null
  const text = String(value)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return undefined
  const [year, month, day] = text.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return undefined
  return text
}

const dateLabel = (value) => {
  if (!value) return null
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  return String(value).slice(0, 10)
}

const selectionSummary = (value) => {
  if (!value) return null
  try {
    const data = typeof value === 'string' ? JSON.parse(value) : value
    return {
      packageName: data.package?.name || '',
      guests: data.guests ?? null,
      pendingQuote: Boolean(data.pendingQuote),
      menuNames: Array.isArray(data.menu) ? data.menu.map((item) => item.name).filter(Boolean) : [],
      addonNames: Array.isArray(data.addons)
        ? data.addons.map((item) => item.quantity > 1 ? `${item.name} × ${item.quantity}` : item.name).filter(Boolean)
        : [],
      styleName: data.style?.name || '',
      paletteName: data.palette?.name || '',
      colorNote: data.colorNote || '',
      elementNames: Array.isArray(data.elements) ? data.elements.map((item) => item.quantity > 1 ? `${item.name} × ${item.quantity}` : item.name).filter(Boolean) : [],
      durationMinutes: data.durationMinutes ?? null,
      preferredGenres: data.preferredGenres || '',
      songRequests: data.songRequests || '',
      moments: data.moments || '',
      serverCount: data.serverCount ?? null,
      durationHours: data.durationHours ?? null,
      startTime: data.startTime || '',
      endTime: data.endTime || '',
      modalityName: data.modality?.name || '',
      uniformName: data.uniform?.name || '',
      uniformNote: data.uniformNote || '',
      roleNames: Array.isArray(data.roles)
        ? data.roles.map((item) => item.quantity > 1 ? `${item.name} × ${item.quantity}` : item.name).filter(Boolean)
        : [],
      rentalDays: data.rentalDays ?? null,
      furnitureItemNames: Array.isArray(data.items)
        ? data.items.map((item) => item.quantity > 1 ? `${item.name} × ${item.quantity}` : item.name).filter(Boolean)
        : [],
      eventTime: data.eventTime || data.startTime || '',
      eventLocation: data.eventLocation || '',
    }
  } catch {
    return null
  }
}

export const findOwnedEvent = async (clientId, eventId) => {
  const id = Number(eventId)
  if (!Number.isInteger(id) || id < 1) return null
  const [rows] = await pool.query(
    `SELECT id, name, DATE_FORMAT(event_date, '%Y-%m-%d') AS event_date, guest_count, event_type,
      budget_target_cents, location, start_time
     FROM client_events WHERE id = ? AND client_id = ? LIMIT 1`,
    [id, clientId],
  )
  return rows[0] || null
}

const readMoney = (value) => {
  if (value === undefined || value === null || value === '') return null
  const amount = Number(value)
  if (!Number.isInteger(amount) || amount < 0 || amount > 1000000000) return undefined
  return amount
}

const readTime = (value) => {
  const text = String(value ?? '').trim()
  if (!text) return ''
  if (!/^\d{2}:\d{2}$/.test(text)) return null
  return text
}

const eventBudget = async (connection, clientId, eventId) => {
  const [rows] = await connection.query(
    `SELECT COALESCE(SUM(estimated_cents), 0) AS total
     FROM planner_items
     WHERE client_id = ? AND event_id = ? AND estimated_cents IS NOT NULL`,
    [clientId, eventId],
  )
  return Number(rows[0]?.total || 0)
}

const issuedQuoteStatuses = new Set(['emitida', 'modificacion_solicitada', 'cotizada'])

const classifyBudgetLine = (item) => {
  if (item.contractStatus === 'vigente' && item.contractedCents !== null) {
    return { kind: 'contratado', amountCents: item.contractedCents }
  }
  if (item.contractStatus === 'cancelado') {
    return { kind: 'cancelado', amountCents: item.contractedCents }
  }
  if (item.quotedCents !== null && issuedQuoteStatuses.has(item.quoteStatus)) {
    return { kind: 'cotizado', amountCents: item.quotedCents }
  }
  if (item.estimatedCents !== null) return { kind: 'estimado', amountCents: item.estimatedCents }
  return { kind: 'pendiente', amountCents: null }
}

export const buildEventBudget = async (clientId, eventId) => {
  const event = await findOwnedEvent(clientId, eventId)
  if (!event) return null
  const [plannerRows] = await pool.query(
    `SELECT pi.service_id, pi.estimated_cents, s.title, c.slug, c.title AS category_title
     FROM planner_items pi
     JOIN services s ON s.id = pi.service_id
     JOIN categories c ON c.id = s.category_id
     WHERE pi.client_id = ? AND pi.event_id = ?`,
    [clientId, eventId],
  )
  const [quoteRows] = await pool.query(
    `SELECT q.service_id, q.status, q.issued_amount_cents, s.title, c.slug, c.title AS category_title
     FROM quote_requests q
     JOIN services s ON s.id = q.service_id
     JOIN categories c ON c.id = s.category_id
     WHERE q.client_id = ? AND q.event_id = ?`,
    [clientId, eventId],
  )
  const [contractRows] = await pool.query(
    `SELECT sc.service_id, sc.status, sc.amount_cents, s.title, c.slug, c.title AS category_title
     FROM service_contracts sc
     JOIN services s ON s.id = sc.service_id
     JOIN categories c ON c.id = s.category_id
     WHERE sc.client_id = ? AND sc.event_id = ?`,
    [clientId, eventId],
  )
  const services = new Map()
  const ensure = (row) => {
    const current = services.get(row.service_id) || {
      serviceId: Number(row.service_id),
      title: row.title,
      slug: row.slug,
      categoryTitle: row.category_title,
      estimatedCents: null,
      quotedCents: null,
      contractedCents: null,
      quoteStatus: '',
      contractStatus: '',
    }
    services.set(row.service_id, current)
    return current
  }
  for (const row of plannerRows) {
    const current = ensure(row)
    current.estimatedCents = row.estimated_cents === null ? null : Number(row.estimated_cents)
  }
  for (const row of quoteRows) {
    const current = ensure(row)
    current.quoteStatus = row.status || ''
    current.quotedCents = row.issued_amount_cents === null ? null : Number(row.issued_amount_cents)
  }
  for (const row of contractRows) {
    const current = ensure(row)
    current.contractStatus = row.status || ''
    current.contractedCents = row.amount_cents === null ? null : Number(row.amount_cents)
  }
  const lines = [...services.values()].map((item) => ({ ...item, ...classifyBudgetLine(item) }))
  const categories = new Map()
  for (const line of lines) {
    const category = categories.get(line.slug) || {
      slug: line.slug,
      title: line.categoryTitle,
      estimatedCents: 0,
      quotedCents: 0,
      contractedCents: 0,
      services: [],
    }
    if (line.kind === 'estimado' && line.amountCents !== null) category.estimatedCents += line.amountCents
    if (line.kind === 'cotizado' && line.amountCents !== null) category.quotedCents += line.amountCents
    if (line.kind === 'contratado' && line.amountCents !== null) category.contractedCents += line.amountCents
    category.services.push({
      serviceId: line.serviceId,
      title: line.title,
      kind: line.kind,
      amountCents: line.amountCents,
    })
    categories.set(line.slug, category)
  }
  const sum = (kind) => lines.reduce((total, line) => line.kind === kind && line.amountCents !== null ? total + line.amountCents : total, 0)
  return {
    eventId: event.id,
    eventName: event.name,
    targetCents: event.budget_target_cents === null || event.budget_target_cents === undefined ? null : Number(event.budget_target_cents),
    estimatedCents: plannerRows.reduce((total, row) => row.estimated_cents === null ? total : total + Number(row.estimated_cents), 0),
    quotedCents: sum('cotizado'),
    contractedCents: sum('contratado'),
    pendingCount: lines.filter((line) => line.kind === 'pendiente').length,
    categories: [...categories.values()],
  }
}

const withTransaction = async (work) => {
  const connection = await pool.getConnection()
  try {
    await connection.beginTransaction()
    const result = await work(connection)
    await connection.commit()
    return result
  } catch (error) {
    await connection.rollback()
    throw error
  } finally {
    connection.release()
  }
}

export const addServiceToEvent = async ({ clientId, serviceId, eventId }) => {
  const event = await findOwnedEvent(clientId, eventId)
  if (!event) return { status: 404, message: 'El evento no existe o no te pertenece.' }
  return withTransaction(async (connection) => {
    const [locked] = await connection.query(
      'SELECT id FROM client_events WHERE id = ? AND client_id = ? LIMIT 1 FOR UPDATE',
      [event.id, clientId],
    )
    if (!locked[0]) return { status: 404, message: 'El evento no existe o no te pertenece.' }
    const [services] = await connection.query(
      'SELECT price_cents FROM services WHERE id = ? AND is_published = 1 LIMIT 1 FOR UPDATE',
      [serviceId],
    )
    if (!services[0]) return { status: 404, message: 'No encontramos ese servicio.' }
    const [existing] = await connection.query(
      'SELECT id FROM planner_items WHERE client_id = ? AND service_id = ? AND event_id = ? LIMIT 1 FOR UPDATE',
      [clientId, serviceId, event.id],
    )
    if (existing[0]) {
      const budgetCents = await eventBudget(connection, clientId, event.id)
      return { created: false, event, budgetCents, message: 'Este lugar ya está en el presupuesto de ese evento.' }
    }
    const estimatedCents = services[0].price_cents === null ? null : Number(services[0].price_cents)
    await connection.query(
      'INSERT INTO planner_items (client_id, service_id, event_id, estimated_cents) VALUES (?, ?, ?, ?)',
      [clientId, serviceId, event.id, estimatedCents],
    )
    const budgetCents = await eventBudget(connection, clientId, event.id)
    return { created: true, event, estimatedCents, budgetCents }
  })
}

export const requestServiceQuote = async ({ clientId, serviceId, eventId, notes }) => {
  const event = await findOwnedEvent(clientId, eventId)
  if (!event) return { status: 404, message: 'El evento no existe o no te pertenece.' }
  const observation = notes === undefined || notes === null || String(notes).trim() === '' ? '' : cleanText(notes, 500)
  if (observation === null) return { status: 400, message: 'Las observaciones admiten hasta 500 caracteres.' }
  return withTransaction(async (connection) => {
    const [locked] = await connection.query(
      'SELECT id FROM client_events WHERE id = ? AND client_id = ? LIMIT 1 FOR UPDATE',
      [event.id, clientId],
    )
    if (!locked[0]) return { status: 404, message: 'El evento no existe o no te pertenece.' }
    const [existing] = await connection.query(
      'SELECT id FROM quote_requests WHERE client_id = ? AND service_id = ? AND event_id = ? LIMIT 1 FOR UPDATE',
      [clientId, serviceId, event.id],
    )
    if (existing[0]) return { created: false, event, message: 'Ya enviaste una cotización de este lugar para ese evento.' }
    const [created] = await connection.query(
      `INSERT INTO quote_requests (client_id, service_id, event_id, notes, status) VALUES (?, ?, ?, ?, 'recibida')`,
      [clientId, serviceId, event.id, observation],
    )
    const [services] = await connection.query(
      'SELECT provider_id, title FROM services WHERE id = ? LIMIT 1',
      [serviceId],
    )
    const service = services[0]
    if (service && Number(service.provider_id) !== Number(clientId)) {
      await createNotification(connection, {
        userId: service.provider_id,
        type: 'quote_requested',
        title: 'Nueva solicitud de cotización',
        body: `${event.name}: ${service.title}`,
        href: '/proveedor/cotizaciones',
        quoteId: created.insertId,
      })
    }
    return { created: true, event }
  })
}

const toEvent = (row) => ({
  id: row.id,
  name: row.name,
  eventDate: dateLabel(row.event_date),
  guestCount: row.guest_count === null ? null : Number(row.guest_count),
  eventType: row.event_type || '',
  budgetTargetCents: row.budget_target_cents === null || row.budget_target_cents === undefined ? null : Number(row.budget_target_cents),
  location: row.location || '',
  startTime: row.start_time || '',
})

export const registerPlanning = (app, { requireUser, requireRole }) => {
  app.get('/api/events', requireUser, requireRole('cliente'), async (request, response) => {
    const [rows] = await pool.query(
      `SELECT id, name, DATE_FORMAT(event_date, '%Y-%m-%d') AS event_date, guest_count, event_type,
        budget_target_cents, location, start_time
       FROM client_events WHERE client_id = ? ORDER BY event_date IS NULL, event_date, id`,
      [request.account.id],
    )
    response.json({ events: rows.map(toEvent) })
  })

  app.get('/api/events/:eventId/budget', requireUser, requireRole('cliente'), async (request, response) => {
    const eventId = Number(request.params.eventId)
    if (!Number.isInteger(eventId) || eventId < 1) {
      response.status(400).json({ message: 'El evento no es válido.' })
      return
    }
    const budget = await buildEventBudget(request.account.id, eventId)
    if (!budget) {
      response.status(404).json({ message: 'El evento no existe o no te pertenece.' })
      return
    }
    response.json({ budget })
  })

  app.post('/api/events', requireUser, requireRole('cliente'), async (request, response) => {
    const name = cleanText(request.body?.name, 120)
    const eventDate = readDate(request.body?.eventDate)
    const guestCount = readGuests(request.body?.guestCount)
    const eventType = optionalText(request.body?.eventType, 80)
    const budgetTargetCents = readMoney(request.body?.budgetTargetCents)
    const location = optionalText(request.body?.location, 200)
    const startTime = readTime(request.body?.startTime)
    if (!name || name.length < 2) {
      response.status(400).json({ message: 'Escribe el nombre del evento.' })
      return
    }
    if (eventDate === undefined) {
      response.status(400).json({ message: 'La fecha del evento no es válida.' })
      return
    }
    if (guestCount === undefined || eventType === null || budgetTargetCents === undefined || location === null || startTime === null) {
      response.status(400).json({ message: 'Revisa los datos del evento.' })
      return
    }
    const [result] = await pool.query(
      `INSERT INTO client_events (client_id, name, event_date, guest_count, event_type, budget_target_cents, location, start_time)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [request.account.id, name, eventDate, guestCount, eventType, budgetTargetCents, location, startTime],
    )
    response.status(201).json({
      event: {
        id: result.insertId,
        name,
        eventDate,
        guestCount,
        eventType,
        budgetTargetCents,
        location,
        startTime,
      },
    })
  })

  app.put('/api/events/:eventId', requireUser, requireRole('cliente'), async (request, response) => {
    const event = await findOwnedEvent(request.account.id, request.params.eventId)
    if (!event) {
      response.status(404).json({ message: 'El evento no existe o no te pertenece.' })
      return
    }
    const name = cleanText(request.body?.name, 120)
    const eventDate = readDate(request.body?.eventDate)
    const guestCount = readGuests(request.body?.guestCount)
    const eventType = optionalText(request.body?.eventType, 80)
    const budgetTargetCents = readMoney(request.body?.budgetTargetCents)
    const location = optionalText(request.body?.location, 200)
    const startTime = readTime(request.body?.startTime)
    if (!name || name.length < 2) {
      response.status(400).json({ message: 'Escribe el nombre del evento.' })
      return
    }
    if (eventDate === undefined || guestCount === undefined || eventType === null || budgetTargetCents === undefined || location === null || startTime === null) {
      response.status(400).json({ message: 'Revisa los datos del evento.' })
      return
    }
    await pool.query(
      `UPDATE client_events
       SET name = ?, event_date = ?, guest_count = ?, event_type = ?, budget_target_cents = ?, location = ?, start_time = ?
       WHERE id = ? AND client_id = ?`,
      [name, eventDate, guestCount, eventType, budgetTargetCents, location, startTime, event.id, request.account.id],
    )
    response.json({
      event: {
        id: event.id,
        name,
        eventDate,
        guestCount,
        eventType,
        budgetTargetCents,
        location,
        startTime,
      },
    })
  })

  app.get('/api/planner', requireUser, requireRole('cliente'), async (request, response) => {
    const [rows] = await pool.query(
      `SELECT e.id AS event_id, e.name, DATE_FORMAT(e.event_date, '%Y-%m-%d') AS event_date, e.guest_count, e.event_type,
        e.budget_target_cents, e.location, e.start_time,
        pi.id AS planner_item_id, pi.estimated_cents, pi.selection_json,
        s.id AS service_id, s.title, s.image_url, c.slug, c.title AS category_title, c.image_url AS category_image,
        p.business_name, owner.full_name AS provider_name
       FROM client_events e
       LEFT JOIN planner_items pi ON pi.event_id = e.id AND pi.client_id = e.client_id
       LEFT JOIN services s ON s.id = pi.service_id
       LEFT JOIN categories c ON c.id = s.category_id
       LEFT JOIN users owner ON owner.id = s.provider_id
       LEFT JOIN provider_profiles p ON p.user_id = owner.id
       WHERE e.client_id = ?
       ORDER BY e.id, pi.id`,
      [request.account.id],
    )
    const events = new Map()
    for (const row of rows) {
      const current = events.get(row.event_id) || {
        id: row.event_id,
        name: row.name,
        eventDate: dateLabel(row.event_date),
        guestCount: row.guest_count === null ? null : Number(row.guest_count),
        eventType: row.event_type || '',
        budgetTargetCents: row.budget_target_cents === null ? null : Number(row.budget_target_cents),
        location: row.location || '',
        startTime: row.start_time || '',
        budgetCents: 0,
        items: [],
      }
      if (row.service_id) {
        const estimatedCents = row.estimated_cents === null ? null : Number(row.estimated_cents)
        if (estimatedCents !== null) current.budgetCents += estimatedCents
        current.items.push({
          plannerItemId: row.planner_item_id,
          serviceId: row.service_id,
          title: row.title,
          slug: row.slug,
          categoryTitle: row.category_title,
          imageUrl: row.image_url || row.category_image || null,
          providerName: row.business_name || row.provider_name || '',
          estimatedCents,
          selection: selectionSummary(row.selection_json),
        })
      }
      events.set(row.event_id, current)
    }
    response.json({ events: [...events.values()] })
  })

  app.delete('/api/planner/items/:serviceId', requireUser, requireRole('cliente'), async (request, response) => {
    const serviceId = Number(request.params.serviceId)
    const eventId = Number(request.query.eventId || request.body?.eventId)
    if (!Number.isInteger(serviceId) || serviceId < 1 || !Number.isInteger(eventId) || eventId < 1) {
      response.status(400).json({ message: 'El servicio o el evento no son válidos.' })
      return
    }
    const event = await findOwnedEvent(request.account.id, eventId)
    if (!event) {
      response.status(404).json({ message: 'El evento no existe o no te pertenece.' })
      return
    }
    const [contracts] = await pool.query(
      'SELECT id FROM service_contracts WHERE client_id = ? AND event_id = ? AND service_id = ? LIMIT 1',
      [request.account.id, eventId, serviceId],
    )
    if (contracts[0]) {
      response.status(409).json({ message: 'No puedes eliminar un servicio ya contratado.' })
      return
    }
    const [result] = await pool.query(
      'DELETE FROM planner_items WHERE client_id = ? AND event_id = ? AND service_id = ?',
      [request.account.id, eventId, serviceId],
    )
    if (!result.affectedRows) {
      response.status(404).json({ message: 'Ese servicio no está en el planificador.' })
      return
    }
    const budgetCents = await eventBudget(pool, request.account.id, eventId)
    response.json({ ok: true, budgetCents })
  })

  app.get('/api/quotes', requireUser, requireRole('cliente', 'proveedor', 'admin'), async (request, response) => {
    const filters = []
    const params = []
    if (request.account.role === 'cliente') {
      filters.push('q.client_id = ?')
      params.push(request.account.id)
    } else if (request.account.role === 'proveedor') {
      filters.push('s.provider_id = ?')
      params.push(request.account.id)
    }
    const where = filters.length ? `WHERE ${filters.join(' AND ')}` : ''
    const [rows] = await pool.query(
      `SELECT q.id, q.notes, q.status, q.selection_json, q.event_id, DATE_FORMAT(q.created_at, '%Y-%m-%d') AS requested_on,
        q.issued_amount_cents, q.currency, q.conditions_text, q.offer_detail,
        DATE_FORMAT(q.valid_until, '%Y-%m-%d') AS valid_until, DATE_FORMAT(q.issued_at, '%Y-%m-%d') AS issued_on,
        e.name AS event_name, DATE_FORMAT(e.event_date, '%Y-%m-%d') AS event_date, e.guest_count,
        s.id AS service_id, s.title AS service_title, c.slug,
        client.full_name AS client_name, p.business_name, owner.full_name AS provider_name
       FROM quote_requests q
       JOIN services s ON s.id = q.service_id
       JOIN categories c ON c.id = s.category_id
       JOIN users client ON client.id = q.client_id
       JOIN users owner ON owner.id = s.provider_id
       LEFT JOIN provider_profiles p ON p.user_id = owner.id
       LEFT JOIN client_events e ON e.id = q.event_id
       ${where}
       ORDER BY q.id DESC`,
      params,
    )
    const quoteIds = rows.map((row) => row.id)
    const versionsByQuote = new Map()
    if (quoteIds.length) {
      const [versionRows] = await pool.query(
        `SELECT v.id, v.quote_id, v.version_number, v.amount_cents, v.currency, v.conditions_text, v.offer_detail, v.status,
          DATE_FORMAT(v.valid_until, '%Y-%m-%d') AS valid_until,
          DATE_FORMAT(v.created_at, '%Y-%m-%d') AS created_on,
          author.full_name AS author_name
         FROM quote_versions v
         JOIN users author ON author.id = v.author_id
         WHERE v.quote_id IN (?)
         ORDER BY v.quote_id, v.version_number DESC`,
        [quoteIds],
      )
      for (const version of versionRows) {
        const list = versionsByQuote.get(version.quote_id) || []
        list.push({
          id: version.id,
          versionNumber: Number(version.version_number),
          amountCents: Number(version.amount_cents),
          currency: version.currency || 'MXN',
          conditions: version.conditions_text || '',
          offerDetail: version.offer_detail || '',
          validUntil: dateLabel(version.valid_until),
          createdOn: dateLabel(version.created_on),
          status: version.status || 'vigente',
          authorName: version.author_name || '',
        })
        versionsByQuote.set(version.quote_id, list)
      }
    }
    response.json({
      quotes: rows.map((row) => {
        const versions = versionsByQuote.get(row.id) || []
        const current = versions.find((version) => version.status === 'vigente')
          || versions.find((version) => version.status === 'aceptada')
          || null
        return {
          id: row.id,
          notes: row.notes || '',
          status: row.status || 'recibida',
          requestedOn: dateLabel(row.requested_on),
          eventId: row.event_id === null || row.event_id === undefined ? null : Number(row.event_id),
          eventName: row.event_name || '',
          eventDate: dateLabel(row.event_date),
          guestCount: row.guest_count === null ? null : Number(row.guest_count),
          serviceId: row.service_id,
          serviceTitle: row.service_title,
          slug: row.slug,
          clientName: row.client_name,
          providerName: row.business_name || row.provider_name,
          selection: selectionSummary(row.selection_json),
          issuedAmountCents: row.issued_amount_cents === null || row.issued_amount_cents === undefined ? null : Number(row.issued_amount_cents),
          currency: row.currency || 'MXN',
          conditions: row.conditions_text || '',
          offerDetail: row.offer_detail || '',
          validUntil: dateLabel(row.valid_until),
          issuedOn: dateLabel(row.issued_on),
          currentVersion: current ? current.versionNumber : null,
          versions,
        }
      }),
    })
  })

  app.post('/api/quotes/:quoteId/issue', requireUser, requireRole('proveedor'), async (request, response) => {
    const quoteId = Number(request.params.quoteId)
    if (!Number.isInteger(quoteId) || quoteId < 1) {
      response.status(400).json({ message: 'La cotización no es válida.' })
      return
    }
    const amountCents = readMoney(request.body?.amountCents)
    if (amountCents === undefined || amountCents === null || amountCents < 1) {
      response.status(400).json({ message: 'Indica un monto mayor a cero.' })
      return
    }
    const conditions = cleanText(request.body?.conditions, 1000)
    if (!conditions) {
      response.status(400).json({ message: 'Escribe las condiciones de la cotización. Admiten hasta 1000 caracteres.' })
      return
    }
    const offerDetail = optionalText(request.body?.offerDetail, 1000)
    if (offerDetail === null) {
      response.status(400).json({ message: 'El detalle de la selección admite hasta 1000 caracteres.' })
      return
    }
    const validUntil = readDate(request.body?.validUntil)
    if (validUntil === undefined) {
      response.status(400).json({ message: 'La vigencia debe tener formato AAAA-MM-DD.' })
      return
    }
    if (validUntil) {
      const today = new Date()
      const todayText = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
      if (validUntil < todayText) {
        response.status(400).json({ message: 'La vigencia no puede ser una fecha pasada.' })
        return
      }
    }
    let versionNumber = 0
    try {
      versionNumber = await withTransaction(async (connection) => {
        const [rows] = await connection.query(
          `SELECT q.id, q.client_id, q.status, q.issued_amount_cents, q.currency, q.conditions_text, q.offer_detail,
            DATE_FORMAT(q.valid_until, '%Y-%m-%d') AS valid_until, s.title AS service_title
           FROM quote_requests q
           JOIN services s ON s.id = q.service_id
           WHERE q.id = ? AND s.provider_id = ?
           LIMIT 1 FOR UPDATE`,
          [quoteId, request.account.id],
        )
        const quote = rows[0]
        if (!quote) return { status: 404, message: 'No encontramos esa solicitud o no corresponde a tus servicios.' }
        if (!['recibida', 'modificacion_solicitada', 'emitida'].includes(quote.status)) {
          return { status: 409, message: 'Esta solicitud ya no admite una cotización formal.' }
        }
        const [maxRows] = await connection.query(
          'SELECT COALESCE(MAX(version_number), 0) AS max_version FROM quote_versions WHERE quote_id = ?',
          [quote.id],
        )
        let nextVersion = Number(maxRows[0].max_version) + 1
        if (nextVersion === 1 && quote.issued_amount_cents !== null && quote.issued_amount_cents !== undefined) {
          await connection.query(
            `INSERT INTO quote_versions
              (quote_id, version_number, amount_cents, currency, conditions_text, offer_detail, valid_until, author_id, status)
             VALUES (?, 1, ?, ?, ?, ?, ?, ?, 'reemplazada')`,
            [quote.id, Number(quote.issued_amount_cents), quote.currency || 'MXN', quote.conditions_text || '', quote.offer_detail || '', quote.valid_until, request.account.id],
          )
          nextVersion = 2
        }
        await connection.query(
          `UPDATE quote_versions SET status = 'reemplazada' WHERE quote_id = ? AND status = 'vigente'`,
          [quote.id],
        )
        await connection.query(
          `INSERT INTO quote_versions
            (quote_id, version_number, amount_cents, currency, conditions_text, offer_detail, valid_until, author_id, status)
           VALUES (?, ?, ?, 'MXN', ?, ?, ?, ?, 'vigente')`,
          [quote.id, nextVersion, amountCents, conditions, offerDetail || '', validUntil, request.account.id],
        )
        await connection.query(
          `UPDATE quote_requests
           SET issued_amount_cents = ?, currency = 'MXN', conditions_text = ?, offer_detail = ?, valid_until = ?, issued_at = CURRENT_TIMESTAMP, status = 'emitida'
           WHERE id = ?`,
          [amountCents, conditions, offerDetail || '', validUntil, quote.id],
        )
        if (Number(quote.client_id) !== Number(request.account.id)) {
          await createNotification(connection, {
            userId: quote.client_id,
            type: 'quote_issued',
            title: 'Cotización emitida',
            body: `${quote.service_title}: el proveedor envió una cotización formal.`,
            href: '/eventos',
            quoteId: quote.id,
          })
        }
        return nextVersion
      })
    } catch (error) {
      if (error?.code === 'ER_DUP_ENTRY') {
        response.status(409).json({ message: 'Esa versión ya fue registrada. Vuelve a emitir.' })
        return
      }
      throw error
    }
    if (versionNumber?.status) {
      response.status(versionNumber.status).json({ message: versionNumber.message })
      return
    }
    response.json({
      ok: true,
      status: 'emitida',
      issuedAmountCents: amountCents,
      currency: 'MXN',
      conditions,
      offerDetail: offerDetail || '',
      validUntil,
      versionNumber,
    })
  })

  app.post('/api/quotes/:quoteId/accept', requireUser, requireRole('cliente'), async (request, response) => {
    const quoteId = Number(request.params.quoteId)
    if (!Number.isInteger(quoteId) || quoteId < 1) {
      response.status(400).json({ message: 'La cotización no es válida.' })
      return
    }
    const requestedRaw = request.body?.versionNumber
    let requestedVersion = null
    if (requestedRaw !== undefined && requestedRaw !== null && requestedRaw !== '') {
      requestedVersion = Number(requestedRaw)
      if (!Number.isInteger(requestedVersion) || requestedVersion < 1) {
        response.status(400).json({ message: 'La versión no es válida.' })
        return
      }
    }
    try {
      const result = await withTransaction(async (connection) => {
        const [rows] = await connection.query(
          `SELECT q.id, q.status, q.event_id, q.service_id, q.client_id, q.selection_json,
            q.issued_amount_cents, q.conditions_text, pi.estimated_cents, s.provider_id, s.title AS service_title
           FROM quote_requests q
           JOIN services s ON s.id = q.service_id
           LEFT JOIN planner_items pi ON pi.client_id = q.client_id AND pi.event_id = q.event_id AND pi.service_id = q.service_id
           WHERE q.id = ? AND q.client_id = ?
           LIMIT 1 FOR UPDATE`,
          [quoteId, request.account.id],
        )
        const quote = rows[0]
        if (!quote) return { status: 404, message: 'No encontramos esa cotización.' }
        if (!quote.event_id) return { status: 400, message: 'La cotización no está asociada a un evento.' }
        if (quote.status === 'aceptada') return { status: 409, message: 'Esta cotización ya fue aceptada.' }
        if (quote.status === 'rechazada' || quote.status === 'cancelada') {
          return { status: 409, message: 'No puedes aceptar una cotización rechazada o cancelada.' }
        }
        const [versions] = await connection.query(
          `SELECT id, version_number, amount_cents, conditions_text
           FROM quote_versions
           WHERE quote_id = ? AND status = 'vigente'
           LIMIT 1 FOR UPDATE`,
          [quote.id],
        )
        const currentVersion = versions[0] || null
        if (!currentVersion) {
          return { status: 409, message: 'Solo puedes contratar una cotización emitida por el proveedor.' }
        }
        if (requestedVersion !== null && Number(currentVersion.version_number) !== requestedVersion) {
          return { status: 409, message: 'Hay una versión más reciente. Solo puedes aceptar la versión vigente.' }
        }
        const amountCents = Number(currentVersion.amount_cents)
        const contractConditions = String(currentVersion.conditions_text || '').slice(0, 500)
        const [existing] = await connection.query(
          'SELECT id, status FROM service_contracts WHERE client_id = ? AND event_id = ? AND service_id = ? LIMIT 1 FOR UPDATE',
          [request.account.id, quote.event_id, quote.service_id],
        )
        if (existing[0]?.status === 'cancelado') {
          return { status: 409, message: 'Este servicio ya tuvo una contratación en el evento. Un contrato cancelado no se vuelve a formalizar.' }
        }
        if (existing[0]) return { status: 409, message: 'Este servicio ya está contratado en el evento.' }
        await connection.query(
          `INSERT INTO service_contracts
            (client_id, event_id, service_id, quote_id, quote_version_id, amount_cents, conditions_text, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'vigente')`,
          [request.account.id, quote.event_id, quote.service_id, quote.id, currentVersion ? currentVersion.id : null, amountCents, contractConditions],
        )
        if (currentVersion) {
          await connection.query(`UPDATE quote_versions SET status = 'aceptada' WHERE id = ?`, [currentVersion.id])
        }
        await connection.query(`UPDATE quote_requests SET status = 'aceptada' WHERE id = ?`, [quote.id])
        if (Number(quote.provider_id) !== Number(request.account.id)) {
          await createNotification(connection, {
            userId: quote.provider_id,
            type: 'contract_created',
            title: 'Contrato formalizado',
            body: `${quote.service_title}: el cliente aceptó la cotización vigente.`,
            href: '/proveedor/contrataciones',
            quoteId: quote.id,
          })
        }
        return {
          ok: true,
          amountCents,
          eventId: Number(quote.event_id),
          serviceId: Number(quote.service_id),
          versionNumber: currentVersion ? Number(currentVersion.version_number) : null,
        }
      })
      if (result.status) {
        response.status(result.status).json({ message: result.message })
        return
      }
      response.json(result)
    } catch (error) {
      if (error?.code === 'ER_DUP_ENTRY') {
        response.status(409).json({ message: 'Este servicio ya está contratado en el evento.' })
        return
      }
      throw error
    }
  })

  app.post('/api/quotes/:quoteId/reject', requireUser, requireRole('cliente'), async (request, response) => {
    const quoteId = Number(request.params.quoteId)
    if (!Number.isInteger(quoteId) || quoteId < 1) {
      response.status(400).json({ message: 'La cotización no es válida.' })
      return
    }
    const [rows] = await pool.query(
      'SELECT id, status FROM quote_requests WHERE id = ? AND client_id = ? LIMIT 1',
      [quoteId, request.account.id],
    )
    const quote = rows[0]
    if (!quote) {
      response.status(404).json({ message: 'No encontramos esa cotización.' })
      return
    }
    if (quote.status === 'aceptada') {
      response.status(409).json({ message: 'Una cotización aceptada no puede rechazarse desde aquí.' })
      return
    }
    await pool.query(`UPDATE quote_requests SET status = 'rechazada' WHERE id = ?`, [quote.id])
    const [parties] = await pool.query(
      `SELECT s.provider_id, s.title FROM quote_requests q JOIN services s ON s.id = q.service_id WHERE q.id = ? LIMIT 1`,
      [quote.id],
    )
    const party = parties[0]
    if (party && Number(party.provider_id) !== Number(request.account.id)) {
      await createNotification(pool, {
        userId: party.provider_id,
        type: 'quote_rejected',
        title: 'Cotización rechazada',
        body: `${party.title}: el cliente rechazó la cotización.`,
        href: '/proveedor/cotizaciones',
        quoteId: quote.id,
      })
    }
    response.json({ ok: true })
  })

  app.post('/api/quotes/:quoteId/request-modification', requireUser, requireRole('cliente'), async (request, response) => {
    const quoteId = Number(request.params.quoteId)
    const notes = optionalText(request.body?.notes, 500)
    if (!Number.isInteger(quoteId) || quoteId < 1) {
      response.status(400).json({ message: 'La cotización no es válida.' })
      return
    }
    if (notes === null) {
      response.status(400).json({ message: 'Las observaciones admiten hasta 500 caracteres.' })
      return
    }
    const [rows] = await pool.query(
      'SELECT id, status, notes FROM quote_requests WHERE id = ? AND client_id = ? LIMIT 1',
      [quoteId, request.account.id],
    )
    const quote = rows[0]
    if (!quote) {
      response.status(404).json({ message: 'No encontramos esa cotización.' })
      return
    }
    if (quote.status === 'aceptada' || quote.status === 'rechazada' || quote.status === 'cancelada') {
      response.status(409).json({ message: 'Esta cotización ya no admite modificaciones.' })
      return
    }
    const mergedNotes = notes
      ? `${quote.notes || ''}${quote.notes ? '\n' : ''}[Modificación solicitada] ${notes}`.slice(0, 500)
      : quote.notes
    await pool.query(`UPDATE quote_requests SET status = 'modificacion_solicitada', notes = ? WHERE id = ?`, [mergedNotes, quote.id])
    const [parties] = await pool.query(
      `SELECT s.provider_id, s.title FROM quote_requests q JOIN services s ON s.id = q.service_id WHERE q.id = ? LIMIT 1`,
      [quote.id],
    )
    const party = parties[0]
    if (party && Number(party.provider_id) !== Number(request.account.id)) {
      await createNotification(pool, {
        userId: party.provider_id,
        type: 'modification_requested',
        title: 'Modificación solicitada',
        body: `${party.title}: el cliente pidió ajustar la cotización.`,
        href: '/proveedor/cotizaciones',
        quoteId: quote.id,
      })
    }
    response.json({ ok: true })
  })

  app.get('/api/contracts', requireUser, requireRole('cliente', 'proveedor'), async (request, response) => {
    const filters = []
    const params = []
    if (request.account.role === 'cliente') {
      filters.push('sc.client_id = ?')
      params.push(request.account.id)
    } else {
      filters.push('s.provider_id = ?')
      params.push(request.account.id)
    }
    const [rows] = await pool.query(
      `SELECT sc.id, sc.amount_cents, sc.status, sc.conditions_text, sc.cancel_reason, DATE_FORMAT(sc.created_at, '%Y-%m-%d') AS hired_on,
        sc.event_id, e.name AS event_name, DATE_FORMAT(e.event_date, '%Y-%m-%d') AS event_date,
        s.id AS service_id, s.title AS service_title, s.image_url, c.slug, c.title AS category_title, c.image_url AS category_image,
        p.business_name, owner.full_name AS provider_name, client.full_name AS client_name,
        sc.quote_id, sc.quote_version_id, qv.version_number
       FROM service_contracts sc
       JOIN client_events e ON e.id = sc.event_id
       JOIN services s ON s.id = sc.service_id
       JOIN categories c ON c.id = s.category_id
       JOIN users client ON client.id = sc.client_id
       JOIN users owner ON owner.id = s.provider_id
       LEFT JOIN provider_profiles p ON p.user_id = owner.id
       LEFT JOIN quote_versions qv ON qv.id = sc.quote_version_id
       WHERE ${filters.join(' AND ')}
       ORDER BY sc.id DESC`,
      params,
    )
    response.json({
      contracts: rows.map((row) => ({
        id: row.id,
        amountCents: row.amount_cents === null ? null : Number(row.amount_cents),
        status: row.status || 'vigente',
        hiredOn: dateLabel(row.hired_on),
        eventId: Number(row.event_id),
        eventName: row.event_name || '',
        eventDate: dateLabel(row.event_date),
        serviceId: Number(row.service_id),
        serviceTitle: row.service_title,
        slug: row.slug,
        categoryTitle: row.category_title,
        imageUrl: row.image_url || row.category_image || null,
        providerName: row.business_name || row.provider_name || '',
        clientName: row.client_name || '',
        quoteId: row.quote_id === null ? null : Number(row.quote_id),
        quoteVersionId: row.quote_version_id === null ? null : Number(row.quote_version_id),
        versionNumber: row.version_number === null || row.version_number === undefined ? null : Number(row.version_number),
        conditions: row.conditions_text || '',
        cancelReason: row.cancel_reason || '',
      })),
    })
  })

  app.post('/api/contracts/:contractId/cancel', requireUser, requireRole('cliente', 'proveedor'), async (request, response) => {
    const contractId = Number(request.params.contractId)
    const reason = optionalText(request.body?.reason, 500)
    if (!Number.isInteger(contractId) || contractId < 1) {
      response.status(400).json({ message: 'El contrato no es válido.' })
      return
    }
    if (reason === null) {
      response.status(400).json({ message: 'El motivo admite hasta 500 caracteres.' })
      return
    }
    const ownerFilter = request.account.role === 'cliente' ? 'sc.client_id = ?' : 's.provider_id = ?'
    const [rows] = await pool.query(
      `SELECT sc.id, sc.status
       FROM service_contracts sc
       JOIN services s ON s.id = sc.service_id
       WHERE sc.id = ? AND ${ownerFilter}
       LIMIT 1`,
      [contractId, request.account.id],
    )
    const contract = rows[0]
    if (!contract) {
      response.status(404).json({ message: 'No encontramos ese contrato.' })
      return
    }
    if (contract.status === 'cancelado') {
      response.status(409).json({ message: 'Este contrato ya está cancelado.' })
      return
    }
    if (contract.status !== 'vigente') {
      response.status(409).json({ message: 'Solo un contrato vigente puede cancelarse.' })
      return
    }
    await pool.query(
      `UPDATE service_contracts SET status = 'cancelado', cancel_reason = ? WHERE id = ? AND status = 'vigente'`,
      [reason || '', contract.id],
    )
    response.json({ ok: true, status: 'cancelado' })
  })

  app.get('/api/providers/:providerId', async (request, response) => {
    const providerId = Number(request.params.providerId)
    if (!Number.isInteger(providerId) || providerId < 1) {
      response.status(404).json({ message: 'No encontramos ese proveedor.' })
      return
    }
    const [providers] = await pool.query(
      `SELECT u.id, u.full_name, p.business_name, p.city, p.description
       FROM users u
       LEFT JOIN provider_profiles p ON p.user_id = u.id
       WHERE u.id = ? AND u.role = 'proveedor' LIMIT 1`,
      [providerId],
    )
    const provider = providers[0]
    if (!provider) {
      response.status(404).json({ message: 'No encontramos ese proveedor.' })
      return
    }
    const [services] = await pool.query(
      `SELECT s.id, s.title, c.slug, c.title AS category_title
       FROM services s
       JOIN categories c ON c.id = s.category_id
       WHERE s.provider_id = ? AND s.is_published = 1
       ORDER BY c.sort_order, s.id`,
      [providerId],
    )
    response.json({
      provider: {
        id: provider.id,
        businessName: provider.business_name || provider.full_name,
        city: provider.city || '',
        description: provider.description || '',
      },
      services: services.map((service) => ({
        id: service.id,
        title: service.title,
        slug: service.slug,
        categoryTitle: service.category_title,
      })),
    })
  })
}
