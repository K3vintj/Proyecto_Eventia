import { useEffect, useRef } from 'react'
import { fetchAuthProviders, fetchGoogleNonce } from './auth-api'

type GoogleIdentity = {
  accounts: {
    id: {
      initialize: (config: { client_id: string; nonce: string; callback: (response: { credential?: string }) => void }) => void
      renderButton: (element: HTMLElement, options: Record<string, string | number>) => void
    }
  }
}

declare global {
  interface Window {
    google?: GoogleIdentity
  }
}

const loadGoogleScript = () => new Promise<void>((resolve, reject) => {
  if (window.google?.accounts?.id) {
    resolve()
    return
  }
  const existing = document.querySelector<HTMLScriptElement>('script[data-google-identity]')
  if (existing) {
    existing.addEventListener('load', () => resolve(), { once: true })
    existing.addEventListener('error', () => reject(new Error('No se pudo cargar Google.')), { once: true })
    return
  }
  const script = document.createElement('script')
  script.src = 'https://accounts.google.com/gsi/client'
  script.async = true
  script.dataset.googleIdentity = 'true'
  script.onload = () => resolve()
  script.onerror = () => reject(new Error('No se pudo cargar Google.'))
  document.head.appendChild(script)
})

export const GoogleButton = ({ label = 'Continuar con Google', onCredential, onMessage }: {
  label?: string
  onCredential: (credential: string) => void
  onMessage: (message: string) => void
}) => {
  const hostRef = useRef<HTMLDivElement>(null)
  const credentialRef = useRef(onCredential)
  const messageRef = useRef(onMessage)
  credentialRef.current = onCredential
  messageRef.current = onMessage

  useEffect(() => {
    let active = true
    const mount = async () => {
      const providers = await fetchAuthProviders()
      if (!active) return
      if (!providers.googleClientId) {
        messageRef.current('Google no está configurado. Falta GOOGLE_CLIENT_ID en el servidor.')
        return
      }
      const nonce = await fetchGoogleNonce()
      await loadGoogleScript()
      if (!active || !hostRef.current || !window.google) return
      hostRef.current.replaceChildren()
      window.google.accounts.id.initialize({
        client_id: providers.googleClientId,
        nonce: nonce.nonce,
        callback: (response) => {
          if (response.credential) credentialRef.current(response.credential)
          else messageRef.current('Cancelaste el acceso con Google.')
        },
      })
      const availableWidth = hostRef.current.parentElement?.clientWidth || hostRef.current.clientWidth || 400
      window.google.accounts.id.renderButton(hostRef.current, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        text: 'continue_with',
        shape: 'rectangular',
        logo_alignment: 'left',
        width: Math.min(400, Math.max(240, availableWidth)),
        locale: 'es',
      })
    }
    mount().catch((error: unknown) => {
      if (active) messageRef.current(error instanceof Error ? error.message : 'No se pudo preparar Google.')
    })
    return () => {
      active = false
    }
  }, [])

  return (
    <div className="google-slot">
      <div ref={hostRef} className="google-button" aria-label={label} />
    </div>
  )
}
