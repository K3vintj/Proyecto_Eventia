export type AppNotification = {
  id: number
  type: string
  title: string
  body: string
  href: string | null
  quoteId: number | null
  isRead: boolean
  createdAt: string
}

type NotificationList = {
  notifications: AppNotification[]
  unreadCount: number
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
  const data = (await response.json().catch(() => ({}))) as T & { message?: string }
  if (!response.ok) throw new Error(data.message || 'No se pudo completar la solicitud.')
  return data
}

export const fetchNotifications = () => request<NotificationList>('/api/notifications')

export const markNotificationRead = (id: number) => request<{ ok: boolean }>(`/api/notifications/${id}/read`, { method: 'POST' })

export const markAllNotificationsRead = () => request<{ ok: boolean }>('/api/notifications/read-all', { method: 'POST' })
