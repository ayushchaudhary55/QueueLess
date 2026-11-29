import { useState } from 'react'
import { ArrowLeft, ArrowRight, Clock3, MapPin, Ticket as TicketIcon, UsersRound } from 'lucide-react'
import { api, message, type Queue, type Ticket } from './api'
import { Empty, Notice, QueueCard, StatusBadge } from './components'
import { useData } from './useData'

export function Directory({ select }: { select: (id: string) => void }) {
  const { data, error, refresh } = useData<Queue[]>('/queues', null, 5000)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('All')
  const filtered = data
    ?.filter(
      (queue) =>
        (category === 'All' || category === queue.location.category) &&
        [queue.location.name, queue.location.address, queue.service.name].some((value) =>
          value.toLowerCase().includes(query.trim().toLowerCase()),
        ),
    )
    .sort((first, second) => Number(second.is_open) - Number(first.is_open))
  return (
    <section id="directory" className="directory" aria-labelledby="directory-title">
      <div className="section-heading">
        <div>
          <p className="eyebrow">THE DIRECTORY</p>
          <h2 id="directory-title">Find your next stop.</h2>
          <p>Check the wait before you head out.</p>
        </div>
        <span className="live-label">
          <i /> Updates every 5 seconds
        </span>
      </div>
      <div className="filters">
        <div className="flex flex-wrap gap-2" aria-label="Filter by category">
          {['All', 'Clinic', 'Salon', 'Service center', 'Other'].map((value) => (
            <button
              key={value}
              className={'filter ' + (value === category ? 'selected' : '')}
              aria-pressed={value === category}
              onClick={() => setCategory(value)}
            >
              {value}
            </button>
          ))}
        </div>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label="Search places or services"
          placeholder="Search places or services"
        />
      </div>
      <Notice text={error} error />
      {error && (
        <button className="button secondary" onClick={refresh}>
          Retry
        </button>
      )}
      {!data && !error && <p role="status">Loading queues…</p>}
      {filtered?.length === 0 && (
        <Empty title="No matching queues" text="Try a different search or category." />
      )}
      <div className="card-grid">
        {filtered?.map((queue) => (
          <QueueCard key={queue.id} queue={queue} onClick={() => select(queue.id)} />
        ))}
      </div>
    </section>
  )
}

export function QueueDetail({
  id,
  token,
  role,
  signIn,
  goBack,
  myTickets,
}: {
  id: string
  token: string | null
  role?: string
  signIn: () => void
  goBack: () => void
  myTickets: () => void
}) {
  const { data, error, refresh } = useData<Queue>('/queues/' + encodeURIComponent(id), null, 5000)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const [ticket, setTicket] = useState<Ticket>()
  const { data: tickets, refresh: refreshTickets } = useData<Ticket[]>(
    role === 'customer' ? '/tickets' : null,
    token,
    5000,
  )
  const existing = tickets?.find((item) => item.queue_id === id && isActive(item))
  const pending = ticket && !tickets?.some((item) => item.id === ticket.id) ? ticket : undefined
  const currentTicket = existing ?? pending
  const path = '/queues/' + encodeURIComponent(id)
  async function join() {
    if (!token) return signIn()
    setBusy(true)
    setProblem('')
    try {
      setTicket(await api<Ticket>(path + '/join', { token, method: 'POST' }))
      refresh()
      refreshTickets()
    } catch (error) {
      setProblem(message(error))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="page narrow">
      <button className="text-button" onClick={goBack}>
        <ArrowLeft size={16} aria-hidden /> Back to directory
      </button>
      <Notice text={error} error />
      {error && (
        <button className="button secondary" onClick={refresh}>
          Retry
        </button>
      )}
      {!data && !error && <p role="status">Loading queue…</p>}
      {data && (
        <article className="panel detail">
          <div className="flex items-center justify-between gap-3">
            <p className="eyebrow">{data.location.category}</p>
            <StatusBadge status={data.is_open ? 'open' : 'closed'} />
          </div>
          <h1>{data.location.name}</h1>
          <p className="address">
            <MapPin size={17} aria-hidden />
            {data.location.address}
          </p>
          <h2>{data.service.name}</h2>
          <div className="metric-grid">
            <div>
              <UsersRound size={18} aria-hidden />
              <strong>{data.waiting}</strong>
              <span>Waiting</span>
            </div>
            <div>
              <Clock3 size={18} aria-hidden />
              <strong>{data.eta === null ? '—' : '~' + data.eta + ' min'}</strong>
              <span>Estimated wait</span>
            </div>
          </div>
          {data.now_serving && (
            <p>
              Now serving <strong>{data.now_serving}</strong>
            </p>
          )}
          {!data.is_open && <Notice text="This queue is closed. Check back when the business reopens it." />}
          {role === 'business' && <Notice text="Use a customer account to join a queue." />}
          <Notice text={problem} error />
          {currentTicket ? (
            <div className="join-success">
              <strong>Your token {currentTicket.token}</strong>
              <button className="button primary" onClick={myTickets}>
                Track my token <ArrowRight size={17} aria-hidden />
              </button>
            </div>
          ) : (
            <button
              className="button primary"
              onClick={() => void join()}
              disabled={!data.is_open || busy || role === 'business' || !!error}
            >
              {busy ? 'Joining…' : token ? 'Join this queue' : 'Sign in to join'}{' '}
              <ArrowRight size={17} aria-hidden />
            </button>
          )}
        </article>
      )}
    </section>
  )
}

function isActive(ticket: Ticket) {
  return ['waiting', 'called', 'skipped'].includes(ticket.status)
}

export function CustomerDashboard({ token, browse }: { token: string; browse: () => void }) {
  const { data, error, refresh } = useData<Ticket[]>('/tickets', token, 5000)
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState('')
  async function leave(ticket: Ticket) {
    setBusy(ticket.id)
    setProblem('')
    try {
      await api('/tickets/' + ticket.id + '/cancel', { token, method: 'POST' })
      refresh()
    } catch (error) {
      setProblem(message(error))
      refresh()
    } finally {
      setBusy('')
    }
  }
  const active = data?.filter(isActive)
  const history = data?.filter((ticket) => !isActive(ticket))
  return (
    <section className="page">
      <div className="section-heading">
        <div>
          <p className="eyebrow">CUSTOMER DASHBOARD</p>
          <h1>My tokens</h1>
          <p>Follow your place in line from anywhere.</p>
        </div>
        <button className="button secondary" onClick={browse}>
          Browse queues <ArrowRight size={17} aria-hidden />
        </button>
      </div>
      <Notice text={error || problem} error />
      {error && (
        <button className="button secondary" onClick={refresh}>
          Retry
        </button>
      )}
      {!data && !error && <p role="status">Loading your tokens…</p>}
      {active?.length === 0 && (
        <Empty title="You’re free for now" text="Join a queue and your active token will appear here." />
      )}
      <div className="card-grid">
        {active?.map((ticket) => (
          <article className="panel token-card" key={ticket.id}>
            <div className="flex justify-between gap-3">
              <TicketIcon size={22} aria-hidden />
              <StatusBadge status={ticket.status} />
            </div>
            <h2>{ticket.token}</h2>
            <strong>{ticket.location}</strong>
            <p>{ticket.service}</p>
            <div aria-live="polite">
              {ticket.status === 'called' ? (
                <Notice text="It’s your turn. Head to the service desk now." />
              ) : ticket.status === 'skipped' ? (
                <Notice text="You were skipped. Ask the desk to recall your token." />
              ) : (
                <div className="metric-grid">
                  <div>
                    <strong>#{ticket.position}</strong>
                    <span>Position</span>
                  </div>
                  <div>
                    <strong>~{ticket.eta} min</strong>
                    <span>Estimated wait</span>
                  </div>
                </div>
              )}
            </div>
            <p className="muted text-sm">
              Expires at{' '}
              {new Date(ticket.expires_at * 1000).toLocaleTimeString([], {
                hour: 'numeric',
                minute: '2-digit',
              })}
            </p>
            <button className="button secondary" disabled={!!busy} onClick={() => void leave(ticket)}>
              {busy === ticket.id ? 'Leaving…' : 'Leave queue'}
            </button>
          </article>
        ))}
      </div>
      <h2 className="history-heading">Token history</h2>
      {history?.length === 0 && (
        <Empty title="No past tokens" text="Served, cancelled, and expired tokens will appear here." />
      )}
      <div className="list">
        {history?.map((ticket) => (
          <div className="list-row" key={ticket.id}>
            <div>
              <strong>{ticket.token}</strong>
              <p>
                {ticket.location} · {ticket.service}
              </p>
            </div>
            <StatusBadge status={ticket.status} />
          </div>
        ))}
      </div>
    </section>
  )
}
