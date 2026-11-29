import { useState, type FormEvent } from 'react'
import { ArrowRight } from 'lucide-react'
import { api, message, supabase, type Config, type Profile, type Role } from './api'
import { Notice } from './components'

type TokenResponse = { access_token: string }

export function Auth({
  config,
  initialRole,
  onToken,
}: {
  config?: Config
  initialRole: Role
  onToken: (token: string) => void
}) {
  const [role, setRole] = useState(initialRole)
  const [register, setRegister] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const [info, setInfo] = useState('')
  const demo = config?.mode === 'demo'

  async function authenticate(email: string, password: string, name?: string) {
    setProblem('')
    setInfo('')
    if (name === '') {
      setProblem('Enter a name to create your account.')
      return
    }
    setBusy(true)
    try {
      if (demo) {
        const result = await api<TokenResponse>(name ? '/demo/register' : '/demo/login', {
          method: 'POST',
          body: name ? { email, password, name, role } : { email, password },
        })
        onToken(result.access_token)
      } else {
        if (!supabase) throw new Error('Live authentication is missing its frontend Supabase configuration.')
        const result = name
          ? await supabase.auth.signUp({
              email,
              password,
              options: { data: { name, role }, emailRedirectTo: window.location.href.split('#')[0] },
            })
          : await supabase.auth.signInWithPassword({ email, password })
        if (result.error) throw result.error
        if (!result.data.session) {
          setInfo('Check your email for a confirmation link, then return to sign in.')
          return
        }
        onToken(result.data.session.access_token)
      }
    } catch (error) {
      setProblem(message(error))
    } finally {
      setBusy(false)
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    void authenticate(
      String(form.get('email')),
      String(form.get('password')),
      register ? String(form.get('name')).trim() : undefined,
    )
  }

  return (
    <section className="page auth-page">
      <article className="panel auth-panel">
        <p className="eyebrow">{role === 'business' ? 'FOR BUSINESSES' : 'FOR CUSTOMERS'}</p>
        <h1>{register ? 'Create an account' : 'Welcome back'}</h1>
        <p>
          {role === 'business'
            ? 'Manage your locations and serve the next customer.'
            : 'Join a queue and stay on top of your turn.'}
        </p>
        <div className="role-switch" aria-label="Choose account type">
          {(['customer', 'business'] as const).map((value) => (
            <button
              key={value}
              className={role === value ? 'selected' : ''}
              aria-pressed={role === value}
              onClick={() => setRole(value)}
            >
              {value === 'business' ? 'Business' : 'Customer'}
            </button>
          ))}
        </div>
        <Notice text={problem} error />
        <Notice text={info} />
        <form className="form stack" onSubmit={submit}>
          {register && (
            <label>
              Name
              <input name="name" required maxLength={100} autoComplete="name" />
            </label>
          )}
          <label>
            Email
            <input name="email" type="email" required autoComplete="email" />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              minLength={8}
              maxLength={128}
              required
              autoComplete={register ? 'new-password' : 'current-password'}
            />
          </label>
          <button className="button primary" type="submit" disabled={busy || !config}>
            {busy ? 'Please wait…' : register ? 'Create account' : 'Sign in'}{' '}
            <ArrowRight size={17} aria-hidden />
          </button>
        </form>
        {!config && <Notice text="Account access is waiting for the API configuration." />}
        <button
          className="text-button"
          disabled={busy}
          onClick={() => {
            setRegister(!register)
            setProblem('')
            setInfo('')
          }}
        >
          {register ? 'Already have an account? Sign in' : 'New to QueueLess? Create an account'}
        </button>
        {demo && (
          <div className="demo-signin">
            <p>Try it with a seeded demo account.</p>
            <button
              className="button secondary small"
              disabled={busy}
              onClick={() =>
                void authenticate(
                  role === 'customer' ? 'customer@queueless.demo' : 'staff@queueless.demo',
                  'QueueLess123',
                )
              }
            >
              {role === 'customer' ? 'Try customer demo' : 'Try staff demo'}
            </button>
          </div>
        )}
      </article>
    </section>
  )
}

export function SetupProfile({
  token,
  initial,
  refresh,
}: {
  token: string
  initial: Profile
  refresh: () => void
}) {
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const body = Object.fromEntries(new FormData(event.currentTarget))
    setProblem('')
    setBusy(true)
    try {
      await api('/me', { token, method: 'POST', body })
      refresh()
    } catch (error) {
      setProblem(message(error))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="page auth-page">
      <article className="panel auth-panel">
        <h1>Set up your profile</h1>
        <p>
          Choose how you’ll use QueueLess. Business accounts manage locations. Customer accounts join queues.
        </p>
        <Notice text={problem} error />
        <form onSubmit={(event) => void submit(event)} className="form stack">
          <label>
            Name
            <input name="name" required maxLength={100} defaultValue={initial.name} />
          </label>
          <label>
            Role
            <select name="role" defaultValue={initial.role}>
              <option value="customer">Customer</option>
              <option value="business">Business</option>
            </select>
          </label>
          <button className="button primary" type="submit" disabled={busy}>
            Save profile
          </button>
        </form>
      </article>
    </section>
  )
}
