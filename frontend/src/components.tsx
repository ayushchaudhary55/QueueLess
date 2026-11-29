import {
  ArrowRight,
  ArrowUpRight,
  Clock3,
  MapPin,
  Scissors,
  Stethoscope,
  Ticket as TicketIcon,
  UsersRound,
  Wrench,
} from 'lucide-react'
import type { Queue, Status } from './api'

export function Brand({ onClick }: { onClick: () => void }) {
  return (
    <button className="brand" onClick={onClick} aria-label="QueueLess home">
      <span className="brand-mark">
        <TicketIcon size={20} strokeWidth={2.4} aria-hidden />
      </span>
      Queue<span>Less</span>
    </button>
  )
}

export function Notice({ text, error = false }: { text?: string; error?: boolean }) {
  if (!text) return null
  return (
    <p className={error ? 'notice error' : 'notice'} role={error ? 'alert' : 'status'}>
      {text}
    </p>
  )
}

export function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="empty">
      <TicketIcon size={25} aria-hidden />
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  )
}

export function StatusBadge({ status }: { status: Status | 'open' | 'closed' }) {
  return (
    <span className={'status status-' + status}>
      <span />
      {status}
    </span>
  )
}

function CategoryIcon({ category }: { category: string }) {
  if (category === 'Clinic') return <Stethoscope size={23} aria-hidden />
  if (category === 'Salon') return <Scissors size={23} aria-hidden />
  if (category === 'Service center') return <Wrench size={23} aria-hidden />
  return <MapPin size={23} aria-hidden />
}

export function QueueCard({ queue, onClick }: { queue: Queue; onClick: () => void }) {
  return (
    <article className="queue-card">
      <div className="flex items-start justify-between gap-3">
        <span
          className={
            'category-icon ' +
            (queue.location.category === 'Salon'
              ? 'peach'
              : queue.location.category === 'Service center'
                ? 'blue'
                : '')
          }
        >
          <CategoryIcon category={queue.location.category} />
        </span>
        <StatusBadge status={queue.is_open ? 'open' : 'closed'} />
      </div>
      <p className="category">{queue.location.category}</p>
      <h3>{queue.location.name}</h3>
      <p className="address">
        <MapPin size={14} aria-hidden />
        {queue.location.address}
      </p>
      <div className="card-bottom">
        <div>
          <strong>{queue.service.name}</strong>
          <p>
            <UsersRound size={14} aria-hidden />
            {queue.waiting} waiting <span>·</span> {queue.is_open ? '~' + queue.eta + ' min' : 'Closed'}
          </p>
        </div>
        <button
          className="icon-button"
          onClick={onClick}
          aria-label={'View ' + queue.service.name + ' at ' + queue.location.name}
        >
          <ArrowUpRight size={20} aria-hidden />
        </button>
      </div>
    </article>
  )
}

export function Hero({ browse, staff }: { browse: () => void; staff: () => void }) {
  return (
    <section className="hero">
      <div className="hero-copy">
        <p className="hero-label">
          <span />
          The virtual queue for everyday places
        </p>
        <h1>
          Skip the line.
          <br />
          <em>Keep your day.</em>
        </h1>
        <p>
          Join a queue before you arrive. See your wait in real time and head over when your turn is close.
        </p>
        <div className="flex flex-wrap gap-3">
          <button className="button primary" onClick={browse}>
            Find a queue <ArrowRight size={17} aria-hidden />
          </button>
          <button className="button secondary" onClick={staff}>
            For businesses <ArrowUpRight size={17} aria-hidden />
          </button>
        </div>
      </div>
      <div className="hero-visual" aria-label="Example live token for Harbor Family Clinic">
        <div className="visual-lines" aria-hidden />
        <div className="visual-top">
          <span>
            <span /> QUEUE PREVIEW
          </span>
        </div>
        <div className="mock-ticket">
          <div className="mock-header">
            <span className="mock-icon">
              <TicketIcon size={24} aria-hidden />
            </span>
            <div>
              <p>YOUR VIRTUAL TOKEN</p>
              <strong>Harbor Family Clinic</strong>
            </div>
          </div>
          <div className="mock-main">
            <strong>A–024</strong>
            <span>
              <i /> In queue
            </span>
          </div>
          <div className="mock-metrics">
            <div>
              <UsersRound size={17} aria-hidden />
              <p>
                People ahead<strong>2 people</strong>
              </p>
            </div>
            <div>
              <Clock3 size={17} aria-hidden />
              <p>
                Estimated wait<strong>16 min</strong>
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
