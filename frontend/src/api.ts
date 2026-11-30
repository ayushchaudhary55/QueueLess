import { createClient } from '@supabase/supabase-js'

export type Role = 'customer' | 'business'
export type Profile = { name: string; role: Role; onboarded?: boolean }
export type Config = { mode: 'demo' | 'live' }
export type Location = {
  id: string
  name: string
  address: string
  category: string
  is_open: boolean
  public?: boolean
}
export type Service = { id: string; location_id: string; name: string; minutes: number }
export type Queue = {
  id: string
  location: Location
  service: Service
  queue_open: boolean
  is_open: boolean
  waiting: number
  eta: number | null
  now_serving: string | null
  now_serving_number: number | null
  joinable: boolean
}
export type Status = 'waiting' | 'called' | 'skipped' | 'served' | 'cancelled' | 'expired'
export type Ticket = {
  id: string
  queue_id: string
  token: string
  number: number
  operating_date: string
  now_serving_date: string | null
  ahead: number | null
  now_serving_number: number | null
  status: Status
  position: number | null
  eta: number | null
  joined_at: number
  expires_at: number
  service?: string
  location?: string
}
export type Business = { locations: Location[]; services: Service[]; queues: Queue[] }
export type StaffQueue = Queue & {
  active: Ticket[]
  history: Ticket[]
  today: Record<'waiting' | 'served' | 'cancelled' | 'expired', number>
}

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
const authFragment = new URLSearchParams(window.location.hash.slice(1))
export const recoveryToken = authFragment.get('type') === 'recovery' ? authFragment.get('access_token') : null
export const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null
const apiUrl = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '')

export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function api<T>(
  path: string,
  options: {
    token?: string | null
    method?: 'GET' | 'POST' | 'PATCH'
    body?: unknown
    signal?: AbortSignal
  } = {},
): Promise<T> {
  const headers = new Headers()
  if (options.token) headers.set('Authorization', 'Bearer ' + options.token)
  if (options.body !== undefined) headers.set('Content-Type', 'application/json')
  const response = await fetch(apiUrl + '/api' + path, {
    headers,
    method: options.method,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: options.signal ?? AbortSignal.timeout(12000),
  })
  const data = await response.json().catch(() => undefined)
  if (!response.ok) {
    const detail = typeof data?.detail === 'string' ? data.detail : data?.detail?.[0]?.msg
    throw new ApiError(response.status, detail ?? 'The request could not be completed.')
  }
  if (data === undefined) throw new ApiError(response.status, 'The API returned an invalid response.')
  return data as T
}

export function message(error: unknown) {
  if (error instanceof TypeError || (error instanceof DOMException && error.name === 'TimeoutError')) {
    return 'Could not reach QueueLess. Check the API connection and try again.'
  }
  return error instanceof Error ? error.message : 'Something went wrong. Try again.'
}

export type Place = { state: string; city: string; locality: string }
export type Places = Record<string, [string, number, number][]>
export type Preferences = {
  consent: boolean
  sms: boolean
  whatsapp: boolean
  email: boolean
  completed: boolean
}
export type CustomerProfile = Place & {
  name: string
  email: string
  phone: string
  notifications: Preferences
}
export type BusinessProfile = Place & {
  name: string
  category: string
  description: string
  contact_name: string
  email: string
  phone: string
  address: string
  pin: string
  opens: string
  closes: string
  image: string
  website?: string | null
  latitude?: number | null
  longitude?: number | null
  public: boolean
  public_contact: boolean
}
export type BusinessCard = Place & {
  id: string
  name: string
  category: string
  image: string
  is_open: boolean
  service_count: number
  available_count: number
}
export type BusinessDetails = BusinessCard & {
  address: string
  pin: string | null
  description: string | null
  opens: string | null
  closes: string | null
  website: string | null
  email: string | null
  phone: string | null
  latitude: number | null
  longitude: number | null
  services: { id: string; name: string; minutes: number; description: string; queue: Queue | null }[]
}
export type Tracking = Ticket & {
  business: string
  service: string
  as_of: number
  queue_open: boolean
}
export type InboxItem = {
  ticket_id: string
  event: string
  at: number
  title: string
  business: string
  service: string
  number: number
}

export function businessLink(id: string) {
  const configured = import.meta.env.VITE_PUBLIC_FRONTEND_URL as string | undefined
  const location = configured ? new URL(configured) : new URL(window.location.origin)
  if (!['http:', 'https:'].includes(location.protocol)) throw new Error('Invalid frontend URL.')
  return new URL('/business/' + encodeURIComponent(id), location).toString()
}
