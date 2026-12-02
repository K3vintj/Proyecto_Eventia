import { useEffect, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react'
import { chooseSignupRole, continueWithGoogle, forgotPassword, login, register, resetPassword, setLoginNotice, takeLoginNotice, validateResetToken, verifyEmailChange } from './auth-api'
import { AccountRoleCards, clearSignupRole, readSignupRole, writeSignupRole, type AccountRole } from './account-role-cards'
import { GoogleButton } from './google-button'
import { Logo } from './logo'
import { safeCategoryReturn } from './navigation'
import type { SessionUser } from './session'

type Navigate = (path: string, options?: { replace?: boolean }) => void

type AuthPagesProps = {
  path: string
  onNavigate: Navigate
  onAuthenticated: (user: SessionUser, options?: { toProfile?: boolean }) => void
  onSignedOut: () => void
}

const go = (event: MouseEvent<HTMLAnchorElement>, path: string, onNavigate: Navigate) => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
  event.preventDefault()
  onNavigate(path)
}

const withReturn = (path: string) => {
  const next = safeCategoryReturn(new URLSearchParams(window.location.search).get('next'))
  if (!next) return path
  return `${path}?next=${encodeURIComponent(next)}`
}

const AuthShell = ({ title, children, onNavigate, backPath, onBack, wide = false }: { title: string; children: ReactNode; onNavigate: Navigate; backPath?: string; onBack?: () => void; wide?: boolean }) => (
  <main className="login-screen">
    <div className={wide ? 'login-card is-wide' : 'login-card'}>
      {backPath ? <a className="auth-back" href={backPath} aria-label="Regresar" onClick={(event) => { if (onBack) { event.preventDefault(); onBack(); return } go(event, backPath, onNavigate) }}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 12H5" /><path d="m12 19-7-7 7-7" /></svg></a> : null}
      <a href="/" onClick={(event) => go(event, '/', onNavigate)}><Logo /></a>
      <h1>{title}</h1>
      {children}
    </div>
  </main>
)

const PasswordField = ({ id, label, value, onChange, error, autoComplete = 'current-password' }: { id: string; label: string; value: string; onChange: (value: string) => void; error?: string; autoComplete?: string }) => {
  const [isVisible, setIsVisible] = useState(false)
  return (
    <div className="auth-field">
      <label htmlFor={id}>{label}</label>
      <div className="auth-password">
        <input id={id} type={isVisible ? 'text' : 'password'} autoComplete={autoComplete} value={value} onChange={(event) => onChange(event.target.value)} />
        <button type="button" aria-label={isVisible ? 'Ocultar contraseña' : 'Mostrar contraseña'} aria-pressed={isVisible} onClick={() => setIsVisible((current) => !current)}>{isVisible ? 'Ocultar' : 'Mostrar'}</button>
      </div>
      {error ? <small className="auth-field-error">{error}</small> : null}
    </div>
  )
}

const TextField = ({ id, label, type = 'text', value, autoComplete, onChange, error }: { id: string; label: string; type?: string; value: string; autoComplete?: string; onChange: (value: string) => void; error?: string }) => (
  <label className="auth-field" htmlFor={id}>
    <span>{label}</span>
    <input id={id} type={type} autoComplete={autoComplete} value={value} onChange={(event) => onChange(event.target.value)} />
    {error ? <small className="auth-field-error">{error}</small> : null}
  </label>
)

export const AuthPages = ({ path, onNavigate, onAuthenticated, onSignedOut }: AuthPagesProps) => {
  if (path === '/registro' || path === '/registro/cuenta') return <RegisterFlow path={path} onNavigate={onNavigate} onAuthenticated={onAuthenticated} />
  if (path === '/recuperar') return <ForgotPage onNavigate={onNavigate} />
  if (path.startsWith('/restablecer/')) return <ResetPage token={decodeURIComponent(path.slice('/restablecer/'.length))} onNavigate={onNavigate} onSignedOut={onSignedOut} />
  if (path.startsWith('/verificar-correo/')) return <VerifyEmailPage token={decodeURIComponent(path.slice('/verificar-correo/'.length))} onNavigate={onNavigate} />
  return <LoginPage onNavigate={onNavigate} onAuthenticated={onAuthenticated} />
}

const LoginPage = ({ onNavigate, onAuthenticated }: { onNavigate: Navigate; onAuthenticated: (user: SessionUser) => void }) => {
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [message, setMessage] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    setNotice(takeLoginNotice())
  }, [])

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setIsSubmitting(true)
    setMessage('')
    try {
      const result = await login({ identifier, password, remember })
      onAuthenticated(result.user)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudo iniciar sesión.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <AuthShell title="Iniciar sesión" onNavigate={onNavigate}>
      <p>Entra a tu espacio. El menú se arma con el rol de tu cuenta.</p>
      {notice ? <p className="auth-success" role="status">{notice}</p> : null}
      {message ? <p className="auth-error" role="alert">{message}</p> : null}
      <form className="auth-form" onSubmit={handleSubmit}>
        <TextField id="login-identifier" label="Correo o usuario" autoComplete="username" value={identifier} onChange={setIdentifier} />
        <PasswordField id="login-password" label="Contraseña" value={password} onChange={setPassword} />
        <div className="auth-row">
          <label className="auth-check"><input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} /> Recordarme</label>
          <a className="auth-link" href="/recuperar" onClick={(event) => go(event, '/recuperar', onNavigate)}>¿Olvidaste tu contraseña?</a>
        </div>
        <button className="auth-submit" type="submit" disabled={isSubmitting}>{isSubmitting ? 'Entrando…' : 'Iniciar sesión'}</button>
      </form>
      <p className="auth-switch">¿No tienes cuenta? <a className="auth-link" href={withReturn('/registro')} onClick={(event) => go(event, withReturn('/registro'), onNavigate)}>Regístrate</a></p>
    </AuthShell>
  )
}

const RegisterFlow = ({ path, onNavigate, onAuthenticated }: { path: string; onNavigate: Navigate; onAuthenticated: (user: SessionUser, options?: { toProfile?: boolean }) => void }) => {
  const [role, setRole] = useState<AccountRole | ''>(readSignupRole)
  const returnToForm = useRef(false)

  useEffect(() => {
    if (path === '/registro/cuenta' && !role) onNavigate('/registro', { replace: true })
  }, [onNavigate, path, role])

  const handleSelect = (nextRole: AccountRole) => {
    setRole(nextRole)
    writeSignupRole(nextRole)
  }

  const handleBack = () => {
    if (returnToForm.current && role) {
      returnToForm.current = false
      onNavigate(withReturn('/registro/cuenta'))
      return
    }
    clearSignupRole()
    setRole('')
    if (window.history.length > 1) {
      window.history.back()
      return
    }
    onNavigate('/categorias')
  }

  return (
    <>
      {path === '/registro' ? (
        <AuthShell title="¿Cómo quieres utilizar Eventia?" onNavigate={onNavigate} backPath="/categorias" onBack={handleBack} wide>
          <p>Elige cómo vas a usar Eventia. El rol de administrador no está disponible en el registro.</p>
          <AccountRoleCards role={role} onSelect={handleSelect} />
          <button className="auth-submit" type="button" disabled={!role} onClick={() => { if (!role) return; onNavigate(withReturn('/registro/cuenta')) }}>Continuar</button>
          <p className="auth-switch">¿Ya tienes una cuenta? <a className="auth-link" href={withReturn('/ingresar')} onClick={(event) => { clearSignupRole(); setRole(''); go(event, withReturn('/ingresar'), onNavigate) }}>Iniciar sesión</a></p>
        </AuthShell>
      ) : null}
      <div hidden={path !== '/registro/cuenta'}>
        {role ? <RegisterPage role={role} onNavigate={onNavigate} onAuthenticated={onAuthenticated} onChangeRole={() => { returnToForm.current = true; onNavigate(withReturn('/registro')) }} /> : null}
      </div>
    </>
  )
}

const RegisterPage = ({ role, onNavigate, onAuthenticated, onChangeRole }: { role: AccountRole; onNavigate: Navigate; onAuthenticated: (user: SessionUser, options?: { toProfile?: boolean }) => void; onChangeRole: () => void }) => {
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [acceptedTerms, setAcceptedTerms] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isGoogleBusy, setIsGoogleBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [fields, setFields] = useState<Record<string, string>>({})

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setIsSubmitting(true)
    setMessage('')
    setFields({})
    try {
      const result = await register({ fullName, email, username, password, confirmPassword, role, acceptedTerms })
      clearSignupRole()
      onAuthenticated(result.user, { toProfile: true })
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudo crear la cuenta.')
      setFields((error as Error & { fields?: Record<string, string> }).fields || {})
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <AuthShell title="Crear cuenta" onNavigate={onNavigate} backPath="/categorias" onBack={() => { clearSignupRole(); onNavigate('/categorias') }}>
      <p>Regístrate como cliente o proveedor. Las cuentas de administración no se crean desde aquí.</p>
      <p className="auth-status">Tipo de cuenta: {role === 'proveedor' ? 'Proveedor' : 'Cliente'} — <button type="button" className="auth-link" onClick={onChangeRole}>Cambiar</button></p>
      {fields.role ? <small className="auth-field-error">{fields.role}</small> : null}
      {message ? <p className="auth-error" role="alert">{message}</p> : null}
      <form className="auth-form" onSubmit={handleSubmit}>
        <TextField id="register-name" label="Nombre completo" autoComplete="name" value={fullName} onChange={setFullName} error={fields.fullName} />
        <TextField id="register-email" label="Correo electrónico" type="email" autoComplete="email" value={email} onChange={setEmail} error={fields.email} />
        <TextField id="register-username" label="Nombre de usuario" autoComplete="username" value={username} onChange={setUsername} error={fields.username} />
        <PasswordField id="register-password" label="Contraseña" autoComplete="new-password" value={password} onChange={setPassword} error={fields.password} />
        <PasswordField id="register-confirm" label="Confirmar contraseña" autoComplete="new-password" value={confirmPassword} onChange={setConfirmPassword} error={fields.confirmPassword} />
        <label className="auth-check"><input type="checkbox" checked={acceptedTerms} onChange={(event) => setAcceptedTerms(event.target.checked)} /> Acepto los términos y condiciones</label>
        {fields.acceptedTerms ? <small className="auth-field-error">{fields.acceptedTerms}</small> : null}
        <button className="auth-submit" type="submit" disabled={isSubmitting}>{isSubmitting ? 'Creando cuenta…' : 'Crear cuenta'}</button>
      </form>
      <GoogleButton onMessage={setMessage} onCredential={async (credential) => {
        setIsGoogleBusy(true)
        setMessage('')
        try {
          const result = await continueWithGoogle(credential)
          const user = result.status === 'authenticated' ? result.user : (await chooseSignupRole(role)).user
          if (result.status === 'authenticated' && user.role !== role) {
            setMessage(user.role === 'proveedor' ? 'Esta cuenta de Google ya es de proveedor. Abrimos el perfil de tu empresa.' : 'Esta cuenta de Google ya es de cliente. Abrimos Mi perfil.')
          }
          clearSignupRole()
          onAuthenticated(user, { toProfile: true })
        } catch (error) {
          setMessage(error instanceof Error ? error.message : 'No se pudo continuar con Google.')
        } finally {
          setIsGoogleBusy(false)
        }
      }} />
      {isGoogleBusy ? <p className="auth-status" role="status">Comprobando Google…</p> : null}
      <p className="auth-switch">¿Ya tienes cuenta? <a className="auth-link" href={withReturn('/ingresar')} onClick={(event) => go(event, withReturn('/ingresar'), onNavigate)}>Iniciar sesión</a></p>
    </AuthShell>
  )
}

const VerifyEmailPage = ({ token, onNavigate }: { token: string; onNavigate: Navigate }) => {
  const [message, setMessage] = useState('Comprobando el enlace…')
  const [isError, setIsError] = useState(false)

  useEffect(() => {
    let active = true
    verifyEmailChange(token)
      .then((result) => {
        if (!active) return
        setMessage(result.message)
      })
      .catch((error: unknown) => {
        if (!active) return
        setIsError(true)
        setMessage(error instanceof Error ? error.message : 'No se pudo verificar el correo.')
      })
    return () => {
      active = false
    }
  }, [token])

  return (
    <AuthShell title="Verificar correo" onNavigate={onNavigate}>
      <p className={isError ? 'auth-error' : 'auth-success'} role={isError ? 'alert' : 'status'}>{message}</p>
      <p className="auth-switch"><a className="auth-link" href="/ingresar" onClick={(event) => go(event, '/ingresar', onNavigate)}>Volver a iniciar sesión</a></p>
    </AuthShell>
  )
}

const ForgotPage = ({ onNavigate }: { onNavigate: Navigate }) => {
  const [email, setEmail] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [message, setMessage] = useState('')
  const [recoveryPath, setRecoveryPath] = useState('')
  const [isError, setIsError] = useState(false)

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setIsSubmitting(true)
    setMessage('')
    setRecoveryPath('')
    setIsError(false)
    try {
      const result = await forgotPassword(email)
      setMessage(result.message)
      setRecoveryPath(result.recoveryPath)
    } catch (error) {
      setIsError(true)
      setMessage(error instanceof Error ? error.message : 'No se pudo preparar la recuperación.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <AuthShell title="Recuperar contraseña" onNavigate={onNavigate}>
      <p>Escribe el correo de tu cuenta para generar un enlace de un solo uso.</p>
      {message ? <p className={isError ? 'auth-error' : 'auth-success'} role={isError ? 'alert' : 'status'}>{message}</p> : null}
      {recoveryPath ? <a className="auth-recovery" href={recoveryPath} onClick={(event) => go(event, recoveryPath, onNavigate)}>Abrir enlace de recuperación</a> : null}
      <form className="auth-form" onSubmit={handleSubmit}>
        <TextField id="forgot-email" label="Correo electrónico" type="email" autoComplete="email" value={email} onChange={setEmail} />
        <button className="auth-submit" type="submit" disabled={isSubmitting}>{isSubmitting ? 'Generando enlace…' : 'Solicitar enlace'}</button>
      </form>
      <p className="auth-switch"><a className="auth-link" href="/ingresar" onClick={(event) => go(event, '/ingresar', onNavigate)}>Volver a iniciar sesión</a></p>
    </AuthShell>
  )
}

const ResetPage = ({ token, onNavigate, onSignedOut }: { token: string; onNavigate: Navigate; onSignedOut: () => void }) => {
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [isChecking, setIsChecking] = useState(true)
  const [isValid, setIsValid] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [message, setMessage] = useState('')
  const [fields, setFields] = useState<Record<string, string>>({})

  useEffect(() => {
    let active = true
    validateResetToken(token)
      .then((result) => {
        if (!active) return
        setIsValid(result.valid)
        if (!result.valid) setMessage('El enlace caducó o ya se usó. Solicita uno nuevo.')
      })
      .catch(() => {
        if (!active) return
        setMessage('No se pudo comprobar el enlace.')
      })
      .finally(() => {
        if (active) setIsChecking(false)
      })
    return () => {
      active = false
    }
  }, [token])

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setIsSubmitting(true)
    setMessage('')
    setFields({})
    try {
      const result = await resetPassword({ token, password, confirmPassword })
      setLoginNotice(result.message)
      onSignedOut()
      onNavigate('/ingresar', { replace: true })
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudo actualizar la contraseña.')
      setFields((error as Error & { fields?: Record<string, string> }).fields || {})
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <AuthShell title="Nueva contraseña" onNavigate={onNavigate}>
      {isChecking ? <p>Comprobando el enlace…</p> : null}
      {message ? <p className="auth-error" role="alert">{message}</p> : null}
      {isValid ? (
        <form className="auth-form" onSubmit={handleSubmit}>
          <PasswordField id="reset-password" label="Nueva contraseña" autoComplete="new-password" value={password} onChange={setPassword} error={fields.password} />
          <PasswordField id="reset-confirm" label="Confirmar contraseña" autoComplete="new-password" value={confirmPassword} onChange={setConfirmPassword} error={fields.confirmPassword} />
          <button className="auth-submit" type="submit" disabled={isSubmitting}>{isSubmitting ? 'Guardando…' : 'Guardar contraseña'}</button>
        </form>
      ) : null}
      {!isChecking && !isValid ? <p className="auth-switch"><a className="auth-link" href="/recuperar" onClick={(event) => go(event, '/recuperar', onNavigate)}>Solicitar otro enlace</a></p> : null}
    </AuthShell>
  )
}
