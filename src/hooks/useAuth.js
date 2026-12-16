import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase, getAuthRedirectUrl, NATIVE_REDIRECT_URL } from '../utils/supabase'

const parseAuthParams = rawUrl => {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { hashParams: new URLSearchParams(), searchParams: new URLSearchParams() }
  }
  try {
    const u = new URL(rawUrl)
    return {
      hashParams:   new URLSearchParams(u.hash.replace(/^#/, '')),
      searchParams: new URLSearchParams(u.search),
    }
  } catch {
    const [beforeHash, hash = ''] = rawUrl.split('#')
    const [, search = ''] = beforeHash.split('?')
    return {
      hashParams:   new URLSearchParams(hash),
      searchParams: new URLSearchParams(search),
    }
  }
}

const getAuthErrorFromParams = ({ hashParams, searchParams }) => {
  const desc = hashParams.get('error_description') || searchParams.get('error_description')
  const err  = hashParams.get('error') || searchParams.get('error')
  if (!desc && !err) return ''
  return desc || 'Link inválido ou expirado. Solicite um novo email.'
}

const isRecoveryParams = ({ hashParams, searchParams }) =>
  hashParams.get('type') === 'recovery' || searchParams.get('type') === 'recovery'

const getInitialWindowUrl = () => (typeof window !== 'undefined' ? window.location.href : '')

export function useAuth() {
  const [user,         setUser]         = useState(null)
  const [loading,      setLoading]      = useState(true)
  const [error,        setError]        = useState(() => getAuthErrorFromParams(parseAuthParams(getInitialWindowUrl())))
  const [recoveryMode, setRecoveryMode] = useState(() => isRecoveryParams(parseAuthParams(getInitialWindowUrl())))
  const mountedRef     = useRef(true)
  const handledUrlsRef = useRef(new Set())

  const handleDeepLinkUrl = useCallback(async rawUrl => {
    if (!rawUrl || !rawUrl.startsWith(NATIVE_REDIRECT_URL)) return
    if (handledUrlsRef.current.has(rawUrl)) return
    handledUrlsRef.current.add(rawUrl)

    const params = parseAuthParams(rawUrl)
    const urlErr = getAuthErrorFromParams(params)
    if (urlErr) {
      if (mountedRef.current) {
        setError(urlErr)
        setRecoveryMode(false)
        setLoading(false)
      }
      return
    }

    const { hashParams, searchParams } = params
    const isRecovery   = isRecoveryParams(params)
    const accessToken  = hashParams.get('access_token')
    const refreshToken = hashParams.get('refresh_token')
    const code         = searchParams.get('code')

    if (!accessToken && !code) return

    if (mountedRef.current) {
      setError('')
      setLoading(true)
      if (isRecovery) setRecoveryMode(true)
    }

    try {
      const result = accessToken && refreshToken
        ? await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken })
        : code
          ? await supabase.auth.exchangeCodeForSession(code)
          : { data: null, error: new Error('Sessão inválida no link.') }

      if (!mountedRef.current) return
      if (result.error) {
        setError(result.error.message || 'Link inválido ou expirado. Solicite um novo email.')
        setRecoveryMode(false)
      } else if (result.data?.session?.user) {
        setUser(result.data.session.user)
      }
    } catch {
      if (mountedRef.current) {
        setError('Não foi possível validar o link. Tente novamente.')
        setRecoveryMode(false)
      }
    } finally {
      if (mountedRef.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    mountedRef.current = true

    if (getAuthErrorFromParams(parseAuthParams(getInitialWindowUrl()))) {
      window.history.replaceState(null, '', window.location.pathname)
    }

    // 1. onAuthStateChange fires reliably on all platforms including mobile Safari
    //    Set this up FIRST so we never miss the event
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mountedRef.current) return
      if (event === 'PASSWORD_RECOVERY') {
        setRecoveryMode(true)
      } else if (event === 'SIGNED_OUT') {
        setRecoveryMode(false)
      }
      setUser(session?.user ?? null)
      setLoading(false)
    })

    // 2. Handle native Android APK deep link (cold start + warm resume)
    const deepLinkPlugin = window?.Capacitor?.Plugins?.DeepLinkPlugin
    let deepLinkListener = null
    if (deepLinkPlugin) {
      deepLinkPlugin.getInitialUrl?.()
        .then(res => { if (res?.url) handleDeepLinkUrl(res.url) })
        .catch(() => {})

      Promise.resolve(
        deepLinkPlugin.addListener?.('deepLinkOpen', res => {
          if (res?.url) handleDeepLinkUrl(res.url)
        })
      ).then(handle => {
        if (mountedRef.current) deepLinkListener = handle
        else handle?.remove?.()
      }).catch(() => {})
    }

    // 3. Also call getSession to handle the case where the session already
    //    exists (e.g. page reload) and onAuthStateChange won't fire again
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!mountedRef.current) return
      // Only update if onAuthStateChange hasn't already resolved things
      setUser(prev => {
        if (prev) return prev          // already set by onAuthStateChange
        return session?.user ?? null
      })
      setLoading(false)
    }).catch(() => {
      if (mountedRef.current) setLoading(false)
    })

    return () => {
      mountedRef.current = false
      subscription.unsubscribe()
      deepLinkListener?.remove?.()
    }
  }, [handleDeepLinkUrl])

  // ── Login ───────────────────────────────────────────────────────────────
  const login = useCallback(async (email, password) => {
    setError('')
    setLoading(true)

    const { data, error: err } = await supabase.auth.signInWithPassword({ email, password })

    if (err) {
      setLoading(false)
      setError(
        err.message.includes('Invalid login') || err.message.includes('invalid_credentials')
          ? 'Email ou senha incorretos'
          : err.message
      )
      return false
    }

    // On mobile, manually set user immediately in case onAuthStateChange is slow
    if (data?.session?.user) {
      setUser(data.session.user)
    }

    setLoading(false)
    return true
  }, [])

  // ── Register ────────────────────────────────────────────────────────────
  const register = useCallback(async (name, email, password) => {
    setError('')
    setLoading(true)

    if (!name.trim() || name.length < 2) {
      setError('Nome deve ter pelo menos 2 caracteres')
      setLoading(false)
      return false
    }
    if (password.length < 6) {
      setError('Senha deve ter pelo menos 6 caracteres')
      setLoading(false)
      return false
    }

    const { error: err } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: name.trim() },
        emailRedirectTo: getAuthRedirectUrl(),
      },
    })

    setLoading(false)
    if (err) {
      setError(
        err.message.includes('already registered')
          ? 'Este email já está cadastrado'
          : err.message
      )
      return false
    }
    return true
  }, [])

  // ── Password Recovery ───────────────────────────────────────────────────
  const resetPassword = useCallback(async email => {
    setError('')
    if (!email?.trim()) {
      setError('Informe seu email para recuperar a senha')
      return false
    }
    setLoading(true)
    const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: getAuthRedirectUrl(),
    })
    setLoading(false)
    if (err) {
      setError(err.message)
      return false
    }
    return true
  }, [])

  const updatePassword = useCallback(async newPassword => {
    setError('')
    if (!newPassword || newPassword.length < 6) {
      setError('Senha deve ter pelo menos 6 caracteres')
      return false
    }
    setLoading(true)
    const { data, error: err } = await supabase.auth.updateUser({ password: newPassword })
    setLoading(false)
    if (err) {
      setError(err.message)
      return false
    }
    if (data?.user) setUser(data.user)
    setRecoveryMode(false)
    if (typeof window !== 'undefined' && window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname)
    }
    return true
  }, [])

  const refreshSession = useCallback(async () => {
    const { data: { session } } = await supabase.auth.getSession()
    if (session?.user) {
      setUser(session.user)
      return true
    }
    return false
  }, [])

  // ── Logout ──────────────────────────────────────────────────────────────
  const logout = useCallback(async () => {
    await supabase.auth.signOut()
    setUser(null)
    setRecoveryMode(false)
    setError('')
  }, [])

  const clearError = useCallback(() => setError(''), [])

  const profile = user
    ? {
        id:    user.id,
        name:  user.user_metadata?.full_name || user.email.split('@')[0],
        email: user.email,
      }
    : null

  return {
    user: profile,
    rawUser: user,
    error,
    loading,
    recoveryMode,
    login,
    register,
    resetPassword,
    updatePassword,
    refreshSession,
    logout,
    clearError,
  }
}
