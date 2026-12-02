import { useEffect, useState } from 'react'
import { CatalogError, formatPrice } from './catalog-api'
import { fetchEventBudget, fetchEvents, readActiveEventId, type BudgetLine, type EventBudget } from './venue-api'

const kindLabel = (kind: BudgetLine['kind']) => {
  if (kind === 'estimado') return 'Estimado'
  if (kind === 'cotizado') return 'Cotizado'
  if (kind === 'contratado') return 'Contratado'
  if (kind === 'cancelado') return 'Cancelado'
  return 'Pendiente'
}

const money = (cents: number | null) => cents === null ? 'Pendiente' : formatPrice(cents)

export const EventBudgetPanel = ({ budget }: { budget: EventBudget }) => {
  const committedCents = budget.quotedCents + budget.contractedCents
  return (
    <div>
      <div className="eh-budget-grid">
        <article className="eh-budget-card"><span>Objetivo</span><strong>{budget.targetCents != null ? formatPrice(budget.targetCents) : 'Sin definir'}</strong></article>
        <article className="eh-budget-card"><span>Estimado</span><strong>{formatPrice(budget.estimatedCents)}</strong></article>
        <article className="eh-budget-card"><span>Cotizado</span><strong>{formatPrice(budget.quotedCents)}</strong></article>
        <article className="eh-budget-card"><span>Contratado</span><strong>{formatPrice(budget.contractedCents)}</strong></article>
      </div>
      <p>El estimado suma el planificador. Cotizado y contratado usan el monto formal y no se suman entre sí. Comprometido: <strong>{formatPrice(committedCents)}</strong>.</p>
      {budget.pendingCount > 0 ? <p>{budget.pendingCount === 1 ? '1 servicio sigue pendiente de monto.' : `${budget.pendingCount} servicios siguen pendientes de monto.`}</p> : null}
      {budget.categories.length === 0 ? <p>Este evento todavía no tiene servicios en el presupuesto.</p> : (
        <div className="eh-budget-lines">
          {budget.categories.map((category) => (
            <div key={category.slug}>
              <h4>{category.title}</h4>
              <ul>
                {category.services.map((service) => (
                  <li key={service.serviceId}>{service.title} · {kindLabel(service.kind)} · {money(service.amountCents)}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export const ActiveEventBudget = ({ onNavigate }: { onNavigate: (path: string) => void }) => {
  const [budget, setBudget] = useState<EventBudget | null>(null)
  const [message, setMessage] = useState('')

  useEffect(() => {
    let active = true
    const load = async () => {
      try {
        const events = await fetchEvents()
        const stored = readActiveEventId()
        const event = events.events.find((item) => item.id === stored) || events.events[0]
        if (!event) {
          if (active) setMessage('Crea un evento para ver tu presupuesto real.')
          return
        }
        const result = await fetchEventBudget(event.id)
        if (active) setBudget(result.budget)
      } catch (error: unknown) {
        if (active) setMessage(error instanceof CatalogError ? error.message : 'No se pudo cargar el presupuesto del evento.')
      }
    }
    void load()
    return () => { active = false }
  }, [])

  return (
    <section className="eh-budget" aria-label="Presupuesto real del evento">
      <p>Presupuesto real del evento activo. La animación de abajo es una guía y no modifica estos montos.</p>
      {message ? <p>{message}</p> : null}
      {budget ? <EventBudgetPanel budget={budget} /> : null}
      <button className="outline-button compact" type="button" onClick={() => onNavigate('/eventos')}>Abrir el presupuesto del evento</button>
    </section>
  )
}
