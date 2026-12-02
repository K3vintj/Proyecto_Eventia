import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { changeAccountPassword, createAccountPassword, fetchAdminUsers, linkGoogleAccount, saveAccountProfile, saveProviderProfile, uploadProfilePhoto } from './auth-api'
import { fetchCategories, type CatalogCategory } from './catalog-api'
import { GoogleButton } from './google-button'
import { fetchNotifications, markAllNotificationsRead, markNotificationRead, type AppNotification } from './notifications-api'
import { roleLabel } from './navigation'
import type { SessionUser } from './session'

export const UserAvatar = ({ user, size = 36 }: { user: Pick<SessionUser, 'name' | 'initials' | 'avatarUrl'>; size?: number }) => {
  if (user.avatarUrl) {
    return (
      <img
        className="user-avatar"
        src={user.avatarUrl}
        alt=""
        width={size}
        height={size}
        style={{ width: size, height: size }}
      />
    )
  }
  return (
    <span className="user-avatar user-avatar-fallback" style={{ width: size, height: size }} aria-hidden="true">
      {user.initials}
    </span>
  )
}

const mexicanStates = [
  'Aguascalientes', 'Baja California', 'Baja California Sur', 'Campeche', 'Chiapas', 'Chihuahua',
  'Ciudad de México', 'Coahuila', 'Colima', 'Durango', 'Estado de México', 'Guanajuato', 'Guerrero',
  'Hidalgo', 'Jalisco', 'Michoacán', 'Morelos', 'Nayarit', 'Nuevo León', 'Oaxaca', 'Puebla',
  'Querétaro', 'Quintana Roo', 'San Luis Potosí', 'Sinaloa', 'Sonora', 'Tabasco', 'Tamaulipas',
  'Tlaxcala', 'Veracruz', 'Yucatán', 'Zacatecas',
]

export const ClientProfile = ({ session, onSession }: { session: SessionUser; onSession: (user: SessionUser) => void }) => {
  const [firstName, setFirstName] = useState(session.firstName || session.name.split(' ')[0] || '')
  const [lastName, setLastName] = useState(session.lastName || session.name.split(' ').slice(1).join(' '))
  const [email, setEmail] = useState(session.email)
  const [phone, setPhone] = useState(session.phone || '')
  const [stateName, setStateName] = useState(session.stateName || '')
  const [municipality, setMunicipality] = useState(session.municipality || '')
  const [avatarUrl, setAvatarUrl] = useState(session.avatarUrl || '')
  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const [photoPreview, setPhotoPreview] = useState('')
  const photoInputRef = useRef<HTMLInputElement>(null)
  const photoPreviewRef = useRef('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [message, setMessage] = useState('')
  const [isError, setIsError] = useState(false)
  const fullName = `${firstName} ${lastName}`.trim()
  const preview = { name: fullName || session.name, initials: session.initials, avatarUrl: photoPreview || avatarUrl || null }

  useEffect(() => {
    setFirstName(session.firstName || session.name.split(' ')[0] || '')
    setLastName(session.lastName || session.name.split(' ').slice(1).join(' '))
    setEmail(session.email)
    setPhone(session.phone || '')
    setStateName(session.stateName || '')
    setMunicipality(session.municipality || '')
    setAvatarUrl(session.avatarUrl || '')
  }, [session])

  useEffect(() => () => {
    if (photoPreviewRef.current.startsWith('blob:')) URL.revokeObjectURL(photoPreviewRef.current)
  }, [])

  const handlePhotoChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setIsError(true)
      setMessage('Selecciona una imagen.')
      return
    }
    if (photoPreviewRef.current.startsWith('blob:')) URL.revokeObjectURL(photoPreviewRef.current)
    const previewUrl = URL.createObjectURL(file)
    photoPreviewRef.current = previewUrl
    setPhotoFile(file)
    setPhotoPreview(previewUrl)
    setIsError(false)
    setMessage('')
  }

  const handleRemovePhoto = async () => {
    const savedAvatar = avatarUrl
    if (photoPreviewRef.current.startsWith('blob:')) URL.revokeObjectURL(photoPreviewRef.current)
    photoPreviewRef.current = ''
    setPhotoPreview('')
    setPhotoFile(null)
    if (photoInputRef.current) photoInputRef.current.value = ''
    setAvatarUrl('')
    if (!savedAvatar) return
    setIsSubmitting(true)
    setMessage('')
    setIsError(false)
    try {
      const result = await saveAccountProfile({ fullName, firstName, lastName, email, avatarUrl: '', phone, stateName, municipality })
      onSession(result.user)
      setMessage('Foto eliminada.')
    } catch (error) {
      setAvatarUrl(savedAvatar)
      setIsError(true)
      setMessage(error instanceof Error ? error.message : 'No se pudo quitar la foto.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setIsSubmitting(true)
    setMessage('')
    setIsError(false)
    try {
      let nextAvatarUrl = avatarUrl
      let photoNote = ''
      if (photoFile) {
        try {
          nextAvatarUrl = await uploadProfilePhoto(photoFile)
          setPhotoFile(null)
          if (photoPreviewRef.current.startsWith('blob:')) URL.revokeObjectURL(photoPreviewRef.current)
          photoPreviewRef.current = ''
          setPhotoPreview('')
          setAvatarUrl(nextAvatarUrl)
        } catch (error) {
          if ((error as { code?: string }).code !== 'upload_unavailable') throw error
          photoNote = ' La foto se ve aquí; el servidor todavía no guarda archivos.'
        }
      }
      const result = await saveAccountProfile({ fullName, firstName, lastName, email, avatarUrl: nextAvatarUrl, phone, stateName, municipality })
      onSession(result.user)
      const saved = result.emailChange?.verificationPath ? `${result.emailChange.message} ${result.emailChange.verificationPath}` : 'Perfil actualizado.'
      setMessage(`${saved}${photoNote}`)
    } catch (error) {
      setIsError(true)
      setMessage(error instanceof Error ? error.message : 'No se pudo guardar el perfil.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <form className="service-table auth-form profile-edit" onSubmit={handleSubmit}>
      <div className="card-title">
        <div>
          <span>Mi perfil</span>
          <small>Actualiza tu nombre, correo, teléfono y foto de perfil</small>
        </div>
      </div>
      <div className="profile-preview">
        <UserAvatar user={preview} size={72} />
        <div>
          <strong>{fullName || 'Tu nombre'}</strong>
          <small>{email || 'tu@correo.com'}</small>
        </div>
      </div>
      {message ? <p className={isError ? 'auth-error' : 'auth-success'} role={isError ? 'alert' : 'status'}>{message}</p> : null}
      <label className="auth-field" htmlFor="profile-first"><span>Nombre</span><input id="profile-first" value={firstName} onChange={(event) => setFirstName(event.target.value)} required autoComplete="given-name" /></label>
      <label className="auth-field" htmlFor="profile-last"><span>Apellidos</span><input id="profile-last" value={lastName} onChange={(event) => setLastName(event.target.value)} required autoComplete="family-name" /></label>
      <label className="auth-field" htmlFor="profile-email"><span>Correo</span><input id="profile-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="email" /></label>
      <label className="auth-field" htmlFor="profile-phone"><span>Teléfono</span><input id="profile-phone" type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="+52 ..." autoComplete="tel" /></label>
      <label className="auth-field" htmlFor="profile-state"><span>Estado</span><select id="profile-state" value={stateName} onChange={(event) => setStateName(event.target.value)}><option value="">Sin especificar</option>{mexicanStates.map((state) => <option key={state} value={state}>{state}</option>)}</select></label>
      <label className="auth-field" htmlFor="profile-municipality"><span>Municipio</span><input id="profile-municipality" value={municipality} onChange={(event) => setMunicipality(event.target.value)} autoComplete="address-level2" /></label>
      <div className="profile-photo">
        {preview.avatarUrl ? (
          <img className="profile-photo-circle" src={preview.avatarUrl} alt="" />
        ) : (
          <span className="profile-photo-circle profile-photo-placeholder" aria-hidden="true">
            <svg viewBox="0 0 112 112" focusable="false">
              <circle cx="56" cy="44" r="16" />
              <path d="M18 108c6-28 18-40 38-40s32 12 38 40" />
            </svg>
          </span>
        )}
        <input ref={photoInputRef} className="profile-photo-input" type="file" accept="image/*" aria-label="Seleccionar foto de perfil" onChange={handlePhotoChange} />
        <div className="profile-photo-actions">
          <button className="outline-button compact" type="button" onClick={() => photoInputRef.current?.click()}>Agregar foto</button>
          {preview.avatarUrl ? <button className="outline-button compact" type="button" disabled={isSubmitting} onClick={handleRemovePhoto}>Quitar foto</button> : null}
        </div>
      </div>
      <p className="auth-status">El rol no se cambia aquí. Si modificas el correo, el cambio espera un enlace de verificación.</p>
      <button className="auth-submit" type="submit" disabled={isSubmitting}>{isSubmitting ? 'Guardando…' : 'Guardar perfil'}</button>
    </form>
  )
}

export const AccountSettings = ({ session, onSession }: { session: SessionUser; onSession: (user: SessionUser) => void }) => {
  const [currentPassword, setCurrentPassword] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [message, setMessage] = useState('')
  const [isError, setIsError] = useState(false)
  const [fields, setFields] = useState<Record<string, string>>({})

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setIsSubmitting(true)
    setMessage('')
    setIsError(false)
    setFields({})
    try {
      const result = session.hasPassword === false
        ? await createAccountPassword({ password, confirmPassword })
        : await changeAccountPassword({ currentPassword, password, confirmPassword })
      if ('user' in result && result.user) onSession(result.user)
      setCurrentPassword('')
      setPassword('')
      setConfirmPassword('')
      setMessage(result.message || 'Contraseña actualizada.')
    } catch (error) {
      setIsError(true)
      const apiError = error as Error & { fields?: Record<string, string> }
      setFields(apiError.fields || {})
      setMessage(apiError.message || 'No se pudo actualizar la contraseña.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="account-settings">
      <section className="service-table auth-form">
        <div className="card-title">
          <div>
            <span>Configuración de cuenta</span>
            <small>Seguridad y preferencias de tu cuenta Eventia</small>
          </div>
        </div>
        <div className="settings-summary">
          <div><span>Correo</span><strong>{session.email}</strong></div>
          <div><span>Usuario</span><strong>@{session.username}</strong></div>
          <div><span>Rol</span><strong>{roleLabel[session.role]}</strong></div>
          <div><span>Acceso</span><strong>{[session.hasPassword === false ? null : 'Correo y contraseña', session.hasGoogle ? 'Google' : null].filter(Boolean).join(' · ') || 'Sin método'}</strong></div>
        </div>
        {session.hasGoogle ? <p className="auth-status">Google ya está vinculado a esta cuenta.</p> : <GoogleButton label="Vincular Google" onMessage={setMessage} onCredential={async (credential) => {
          try {
            const linked = await linkGoogleAccount(credential)
            onSession(linked.user)
            setIsError(false)
            setMessage('Google quedó vinculado. La próxima vez puedes entrar con ese botón.')
          } catch (error) {
            setIsError(true)
            setMessage(error instanceof Error ? error.message : 'No se pudo vincular Google.')
          }
        }} />}
      </section>
      <form className="service-table auth-form" onSubmit={handleSubmit}>
        <div className="card-title">
          <div>
            <span>{session.hasPassword === false ? 'Crear contraseña' : 'Cambiar contraseña'}</span>
            <small>{session.hasPassword === false ? 'Tu cuenta entra con Google. Puedes agregar una contraseña de Eventia.' : 'Usa al menos 8 caracteres. La contraseña se guarda cifrada.'}</small>
          </div>
        </div>
        {message ? <p className={isError ? 'auth-error' : 'auth-success'} role={isError ? 'alert' : 'status'}>{message}</p> : null}
        {session.hasPassword === false ? null : <label className="auth-field" htmlFor="settings-current">
          <span>Contraseña actual</span>
          <input id="settings-current" type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required />
          {fields.currentPassword ? <small className="auth-field-error">{fields.currentPassword}</small> : null}
        </label>}
        <label className="auth-field" htmlFor="settings-password">
          <span>Nueva contraseña</span>
          <input id="settings-password" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
          {fields.password ? <small className="auth-field-error">{fields.password}</small> : null}
        </label>
        <label className="auth-field" htmlFor="settings-confirm">
          <span>Confirmar nueva contraseña</span>
          <input id="settings-confirm" type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required />
          {fields.confirmPassword ? <small className="auth-field-error">{fields.confirmPassword}</small> : null}
        </label>
        <button className="auth-submit" type="submit" disabled={isSubmitting}>{isSubmitting ? 'Guardando…' : 'Actualizar contraseña'}</button>
      </form>
      <NotificationInbox />
    </div>
  )
}

const formatNoticeDate = (value: string) => {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

const NotificationInbox = () => {
  const [notices, setNotices] = useState<AppNotification[] | null>(null)
  const [unreadCount, setUnreadCount] = useState(0)
  const [message, setMessage] = useState('')
  const [isBusy, setIsBusy] = useState(false)

  const loadNotices = () => {
    setMessage('')
    return fetchNotifications()
      .then((result) => {
        setNotices(result.notifications)
        setUnreadCount(result.unreadCount)
      })
      .catch((error: unknown) => {
        setNotices([])
        setMessage(error instanceof Error ? error.message : 'No se pudieron cargar los avisos.')
      })
  }

  useEffect(() => {
    let active = true
    fetchNotifications()
      .then((result) => {
        if (!active) return
        setNotices(result.notifications)
        setUnreadCount(result.unreadCount)
      })
      .catch((error: unknown) => {
        if (!active) return
        setNotices([])
        setMessage(error instanceof Error ? error.message : 'No se pudieron cargar los avisos.')
      })
    return () => {
      active = false
    }
  }, [])

  const handleMarkRead = (id: number) => {
    setIsBusy(true)
    markNotificationRead(id)
      .then(() => loadNotices())
      .catch((error: unknown) => {
        setMessage(error instanceof Error ? error.message : 'No se pudo marcar el aviso.')
      })
      .finally(() => setIsBusy(false))
  }

  const handleMarkAllRead = () => {
    setIsBusy(true)
    markAllNotificationsRead()
      .then(() => loadNotices())
      .catch((error: unknown) => {
        setMessage(error instanceof Error ? error.message : 'No se pudieron marcar los avisos.')
      })
      .finally(() => setIsBusy(false))
  }

  return (
    <section className="service-table auth-form" aria-labelledby="avisos-titulo">
      <div className="card-title">
        <div>
          <span id="avisos-titulo">Notificaciones{unreadCount > 0 ? ` · ${unreadCount} sin leer` : ''}</span>
          <small>Avisos de cotizaciones y contratos de tu cuenta.</small>
        </div>
        {unreadCount > 0 ? <button className="outline-button compact" type="button" disabled={isBusy} onClick={handleMarkAllRead}>Marcar todas</button> : null}
      </div>
      {message ? <p className="auth-error" role="alert">{message}</p> : null}
      {!notices ? <p className="auth-status">Cargando avisos…</p> : null}
      {notices && notices.length === 0 ? <p className="auth-status">No tienes avisos.</p> : null}
      {notices?.map((notice) => (
        <article className={notice.isRead ? 'notice-row is-read' : 'notice-row'} key={notice.id}>
          <div>
            <strong>{notice.title}</strong>
            <p>{notice.body}</p>
            <small>{formatNoticeDate(notice.createdAt)}</small>
          </div>
          {notice.isRead ? null : <button type="button" disabled={isBusy} onClick={() => handleMarkRead(notice.id)}>Marcar leída</button>}
        </article>
      ))}
    </section>
  )
}

export const BusinessProfile = ({ session, onSession }: { session: SessionUser; onSession: (user: SessionUser) => void }) => {
  const profile = session.providerProfile
  const [businessName, setBusinessName] = useState(profile?.businessName || '')
  const [city, setCity] = useState(profile?.city || '')
  const [description, setDescription] = useState(profile?.description || '')
  const [categorySlug, setCategorySlug] = useState(profile?.categorySlug || '')
  const [address, setAddress] = useState(profile?.address || '')
  const [logoUrl, setLogoUrl] = useState(profile?.logoUrl || '')
  const [instagram, setInstagram] = useState(profile?.socials?.instagram || '')
  const [facebook, setFacebook] = useState(profile?.socials?.facebook || '')
  const [website, setWebsite] = useState(profile?.socials?.website || '')
  const [categories, setCategories] = useState<CatalogCategory[]>([])
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [message, setMessage] = useState('')
  const [isError, setIsError] = useState(false)

  useEffect(() => {
    let active = true
    fetchCategories()
      .then((result) => {
        if (active) setCategories(result.categories)
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [])

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setIsSubmitting(true)
    setMessage('')
    setIsError(false)
    try {
      const result = await saveProviderProfile({ businessName, city, description, categorySlug, address, logoUrl, instagram, facebook, website })
      onSession(result.user)
      setMessage('Negocio guardado.')
    } catch (error) {
      setIsError(true)
      setMessage(error instanceof Error ? error.message : 'No se pudo guardar el negocio.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <form className="service-table auth-form" onSubmit={handleSubmit}>
      <div className="card-title"><div><span>Mi negocio</span><small>{profile?.isComplete ? 'Perfil comercial publicado' : 'Completa tu perfil para publicar servicios'}</small></div></div>
      {message ? <p className={isError ? 'auth-error' : 'auth-success'} role={isError ? 'alert' : 'status'}>{message}</p> : null}
      <label className="auth-field" htmlFor="business-name"><span>Nombre del negocio</span><input id="business-name" value={businessName} onChange={(event) => setBusinessName(event.target.value)} /></label>
      <label className="auth-field" htmlFor="business-city"><span>Ciudad</span><input id="business-city" value={city} onChange={(event) => setCity(event.target.value)} /></label>
      <label className="auth-field" htmlFor="business-description"><span>Descripción</span><textarea id="business-description" value={description} onChange={(event) => setDescription(event.target.value)} rows={4} /></label>
      <label className="auth-field" htmlFor="business-category"><span>Categoría principal</span><select id="business-category" value={categorySlug} onChange={(event) => setCategorySlug(event.target.value)}><option value="">Sin categoría</option>{categories.map((category) => <option key={category.slug} value={category.slug}>{category.title}</option>)}</select></label>
      <label className="auth-field" htmlFor="business-address"><span>Dirección comercial</span><input id="business-address" value={address} onChange={(event) => setAddress(event.target.value)} /></label>
      <label className="auth-field" htmlFor="business-logo"><span>Logotipo (URL https)</span><input id="business-logo" value={logoUrl} onChange={(event) => setLogoUrl(event.target.value)} /></label>
      <label className="auth-field" htmlFor="business-instagram"><span>Instagram</span><input id="business-instagram" value={instagram} onChange={(event) => setInstagram(event.target.value)} /></label>
      <label className="auth-field" htmlFor="business-facebook"><span>Facebook</span><input id="business-facebook" value={facebook} onChange={(event) => setFacebook(event.target.value)} /></label>
      <label className="auth-field" htmlFor="business-website"><span>Sitio web</span><input id="business-website" value={website} onChange={(event) => setWebsite(event.target.value)} /></label>
      <button className="auth-submit" type="submit" disabled={isSubmitting}>{isSubmitting ? 'Guardando…' : 'Guardar negocio'}</button>
    </form>
  )
}

export const AdminUsers = ({ onlyProviders = false }: { onlyProviders?: boolean }) => {
  const [users, setUsers] = useState<SessionUser[] | null>(null)
  const [message, setMessage] = useState('')

  useEffect(() => {
    let active = true
    fetchAdminUsers()
      .then((result) => {
        if (active) setUsers(result.users)
      })
      .catch((error: unknown) => {
        if (active) setMessage(error instanceof Error ? error.message : 'No se pudieron cargar las cuentas.')
      })
    return () => {
      active = false
    }
  }, [])

  if (message) return <p className="auth-error" role="alert">{message}</p>
  if (!users) return <p className="auth-status">Cargando cuentas…</p>
  const visible = onlyProviders ? users.filter((user) => user.role === 'proveedor') : users
  return (
    <div className="service-table">
      <div className="card-title"><div><span>{onlyProviders ? 'Proveedores' : 'Usuarios'}</span><small>{visible.length} cuentas desde la base de datos</small></div></div>
      {visible.map((user) => (
        <div className="table-row" key={user.id}>
          <div className="service-symbol"><IconMark initials={user.initials} /></div>
          <div><strong>{user.name}</strong><small>{user.email}</small></div>
          <b>{user.username}</b>
          <span className="status">{roleLabel[user.role]}</span>
        </div>
      ))}
    </div>
  )
}

const IconMark = ({ initials }: { initials: string }) => <span>{initials}</span>
