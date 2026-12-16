import { useState } from 'react'
import { Input } from '../ui/Input'
import { Button } from '../ui/Button'
import { Icon } from '../../constants/icons'
import s from './AuthForm.module.css'

export function ResetPasswordForm({ onSubmit, auth, onCancel }) {
  const [password, setPassword] = useState('')
  const [confirm,  setConfirm]  = useState('')
  const [localErr, setLocalErr] = useState('')

  const handleSubmit = async e => {
    e.preventDefault()
    setLocalErr('')
    if (password.length < 6) {
      setLocalErr('Senha deve ter pelo menos 6 caracteres')
      return
    }
    if (password !== confirm) {
      setLocalErr('As senhas não coincidem')
      return
    }
    await onSubmit(password)
  }

  const errMsg = localErr || auth.error

  return (
    <form className={s.form} onSubmit={handleSubmit} noValidate>
      <div className={s.top}>
        <h2 className={s.heading}>Definir nova senha</h2>
        <p className={s.desc}>Escolha uma nova senha para sua conta</p>
      </div>

      <div className={s.fields}>
        <Input
          label="Nova senha"
          type="password"
          placeholder="Mínimo 6 caracteres"
          value={password}
          onChange={e => setPassword(e.target.value)}
          icon={<Icon.Lock width={15} height={15} />}
          autoComplete="new-password"
          required
        />
        <Input
          label="Confirmar nova senha"
          type="password"
          placeholder="Repita a senha"
          value={confirm}
          onChange={e => setConfirm(e.target.value)}
          icon={<Icon.Lock width={15} height={15} />}
          autoComplete="new-password"
          required
        />
      </div>

      {errMsg && (
        <div className={s.error}>
          <Icon.X width={13} height={13} />
          {errMsg}
        </div>
      )}

      <Button type="submit" fullWidth loading={auth.loading} size="lg">
        Salvar nova senha
      </Button>

      {onCancel && (
        <p className={s.switch}>
          <button type="button" className={s.switchLink} onClick={onCancel}>
            Cancelar e sair
          </button>
        </p>
      )}
    </form>
  )
}
