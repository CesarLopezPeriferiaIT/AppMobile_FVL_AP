# Plantilla de login FVL

App móvil en Expo (React Native + TypeScript) que sirve de base de ingreso para las apps de FVL (HPP, AP, CPN): registro en una pantalla aparte (correo, rol, departamento, municipio, términos y autorización de datos, con confirmación del correo), inicio de sesión con correo y código de 6 caracteres enviado al correo (sin contraseña), PIN local de 4 dígitos por dispositivo para el acceso diario sin conexión, sesión de 60 días y base local cifrada con cola de sincronización.

## Requisitos

- Node.js 22 y npm 10.
- Xcode (simulador iOS) o Android Studio (emulador), para los builds de desarrollo.
- Un backend accesible (local o remoto) para la renovación de sesión, el cierre de sesión y la API Key de la instalación. El envío y la verificación del código usan `POST /auth/login` y `POST /auth/login/code`.

## Instalar y correr

```bash
npm install            # aplica patches/ automáticamente (postinstall)
cp .env.example .env   # completar EXPO_PUBLIC_APP_ENV y EXPO_PUBLIC_API_HOST
npx expo start
```

Metro lee `.env` solo al arrancar: después de cambiarlo, reiniciar con `npx expo start -c`.

## Variables de entorno

Ambas son obligatorias; si falta una o es inválida, la app no arranca y muestra "Configuración inválida". Quedan dentro del binario: nunca deben llevar credenciales, tokens ni API Keys.

```bash
# Ambiente del backend al que apunta la app: dev, qas o prd
EXPO_PUBLIC_APP_ENV=dev

# Host del backend sin barra final (https:// obligatorio en qas y prd)
EXPO_PUBLIC_API_HOST=http://localhost:3000
```

`EXPO_PUBLIC_HTTP_LOG` es **temporal y opcional**, solo para depurar contra el backend local: con `true` y `EXPO_PUBLIC_APP_ENV=dev` imprime en la consola de Metro una línea por petición HTTP (método, ruta, estado, duración y `error.codigo`), nunca cuerpos, cabeceras, tokens ni correos. Se retira antes de compilar para qas o prd.

## Verificar

```bash
npm run typecheck
npm run lint
npm run format:check
npm test
```

## Comandos

| Comando | Qué hace |
|---|---|
| `npm start` | Metro (`expo start`) |
| `npm run ios` / `npm run android` | Build de desarrollo e instalación en simulador o emulador |
| `npm run prebuild` | Genera `ios/` y `android/` (no se versionan) |
| `npm run typecheck` | TypeScript sin emitir |
| `npm run lint` | ESLint, incluidos los límites entre capas |
| `npm run format` / `npm run format:check` | Prettier |
| `npm test` / `npm run test:coverage` | Jest, con umbral de cobertura del 80 % |

## Convenciones

- Cada feature tiene `domain/`, `application/`, `infrastructure/` y `presentation/`; los puertos de un feature van juntos en `application/ports.ts`.
- El `StyleSheet.create` va al final del archivo de la pantalla o componente; un `*.styles.ts` aparte solo si lo importan dos o más archivos.
