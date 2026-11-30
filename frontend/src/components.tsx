import { Ticket as TicketIcon } from 'lucide-react'
import type { Status } from './api'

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
