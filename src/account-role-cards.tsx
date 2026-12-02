export type AccountRole = 'cliente' | 'proveedor'

const ROLE_KEY = 'eventia.signupRole'

export const readSignupRole = (): AccountRole | '' => {
  try {
    const value = sessionStorage.getItem(ROLE_KEY)
    return value === 'cliente' || value === 'proveedor' ? value : ''
  } catch {
    return ''
  }
}

export const writeSignupRole = (role: AccountRole) => {
  try {
    sessionStorage.setItem(ROLE_KEY, role)
  } catch {
    /* La selección sigue en memoria si el navegador bloquea el almacenamiento. */
  }
}

export const clearSignupRole = () => {
  try {
    sessionStorage.removeItem(ROLE_KEY)
  } catch {
    /* No hay selección temporal que limpiar. */
  }
}

export const AccountRoleCards = ({ role, onSelect }: { role: AccountRole | ''; onSelect: (role: AccountRole) => void }) => (
  <div className="role-grid">
    <button type="button" className={role === 'cliente' ? 'role-card is-selected' : 'role-card'} aria-pressed={role === 'cliente'} onClick={() => onSelect('cliente')}>
      <strong>Quiero organizar un evento</strong>
      <span>Descubre proveedores, planifica tu presupuesto y organiza cada detalle de tu evento.</span>
    </button>
    <button type="button" className={role === 'proveedor' ? 'role-card is-selected' : 'role-card'} aria-pressed={role === 'proveedor'} onClick={() => onSelect('proveedor')}>
      <strong>Quiero ofrecer mis servicios</strong>
      <span>Publica tus servicios, recibe solicitudes de cotización y conecta con nuevos clientes.</span>
    </button>
  </div>
)
