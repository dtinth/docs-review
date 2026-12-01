// The signed-in session and this page's threads, kept in sync with the API.

import { useCallback, useEffect, useMemo, useState } from 'preact/hooks'
import { Api, ApiError, loadSession, type Session, saveSession, signInWithPopup, type Thread } from './api'
import type { Config } from './config'

function upsert(list: Thread[], thread: Thread): Thread[] {
  return list.some(t => t.id === thread.id) ? list.map(t => (t.id === thread.id ? thread : t)) : [...list, thread]
}

export function useThreads(config: Config, open: boolean) {
  const [session, setSession] = useState<Session | null>(() => loadSession(config.api))
  const [threads, setThreads] = useState<Thread[]>([])
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const api = useMemo(
    () => (session ? new Api(config.api, config.project, session.token) : null),
    [session, config.api, config.project],
  )

  const handleError = useCallback(
    (e: unknown) => {
      if (e instanceof ApiError && e.status === 401) {
        saveSession(config.api, null)
        setSession(null)
        setError(null)
      } else {
        setError(e instanceof Error ? e.message : String(e))
      }
    },
    [config.api],
  )

  const refresh = useCallback(async () => {
    if (!api) return
    try {
      setThreads(await api.threads(config.page))
      setLoaded(true)
      setError(null)
    } catch (e) {
      handleError(e)
    }
  }, [api, config.page, handleError])

  // Load when opened, and again whenever the reader comes back to the tab.
  useEffect(() => {
    if (!open || !api) return
    refresh()
    const onVisible = () => document.visibilityState === 'visible' && refresh()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
    }
  }, [open, api, refresh])

  /** Runs an API call that returns the updated thread (or null if it was deleted). */
  async function run(action: (api: Api) => Promise<Thread | null>, id?: number): Promise<Thread | null> {
    if (!api) return null
    setBusy(true)
    try {
      const thread = await action(api)
      setThreads(list => (thread ? upsert(list, thread) : list.filter(t => t.id !== id)))
      setError(null)
      return thread
    } catch (e) {
      handleError(e)
      return null
    } finally {
      setBusy(false)
    }
  }

  async function signIn() {
    setError(null)
    try {
      const s = await signInWithPopup(config.signinUrl, config.api, config.project)
      saveSession(config.api, s)
      setSession(s)
    } catch (e) {
      if (!(e instanceof Error && e.message === 'Sign-in was cancelled')) handleError(e)
    }
  }

  function signOut() {
    saveSession(config.api, null)
    setSession(null)
    setThreads([])
    setLoaded(false)
  }

  return { session, threads, loaded, error, busy, signedIn: api !== null, run, signIn, signOut }
}
