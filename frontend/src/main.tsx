import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { LogOut } from 'lucide-react'
import { api, ApiError, message, recoveryToken, supabase, type Config, type Profile } from './api'
import { Auth, ResetPassword } from './auth'
import { BusinessDashboard, StaffDashboard } from './business'
import { Brand, Notice } from './components'
import { CustomerDashboard, QueueDetail } from './customer'
import { BusinessPage, Discover } from './discovery'
import { BusinessEditor, ChooseRole, CustomerEditor } from './profiles'
import { Inbox, TrackToken } from './tracking'
import { useData } from './useData'
import './styles.css'

const demoKey = 'queueless-demo-token'
const recoveryKey = 'queueless-recovery'
type AccountState = { token: string; data?: Profile; setup?: boolean; error?: string }

function safeNext(value: string | null) {
  if (!value) return '/'
  if (/^\/business\/[\w-]{1,100}(?:\?service=[\w-]{1,100})?$/.test(value)) return value
  if (/^\/\?queue=[\w-]{1,100}$/.test(value) || /^\/track\/[\w-]{1,100}$/.test(value)) return value
  return '/'
}

function currentPath() {
  return window.location.pathname + window.location.search
}

function App() {
  const [url, setUrl] = useState(currentPath)
  const [token, setToken] = useState<string | null>(null)
  const [sessionReady, setSessionReady] = useState(false)
  const [recovery, setRecovery] = useState(() => sessionStorage.getItem(recoveryKey) === 'yes')
  const [profile, setProfile] = useState<AccountState>({ token: '' })
  const [profileVersion, setProfileVersion] = useState(0)
  const [sessionMessage, setSessionMessage] = useState('')
  const [contact, setContact] = useState<{ email?: string; phone?: string; name?: string }>({})
  const config = useData<Config>('/config')
  const integrations = useData<{ notifications: string }>('/integrations')
  const mode = config.data?.mode
  const currentProfile = token && profile.token === token ? profile : undefined
  const account = currentProfile?.data

  useEffect(() => {
    if (mode === 'demo') {
      setToken(localStorage.getItem(demoKey))
      setSessionReady(true)
      return
    }
    if (mode !== 'live') return
    if (!supabase) {
      setSessionReady(true)
      return
    }
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      setToken(session?.access_token ?? null)
      setSessionReady(true)
      setContact({
        email: session?.user.email,
        phone: session?.user.phone ? '+' + session.user.phone.replace(/^\+/, '') : undefined,
        name: session?.user.user_metadata?.full_name || session?.user.user_metadata?.name,
      })
      if (event === 'PASSWORD_RECOVERY' || (recoveryToken && session?.access_token === recoveryToken)) {
        sessionStorage.setItem(recoveryKey, 'yes')
        setRecovery(true)
      } else if (event === 'SIGNED_OUT') {
        sessionStorage.removeItem(recoveryKey)
        setRecovery(false)
      }
    })
    return () => subscription.unsubscribe()
  }, [mode])

  useEffect(() => {
    if (!token) return
    const currentToken = token
    let current = true
    async function load() {
      try {
        const data = await api<Profile>('/me', { token: currentToken })
        if (current) setProfile({ token: currentToken, data })
      } catch (error) {
        if (!current) return
        if (mode === 'live' && error instanceof ApiError && error.status === 404) {
          setProfile({ token: currentToken, setup: true })
        } else if (mode === 'demo' && error instanceof ApiError && error.status === 401) {
          localStorage.removeItem(demoKey)
          setToken(null)
        } else {
          setProfile({ token: currentToken, error: message(error) })
        }
      }
    }
    void load()
    return () => {
      current = false
    }
  }, [token, mode, profileVersion])

  useEffect(() => {
    function onPop() {
      setUrl(currentPath())
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  function go(path: string) {
    if (path !== currentPath()) window.history.pushState(null, '', path)
    setUrl(path)
    window.scrollTo({ top: 0, behavior: 'instant' })
  }

  const address = new URL(url, window.origin)
  const next = safeNext(address.searchParams.get('next'))
  const pending = address.pathname === '/auth/callback' || address.pathname === '/sign-in'
  const destination = pending && account?.onboarded ? new URL(next, window.origin) : address

  useEffect(() => {
    if (!pending || !account?.onboarded) return
    if (next === currentPath()) return
    window.history.replaceState(null, '', next)
    setUrl(next)
  }, [pending, account?.onboarded, next])

  function signIn(target: string) {
    go('/sign-in?next=' + encodeURIComponent(safeNext(target)))
  }

  async function signOut() {
    setSessionMessage('')
    if (mode === 'live') {
      const result = await supabase?.auth.signOut({ scope: 'local' })
      if (result?.error) {
        setSessionMessage(message(result.error))
        return
      }
    }
    localStorage.removeItem(demoKey)
    sessionStorage.removeItem(recoveryKey)
    setRecovery(false)
    setToken(null)
    setProfile({ token: '' })
    go('/')
  }

  function onToken(value: string) {
    setSessionMessage('')
    if (mode === 'demo') localStorage.setItem(demoKey, value)
    setToken(value)
  }

  function saved(returnHome = false) {
    setProfileVersion((value) => value + 1)
    if (returnHome) go('/')
  }

  const path = destination.pathname
  const [, section, id, extra] = path.split('/')
  const ticket = destination.searchParams.get('queue')
  const track = (ticketId: string) => go('/track/' + encodeURIComponent(ticketId))
  const browse = () => go('/')
  let content

  if (path === '/privacy' || path === '/terms') {
    content = <Policies privacy={path === '/privacy'} />
  } else if (path === '/reset-password' || (recovery && !!token)) {
    content = (
      <ResetPassword
        recovering={recovery && !!token}
        finish={() => {
          sessionStorage.removeItem(recoveryKey)
          setRecovery(false)
          setSessionMessage('Your password was updated.')
          go('/')
        }}
      />
    )
  } else if (section === 'track' && id === 'shared' && extra) {
    content = <TrackToken key={extra} id={extra} shared />
  } else if ((mode && !sessionReady) || (token && !currentProfile)) {
    content = <div className="page skeleton" role="status" aria-label="Checking session" />
  } else if (token && currentProfile?.error) {
    content = (
      <section className="page">
        <Notice error text={currentProfile.error} />
        <button className="button secondary" onClick={() => saved()}>
          Retry profile
        </button>
      </section>
    )
  } else if (token && currentProfile?.setup) {
    content = (
      <ChooseRole
        token={token}
        initialName={typeof contact.name === 'string' ? contact.name : ''}
        saved={() => saved()}
      />
    )
  } else if (token && account && !account.onboarded) {
    content =
      account.role === 'customer' ? (
        <CustomerEditor token={token} account={account} prefill={contact} saved={() => saved()} />
      ) : (
        <BusinessEditor token={token} account={account} saved={() => saved()} />
      )
  } else if (section === 'business' && id) {
    content = (
      <BusinessPage
        key={id}
        id={id}
        token={token}
        role={account?.role}
        signIn={(queue) => signIn('/business/' + id + '?service=' + encodeURIComponent(queue))}
        track={track}
      />
    )
  } else if (ticket) {
    content = (
      <QueueDetail
        key={ticket}
        id={ticket}
        token={token}
        role={account?.role}
        signIn={() => signIn('/?queue=' + encodeURIComponent(ticket))}
        goBack={browse}
        track={track}
      />
    )
  } else if (token && account?.role === 'business') {
    content =
      section === 'staff' && id ? (
        <StaffDashboard key={id} id={id} token={token} back={browse} />
      ) : section === 'manage' ? (
        <BusinessEditor
          key={id || 'new'}
          id={id === 'new' ? undefined : id}
          account={account}
          token={token}
          saved={() => saved(true)}
          cancel={browse}
        />
      ) : (
        <BusinessDashboard
          token={token}
          select={(queue) => go('/staff/' + queue)}
          edit={(location) => go('/manage/' + (location || 'new'))}
        />
      )
  } else if (token && account?.role === 'customer') {
    content =
      section === 'track' && id ? (
        <TrackToken key={id} id={id} token={token} />
      ) : section === 'tokens' ? (
        <CustomerDashboard token={token} browse={browse} track={track} />
      ) : section === 'notifications' ? (
        <Inbox token={token} track={track} />
      ) : section === 'profile' ? (
        <CustomerEditor
          token={token}
          account={account}
          prefill={contact}
          saved={() => saved(true)}
          cancel={browse}
        />
      ) : (
        <Discover token={token} open={(location) => go('/business/' + location)} />
      )
  } else {
    content = <Auth key={url} config={config.data} next={pending ? next : safeNext(url)} onToken={onToken} />
  }

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="site-header">
        <div className="shell nav">
          <Brand onClick={browse} />
          <nav aria-label="Main navigation">
            {account?.onboarded && account.role === 'customer' && (
              <>
                <button className="nav-link" onClick={browse}>
                  Discover
                </button>
                <button className="nav-link" onClick={() => go('/tokens')}>
                  My tokens
                </button>
                <button className="nav-link" onClick={() => go('/notifications')}>
                  Notifications
                </button>
                <button className="nav-link" onClick={() => go('/profile')}>
                  Profile
                </button>
              </>
            )}
            {account?.onboarded && account.role === 'business' && (
              <button className="nav-link" onClick={browse}>
                Dashboard
              </button>
            )}
            {token ? (
              <button className="icon-button logout" aria-label="Sign out" onClick={() => void signOut()}>
                <LogOut size={17} />
              </button>
            ) : (
              section === 'business' && (
                <button className="button primary small" onClick={() => signIn(path)}>
                  Sign in
                </button>
              )
            )}
          </nav>
        </div>
      </header>
      <main id="main" className="shell">
        {mode === 'demo' && (
          <p className="demo-banner">
            <span>DEMO MODE</span> Sample accounts · simulated notifications
          </p>
        )}
        {mode === 'live' && integrations.data?.notifications === 'simulator' && (
          <p className="demo-banner">
            <span>NOTIFICATION SIMULATOR</span> External messages are not sent
          </p>
        )}
        <Notice error text={config.error} />
        {config.error && (
          <button className="button secondary small" onClick={config.refresh}>
            Retry connection
          </button>
        )}
        <Notice text={sessionMessage} />
        {content}
      </main>
      <footer className="site-footer">
        <div className="shell">
          <Brand onClick={browse} />
          <p className="legal-links">
            <a href="/terms">Terms</a> · <a href="/privacy">Privacy</a>
          </p>
        </div>
      </footer>
    </>
  )
}

function Policies({ privacy }: { privacy: boolean }) {
  return (
    <section className="page narrow">
      <article className="panel prose">
        <h1>{privacy ? 'Privacy notice' : 'Terms of use'}</h1>
        {privacy ? (
          <>
            <p>
              QueueLess uses your account, contact details, selected city, and token history to run the
              service. SMS, WhatsApp, and email queue notifications require opt-in. You can change your
              preferences in your profile.
            </p>
            <p>
              Device location is optional. The browser uses it to suggest a city without sending your
              coordinates to QueueLess. Owners can choose to publish a business email and phone number. The
              authorized contact name stays private.
            </p>
            <p>
              Shared tracking links show queue status and expire after 24 hours. Anyone with the link can read
              that status until it expires. Keep real personal information out of the shared portfolio demo.
            </p>
          </>
        ) : (
          <>
            <p>
              QueueLess helps businesses manage walk-in queues. Wait times are estimates, and a token does not
              guarantee an appointment. Follow instructions from the business when you arrive.
            </p>
            <p>
              Only register a business you are authorized to manage. Publish business contact information and
              images you have permission to share. Use the demo with sample information.
            </p>
          </>
        )}
        <a className="text-button" href="/">
          Back to QueueLess
        </a>
      </article>
    </section>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
