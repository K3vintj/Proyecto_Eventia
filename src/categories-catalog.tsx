import { useEffect, useMemo, useState, type FormEvent, type MouseEvent } from 'react'
import { fetchCategories, type CatalogCategory } from './catalog-api'

type Navigate = (path: string, options?: { replace?: boolean }) => void

const fold = (value: string) => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()

const serviceLabel = (count: number) => (count === 1 ? '1 servicio publicado' : `${count} servicios publicados`)

const readQuery = () => new URLSearchParams(window.location.search).get('q') ?? ''

export const CategoryCard = ({ category, onNavigate }: { category: CatalogCategory; onNavigate: Navigate }) => {
  const href = `/categorias/${category.slug}`
  const handleOpen = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
    event.preventDefault()
    onNavigate(href)
  }
  const count = typeof category.serviceCount === 'number' ? category.serviceCount : null

  return (
    <a className="catalog-card" href={href} onClick={handleOpen}>
      <span className="catalog-card-photo">
        <img src={category.imageUrl} alt="" />
      </span>
      <span className="catalog-card-copy">
        {count !== null ? <small>{serviceLabel(count)}</small> : null}
        <strong>{category.title}</strong>
        <span>{category.description}</span>
        <em>Ver servicios</em>
      </span>
    </a>
  )
}

export const CategoriesCatalog = ({ onNavigate }: { onNavigate: Navigate }) => {
  const [categories, setCategories] = useState<CatalogCategory[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [hasError, setHasError] = useState(false)
  const [query, setQuery] = useState(readQuery)

  useEffect(() => {
    let active = true
    fetchCategories()
      .then((result) => {
        if (!active) return
        setCategories(result.categories)
        setHasError(false)
      })
      .catch(() => {
        if (!active) return
        setCategories([])
        setHasError(true)
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const handleQueryChange = (value: string) => {
    setQuery(value)
    const params = new URLSearchParams(window.location.search)
    const trimmed = value.trim()
    if (trimmed) params.set('q', trimmed)
    else params.delete('q')
    const next = params.toString() ? `/categorias?${params.toString()}` : '/categorias'
    onNavigate(next, { replace: true })
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
  }

  const visible = useMemo(() => {
    const needle = fold(query)
    if (!needle) return categories
    return categories.filter((category) => fold(`${category.title} ${category.description}`).includes(needle))
  }, [categories, query])

  return (
    <section className="catalog-page" id="categorias" aria-busy={isLoading} aria-labelledby="catalogo-titulo">
      <div className="catalog-intro">
        <nav className="catalog-crumb" aria-label="Ruta">
          <a href="/" onClick={(event) => { event.preventDefault(); onNavigate('/') }}>Inicio</a>
          <span aria-hidden="true">/</span>
          <span aria-current="page">Categorías</span>
        </nav>
        <h1 id="catalogo-titulo">Encuentra todo para tu próximo evento</h1>
        <p>Explora nuestras categorías y descubre los servicios que harán realidad tu evento.</p>
        <form className="catalog-search" role="search" onSubmit={handleSubmit}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
          <input
            type="search"
            value={query}
            placeholder="Buscar una categoría"
            aria-label="Buscar categorías"
            onChange={(event) => handleQueryChange(event.target.value)}
          />
        </form>
      </div>
      {isLoading ? <p className="catalog-status" role="status">Cargando categorías…</p> : null}
      {!isLoading && hasError ? <p className="catalog-status" role="alert">No se pudieron cargar las categorías.</p> : null}
      {!isLoading && !hasError && visible.length === 0 ? <p className="catalog-status" role="status">Ninguna categoría coincide con «{query.trim()}».</p> : null}
      {!isLoading && !hasError && visible.length > 0 ? (
        <div className="catalog-grid">
          {visible.map((category) => <CategoryCard category={category} key={category.slug} onNavigate={onNavigate} />)}
        </div>
      ) : null}
    </section>
  )
}
