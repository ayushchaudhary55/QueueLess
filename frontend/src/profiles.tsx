import { useState, type FormEvent } from 'react'
import {
  api,
  message,
  type BusinessProfile,
  type CustomerProfile,
  type Place,
  type Places,
  type Profile,
  type Role,
} from './api'
import { Notice } from './components'
import { useData } from './useData'

export const categories = ['Clinic', 'Salon', 'Service center', 'Other']
export const emptyPlace = { state: '', city: '', locality: '' }
const defaultPreferences = { consent: false, sms: false, whatsapp: false, email: false, completed: false }

export function PlaceFields({
  place,
  onChange,
  required = false,
  locate = false,
  localityRequired = false,
}: {
  place: Place
  onChange: (place: Place) => void
  required?: boolean
  locate?: boolean
  localityRequired?: boolean
}) {
  const { data, error, refresh } = useData<Places>('/places')
  const [search, setSearch] = useState('')
  const [locationMessage, setLocationMessage] = useState('')
  const cities = data?.[place.state] ?? []
  const matching = cities.filter(
    ([name]) => name === place.city || name.toLowerCase().includes(search.toLowerCase().trim()),
  )

  function useLocation() {
    if (!data || !navigator.geolocation) {
      setLocationMessage('Device location is unavailable here. Select your city below.')
      return
    }
    setLocationMessage('Waiting for permission and your device location…')
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords
        let nearest = { state: '', city: '', distance: Infinity }
        for (const [state, rows] of Object.entries(data)) {
          for (const [city, lat, lng] of rows) {
            const distance = Math.hypot(
              latitude - lat,
              (longitude - lng) * Math.cos((latitude * Math.PI) / 180),
            )
            if (distance < nearest.distance) nearest = { state, city, distance }
          }
        }
        if (nearest.distance > 0.4) {
          setLocationMessage('No supported city matched your device location. Select your city below.')
          return
        }
        setSearch('')
        onChange({ state: nearest.state, city: nearest.city, locality: '' })
        setLocationMessage('Nearest listed city selected. You can change it below.')
      },
      () => setLocationMessage('Could not access your location. Select your city below.'),
      {
        timeout: 8000,
        maximumAge: 60000,
      },
    )
  }

  return (
    <fieldset className="place-fields">
      <legend>{locate ? 'Discovery location' : 'Location'}</legend>
      {locate && (
        <div>
          <button type="button" className="button secondary small" disabled={!data} onClick={useLocation}>
            Use device location
          </button>
          <Notice text={locationMessage} />
        </div>
      )}
      <Notice error text={error} />
      {error && (
        <button type="button" className="text-button" onClick={refresh}>
          Retry loading cities
        </button>
      )}
      <label>
        State or union territory
        <select
          required={required}
          disabled={!data}
          value={place.state}
          onChange={(event) => {
            setSearch('')
            onChange({ ...place, state: event.target.value, city: '' })
          }}
        >
          <option value="">{required ? 'Select a state' : 'All states'}</option>
          {Object.keys(data ?? {}).map((state) => (
            <option key={state}>{state}</option>
          ))}
        </select>
      </label>
      <label>
        Search cities
        <input
          value={search}
          type="search"
          disabled={!place.state}
          onChange={(event) => setSearch(event.target.value)}
        />
      </label>
      <label>
        City
        <select
          required={required}
          aria-label="City"
          value={place.city}
          disabled={!place.state || !data}
          onChange={(event) => onChange({ ...place, city: event.target.value })}
        >
          <option value="">{required ? 'Select a city' : 'All cities'}</option>
          {matching.map(([city]) => (
            <option key={city}>{city}</option>
          ))}
        </select>
      </label>
      <label>
        Locality {localityRequired ? '' : ' (optional)'}
        <input
          required={localityRequired}
          maxLength={100}
          value={place.locality}
          onChange={(event) => onChange({ ...place, locality: event.target.value })}
        />
      </label>
    </fieldset>
  )
}

export function ChooseRole({
  token,
  initialName,
  saved,
}: {
  token: string
  initialName: string
  saved: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const body = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    setError('')
    try {
      await api('/me', { token, method: 'POST', body })
      saved()
    } catch (error) {
      setError(message(error))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="page narrow">
      <article className="panel">
        <h1>Set up your account</h1>
        <p>Choose the dashboard you’ll use with this account.</p>
        <Notice text={error} error />
        <form className="form stack" onSubmit={(event) => void submit(event)}>
          <label>
            Full name
            <input name="name" maxLength={100} defaultValue={initialName} required />
          </label>
          <label>
            Account type
            <select name="role">
              <option value={'customer' satisfies Role}>Customer</option>
              <option value={'business' satisfies Role}>Business owner</option>
            </select>
          </label>
          <button className="button primary" disabled={busy}>
            {busy ? 'Saving…' : 'Continue'}
          </button>
        </form>
      </article>
    </section>
  )
}

function readImage(file: File): Promise<string> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 290_000) {
    return Promise.reject(new Error('Upload a PNG, JPEG, or WebP image under 290 KB.'))
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('Could not read the image.'))
    reader.readAsDataURL(file)
  })
}

function useSave(token: string, callback: (id?: string) => void) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function save(path: string, method: 'POST' | 'PATCH', build: () => unknown | Promise<unknown>) {
    setBusy(true)
    setError('')
    try {
      const result = await api<{ id?: string }>(path, { token, method, body: await build() })
      callback(result.id)
    } catch (error) {
      setError(message(error))
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, save }
}

export function CustomerEditor({
  token,
  account,
  prefill,
  saved,
  cancel,
}: {
  token: string
  account: Profile
  prefill?: { email?: string; phone?: string }
  saved: () => void
  cancel?: () => void
}) {
  const { data, error, refresh } = useData<Partial<CustomerProfile>>('/customer/profile', token)
  return (
    <section className="page narrow">
      <article className="panel">
        <h1>Customer profile</h1>
        <p>Set your home city and choose how we contact you about your queues.</p>
        <Notice text={error} error />
        {error && (
          <button className="text-button" onClick={refresh}>
            Retry
          </button>
        )}
        {!data && !error && <div className="skeleton" role="status" aria-label="Loading profile" />}
        {data && (
          <CustomerFields
            initial={data}
            token={token}
            account={account}
            prefill={prefill}
            saved={saved}
            cancel={cancel}
          />
        )}
      </article>
    </section>
  )
}

function CustomerFields({
  initial,
  token,
  account,
  prefill,
  saved,
  cancel,
}: {
  initial: Partial<CustomerProfile>
  token: string
  account: Profile
  prefill?: { email?: string; phone?: string }
  saved: () => void
  cancel?: () => void
}) {
  const [place, setPlace] = useState<Place>({
    state: initial.state ?? '',
    city: initial.city ?? '',
    locality: initial.locality ?? '',
  })
  const [preferences, setPreferences] = useState(initial.notifications ?? defaultPreferences)
  const { busy, error, save } = useSave(token, saved)
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = Object.fromEntries(new FormData(event.currentTarget))
    void save('/customer/profile', 'PATCH', () => ({
      ...form,
      ...place,
      name: form.name,
      email: form.email,
      phone: form.phone,
      notifications: preferences,
    }))
  }
  return (
    <form className="form stack" onSubmit={submit}>
      <label>
        Full name
        <input
          name="name"
          autoComplete="name"
          defaultValue={initial.name ?? account.name}
          maxLength={100}
          required
        />
      </label>
      <label>
        Email
        <input
          name="email"
          type="email"
          autoComplete="email"
          defaultValue={initial.email ?? prefill?.email}
          required
        />
      </label>
      <label>
        Phone with country code
        <input
          name="phone"
          type="tel"
          autoComplete="tel"
          defaultValue={initial.phone ?? prefill?.phone}
          placeholder="+919876543210"
          pattern="[+][1-9][0-9]{7,14}"
          required
        />
      </label>
      <PlaceFields place={place} onChange={setPlace} required locate />
      <fieldset className="place-fields">
        <legend>Notifications</legend>
        <p className="muted text-sm">
          Queue updates are available in the app. External delivery depends on the configured providers.
        </p>
        <label className="check-row">
          <input
            type="checkbox"
            checked={preferences.consent}
            onChange={(event) =>
              setPreferences(
                event.target.checked
                  ? { ...preferences, consent: true }
                  : { ...defaultPreferences, completed: preferences.completed },
              )
            }
          />{' '}
          I agree to receive chosen queue updates at the contact details above.
        </label>
        {(['sms', 'whatsapp', 'email'] as const).map((channel) => (
          <label key={channel} className="check-row">
            <input
              type="checkbox"
              disabled={!preferences.consent}
              checked={preferences[channel]}
              onChange={(event) => setPreferences({ ...preferences, [channel]: event.target.checked })}
            />
            {{ sms: 'SMS', whatsapp: 'WhatsApp', email: 'Email notifications' }[channel]}
          </label>
        ))}
        <label className="check-row">
          <input
            type="checkbox"
            checked={preferences.completed}
            onChange={(event) => setPreferences({ ...preferences, completed: event.target.checked })}
          />{' '}
          Service completion updates
        </label>
      </fieldset>
      <Notice error text={error} />
      <div className="flex flex-wrap gap-2">
        <button className="button primary" disabled={busy}>
          {busy ? 'Saving…' : 'Save profile'}
        </button>
        {cancel && (
          <button type="button" className="button secondary" onClick={cancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  )
}

export function BusinessEditor({
  id,
  token,
  account,
  saved,
  cancel,
}: {
  id?: string
  token: string
  account: Profile
  saved: (id?: string) => void
  cancel?: () => void
}) {
  const { data, error, refresh } = useData<Partial<BusinessProfile>>(
    id ? '/business/profiles/' + encodeURIComponent(id) : null,
    token,
  )
  return (
    <section className="page narrow">
      <article className="panel">
        <h1>{id ? 'Edit business profile' : 'Register your business'}</h1>
        <p>
          Choose whether this location appears in customer discovery. The authorized contact name stays
          private.
        </p>
        <Notice text={error} error />
        {error && (
          <button className="text-button" onClick={refresh}>
            Retry
          </button>
        )}
        {id && !data && !error && <div className="skeleton" role="status" aria-label="Loading business" />}
        {(!id || data) && (
          <BusinessFields
            id={id}
            initial={data ?? {}}
            token={token}
            account={account}
            saved={saved}
            cancel={cancel}
          />
        )}
      </article>
    </section>
  )
}

function BusinessFields({
  id,
  initial,
  token,
  account,
  saved,
  cancel,
}: {
  id?: string
  initial: Partial<BusinessProfile>
  token: string
  account: Profile
  saved: (id?: string) => void
  cancel?: () => void
}) {
  const [place, setPlace] = useState<Place>({
    ...emptyPlace,
    state: initial.state ?? '',
    city: initial.city ?? '',
    locality: initial.locality ?? '',
  })
  const { save, busy, error } = useSave(token, saved)
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const fields = Object.fromEntries(form)
    void save(
      '/business/profiles' + (id ? '/' + encodeURIComponent(id) : ''),
      id ? 'PATCH' : 'POST',
      async () => {
        const file = form.get('upload')
        const image = file instanceof File && file.size ? await readImage(file) : String(fields.image || '')
        return {
          ...fields,
          ...place,
          upload: undefined,
          image: form.has('remove_image') ? '' : image || initial.image || '',
          website: fields.website || null,
          latitude: fields.latitude === '' ? null : Number(fields.latitude),
          longitude: fields.longitude === '' ? null : Number(fields.longitude),
          public: form.has('public'),
          public_contact: form.has('public_contact'),
        }
      },
    )
  }
  return (
    <form className="form stack" onSubmit={submit}>
      <label>
        Business name
        <input name="name" defaultValue={initial.name} maxLength={100} required />
      </label>
      <label>
        Category
        <select name="category" defaultValue={initial.category}>
          {categories.map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
      </label>
      <label>
        Description
        <textarea name="description" defaultValue={initial.description} maxLength={1000} required />
      </label>
      <label>
        Authorized contact name
        <input
          name="contact_name"
          defaultValue={initial.contact_name ?? account.name}
          maxLength={100}
          required
        />
      </label>
      <label>
        Business email
        <input name="email" type="email" defaultValue={initial.email} required />
      </label>
      <label>
        Business phone
        <input
          name="phone"
          type="tel"
          defaultValue={initial.phone}
          placeholder="+919876543210"
          pattern="[+][1-9][0-9]{7,14}"
          required
        />
      </label>
      <PlaceFields place={place} onChange={setPlace} required localityRequired />
      <label>
        Complete address
        <input name="address" defaultValue={initial.address} maxLength={180} required />
      </label>
      <label>
        PIN code
        <input name="pin" inputMode="numeric" pattern="[1-9][0-9]{5}" defaultValue={initial.pin} required />
      </label>
      <div className="two-fields">
        <label>
          Opens (India time)
          <input name="opens" type="time" defaultValue={initial.opens ?? '09:00'} required />
        </label>
        <label>
          Closes (India time)
          <input name="closes" type="time" defaultValue={initial.closes ?? '18:00'} required />
        </label>
      </div>
      <label>
        Business logo or image
        <input name="upload" type="file" accept="image/png,image/jpeg,image/webp" />
      </label>
      <label>
        Or HTTPS image URL
        <input
          name="image"
          type="url"
          defaultValue={initial.image?.startsWith('https:') ? initial.image : ''}
          maxLength={2000}
        />
      </label>
      {initial.image && (
        <label className="check-row">
          <input name="remove_image" type="checkbox" /> Remove existing image
        </label>
      )}
      <label>
        Website (optional)
        <input name="website" type="url" defaultValue={initial.website ?? ''} />
      </label>
      <div className="two-fields">
        <label>
          Latitude (optional)
          <input
            name="latitude"
            type="number"
            step="any"
            min={-90}
            max={90}
            defaultValue={initial.latitude ?? ''}
          />
        </label>
        <label>
          Longitude (optional)
          <input
            name="longitude"
            type="number"
            step="any"
            min={-180}
            max={180}
            defaultValue={initial.longitude ?? ''}
          />
        </label>
      </div>
      <label className="check-row">
        <input name="public" type="checkbox" defaultChecked={initial.public} /> List this location in public
        discovery and enable the public QR code.
      </label>
      <label className="check-row">
        <input name="public_contact" type="checkbox" defaultChecked={initial.public_contact} /> Display the
        business email and phone number publicly.
      </label>
      <Notice error text={error} />
      <div className="flex flex-wrap gap-2">
        <button className="button primary" disabled={busy}>
          {busy ? 'Saving…' : 'Save business profile'}
        </button>
        {cancel && (
          <button type="button" className="button secondary" onClick={cancel}>
            Cancel
          </button>
        )}
      </div>
      {!id && (
        <p className="muted text-sm">
          Add services and publish their queues from your business dashboard after saving.
        </p>
      )}
    </form>
  )
}
