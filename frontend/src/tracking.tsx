import { useState } from 'react'
import { api, message, type InboxItem, type Tracking } from './api'
import { Empty, Notice, StatusBadge } from './components'
import { useData } from './useData'

export function TrackToken({ id, token, shared = false }: { id: string; token?: string; shared?: boolean }) {
  const { data, error, refresh } = useData<Tracking>(
    (shared ? '/shared/' : '/tracking/') + encodeURIComponent(id),
    token,
    5000,
  )
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const active = data && ['waiting', 'called', 'skipped'].includes(data.status)
  async function cancel() {
    if (!window.confirm('Leave this queue and cancel your token?')) return
    setBusy(true)
    setProblem('')
    try {
      await api('/tickets/' + encodeURIComponent(id) + '/cancel', { method: 'POST', token })
      refresh()
    } catch (error) {
      setProblem(message(error))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="page narrow">
      <Notice text={problem} error />
      {error && (
        <Notice
          text={data ? 'Connection interrupted. Showing the last update while we reconnect.' : error}
          error
        />
      )}
      {error && (
        <button className="button secondary" onClick={refresh}>
          Retry
        </button>
      )}
      {!data && !error && <div className="skeleton" role="status" aria-label="Loading token" />}
      {data && (
        <article className="panel tracking-panel">
          <div className="flex justify-between items-center gap-2">
            <p className="eyebrow">{shared ? 'Shared token status' : 'Your token'}</p>
            <StatusBadge status={data.status} />
          </div>
          <h1 className="tracking-number">{data.number}</h1>
          <h2>{data.business}</h2>
          <p>
            {data.service} · {data.operating_date}
          </p>
          <div className="metric-grid">
            <div>
              <strong>{data.now_serving_number ?? '—'}</strong>
              <span>
                Now serving
                {data.now_serving_date &&
                  data.now_serving_date !== data.operating_date &&
                  ' · ' + data.now_serving_date}
              </span>
            </div>
            <div>
              <strong>{data.ahead ?? '—'}</strong>
              <span>Customers ahead</span>
            </div>
            <div>
              <strong>{data.eta == null ? '—' : '~' + data.eta + ' min'}</strong>
              <span>Estimated wait</span>
            </div>
            <div>
              <strong>{data.queue_open ? 'Open' : 'Closed'}</strong>
              <span>Queue status</span>
            </div>
          </div>
          <p role="status">
            {data.status === 'called'
              ? 'It’s your turn. Show this token at the service desk now.'
              : data.status === 'waiting'
                ? 'Plan to reach the service desk as your turn approaches. Wait times are estimates.'
                : data.status === 'skipped'
                  ? 'Speak to the service desk to ask whether your token can be recalled.'
                  : 'This token is no longer active.'}
          </p>
          <p className="tracking-updated">
            Last updated {new Date(data.as_of * 1000).toLocaleTimeString()} ·{' '}
            {error ? 'Reconnecting' : 'Automatic updates'}
          </p>
          {active && !shared && (
            <button className="button secondary" disabled={busy} onClick={() => void cancel()}>
              {busy ? 'Cancelling…' : 'Cancel queue token'}
            </button>
          )}
        </article>
      )}
    </section>
  )
}

export function Inbox({ token, track }: { token: string; track: (id: string) => void }) {
  const { data, error, refresh } = useData<InboxItem[]>('/notifications', token, 5000)
  return (
    <section className="page narrow">
      <h1>Notifications</h1>
      <Notice error text={error} />
      {error && (
        <button className="button secondary" onClick={refresh}>
          Retry
        </button>
      )}
      {!data && !error && <div className="skeleton" role="status" aria-label="Loading notifications" />}
      {data?.length === 0 && (
        <Empty title="No updates yet" text="Queue updates will appear here after you join a queue." />
      )}
      <div className="list">
        {data?.map((item) => (
          <div className="list-row" key={item.ticket_id + item.event}>
            <div>
              <strong>{item.title}</strong>
              <p>
                {item.business} · {item.service} · Token {item.number}
              </p>
              <p>{new Date(item.at * 1000).toLocaleString()}</p>
            </div>
            <button className="button secondary small" onClick={() => track(item.ticket_id)}>
              Track token
            </button>
          </div>
        ))}
      </div>
    </section>
  )
}
