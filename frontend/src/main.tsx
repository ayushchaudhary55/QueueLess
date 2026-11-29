import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowUpRight, LogOut } from 'lucide-react'
import { api, ApiError, message, supabase, type Config, type Profile, type Role } from './api'
import { Auth, SetupProfile } from './auth'
import { BusinessDashboard, StaffDashboard } from './business'
import { Brand, Hero, Notice } from './components'
import { CustomerDashboard, Directory, QueueDetail } from './customer'
import { useData } from './useData'
import './styles.css'

type Route = { page: 'home' | 'auth' | 'dashboard' } | { page: 'queue' | 'staff'; id: string }
const demoKey = 'queueless-demo-token'

function initialRoute(): Route {
  const queue = new URLSearchParams(window.location.search).get('queue')
  return queue ? { page: 'queue', id: queue } : { page: 'home' }
}

function App() {
  const [route, setRoute] = useState<Route>(initialRoute)
  const [intent, setIntent] = useState<Role>('customer')
  const [returnQueue, setReturnQueue] = useState(() =>
    new URLSearchParams(window.location.search).get('queue'),
  )
  const [queuedBrowse, setQueuedBrowse] = useState(false)
  const [token, setToken] = useState<string | null>(null)
  const [sessionReady, setSessionReady] = useState(false)
  const [profile, setProfile] = useState<{ token: string; data?: Profile; setup?: Profile; error?: string }>({
    token: '',
  })
  const [profileVersion, setProfileVersion] = useState(0)
  const config = useData<Config>('/config')
  const mode = config.data?.mode
  const currentProfile = token && profile.token === token ? profile : undefined
  const account = currentProfile?.data

  useEffect(() => {
    if (mode === 'demo') {
      setToken(localStorage.getItem(demoKey))
      setSessionReady(true)
      return
    }
    if (mode === 'live') {
      if (!supabase) {
        setSessionReady(true)
        return
      }
      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((_event, session) => {
        setToken(session?.access_token ?? null)
        setSessionReady(true)
      })
      return () => subscription.unsubscribe()
    }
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
          const session = await supabase?.auth.getSession()
          const metadata = session?.data.session?.user.user_metadata
          if (current)
            setProfile({
              token: currentToken,
              setup: {
                name: typeof metadata?.name === 'string' ? metadata.name : '',
                role: metadata?.role === 'business' ? 'business' : 'customer',
              },
            })
        } else if (mode === 'demo' && error instanceof ApiError && error.status === 401) {
          localStorage.removeItem(demoKey)
          setToken(null)
          setRoute({ page: 'auth' })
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
      setRoute(initialRoute())
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  useEffect(() => {
    if (route.page === 'home' && queuedBrowse) {
      document.getElementById('directory')?.scrollIntoView({ behavior: 'smooth' })
      setQueuedBrowse(false)
    }
  }, [route, queuedBrowse])

  function go(next: Route) {
    const url = new URL(window.location.pathname, window.location.origin)
    if (next.page === 'queue') url.searchParams.set('queue', next.id)
    if (url.pathname + url.search !== window.location.pathname + window.location.search) {
      window.history.pushState(null, '', url)
    }
    setRoute(next)
    window.scrollTo({ top: 0, behavior: 'instant' })
  }

  function browse() {
    if (route.page === 'home') document.getElementById('directory')?.scrollIntoView({ behavior: 'smooth' })
    else {
      go({ page: 'home' })
      setQueuedBrowse(true)
    }
  }

  function signIn(role: Role, queue?: string) {
    setIntent(role)
    setReturnQueue(queue ?? null)
    // Keep the queue in the URL so confirmation links can restore it.
    setRoute({ page: 'auth' })
    window.scrollTo({ top: 0, behavior: 'instant' })
  }

  async function signOut() {
    if (mode === 'demo') localStorage.removeItem(demoKey)
    else await supabase?.auth.signOut({ scope: 'local' })
    setToken(null)
    setProfile({ token: '' })
    setReturnQueue(null)
    go({ page: 'home' })
  }

  function onToken(value: string) {
    if (mode === 'demo') localStorage.setItem(demoKey, value)
    setToken(value)
  }

  const dashboard = { page: 'dashboard' } as const
  const view: Route =
    route.page === 'auth' && account
      ? returnQueue && account.role === 'customer'
        ? { page: 'queue', id: returnQueue }
        : dashboard
      : route

  let content
  if (token && currentProfile?.setup) {
    content = (
      <SetupProfile
        token={token}
        initial={currentProfile.setup}
        refresh={() => setProfileVersion((value) => value + 1)}
      />
    )
  } else if (token && currentProfile?.error) {
    content = (
      <section className="page">
        <Notice error text={currentProfile.error} />
        <button className="button secondary" onClick={() => setProfileVersion((value) => value + 1)}>
          Retry profile
        </button>
      </section>
    )
  } else if (
    (token && !account) ||
    ((view.page === 'auth' || view.page === 'dashboard') && mode && !sessionReady)
  ) {
    content = (
      <section className="page" role="status">
        Checking your session…
      </section>
    )
  } else if (view.page === 'home') {
    content = (
      <>
        <Hero browse={browse} staff={() => (account ? go(dashboard) : signIn('business'))} />
        <Directory select={(id) => go({ page: 'queue', id })} />
      </>
    )
  } else if (view.page === 'queue') {
    content = (
      <QueueDetail
        key={view.id + (token ?? '')}
        id={view.id}
        token={token}
        role={account?.role}
        signIn={() => signIn('customer', view.id)}
        goBack={browse}
        myTickets={() => go(dashboard)}
      />
    )
  } else if (token && account?.role === 'business') {
    content =
      view.page === 'staff' ? (
        <StaffDashboard key={view.id} token={token} id={view.id} back={() => go(dashboard)} />
      ) : (
        <BusinessDashboard token={token} select={(id) => go({ page: 'staff', id })} />
      )
  } else if (token && account?.role === 'customer') {
    content = <CustomerDashboard token={token} browse={browse} />
  } else {
    content = <Auth key={intent} config={config.data} initialRole={intent} onToken={onToken} />
  }

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="site-header">
        <div className="shell nav">
          <Brand onClick={() => go({ page: 'home' })} />
          <nav aria-label="Main navigation">
            <button className="nav-link" aria-label="Browse queues" onClick={browse}>
              <span className="nav-full">Browse queues</span>
              <span className="nav-short" aria-hidden>
                Browse
              </span>
            </button>
            {account ? (
              <>
                <button className="button primary small" onClick={() => go(dashboard)}>
                  {account.role === 'business' ? 'Dashboard' : 'My tokens'}
                </button>
                <button
                  className="icon-button logout"
                  aria-label="Sign out"
                  title="Sign out"
                  onClick={() => void signOut()}
                >
                  <LogOut size={17} aria-hidden />
                </button>
              </>
            ) : token ? (
              <button className="button secondary small" onClick={() => void signOut()}>
                Sign out
              </button>
            ) : (
              <button
                className="button primary small"
                onClick={() => signIn('customer', view.page === 'queue' ? view.id : undefined)}
              >
                Sign in <ArrowUpRight size={15} aria-hidden />
              </button>
            )}
          </nav>
        </div>
      </header>
      <main id="main" className="shell">
        {mode === 'demo' && (
          <p className="demo-banner">
            <span>DEMO MODE</span> Sample queues and local accounts
          </p>
        )}
        <Notice text={config.error} error />
        {config.error && (
          <button className="button secondary small" onClick={config.refresh}>
            Retry connection
          </button>
        )}
        {content}
      </main>
      <footer className="site-footer">
        <div className="shell">
          <Brand onClick={() => go({ page: 'home' })} />
          <p>Your time is yours.</p>
        </div>
      </footer>
    </>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
