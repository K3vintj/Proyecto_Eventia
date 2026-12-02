import { useEffect, useState, type FormEvent } from 'react'
import { CatalogError, formatPrice } from './catalog-api'
import { cancelContract, createEvent, fetchContracts, fetchEvents, fetchPlanner, fetchQuotes, formatEventDate, issueQuote, type ClientEvent, type PlannerEvent, type QuoteRecord, type ServiceContract } from './venue-api'

const statusLabel = (status: string) => {
  if (status === 'recibida') return 'Recibida'
  if (status === 'emitida') return 'Emitida'
  if (status === 'modificacion_solicitada') return 'Modificación solicitada'
  if (status === 'aceptada') return 'Aceptada'
  if (status === 'rechazada') return 'Rechazada'
  if (status === 'cancelada') return 'Cancelada'
  return status
}

const pesosToCents = (value: string) => {
  const normalized = value.replace(',', '.').trim()
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null
  const cents = Math.round(Number(normalized) * 100)
  if (!Number.isInteger(cents) || cents < 1 || cents > 1000000000) return null
  return cents
}

const selectionLine = (quote: QuoteRecord) => {
  if (!quote.selection) return ''
  return [
    quote.selection.packageName,
    quote.selection.styleName,
    quote.selection.paletteName,
    quote.selection.colorNote,
    quote.selection.durationMinutes ? `${quote.selection.durationMinutes} min` : '',
    quote.selection.preferredGenres,
    quote.selection.songRequests,
    quote.selection.serverCount ? `${quote.selection.serverCount} meseros` : '',
    quote.selection.durationHours ? `${quote.selection.durationHours} h` : '',
    quote.selection.modalityName,
    quote.selection.uniformName,
    quote.selection.rentalDays ? `${quote.selection.rentalDays} día(s)` : '',
    quote.selection.guests ? `${quote.selection.guests.toLocaleString('es-MX')} invitados` : '',
    quote.selection.eventTime,
    quote.selection.eventLocation,
    ...(quote.selection.elementNames || []),
    ...(quote.selection.roleNames || []),
    ...(quote.selection.furnitureItemNames || []),
    ...quote.selection.menuNames,
    ...quote.selection.addonNames,
  ].filter(Boolean).join(' · ')
}

export const ClientEvents = ({ onNavigate }: { onNavigate: (path: string) => void }) => {
  const [events, setEvents] = useState<ClientEvent[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [message, setMessage] = useState('')
  const [name, setName] = useState('')
  const [eventDate, setEventDate] = useState('')
  const [guestCount, setGuestCount] = useState('')
  const [eventType, setEventType] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  const load = () => {
    setIsLoading(true)
    fetchEvents()
      .then((result) => setEvents(result.events))
      .catch((error: unknown) => setMessage(error instanceof CatalogError ? error.message : 'No se pudieron cargar los eventos.'))
      .finally(() => setIsLoading(false))
  }

  useEffect(() => { load() }, [])

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault()
    setMessage('')
    setIsSaving(true)
    try {
      const result = await createEvent({ name, eventDate, guestCount, eventType })
      setEvents((current) => [...current, result.event])
      setName('')
      setEventDate('')
      setGuestCount('')
      setEventType('')
    } catch (error: unknown) {
      setMessage(error instanceof CatalogError ? error.message : 'No se pudo crear el evento.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <section className="planning-panel" aria-labelledby="my-events">
      <div className="planning-heading"><h2 id="my-events">Mis eventos</h2><p>Celebraciones en las que puedes planear servicios.</p></div>
      {isLoading ? <p>Cargando eventos…</p> : null}
      {!isLoading && events.length === 0 ? <p>Todavía no tienes eventos. Crea el primero para agregar lugares a su presupuesto.</p> : null}
      {events.map((item) => (
        <div className="planning-row" key={item.id}>
          <div><strong>{item.name}</strong><small>{formatEventDate(item.eventDate)}{item.eventType ? ` · ${item.eventType}` : ''}</small></div>
          <b>{item.guestCount ? `${item.guestCount.toLocaleString('es-MX')} invitados` : 'Sin invitados'}</b>
          <button className="outline-button compact" type="button" onClick={() => onNavigate('/planificador')}>Ver planificación</button>
        </div>
      ))}
      <form className="venue-form" onSubmit={handleCreate}>
        <h3>{events.length === 0 ? 'Crear mi primer evento' : 'Crear evento'}</h3>
        <label htmlFor="client-event-name">Nombre del evento</label>
        <input id="client-event-name" value={name} onChange={(event) => setName(event.target.value)} required />
        <label htmlFor="client-event-date">Fecha</label>
        <input id="client-event-date" type="date" value={eventDate} onChange={(event) => setEventDate(event.target.value)} />
        <label htmlFor="client-event-guests">Número de invitados</label>
        <input id="client-event-guests" inputMode="numeric" value={guestCount} onChange={(event) => setGuestCount(event.target.value)} />
        <label htmlFor="client-event-type">Tipo de celebración</label>
        <input id="client-event-type" value={eventType} onChange={(event) => setEventType(event.target.value)} />
        {message ? <p role="alert">{message}</p> : null}
        <button className="search-button" type="submit" disabled={isSaving}>{isSaving ? 'Creando…' : 'Guardar evento'}</button>
      </form>
    </section>
  )
}

export const ClientPlanner = ({ onNavigate }: { onNavigate: (path: string) => void }) => {
  const [events, setEvents] = useState<PlannerEvent[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [message, setMessage] = useState('')

  useEffect(() => {
    fetchPlanner()
      .then((result) => setEvents(result.events))
      .catch((error: unknown) => setMessage(error instanceof CatalogError ? error.message : 'No se pudo cargar la planificación.'))
      .finally(() => setIsLoading(false))
  }, [])

  return (
    <section className="planning-panel" aria-labelledby="planner-title">
      <div className="planning-heading"><h2 id="planner-title">Planificador</h2><p>Los lugares agregados siguen en el presupuesto. No están contratados.</p></div>
      {isLoading ? <p>Cargando planificación…</p> : null}
      {message ? <p role="alert">{message}</p> : null}
      {!isLoading && events.length === 0 ? <p>No hay eventos. <button className="outline-button compact" type="button" onClick={() => onNavigate('/eventos')}>Crear mi primer evento</button></p> : null}
      {events.map((event) => (
        <article className="planning-event" key={event.id}>
          <h3>{event.name}</h3>
          <p>{formatEventDate(event.eventDate)} · {event.guestCount ? `${event.guestCount.toLocaleString('es-MX')} invitados` : 'Sin invitados'}</p>
          {event.items.length === 0 ? <p>Este evento todavía no tiene servicios en el presupuesto.</p> : null}
          {event.items.map((item) => (
            <div className="planning-row" key={`${event.id}-${item.serviceId}`}>
              <div>
                <strong>{item.title}</strong>
                <small>{item.categoryTitle}</small>
                {item.selection ? <small>{[item.selection.packageName, item.selection.styleName, item.selection.paletteName, item.selection.colorNote, item.selection.durationMinutes ? `${item.selection.durationMinutes} min` : '', item.selection.preferredGenres, item.selection.serverCount ? `${item.selection.serverCount} meseros` : '', item.selection.durationHours ? `${item.selection.durationHours} h` : '', item.selection.modalityName, item.selection.rentalDays ? `${item.selection.rentalDays} día(s)` : '', item.selection.guests ? `${item.selection.guests.toLocaleString('es-MX')} invitados` : '', ...(item.selection.elementNames || []), ...(item.selection.roleNames || []), ...(item.selection.furnitureItemNames || []), ...item.selection.menuNames, ...item.selection.addonNames].filter(Boolean).join(' · ')}</small> : null}
              </div>
              <b>{item.estimatedCents === null ? 'Precio por confirmar' : formatPrice(item.estimatedCents)}{item.selection?.pendingQuote ? ' · sujeto a cotización' : ''}</b>
              <a href={`/categorias/${item.slug}/servicios/${item.serviceId}`} onClick={(click) => { click.preventDefault(); onNavigate(`/categorias/${item.slug}/servicios/${item.serviceId}`) }}>{item.slug === 'banquetes' ? 'Ver banquete' : item.slug === 'locacion' ? 'Ver lugar' : item.slug === 'flores-decoracion' ? 'Ver decoración' : item.slug === 'musica' ? 'Ver música' : item.slug === 'meseros' ? 'Ver meseros' : item.slug === 'mobiliario' ? 'Ver mobiliario' : 'Ver servicio'}</a>
            </div>
          ))}
          <p>Presupuesto estimado: <strong>{event.items.some((item) => item.estimatedCents !== null) ? formatPrice(event.budgetCents) : 'Sin montos confirmados'}</strong></p>
        </article>
      ))}
    </section>
  )
}

const canIssue = (status: string) => status === 'recibida' || status === 'modificacion_solicitada' || status === 'emitida'

const versionStatusLabel = (status: string) => {
  if (status === 'vigente') return 'Vigente'
  if (status === 'reemplazada') return 'Reemplazada'
  if (status === 'aceptada') return 'Aceptada'
  return status
}

const QuoteHistory = ({ quote }: { quote: QuoteRecord }) => {
  const versions = quote.versions || []
  if (versions.length === 0) return null
  return (
    <div>
      <p>{quote.currentVersion ? `Versión vigente: ${quote.currentVersion}` : 'Sin versión vigente.'}</p>
      <ul>
        {versions.map((version) => (
          <li key={version.id}>
            Versión {version.versionNumber} · {versionStatusLabel(version.status)} · {formatPrice(version.amountCents)} · {formatEventDate(version.createdOn)}
            {version.status === 'vigente' ? '' : ' · solo lectura'}
            {version.conditions ? ` · ${version.conditions}` : ''}
          </li>
        ))}
      </ul>
    </div>
  )
}

const IssueForm = ({ quote, onIssued }: { quote: QuoteRecord; onIssued: () => void }) => {
  const [amount, setAmount] = useState(quote.issuedAmountCents ? (quote.issuedAmountCents / 100).toFixed(2) : '')
  const [conditions, setConditions] = useState(quote.conditions || '')
  const [offerDetail, setOfferDetail] = useState(quote.offerDetail || '')
  const [validUntil, setValidUntil] = useState(quote.validUntil || '')
  const [message, setMessage] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  const handleIssue = async (event: FormEvent) => {
    event.preventDefault()
    const amountCents = pesosToCents(amount)
    if (amountCents === null) {
      setMessage('Escribe un monto en pesos, con hasta dos decimales.')
      return
    }
    setIsSaving(true)
    setMessage('')
    try {
      await issueQuote(quote.id, { amountCents, conditions, offerDetail, validUntil })
      onIssued()
    } catch (error: unknown) {
      setMessage(error instanceof CatalogError ? error.message : 'No se pudo emitir la cotización.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <form className="venue-form" onSubmit={handleIssue}>
      <h3>{quote.currentVersion ? `Emitir versión ${quote.currentVersion + 1}` : 'Emitir cotización'}</h3>
      <label htmlFor={`quote-amount-${quote.id}`}>Monto (MXN)</label>
      <input id={`quote-amount-${quote.id}`} inputMode="decimal" value={amount} required onChange={(event) => setAmount(event.target.value)} />
      <label htmlFor={`quote-detail-${quote.id}`}>Detalle de lo cotizado</label>
      <textarea id={`quote-detail-${quote.id}`} rows={3} value={offerDetail} onChange={(event) => setOfferDetail(event.target.value)} placeholder="Paquete, horario o selección que incluye este precio" />
      <label htmlFor={`quote-conditions-${quote.id}`}>Condiciones</label>
      <textarea id={`quote-conditions-${quote.id}`} rows={3} value={conditions} required onChange={(event) => setConditions(event.target.value)} />
      <label htmlFor={`quote-until-${quote.id}`}>Vigencia</label>
      <input id={`quote-until-${quote.id}`} type="date" value={validUntil} onChange={(event) => setValidUntil(event.target.value)} />
      {message ? <p role="alert">{message}</p> : null}
      <button className="search-button" type="submit" disabled={isSaving}>{isSaving ? 'Guardando…' : quote.currentVersion ? 'Emitir nueva versión' : 'Emitir cotización'}</button>
    </form>
  )
}

const QuoteList = ({ title, hint, empty, mode }: { title: string; hint: string; empty: string; mode: 'client' | 'provider' }) => {
  const [quotes, setQuotes] = useState<QuoteRecord[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [message, setMessage] = useState('')
  const [openId, setOpenId] = useState<number | null>(null)

  useEffect(() => {
    fetchQuotes()
      .then((result) => setQuotes(result.quotes))
      .catch((error: unknown) => setMessage(error instanceof CatalogError ? error.message : 'No se pudieron cargar las solicitudes.'))
      .finally(() => setIsLoading(false))
  }, [])

  const handleIssued = () => {
    fetchQuotes()
      .then((result) => setQuotes(result.quotes))
      .catch((error: unknown) => setMessage(error instanceof CatalogError ? error.message : 'No se pudo actualizar el historial.'))
    setOpenId(null)
  }

  return (
    <section className="planning-panel" aria-labelledby="quotes-title">
      <div className="planning-heading"><h2 id="quotes-title">{title}</h2><p>{hint}</p></div>
      {isLoading ? <p>Cargando solicitudes…</p> : null}
      {message ? <p role="alert">{message}</p> : null}
      {!isLoading && quotes.length === 0 ? <p>{empty}</p> : null}
      {quotes.map((quote) => {
        const chosen = selectionLine(quote)
        return (
          <article className="planning-event" key={quote.id}>
            <h3>{quote.serviceTitle}</h3>
            <p>{mode === 'provider' ? quote.clientName : quote.providerName} · {quote.eventName || 'Sin evento'} · {formatEventDate(quote.eventDate)}</p>
            <p>{quote.notes || 'Sin observaciones.'}</p>
            {chosen ? <p>{chosen}</p> : null}
            {quote.issuedAmountCents !== null ? <p><strong>{formatPrice(quote.issuedAmountCents)} {quote.currency || 'MXN'}</strong>{quote.currentVersion ? ` · versión ${quote.currentVersion}` : ''}{quote.validUntil ? ` · vigente hasta ${formatEventDate(quote.validUntil)}` : ''}</p> : <p>Sin cotización formal.</p>}
            {quote.offerDetail ? <p>{quote.offerDetail}</p> : null}
            {quote.conditions ? <p>{quote.conditions}</p> : null}
            <QuoteHistory quote={quote} />
            <p>{statusLabel(quote.status)} · {formatEventDate(quote.requestedOn)}</p>
            {mode === 'provider' && canIssue(quote.status) ? (
              openId === quote.id
                ? <IssueForm quote={quote} onIssued={handleIssued} />
                : <button className="outline-button compact" type="button" onClick={() => setOpenId(quote.id)}>{quote.currentVersion ? 'Emitir nueva versión' : 'Responder solicitud'}</button>
            ) : null}
          </article>
        )
      })}
    </section>
  )
}

export const ClientQuotes = () => (
  <QuoteList title="Cotizaciones" hint="Solicitudes enviadas. Una solicitud no contrata el servicio." empty="Todavía no solicitas cotizaciones." mode="client" />
)

export const ProviderQuotes = () => (
  <QuoteList title="Solicitudes recibidas" hint="Cotizaciones que los clientes enviaron a tu negocio." empty="Todavía no recibes solicitudes." mode="provider" />
)

const contractStatusLabel = (status: string) => status === 'cancelado' ? 'Cancelado' : 'Vigente'

export const ProviderContracts = () => {
  const [contracts, setContracts] = useState<ServiceContract[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [message, setMessage] = useState('')
  const [reasonById, setReasonById] = useState<Record<number, string>>({})
  const [cancelId, setCancelId] = useState<number | null>(null)

  const load = () => {
    setIsLoading(true)
    fetchContracts()
      .then((result) => setContracts(result.contracts))
      .catch((error: unknown) => setMessage(error instanceof CatalogError ? error.message : 'No se pudieron cargar las contrataciones.'))
      .finally(() => setIsLoading(false))
  }

  useEffect(() => { load() }, [])

  const handleCancel = async (contract: ServiceContract) => {
    setMessage('')
    setCancelId(contract.id)
    try {
      await cancelContract(contract.id, reasonById[contract.id] || '')
      setContracts((current) => current.map((item) => item.id === contract.id ? { ...item, status: 'cancelado', cancelReason: (reasonById[contract.id] || '').trim() } : item))
    } catch (error: unknown) {
      setMessage(error instanceof CatalogError ? error.message : 'No se pudo cancelar el contrato.')
    } finally {
      setCancelId(null)
    }
  }

  return (
    <div className="service-table workspace-records">
      <div className="card-title"><div><span>Contrataciones</span><small>Contratos formalizados con el monto emitido por tu negocio.</small></div></div>
      {isLoading ? <p>Cargando contrataciones…</p> : null}
      {message ? <p role="alert">{message}</p> : null}
      {!isLoading && contracts.length === 0 ? <p>Todavía no tienes contrataciones.</p> : null}
      {contracts.map((contract) => (
        <article className="table-row" key={contract.id}>
          <div className="service-symbol" aria-hidden="true">{contract.serviceTitle.charAt(0)}</div>
          <div>
            <strong>{contract.clientName}</strong>
            <small>{contract.eventName} · {formatEventDate(contract.eventDate)} · {contract.serviceTitle}</small>
            <small>{contract.versionNumber ? `Versión ${contract.versionNumber}` : 'Sin versión'}{contract.conditions ? ` · ${contract.conditions}` : ''}</small>
            {contract.status === 'cancelado' && contract.cancelReason ? <small>Motivo: {contract.cancelReason}</small> : null}
          </div>
          <b>{contract.amountCents === null ? 'Sin monto' : formatPrice(contract.amountCents)}</b>
          <span className={`status ${contract.status === 'cancelado' ? 'pending' : ''}`}>{contractStatusLabel(contract.status)}</span>
          {contract.status === 'vigente' ? (
            <form className="venue-form" onSubmit={(event) => { event.preventDefault(); void handleCancel(contract) }}>
              <label htmlFor={`cancel-reason-${contract.id}`}>Motivo de cancelación</label>
              <input id={`cancel-reason-${contract.id}`} value={reasonById[contract.id] || ''} onChange={(event) => setReasonById((current) => ({ ...current, [contract.id]: event.target.value }))} />
              <button className="outline-button compact" type="submit" disabled={cancelId === contract.id}>{cancelId === contract.id ? 'Cancelando…' : 'Cancelar contrato'}</button>
            </form>
          ) : null}
        </article>
      ))}
    </div>
  )
}
