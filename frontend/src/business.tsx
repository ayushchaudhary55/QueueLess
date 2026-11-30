import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowLeft, ArrowUpRight, Building2, Plus, QrCode } from 'lucide-react'
import QRCode from 'qrcode'
import { api, message, businessLink, type Business, type StaffQueue, type Ticket } from './api'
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

export function BusinessDashboard({
  token,
  select,
  edit,
}: {
  token: string
  select: (id: string) => void
  edit: (id?: string) => void
}) {
  const { data, error, refresh } = useData<Business>('/business', token, 5000)
  const { mutate, busy, problem } = useMutation(token, refresh)

  async function addService(event: FormEvent<HTMLFormElement>, locationId: string) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    if (
      await mutate('/business/locations/' + locationId + '/services', 'POST', {
        name: fields.get('name'),
        minutes: Number(fields.get('minutes')),
        description: fields.get('description'),
        capacity: Number(fields.get('capacity')),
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
        <button className="button primary" onClick={() => edit()}>
          <Plus size={16} /> Add business location
        </button>
      </div>
      <Notice text={error || problem} error />
      {error && (
        <button className="button secondary" onClick={refresh}>
          Retry
        </button>
      )}
      {!data && !error && <p role="status">Loading your locations…</p>}
      {data && (
        <div className="business-directory">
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
                <button className="button secondary small ml-2" onClick={() => edit(location.id)}>
                  Edit profile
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
                    <label>
                      Service description
                      <textarea name="description" maxLength={1000} />
                    </label>
                    <label>
                      Maximum waiting customers
                      <input name="capacity" type="number" min={1} max={500} defaultValue={100} required />
                    </label>
                    <button className="button primary small" disabled={busy} type="submit">
                      <Plus size={16} aria-hidden /> Add service
                    </button>
                  </form>
                </details>
                {location.public !== false && (
                  <details>
                    <summary>Business QR code</summary>
                    <ShareBusiness id={location.id} name={location.name} />
                  </details>
                )}
              </article>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}

function ShareBusiness({ id, name }: { id: string; name: string }) {
  const link = businessLink(id)
  const panel = useRef<HTMLElement>(null)
  const [image, setImage] = useState('')
  const [svg, setSvg] = useState('')
  const [copyStatus, setCopyStatus] = useState('')
  useEffect(() => {
    let current = true
    void Promise.all([
      QRCode.toDataURL(link, { width: 520, margin: 4 }),
      QRCode.toString(link, { type: 'svg', margin: 4 }),
    ])
      .then(([png, vector]) => {
        if (current) {
          setImage(png)
          setSvg('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(vector))
        }
      })
      .catch(() => {
        if (current) setCopyStatus('Could not generate the QR code. Use the public link below.')
      })
    return () => {
      current = false
    }
  }, [link])

  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      setCopyStatus('Business link copied.')
    } catch {
      setCopyStatus('Copy the public link from the field below.')
    }
  }

  function print() {
    const element = panel.current
    if (!element) return
    element.dataset.print = 'poster'
    window.addEventListener(
      'afterprint',
      () => {
        delete element.dataset.print
      },
      { once: true },
    )
    window.print()
  }

  return (
    <aside ref={panel} className="panel share">
      <h2>
        <QrCode size={20} aria-hidden /> {name}
      </h2>
      <p>Scan to view this business and choose a service.</p>
      {image && <img src={image} alt="QR code for the public business profile" width={180} height={180} />}
      <p className="poster-brand">QueueLess · Your time is yours.</p>
      <div className="share-controls">
        <input
          aria-label="Public business link"
          readOnly
          value={link}
          onFocus={(event) => event.target.select()}
        />
        <div className="flex flex-wrap gap-2">
          <button className="button secondary small" onClick={() => void copy()}>
            Copy business link
          </button>
          {image && (
            <a className="button secondary small" href={image} download="queueless-business.png">
              PNG
            </a>
          )}
          {svg && (
            <a className="button secondary small" href={svg} download="queueless-business.svg">
              SVG
            </a>
          )}
          {image && (
            <button className="button secondary small" onClick={print}>
              Print poster
            </button>
          )}
        </div>
        <Notice text={copyStatus} />
      </div>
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
                {data.now_serving_number != null
                  ? 'Now serving ' + data.now_serving_number
                  : 'No token called'}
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
                        <strong>Token {ticket.number}</strong>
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
                      <strong>
                        Token {ticket.number} · {ticket.operating_date}
                      </strong>
                      <StatusBadge status={ticket.status} />
                    </div>
                  ))}
                </div>
              </article>
            </div>
            {data.location.public !== false && (
              <ShareBusiness id={data.location.id} name={data.location.name} />
            )}
          </div>
        </>
      )}
    </section>
  )
}
