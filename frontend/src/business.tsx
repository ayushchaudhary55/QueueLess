import { useEffect, useState, type FormEvent } from 'react'
import { ArrowLeft, ArrowUpRight, Building2, Plus, QrCode } from 'lucide-react'
import QRCode from 'qrcode'
import { api, message, queueLink, type Business, type StaffQueue, type Ticket } from './api'
import { Empty, Notice, StatusBadge } from './components'
import { useData } from './useData'

type Mutate = (path: string, method: 'POST' | 'PATCH', body?: unknown) => Promise<boolean>

function useMutation(token: string, refresh: () => void) {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const mutate: Mutate = async (path, method, body) => {
    setProblem('')
    setBusy(true)
    try {
      await api(path, { method, token, body })
      refresh()
      return true
    } catch (error) {
      setProblem(message(error))
      return false
    } finally {
      setBusy(false)
    }
  }
  return { mutate, busy, problem }
}

export function BusinessDashboard({ token, select }: { token: string; select: (id: string) => void }) {
  const { data, error, refresh } = useData<Business>('/business', token, 5000)
  const { mutate, busy, problem } = useMutation(token, refresh)

  async function addLocation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = Object.fromEntries(new FormData(form))
    if (await mutate('/business/locations', 'POST', fields)) form.reset()
  }

  async function addService(event: FormEvent<HTMLFormElement>, locationId: string) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    if (
      await mutate('/business/locations/' + locationId + '/services', 'POST', {
        name: fields.get('name'),
        minutes: Number(fields.get('minutes')),
      })
    )
      form.reset()
  }

  return (
    <section className="page">
      <div className="section-heading">
        <div>
          <p className="eyebrow">BUSINESS DASHBOARD</p>
          <h1>Queue operations</h1>
          <p>Manage your locations, services, and live queues.</p>
        </div>
      </div>
      <Notice text={error || problem} error />
      {error && (
        <button className="button secondary" onClick={refresh}>
          Retry
        </button>
      )}
      {!data && !error && <p role="status">Loading your locations…</p>}
      {data && (
        <div className="business-grid">
          <div className="stack">
            {data.locations.length === 0 && (
              <Empty
                title="Add your first location"
                text="Create a location, add a service, and publish its queue."
              />
            )}
            {data.locations.map((location) => (
              <article className="panel" key={location.id}>
                <div className="location-heading">
                  <span className="category-icon">
                    <Building2 size={22} aria-hidden />
                  </span>
                  <div>
                    <h2>{location.name}</h2>
                    <p>
                      {location.address} · {location.category}
                    </p>
                  </div>
                  <StatusBadge status={location.is_open ? 'open' : 'closed'} />
                </div>
                <button
                  className="button secondary small"
                  disabled={busy}
                  onClick={() => {
                    if (
                      !location.is_open ||
                      window.confirm('Close this location and cancel all active tokens?')
                    ) {
                      void mutate('/business/locations/' + location.id, 'PATCH', {
                        is_open: !location.is_open,
                      })
                    }
                  }}
                >
                  {location.is_open ? 'Close location' : 'Open location'}
                </button>
                <div className="list service-list">
                  {data.services
                    .filter((service) => service.location_id === location.id)
                    .map((service) => {
                      const queue = data.queues.find((item) => item.service.id === service.id)
                      return (
                        <div className="list-row" key={service.id}>
                          <div>
                            <strong>{service.name}</strong>
                            <p>
                              {service.minutes} min per visitor
                              {queue ? ' · ' + queue.waiting + ' waiting' : ''}
                            </p>
                          </div>
                          {queue ? (
                            <button className="button secondary small" onClick={() => select(queue.id)}>
                              Manage <ArrowUpRight size={16} aria-hidden />
                            </button>
                          ) : (
                            <button
                              className="button primary small"
                              disabled={busy}
                              onClick={() =>
                                void mutate('/business/services/' + service.id + '/queue', 'POST')
                              }
                            >
                              Create queue
                            </button>
                          )}
                        </div>
                      )
                    })}
                </div>
                <details>
                  <summary>Add a service</summary>
                  <form onSubmit={(event) => void addService(event, location.id)} className="form stack">
                    <label>
                      Service name
                      <input required maxLength={100} name="name" placeholder="Initial consultation" />
                    </label>
                    <label>
                      Minutes per visitor
                      <input required name="minutes" type="number" min={1} max={120} defaultValue={10} />
                    </label>
                    <button className="button primary small" disabled={busy} type="submit">
                      <Plus size={16} aria-hidden /> Add service
                    </button>
                  </form>
                </details>
              </article>
            ))}
          </div>
          <aside className="panel new-location">
            <h2>New location</h2>
            <p>Add a place where customers can line up virtually.</p>
            <form className="form stack" onSubmit={(event) => void addLocation(event)}>
              <label>
                Name
                <input name="name" placeholder="Willow Health" required maxLength={100} />
              </label>
              <label>
                Address
                <input name="address" placeholder="24 Willow Avenue" required maxLength={180} />
              </label>
              <label>
                Category
                <select name="category">
                  {['Clinic', 'Salon', 'Service center', 'Other'].map((category) => (
                    <option key={category}>{category}</option>
                  ))}
                </select>
              </label>
              <button className="button primary" type="submit" disabled={busy}>
                <Plus size={17} aria-hidden /> Add location
              </button>
            </form>
          </aside>
        </div>
      )}
    </section>
  )
}

function ShareQueue({ id }: { id: string }) {
  const link = queueLink(id)
  const [image, setImage] = useState('')
  const [copyStatus, setCopyStatus] = useState('')
  useEffect(() => {
    let current = true
    void QRCode.toDataURL(link, { width: 320, margin: 3 })
      .then((data) => {
        if (current) setImage(data)
      })
      .catch(() => {
        if (current) setCopyStatus('Could not generate the QR code. The public link is available below.')
      })
    return () => {
      current = false
    }
  }, [link])

  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      setCopyStatus('Link copied.')
    } catch {
      setCopyStatus('Copy the public link from the field below.')
    }
  }
  return (
    <aside className="panel share">
      <h2>
        <QrCode size={20} aria-hidden /> Share this queue
      </h2>
      <p>Print the QR code or send the public link to customers.</p>
      {image && <img src={image} alt="QR code for the public queue link below" width={180} height={180} />}
      <input
        aria-label="Public queue link"
        readOnly
        value={link}
        onFocus={(event) => event.target.select()}
      />
      <div className="flex flex-wrap gap-2">
        <button className="button secondary small" onClick={() => void copy()}>
          Copy link
        </button>
        {image && (
          <a className="button secondary small" href={image} download="queueless-qr.png">
            Download QR
          </a>
        )}
      </div>
      <Notice text={copyStatus} />
    </aside>
  )
}

export function StaffDashboard({ id, token, back }: { id: string; token: string; back: () => void }) {
  const path = '/business/queues/' + id
  const { data, error, refresh } = useData<StaffQueue>(path, token, 5000)
  const { mutate, busy, problem } = useMutation(token, refresh)

  function act(action: string, ticket?: Ticket) {
    void mutate(path + '/actions', 'POST', { action, ticket_id: ticket?.id })
  }

  const called = data?.active.find((ticket) => ticket.status === 'called')
  return (
    <section className="page">
      <button className="text-button" onClick={back}>
        <ArrowLeft size={16} aria-hidden /> Back to operations
      </button>
      <Notice text={error || problem} error />
      {error && (
        <button className="button secondary" onClick={refresh}>
          Retry
        </button>
      )}
      {!data && !error && <p role="status">Loading the staff queue…</p>}
      {data && (
        <>
          <div className="section-heading">
            <div>
              <p className="eyebrow">{data.location.name}</p>
              <h1>{data.service.name}</h1>
              <p>
                {data.waiting} waiting ·{' '}
                {data.now_serving ? 'Now serving ' + data.now_serving : 'No token called'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <StatusBadge status={data.is_open ? 'open' : 'closed'} />
              <button
                className="button secondary"
                disabled={busy}
                onClick={() => {
                  if (!data.queue_open || window.confirm('Close this queue and cancel all active tokens?')) {
                    void mutate(path, 'PATCH', { is_open: !data.queue_open })
                  }
                }}
              >
                {data.queue_open ? 'Close queue' : 'Open queue'}
              </button>
              <button
                className="button primary"
                disabled={busy || !data.is_open || !!called || !data.waiting}
                onClick={() => act('call')}
              >
                Call next
              </button>
            </div>
          </div>
          {!data.location.is_open && (
            <Notice text="This location is closed. Reopen it from Queue operations to accept visitors." />
          )}
          <div className="business-grid">
            <div className="stack">
              <article className="panel">
                <h2>Active tokens</h2>
                {data.active.length === 0 && (
                  <Empty title="The queue is clear" text="New tokens appear here when customers join." />
                )}
                <div className="list">
                  {data.active.map((ticket) => (
                    <div className="list-row staff-row" key={ticket.id}>
                      <div className="flex flex-wrap items-center gap-2">
                        <strong>{ticket.token}</strong>
                        <StatusBadge status={ticket.status} />
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {ticket.status === 'called' && (
                          <>
                            <button
                              className="button primary small"
                              disabled={busy}
                              onClick={() => act('serve', ticket)}
                            >
                              Mark served
                            </button>
                            <button
                              className="button secondary small"
                              disabled={busy}
                              onClick={() => act('skip', ticket)}
                            >
                              Skip
                            </button>
                          </>
                        )}
                        {ticket.status === 'skipped' && (
                          <button
                            className="button primary small"
                            disabled={busy || !!called}
                            onClick={() => act('recall', ticket)}
                          >
                            Recall
                          </button>
                        )}
                        <button
                          className="button secondary small"
                          disabled={busy}
                          onClick={() => act('cancel', ticket)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </article>
              <article className="panel">
                <h2>
                  Today <span className="muted text-sm">UTC</span>
                </h2>
                <div className="metric-grid analytics">
                  {[
                    ['Joined', data.today.waiting],
                    ['Served', data.today.served],
                    ['Cancelled', data.today.cancelled],
                    ['Expired', data.today.expired],
                  ].map(([name, count]) => (
                    <div key={name}>
                      <strong>{count}</strong>
                      <span>{name}</span>
                    </div>
                  ))}
                </div>
              </article>
              <article className="panel">
                <h2>Recent history</h2>
                {data.history.length === 0 && <p className="muted">Completed tokens will appear here.</p>}
                <div className="list">
                  {data.history.map((ticket) => (
                    <div className="list-row" key={ticket.id}>
                      <strong>{ticket.token}</strong>
                      <StatusBadge status={ticket.status} />
                    </div>
                  ))}
                </div>
              </article>
            </div>
            <ShareQueue id={id} />
          </div>
        </>
      )}
    </section>
  )
}
