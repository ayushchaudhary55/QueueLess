import { useEffect, useState } from 'react'
import { api, message } from './api'

export function useData<T>(path: string | null, token?: string | null, interval = 0) {
  const [version, setVersion] = useState(0)
  const [snapshot, setSnapshot] = useState<{
    path: string
    token?: string | null
    data?: T
    error?: string
  }>({ path: '' })

  useEffect(() => {
    if (!path) return
    const currentPath = path
    let stopped = false
    let timer: number | undefined
    const controller = new AbortController()

    async function refresh() {
      try {
        const data = await api<T>(currentPath, {
          token,
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
        })
        if (!stopped) setSnapshot({ path: currentPath, token, data })
      } catch (error) {
        if (!stopped)
          setSnapshot((previous) => ({
            path: currentPath,
            token,
            data: previous.path === currentPath && previous.token === token ? previous.data : undefined,
            error: message(error),
          }))
      }
      if (!stopped && interval) timer = window.setTimeout(() => void refresh(), interval)
    }

    void refresh()
    return () => {
      stopped = true
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [path, token, interval, version])

  const current = snapshot.path === path && snapshot.token === token ? snapshot : undefined
  return { data: current?.data, error: current?.error, refresh: () => setVersion((value) => value + 1) }
}
