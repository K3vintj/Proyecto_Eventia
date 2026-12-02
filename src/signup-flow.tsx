import { useEffect, useState, type FormEvent } from 'react'
import { chooseSignupRole, completeSignupProfile, continueWithGoogle, fetchSignupDraft, startEmailSignup, type SignupDraft } from './auth-api'
import { fetchCategories, type CatalogCategory } from './catalog-api'
import { AccountRoleCards } from './account-role-cards'
import { GoogleButton } from './google-button'
import type { SessionUser } from './session'

const states = [
  'Aguascalientes', 'Baja California', 'Baja California Sur', 'Campeche', 'Chiapas', 'Chihuahua',
  'Ciudad de México', 'Coahuila', 'Colima', 'Durango', 'Estado de México', 'Guanajuato', 'Guerrero',
  'Hidalgo', 'Jalisco', 'Michoacán', 'Morelos', 'Nayarit', 'Nuevo León', 'Oaxaca', 'Puebla',
  'Querétaro', 'Quintana Roo', 'San Luis Potosí', 'Sinaloa', 'Sonora', 'Tabasco', 'Tamaulipas',
  'Tlaxcala', 'Veracruz', 'Yucatán', 'Zacatecas',
]

const steps = ['Cuenta', 'Tipo', 'Perfil', 'Listo']

const Field = ({ id, label, type = 'text', value, autoComplete, onChange, error }: {
  id: string
  label: string
  type?: string
  value: string
  autoComplete?: string
  onChange: (value: string) => void
  error?: string
}) => (
  <label className="auth-field" htmlFor={id}>
    <span>{label}</span>
    <input id={id} type={type} autoComplete={autoComplete} value={value} onChange={(event) => onChange(event.target.value)} />
    {error ? <small className="auth-field-error">{error}</small> : null}
  </label>
)

export const SignupFlow = ({ session, onAuthenticated, go }: {
  session: SessionUser | null
  onAuthenticated: (user: SessionUser) => void
  go: (event: { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; button: number; preventDefault: () => void }, path: string) => void
}) => {
  const [step, setStep] = useState(session && session.profileComplete === false ? 3 : 1)
  const [draft, setDraft] = useState<SignupDraft | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [acceptedTerms, setAcceptedTerms] = useState(false)
  const [showTerms, setShowTerms] = useState(false)
  const [role, setRole] = useState<'cliente' | 'proveedor' | ''>('')
  const [firstName, setFirstName] = useState(session?.firstName || '')
  const [lastName, setLastName] = useState(session?.lastName || '')
  const [phone, setPhone] = useState(session?.phone || '')
  const [stateName, setStateName] = useState(session?.stateName || '')
  const [municipality, setMunicipality] = useState(session?.municipality || '')
  const [avatarUrl, setAvatarUrl] = useState(session?.avatarUrl || '')
  const [businessName, setBusinessName] = useState('')
  const [categorySlug, setCategorySlug] = useState('')
  const [description, setDescription] = useState('')
  const [address, setAddress] = useState('')
  const [logoUrl, setLogoUrl] = useState('')
  const [instagram, setInstagram] = useState('')
  const [facebook, setFacebook] = useState('')
  const [website, setWebsite] = useState('')
  const [categories, setCategories] = useState<CatalogCategory[]>([])
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [message, setMessage] = useState('')
  const [fields, setFields] = useState<Record<string, string>>({})
  const [finishedUser, setFinishedUser] = useState<SessionUser | null>(null)

  useEffect(() => {
    let active = true
    fetchSignupDraft()
      .then((result) => {
        if (!active || !result.draft) return
        setDraft(result.draft)
        setEmail(result.draft.email)
        setFirstName((current) => current || result.draft?.firstName || '')
        setLastName((current) => current || result.draft?.lastName || '')
        setAvatarUrl((current) => current || result.draft?.avatarUrl || '')
        if (session?.profileComplete !== false) setStep(2)
      })
      .catch(() => undefined)
    fetchCategories()
      .then((result) => {
        if (active) setCategories(result.categories)
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [session?.profileComplete])

  const fail = (error: unknown) => {
    const apiError = error as Error & { fields?: Record<string, string> }
    setMessage(apiError.message || 'No se pudo continuar.')
    setFields(apiError.fields || {})
  }

  const handleAccount = async (event: FormEvent) => {
    event.preventDefault()
    setIsSubmitting(true)
    setMessage('')
    setFields({})
    try {
      const result = await startEmailSignup({ email, password, confirmPassword, acceptedTerms })
      setPassword('')
      setConfirmPassword('')
      setDraft(result.draft)
      setStep(2)
    } catch (error) {
      fail(error)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleGoogle = async (credential: string) => {
    setIsSubmitting(true)
    setMessage('')
    try {
      const result = await continueWithGoogle(credential)
      if (result.status === 'authenticated') {
        onAuthenticated(result.user)
        return
      }
      setDraft(result.draft)
      setEmail(result.draft.email)
      setFirstName(result.draft.firstName)
      setLastName(result.draft.lastName)
      setAvatarUrl(result.draft.avatarUrl)
      setStep(2)
    } catch (error) {
      fail(error)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleRole = async () => {
    if (!role) {
      setFields({ role: 'Elige un tipo de cuenta.' })
      return
    }
    setIsSubmitting(true)
    setMessage('')
    setFields({})
    try {
      const result = await chooseSignupRole(role)
      setFirstName(result.user.firstName || firstName)
      setLastName(result.user.lastName || lastName)
      setAvatarUrl(result.user.avatarUrl || avatarUrl)
      setEmail(result.user.email)
      setStep(3)
    } catch (error) {
      fail(error)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleProfile = async (event: FormEvent) => {
    event.preventDefault()
    setIsSubmitting(true)
    setMessage('')
    setFields({})
    try {
      const result = await completeSignupProfile({
        firstName, lastName, phone, stateName, municipality, avatarUrl,
        businessName, categorySlug, description, address, logoUrl, instagram, facebook, website,
      })
      setFinishedUser(result.user)
      setStep(4)
    } catch (error) {
      fail(error)
    } finally {
      setIsSubmitting(false)
    }
  }

  const accountRole = session?.role === 'proveedor' || role === 'proveedor' ? 'proveedor' : 'cliente'

  return (
    <div className="signup-flow">
      <ol className="auth-progress" aria-label="Progreso del registro">
        {steps.map((label, index) => (
          <li key={label} className={step === index + 1 ? 'is-current' : step > index + 1 ? 'is-done' : ''} aria-current={step === index + 1 ? 'step' : undefined}>{label}</li>
        ))}
      </ol>
      {message ? <p className="auth-error" role="alert">{message}</p> : null}

      {step === 1 ? (
        <>
          <p>Crea tu cuenta y descubre todo lo que necesitas para tu próximo evento</p>
          <GoogleButton onCredential={handleGoogle} onMessage={setMessage} />
          <p className="auth-divider"><span>o regístrate con tu correo</span></p>
          <form className="auth-form" onSubmit={handleAccount}>
            <Field id="signup-email" label="Correo electrónico" type="email" autoComplete="email" value={email} onChange={setEmail} error={fields.email} />
            <div className="auth-field">
              <label htmlFor="signup-password">Contraseña</label>
              <div className="auth-password">
                <input id="signup-password" type={showPassword ? 'text' : 'password'} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} />
                <button type="button" aria-pressed={showPassword} onClick={() => setShowPassword((current) => !current)}>{showPassword ? 'Ocultar' : 'Mostrar'}</button>
              </div>
              {fields.password ? <small className="auth-field-error">{fields.password}</small> : null}
            </div>
            <Field id="signup-confirm" label="Confirmar contraseña" type={showPassword ? 'text' : 'password'} autoComplete="new-password" value={confirmPassword} onChange={setConfirmPassword} error={fields.confirmPassword} />
            <label className="auth-check">
              <input type="checkbox" checked={acceptedTerms} onChange={(event) => setAcceptedTerms(event.target.checked)} />
              Acepto los <button type="button" className="auth-link" onClick={() => setShowTerms(true)}>términos y condiciones</button> y el <button type="button" className="auth-link" onClick={() => setShowTerms(true)}>aviso de privacidad</button>
            </label>
            {fields.acceptedTerms ? <small className="auth-field-error">{fields.acceptedTerms}</small> : null}
            {showTerms ? <p className="auth-note">Eventia usa tu correo y los datos del perfil para operar tu cuenta. No pedimos la contraseña de Google. Puedes consultar, corregir o dejar de usar la cuenta desde tu perfil.</p> : null}
            <button className="auth-submit" type="submit" disabled={isSubmitting}>{isSubmitting ? 'Guardando…' : 'Continuar'}</button>
          </form>
          <p className="auth-switch">¿Ya tienes cuenta? <a className="auth-link" href="/ingresar" onClick={(event) => go(event, '/ingresar')}>Iniciar sesión</a></p>
        </>
      ) : null}

      {step === 2 ? (
        <div className="role-step">
          <p>Elige cómo vas a usar Eventia. El rol de administrador no está disponible en el registro.</p>
          <AccountRoleCards role={role} onSelect={setRole} />
          {fields.role ? <small className="auth-field-error">{fields.role}</small> : null}
          <div className="auth-actions">
            <button type="button" className="outline-button" onClick={() => setStep(1)}>Regresar</button>
            <button type="button" className="auth-submit" disabled={isSubmitting} onClick={handleRole}>{isSubmitting ? 'Guardando…' : 'Continuar'}</button>
          </div>
        </div>
      ) : null}

      {step === 3 ? (
        <form className="auth-form" onSubmit={handleProfile}>
          <p>{accountRole === 'proveedor' ? 'Completa tu perfil personal y el de tu negocio.' : 'Completa tu perfil para organizar tu evento.'}</p>
          {draft?.method === 'google' || session?.hasGoogle ? <p className="auth-note">Trajimos los datos que Google compartió. Puedes corregirlos. Si cambias el correo más adelante, habrá que verificarlo.</p> : null}
          <Field id="profile-first" label="Nombre" autoComplete="given-name" value={firstName} onChange={setFirstName} error={fields.firstName} />
          <Field id="profile-last" label="Apellidos" autoComplete="family-name" value={lastName} onChange={setLastName} error={fields.lastName} />
          <label className="auth-field" htmlFor="profile-mail"><span>Correo electrónico</span><input id="profile-mail" type="email" value={email || session?.email || ''} readOnly /></label>
          <Field id="profile-phone" label="Teléfono" type="tel" autoComplete="tel" value={phone} onChange={setPhone} error={fields.phone} />
          <label className="auth-field" htmlFor="profile-state">
            <span>Estado</span>
            <select id="profile-state" value={stateName} onChange={(event) => setStateName(event.target.value)}>
              <option value="">Elige un estado</option>
              {states.map((state) => <option key={state} value={state}>{state}</option>)}
            </select>
            {fields.stateName ? <small className="auth-field-error">{fields.stateName}</small> : null}
          </label>
          <Field id="profile-city" label="Municipio" autoComplete="address-level2" value={municipality} onChange={setMunicipality} error={fields.municipality} />
          <Field id="profile-photo" label="Fotografía de perfil (URL https, opcional)" value={avatarUrl} onChange={setAvatarUrl} error={fields.avatarUrl} />
          {accountRole === 'proveedor' ? (
            <>
              <Field id="biz-name" label="Nombre comercial" value={businessName} onChange={setBusinessName} error={fields.businessName} />
              <label className="auth-field" htmlFor="biz-category">
                <span>Categoría principal</span>
                <select id="biz-category" value={categorySlug} onChange={(event) => setCategorySlug(event.target.value)}>
                  <option value="">Elige una categoría</option>
                  {categories.map((category) => <option key={category.slug} value={category.slug}>{category.title}</option>)}
                </select>
                {fields.categorySlug ? <small className="auth-field-error">{fields.categorySlug}</small> : null}
              </label>
              <label className="auth-field" htmlFor="biz-description">
                <span>Descripción del negocio</span>
                <textarea id="biz-description" value={description} onChange={(event) => setDescription(event.target.value)} rows={4} />
                {fields.description ? <small className="auth-field-error">{fields.description}</small> : null}
              </label>
              <Field id="biz-address" label="Dirección comercial (opcional)" value={address} onChange={setAddress} error={fields.address} />
              <Field id="biz-logo" label="Logotipo (URL https, opcional)" value={logoUrl} onChange={setLogoUrl} error={fields.logoUrl} />
              <Field id="biz-instagram" label="Instagram (opcional)" value={instagram} onChange={setInstagram} />
              <Field id="biz-facebook" label="Facebook (opcional)" value={facebook} onChange={setFacebook} />
              <Field id="biz-web" label="Sitio web (opcional)" value={website} onChange={setWebsite} error={fields.website} />
            </>
          ) : null}
          <div className="auth-actions">
            <button type="button" className="outline-button" onClick={() => setStep(2)}>Regresar</button>
            <button className="auth-submit" type="submit" disabled={isSubmitting}>{isSubmitting ? 'Guardando…' : 'Continuar'}</button>
          </div>
        </form>
      ) : null}

      {step === 4 ? (
        <div className="auth-welcome">
          <p>¡Bienvenido a Eventia!</p>
          <button type="button" className="auth-submit" onClick={() => { if (finishedUser) onAuthenticated(finishedUser) }}>Entrar a mi espacio</button>
        </div>
      ) : null}
    </div>
  )
}
