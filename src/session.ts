import type { Role } from './navigation'

export type ProviderSocials = {
  instagram: string
  facebook: string
  website: string
}

export type ProviderProfile = {
  businessName: string
  city: string
  description: string
  isComplete: boolean
  categorySlug?: string
  address?: string
  logoUrl?: string
  socials?: ProviderSocials
}

export type SessionUser = {
  id: number
  name: string
  email: string
  username: string
  role: Role
  initials: string
  avatarUrl: string | null
  phone: string | null
  firstName?: string
  lastName?: string
  stateName?: string
  municipality?: string
  emailVerified?: boolean
  profileComplete?: boolean
  hasPassword?: boolean
  hasGoogle?: boolean
  providerProfile: ProviderProfile | null
}
