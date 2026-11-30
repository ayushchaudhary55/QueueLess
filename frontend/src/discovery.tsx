import { useState, type FormEvent } from 'react'
import { ArrowRight, Building2, Clock3, MapPin } from 'lucide-react'
import {
  api,
  message,
  type BusinessCard,
  type BusinessDetails,
  type CustomerProfile,
  type Place,
  type Role,
  type Ticket,
} from './api'
import { Empty, Notice, StatusBadge } from './components'
import { categories, emptyPlace, PlaceFields } from './profiles'
import { useData } from './useData'

function BusinessImage({ image, name }: { image: string; name: string }) {
  const [failed, setFailed] = useState(false)
  return image && !failed ? (
    <img
      className="business-photo"
      src={image}
      alt={name + ' logo'}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  ) : (
    <span className="business-photo category-icon">
      <Building2 size={26} aria-hidden />
    </span>
  )
}

const locationKey = 'queueless-discovery-location'
function savedPlace(): Place | null {
  try {
    const value = JSON.parse(localStorage.getItem(locationKey) ?? 'null')
    if (value && ['state', 'city', 'locality'].every((key) => typeof value[key] === 'string')) return value
  } catch {
    // A malformed local preference can safely fall back to the saved profile.
  }
  return null
}

export function Discover({ token, open }: { token: string; open: (id: string) => void }) {
  const { data } = useData<Partial<CustomerProfile>>('/customer/profile', token)
  const [selected, setSelected] = useState<Place | null>(savedPlace)
  const [all, setAll] = useState(false)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [opening, setOpening] = useState('all')
  const [offset, setOffset] = useState(0)
  const home = { state: data?.state ?? '', city: data?.city ?? '', locality: '' }
  const place = selected ?? home
  const filter = all ? emptyPlace : place
  const params = new URLSearchParams({ q: search, ...filter, category, opening, offset: String(offset) })
  const {
    data: page,
    error,
    refresh,
  } = useData<{ items: BusinessCard[]; next: number | null }>('/discovery?' + params, null, 10000)

  function updateLocation(value: Place) {
    setSelected(value)
    localStorage.setItem(locationKey, JSON.stringify(value))
    setAll(false)
    setOffset(0)
  }

  function searchBusiness(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSearch(String(new FormData(event.currentTarget).get('q') ?? '').trim())
    setOffset(0)
  }

  return (
    <section className="page">
      <div className="section-heading">
        <div>
          <p className="eyebrow">DISCOVER</p>
          <h1>Find a business</h1>
          <p>
            {all || !filter.city
              ? 'Browse public locations and check queue availability.'
              : 'Showing businesses in ' + filter.city + '.'}
          </p>
        </div>
        <button
          className="button secondary"
          onClick={() => {
            setAll(!all)
            setOffset(0)
          }}
        >
          {all ? 'Use my selected location' : 'Browse all businesses'}
        </button>
      </div>
      <div className="directory-filters panel">
        <form className="inline-search" onSubmit={searchBusiness}>
          <label>
            Business name
            <input type="search" name="q" defaultValue={search} maxLength={100} />
          </label>
          <button className="button primary">Search</button>
        </form>
        <div className="two-fields">
          <label>
            Category
            <select
              value={category}
              onChange={(event) => {
                setCategory(event.target.value)
                setOffset(0)
              }}
            >
              <option value="">All categories</option>
              {categories.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
          <label>
            Opening status
            <select
              value={opening}
              onChange={(event) => {
                setOpening(event.target.value)
                setOffset(0)
              }}
            >
              <option value="all">Any status</option>
              <option value="open">Open</option>
              <option value="closed">Closed</option>
            </select>
          </label>
        </div>
        <details>
          <summary>Change discovery location{filter.city && ' · ' + filter.city}</summary>
          <PlaceFields locate place={place} onChange={updateLocation} />
        </details>
      </div>
      <Notice error text={error} />
      {error && (
        <button className="button secondary" onClick={refresh}>
          Retry
        </button>
      )}
      {!page && !error && <div className="skeleton" role="status" aria-label="Loading businesses" />}
      {page?.items.length === 0 && (
        <Empty
          title="No businesses found"
          text="Try another city, change the filters, or browse all businesses."
        />
      )}
      <div className="card-grid">
        {page?.items.map((item) => (
          <article className="queue-card" key={item.id}>
            <div className="flex justify-between gap-3">
              <BusinessImage key={item.image} image={item.image} name={item.name} />
              <StatusBadge status={item.is_open ? 'open' : 'closed'} />
            </div>
            <p className="category">{item.category}</p>
            <h3>{item.name}</h3>
            <p className="address">
              <MapPin size={15} />
              {[item.locality, item.city].filter(Boolean).join(', ') || 'See profile for address'}
            </p>
            <div className="card-bottom">
              <div>
                <strong>
                  {item.service_count} {item.service_count === 1 ? 'service' : 'services'}
                </strong>
                <p>{item.available_count} taking new tokens</p>
              </div>
              <button
                className="button secondary small"
                onClick={() => open(item.id)}
                aria-label={'View business ' + item.name}
              >
                View business <ArrowRight size={14} />
              </button>
            </div>
          </article>
        ))}
      </div>
      {(offset > 0 || page?.next != null) && (
        <div className="pagination">
          <button
            className="button secondary"
            disabled={!offset}
            onClick={() => setOffset(Math.max(0, offset - 12))}
          >
            Previous
          </button>
          <span>Page {Math.floor(offset / 12) + 1}</span>
          <button
            className="button secondary"
            disabled={page?.next == null}
            onClick={() => setOffset(page?.next ?? offset)}
          >
            Next
          </button>
        </div>
      )}
    </section>
  )
}

export function BusinessPage({
  id,
  token,
  role,
  signIn,
  track,
}: {
  id: string
  token: string | null
  role?: Role
  signIn: (queueId: string) => void
  track: (id: string) => void
}) {
  const { data, error, refresh } = useData<BusinessDetails>(
    '/discovery/' + encodeURIComponent(id),
    null,
    5000,
  )
  const { data: tickets, refresh: refreshTickets } = useData<Ticket[]>(
    role === 'customer' ? '/tickets' : null,
    token,
    5000,
  )
  const [busy, setBusy] = useState('')
  const [problem, setProblem] = useState('')
  const selected = new URLSearchParams(window.location.search).get('service')

  async function join(queue: string) {
    if (!token) return signIn(queue)
    setBusy(queue)
    setProblem('')
    try {
      const item = await api<Ticket>('/queues/' + encodeURIComponent(queue) + '/join', {
        token,
        method: 'POST',
      })
      track(item.id)
    } catch (error) {
      setProblem(message(error))
      refresh()
      refreshTickets()
    } finally {
      setBusy('')
    }
  }

  return (
    <section className="page">
      <Notice error text={error || problem} />
      {error && (
        <button className="button secondary" onClick={refresh}>
          Reload business
        </button>
      )}
      {!data && !error && <div className="skeleton" role="status" aria-label="Loading business profile" />}
      {data && (
        <>
          <article className="panel business-intro">
            <BusinessImage key={data.image} name={data.name} image={data.image} />
            <div>
              <p className="eyebrow">{data.category}</p>
              <h1>{data.name}</h1>
              <p>{data.description || 'Explore the services available at this location.'}</p>
              <p className="address">
                <MapPin size={15} />
                {[data.address, data.locality, data.city, data.state, data.pin].filter(Boolean).join(', ')}
              </p>
              {data.opens && data.closes && (
                <p className="address">
                  <Clock3 size={15} />
                  Daily {data.opens}–{data.closes} IST
                </p>
              )}
              <div className="public-links">
                {data.email && <a href={'mailto:' + data.email}>{data.email}</a>}
                {data.phone && <a href={'tel:' + data.phone}>{data.phone}</a>}
                {data.website && (
                  <a href={data.website} target="_blank" rel="noreferrer">
                    Website
                  </a>
                )}
                {data.latitude != null && data.longitude != null && (
                  <a
                    href={`https://www.openstreetmap.org/?mlat=${data.latitude}&mlon=${data.longitude}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    View on map
                  </a>
                )}
              </div>
            </div>
            <StatusBadge status={data.is_open ? 'open' : 'closed'} />
          </article>
          <h2 className="history-heading">Services</h2>
          {!data.services.length && (
            <Empty title="No services listed" text="Check back when this business adds a service." />
          )}
          <div className="card-grid">
            {data.services.map((service) => {
              const queue = service.queue
              const current = tickets?.find(
                (item) =>
                  item.queue_id === queue?.id && ['waiting', 'called', 'skipped'].includes(item.status),
              )
              return (
                <article
                  className={'queue-card ' + (queue && queue.id === selected ? 'highlight-card' : '')}
                  key={service.id}
                >
                  <h3>{service.name}</h3>
                  <p className="muted">{service.description}</p>
                  <p>{service.minutes} min service</p>
                  {queue && (
                    <p>
                      {queue.waiting} waiting{queue.eta != null && ' · ~' + queue.eta + ' min wait'}
                    </p>
                  )}
                  {!queue && <p className="muted">Queue unavailable</p>}
                  {queue && !queue.is_open && <p className="muted">Queue closed</p>}
                  {queue?.is_open && !queue.joinable && <p className="muted">Queue full</p>}
                  {current ? (
                    <button className="button primary small" onClick={() => track(current.id)}>
                      Track token {current.number}
                    </button>
                  ) : (
                    <button
                      className="button primary small"
                      disabled={!queue?.joinable || !!busy || !!error || role === 'business'}
                      onClick={() => queue && void join(queue.id)}
                    >
                      {busy && busy === queue?.id
                        ? 'Joining…'
                        : role === 'business'
                          ? 'Customer account required'
                          : token
                            ? 'Join queue'
                            : 'Sign in to join'}
                    </button>
                  )}
                </article>
              )
            })}
          </div>
        </>
      )}
    </section>
  )
}
