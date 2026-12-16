import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase, getAuthRedirectUrl } from '../utils/supabase'

const isRecoveryUrl = () => {
  if (typeof window === 'undefined') return false
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''))
  const searchParams = new URLSearchParams(window.location.search)
  return hashParams.get('type') === 'recovery' || searchParams.get('type') === 'recovery'
}

const readUrlAuthError = () => {
  if (typeof window === 'undefined') return ''
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''))
  const searchParams = new URLSearchParams(window.location.search)
  const desc = hashParams.get('error_description') || searchParams.get('error_description')
  const err = hashParams.get('error') || searchParams.get('error')
  if (!desc && !err) return ''
  return desc || 'Link inválido ou expirado. Solicite um novo email.'
}

export function useAuth() {
  const [user,         setUser]         = useState(null)
  const [loading,      setLoading]      = useState(true)
  const [error,        setError]        = useState(() => readUrlAuthError())
  const [recoveryMode, setRecoveryMode] = useState(() => isRecoveryUrl())
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true

    if (readUrlAuthError()) {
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

    // 2. Also call getSession to handle the case where the session already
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
    }
  }, [])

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
