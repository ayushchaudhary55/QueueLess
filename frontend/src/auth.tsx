import { useState, type FormEvent } from 'react'
import { ArrowRight, AtSign, KeyRound, Smartphone } from 'lucide-react'
import { api, message, supabase, type Config, type Role } from './api'
import { Notice } from './components'

type Screen = 'email' | 'register' | 'forgot' | 'phone'
const providerEnabled = {
  google: import.meta.env.VITE_GOOGLE_AUTH === 'true',
  apple: import.meta.env.VITE_APPLE_AUTH === 'true',
  phone: import.meta.env.VITE_PHONE_AUTH === 'true',
}

export function Auth({
  config,
  next,
  onToken,
}: {
  config?: Config
  next: string
  onToken: (token: string) => void
}) {
  const [screen, setScreen] = useState<Screen>('email')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const [info, setInfo] = useState('')
  const [phone, setPhone] = useState('')
  const demo = config?.mode === 'demo'
  const ready = config?.mode === 'live' && !!supabase
  const callback = new URL('/auth/callback', window.location.origin)
  callback.searchParams.set('next', next)

  function show(value: Screen) {
    setScreen(value)
    setProblem('')
    setInfo('')
    setPhone('')
  }

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setProblem('')
    setInfo('')
    try {
      await action()
    } catch (error) {
      setProblem(message(error))
    } finally {
      setBusy(false)
    }
  }

  function demoLogin(role: Role) {
    void run(async () => {
      const email = role === 'customer' ? 'customer@queueless.demo' : 'staff@queueless.demo'
      const result = await api<{ access_token: string }>('/demo/login', {
        method: 'POST',
        body: { email, password: 'QueueLess123' },
      })
      onToken(result.access_token)
    })
  }

  function oauth(provider: 'google' | 'apple') {
    if (!supabase || !ready || !providerEnabled[provider]) return
    const auth = supabase.auth
    void run(async () => {
      const { error } = await auth.signInWithOAuth({ provider, options: { redirectTo: callback.toString() } })
      if (error) throw error
    })
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    const email = String(fields.email ?? '')
    const password = String(fields.password ?? '')
    void run(async () => {
      if (demo) {
        const registering = screen === 'register'
        const body = registering
          ? { email, password, name: fields.name, role: fields.role }
          : { email, password }
        const result = await api<{ access_token: string }>(registering ? '/demo/register' : '/demo/login', {
          method: 'POST',
          body,
        })
        onToken(result.access_token)
        return
      }
      if (!supabase || !ready) throw new Error('Supabase Auth is unavailable.')
      if (screen === 'forgot') {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: new URL('/reset-password', window.location.origin).toString(),
        })
        if (error) throw error
        setInfo('If this address is registered, check your inbox for a secure reset link.')
        return
      }
      if (screen === 'phone') {
        if (!providerEnabled.phone) return
        if (phone) {
          const { error } = await supabase.auth.verifyOtp({ phone, token: String(fields.code), type: 'sms' })
          if (error) throw error
        } else {
          const number = String(fields.phone).trim()
          const { error } = await supabase.auth.signInWithOtp({ phone: number })
          if (error) throw error
          setPhone(number)
          setInfo('Enter the verification code sent to ' + number + '.')
        }
        return
      }
      const result =
        screen === 'register'
          ? await supabase.auth.signUp({ email, password, options: { emailRedirectTo: callback.toString() } })
          : await supabase.auth.signInWithPassword({ email, password })
      if (result.error) throw result.error
      if (!result.data.session) setInfo('Check your inbox for your email verification link.')
    })
  }

  return (
    <section className="welcome">
      <div className="welcome-copy">
        <span className="welcome-mark">
          <KeyRound size={30} aria-hidden />
        </span>
        <h1>
          Your time
          <br />
          <em>is yours.</em>
        </h1>
        <p>Join a virtual queue, follow your turn, and arrive when it’s time.</p>
      </div>
      <article className="panel welcome-form">
        <h2>
          {screen === 'register'
            ? 'Create an account'
            : screen === 'forgot'
              ? 'Reset your password'
              : screen === 'phone'
                ? 'Continue by phone'
                : 'Welcome to QueueLess'}
        </h2>
        <Notice text={problem} error />
        <Notice text={info} />
        {screen === 'email' && (
          <div className="provider-buttons">
            <button
              className="button secondary"
              onClick={() => oauth('google')}
              disabled={busy || !ready || !providerEnabled.google}
            >
              Continue with Google
            </button>
            <button
              className="button secondary"
              onClick={() => oauth('apple')}
              disabled={busy || !ready || !providerEnabled.apple}
            >
              Continue with Apple
            </button>
            <button
              className="button secondary"
              onClick={() => show('phone')}
              disabled={busy || !ready || !providerEnabled.phone}
            >
              <Smartphone size={16} /> Continue with phone number
            </button>
            {config && (!ready || Object.values(providerEnabled).some((value) => !value)) && (
              <p className="muted text-sm">
                Unavailable here:{' '}
                {(['google', 'apple', 'phone'] as const)
                  .filter((key) => !ready || !providerEnabled[key])
                  .map((key) => ({ google: 'Google', apple: 'Apple', phone: 'phone OTP' })[key])
                  .join(', ')}
                .
              </p>
            )}
          </div>
        )}
        <form className="form stack" onSubmit={submit}>
          {screen === 'register' && demo && (
            <>
              <label>
                Full name
                <input name="name" autoComplete="name" maxLength={100} required />
              </label>
              <label>
                Demo account type
                <select name="role">
                  <option value="customer">Customer</option>
                  <option value="business">Business owner</option>
                </select>
              </label>
            </>
          )}
          {screen === 'phone' ? (
            phone ? (
              <label>
                Verification code
                <input
                  name="code"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  autoComplete="one-time-code"
                  required
                />
              </label>
            ) : (
              <label>
                Phone number
                <input
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  placeholder="+919876543210"
                  pattern="[+][1-9][0-9]{7,14}"
                  required
                />
              </label>
            )
          ) : (
            <label>
              Email
              <input name="email" type="email" autoComplete="email" required />
            </label>
          )}
          {(screen === 'email' || screen === 'register') && (
            <label>
              Password
              <input
                name="password"
                type="password"
                minLength={8}
                maxLength={128}
                required
                autoComplete={screen === 'register' ? 'new-password' : 'current-password'}
              />
            </label>
          )}
          <button className="button primary" disabled={busy || (!demo && !ready)} type="submit">
            {busy
              ? 'Please wait…'
              : screen === 'register'
                ? 'Create account'
                : screen === 'forgot'
                  ? 'Send reset link'
                  : screen === 'phone'
                    ? phone
                      ? 'Verify code'
                      : 'Send code'
                    : 'Sign in with email'}
            {screen === 'forgot' ? <AtSign size={17} /> : <ArrowRight size={17} />}
          </button>
        </form>
        {screen === 'email' ? (
          <div className="auth-links">
            <button className="text-button" disabled={busy} onClick={() => show('register')}>
              Create account
            </button>
            <button className="text-button" disabled={busy || !ready} onClick={() => show('forgot')}>
              Forgot password?
            </button>
          </div>
        ) : (
          <button className="text-button" disabled={busy} onClick={() => show('email')}>
            Back to sign in
          </button>
        )}
        {demo && (
          <div className="demo-signin">
            <p>Demo mode uses sample accounts and simulates external notifications.</p>
            <div className="auth-links">
              <button
                className="button secondary small"
                onClick={() => demoLogin('customer')}
                disabled={busy}
              >
                Try customer demo
              </button>
              <button
                className="button secondary small"
                onClick={() => demoLogin('business')}
                disabled={busy}
              >
                Try staff demo
              </button>
            </div>
          </div>
        )}
        <p className="legal-links">
          <a href="/terms">Terms of use</a> · <a href="/privacy">Privacy notice</a>
        </p>
      </article>
    </section>
  )
}

export function ResetPassword({ recovering, finish }: { recovering: boolean; finish: () => void }) {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || !recovering) return
    const form = new FormData(event.currentTarget)
    if (form.get('password') !== form.get('confirmation')) {
      setProblem('The passwords do not match.')
      return
    }
    setBusy(true)
    setProblem('')
    try {
      const { error } = await supabase.auth.updateUser({ password: String(form.get('password')) })
      if (error) throw error
      finish()
    } catch (error) {
      setProblem(message(error))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="page auth-page">
      <article className="panel auth-panel">
        <h1>Choose a new password</h1>
        <Notice text={problem} error />
        {recovering ? (
          <form className="form stack" onSubmit={(event) => void submit(event)}>
            <label>
              New password
              <input
                name="password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                maxLength={128}
                required
              />
            </label>
            <label>
              Confirm new password
              <input
                name="confirmation"
                type="password"
                autoComplete="new-password"
                minLength={8}
                maxLength={128}
                required
              />
            </label>
            <button className="button primary" disabled={busy}>
              {busy ? 'Saving…' : 'Update password'}
            </button>
          </form>
        ) : (
          <p>
            Open the recovery link from your inbox. If it has expired, <a href="/">return to sign in</a> to
            request another.
          </p>
        )}
      </article>
    </section>
  )
}
