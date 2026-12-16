import { useState } from 'react'
import { Input } from '../ui/Input'
import { Button } from '../ui/Button'
import { Icon } from '../../constants/icons'
import s from './AuthForm.module.css'

export function ForgotPasswordForm({ onSubmit, auth, onBack, initialEmail = '' }) {
  const [email, setEmail] = useState(initialEmail)
  const [sent,  setSent]  = useState(false)

  const handleSubmit = async e => {
    e.preventDefault()
    setSent(false)
    const ok = await onSubmit(email)
    if (ok) setSent(true)
  }

  return (
    <form className={s.form} onSubmit={handleSubmit} noValidate>
      <div className={s.top}>
        <h2 className={s.heading}>Recuperar senha</h2>
        <p className={s.desc}>Enviaremos um link para redefinir sua senha</p>
      </div>

      <div className={s.fields}>
        <Input
          label="Email"
          type="email"
          placeholder="seu@email.com"
          value={email}
          onChange={e => setEmail(e.target.value)}
          icon={<Icon.Mail width={15} height={15} />}
          autoComplete="email"
          required
        />
      </div>

      {auth.error && (
        <div className={s.error}>
          <Icon.X width={13} height={13} />
          {auth.error}
        </div>
      )}

      {sent && (
        <div className={s.success}>
          <Icon.Check width={13} height={13} />
          Email enviado! Verifique sua caixa de entrada e spam.
        </div>
      )}

      <Button type="submit" fullWidth loading={auth.loading} size="lg">
        Enviar link de recuperação
      </Button>

      <p className={s.switch}>
        Lembrou a senha?{' '}
        <button type="button" className={s.switchLink} onClick={onBack}>
          Voltar ao login
        </button>
      </p>
    </form>
  )
}
