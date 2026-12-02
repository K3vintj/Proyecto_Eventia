# Autenticación con Google en Eventia

Eventia comprueba el ID token de Google en el servidor. El navegador solo recibe el Client ID público. No hace falta el client secret para este flujo, y no se guarda la contraseña de Google.

## 1. Crear las credenciales

1. Entra a [Google Cloud Console](https://console.cloud.google.com/).
2. Crea o elige un proyecto.
3. Activa la API **Google Identity Services** no es un API aparte: usa **Google Auth Platform** / **OAuth consent screen**.
4. Configura la pantalla de consentimiento:
   - Tipo: External, mientras estés en pruebas.
   - Nombre de la app: Eventia.
   - Correo de asistencia y de desarrollador.
   - Alcances: `openid`, `email` y `profile`. No pidas más datos.
   - Usuarios de prueba: agrega las cuentas de Google que van a entrar antes de publicar la app.

## 2. Obtener el OAuth Client ID

1. En **APIs y servicios → Credenciales**, crea un **ID de cliente de OAuth**.
2. Tipo de aplicación: **Aplicación web**.
3. Nombre: Eventia web.

## 3. Orígenes JavaScript autorizados

Agrega los orígenes desde los que se carga el botón, sin ruta:

- `http://localhost:8443`
- `http://127.0.0.1:8443`
- El origen de producción, por ejemplo `https://eventia.ejemplo.com`

## 4. URI de redirección

Este flujo usa el botón de Google Identity Services y devuelve el token al callback de JavaScript. No redirige el navegador a Eventia, así que **no hace falta una URI de redirección** para el registro ni el inicio de sesión. Si Google exige el campo, déjalo vacío o usa el origen local solo si la consola no permite guardarlo sin él.

## 5. Conectar las credenciales

1. Copia `server/.env.example` a `server/.env` si todavía no existe.
2. Pega el Client ID en `GOOGLE_CLIENT_ID`.
3. Reinicia la API (`npm run server`).
4. El frontend pide `GET /api/auth/providers` y pinta el botón oficial. Si la variable está vacía, el botón no simula un acceso correcto: muestra que Google no está configurado.

## 6. Probar

En local, con tu usuario de prueba de la pantalla de consentimiento:

- Primera vez: elige cliente o proveedor y completa el perfil.
- Cuenta ya terminada: entra directo a su espacio.
- Correo que ya existe con contraseña: Eventia no vincula solo por el correo. Hay que entrar y usar **Vincular Google** en Configuración.

En producción usa `NODE_ENV=production`, HTTPS y el origen real en Google Cloud. El cambio de correo por enlace solo se entrega en desarrollo; en producción responde que el servicio de verificación todavía no está configurado.
