import type { SessionUser } from './session'

type ApiError = Error & { fields?: Record<string, string>; code?: string }

type ApiFailure = {
  message?: string
  fields?: Record<string, string>
}

const request = async <T>(path: string, init?: RequestInit): Promise<T> => {
  let response: Response
  try {
    response = await fetch(path, {
      ...init,
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers || {}),
      },
    })
  } catch {
    throw new Error('No se pudo conectar con el servidor.')
  }
  const data = (await response.json().catch(() => ({}))) as T & ApiFailure
  if (!response.ok) {
    const error = new Error(data.message || 'No se pudo completar la solicitud.') as ApiError
    error.fields = data.fields
    throw error
  }
  return data
}

export const fetchSession = () => request<{ user: SessionUser | null }>('/api/auth/me')

export const login = (input: { identifier: string; password: string; remember: boolean }) =>
  request<{ user: SessionUser }>('/api/auth/login', { method: 'POST', body: JSON.stringify(input) })

export const logout = () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' })

export const register = (input: {
  fullName: string
  email: string
  username: string
  password: string
  confirmPassword: string
  role: 'cliente' | 'proveedor'
  acceptedTerms: boolean
}) => request<{ user: SessionUser }>('/api/auth/register', { method: 'POST', body: JSON.stringify(input) })

export const forgotPassword = (email: string) =>
  request<{ delivery: 'development'; message: string; recoveryPath: string }>('/api/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
  })

export const validateResetToken = (token: string) =>
  request<{ valid: boolean }>(`/api/auth/reset-password/${encodeURIComponent(token)}`)

export const resetPassword = (input: { token: string; password: string; confirmPassword: string }) =>
  request<{ ok: boolean; message: string }>('/api/auth/reset-password', { method: 'POST', body: JSON.stringify(input) })

export const saveProviderProfile = (input: {
  businessName: string
  city: string
  description: string
  categorySlug?: string
  address?: string
  logoUrl?: string
  instagram?: string
  facebook?: string
  website?: string
}) => request<{ user: SessionUser }>('/api/provider/profile', { method: 'PUT', body: JSON.stringify(input) })

export const uploadProfilePhoto = async (file: File) => {
  const body = new FormData()
  body.append('photo', file)
  let response: Response
  try {
    response = await fetch('/api/account/avatar', { method: 'POST', credentials: 'include', body })
  } catch {
    throw new Error('No se pudo conectar con el servidor.')
  }
  const data = (await response.json().catch(() => ({}))) as { avatarUrl?: string; message?: string }
  if (response.status === 404 || response.status === 501) {
    const error = new Error('La subida de fotos todavía no está disponible.') as ApiError
    error.code = 'upload_unavailable'
    throw error
  }
  if (!response.ok || !data.avatarUrl) throw new Error(data.message || 'No se pudo subir la foto.')
  return data.avatarUrl
}

export const saveAccountProfile = (input: {
  fullName: string
  firstName?: string
  lastName?: string
  email: string
  avatarUrl: string
  phone: string
  stateName?: string
  municipality?: string
}) => request<{ user: SessionUser; emailChange?: { message: string; verificationPath?: string } | null }>('/api/account/profile', { method: 'PUT', body: JSON.stringify(input) })

export type SignupDraft = {
  method: 'password' | 'google'
  email: string
  firstName: string
  lastName: string
  avatarUrl: string
  emailVerified: boolean
}

export const fetchAuthProviders = () => request<{ googleClientId: string | null }>('/api/auth/providers')

export const fetchGoogleNonce = () => request<{ nonce: string }>('/api/auth/google/nonce', { method: 'POST' })

export const fetchSignupDraft = () => request<{ draft: SignupDraft | null }>('/api/auth/signup')

export const startEmailSignup = (input: { email: string; password: string; confirmPassword: string; acceptedTerms: boolean }) =>
  request<{ draft: SignupDraft }>('/api/auth/signup/account', { method: 'POST', body: JSON.stringify(input) })

export const continueWithGoogle = (credential: string) =>
  request<{ status: 'authenticated'; user: SessionUser } | { status: 'choose_role'; draft: SignupDraft }>('/api/auth/google', {
    method: 'POST',
    body: JSON.stringify({ credential }),
  })

export const linkGoogleAccount = (credential: string) =>
  request<{ user: SessionUser }>('/api/auth/google/link', { method: 'POST', body: JSON.stringify({ credential }) })

export const chooseSignupRole = (role: 'cliente' | 'proveedor') =>
  request<{ user: SessionUser }>('/api/auth/signup/role', { method: 'POST', body: JSON.stringify({ role }) })

export const completeSignupProfile = (input: Record<string, string>) =>
  request<{ user: SessionUser }>('/api/auth/signup/profile', { method: 'POST', body: JSON.stringify(input) })

export const createAccountPassword = (input: { password: string; confirmPassword: string }) =>
  request<{ ok: boolean; message: string; user: SessionUser }>('/api/account/password/create', { method: 'PUT', body: JSON.stringify(input) })

export const verifyEmailChange = (token: string) =>
  request<{ ok: boolean; message: string }>(`/api/auth/verify-email/${encodeURIComponent(token)}`)

export const changeAccountPassword = (input: { currentPassword: string; password: string; confirmPassword: string }) =>
  request<{ ok: boolean; message: string }>('/api/account/password', { method: 'PUT', body: JSON.stringify(input) })

export const fetchAdminUsers = () => request<{ users: SessionUser[] }>('/api/admin/users')

let pendingNotice = ''

export const setLoginNotice = (message: string) => {
  pendingNotice = message
}

export const takeLoginNotice = () => {
  const message = pendingNotice
  pendingNotice = ''
  return message
}
