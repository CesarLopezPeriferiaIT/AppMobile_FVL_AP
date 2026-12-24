# Plantilla de login FVL

App móvil en Expo (React Native + TypeScript) que sirve de base de ingreso para las apps de FVL (HPP, AP, CPN): registro en una pantalla aparte (correo, rol, departamento, municipio, términos y autorización de datos, con confirmación del correo), inicio de sesión con correo y código de 6 caracteres enviado al correo (sin contraseña), PIN local de 4 dígitos por dispositivo para el acceso diario sin conexión, sesión de 60 días y base local cifrada con cola de sincronización.

## Desarrollo de Atención al Parto

Este repositorio es la base móvil donde se implementan las historias de usuario de Atención al Parto. Los flujos existentes de registro, inicio de sesión y PIN, la navegación y el soporte offline sirven como punto de integración. Las nuevas rutas se incorporan en `app/`, los módulos en `src/features/` y las pruebas en `tests/`.

En el espacio de trabajo `ValleDeLili_AI-DLC`, el PRD contiene el listado de HU, sus criterios y el estado de las propuestas. El DARQ define la integración con la API y las adaptaciones del acceso, almacenamiento y sincronización por unidad. [PRD, historias y criterios](../PRD.md#criterios) · [DARQ, integración con la app](../DARQ.md#base-movil) · [README de arranque](../README.md)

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

Mientras FVL define el perfil de firma y aprobación, configura explícitamente `EXPO_PUBLIC_AP_RESOURCE_TRUST_POLICY=pending` en `local`, `dev`, `qas` y `prd`. Si falta la variable, la app conserva el modo estricto `signed`. En `pending` usa el motor incluido en la build y no exige firmas ni referencias de aprobación institucionales. Conserva la validación de sesión, alcance, vigencia, estructura y huellas SHA-256 de manifiestos, elementos y artefactos. No se agrega una advertencia visible a la interfaz; este modo es para pruebas y los recursos no quedan clínicamente autenticados por la app.

Cuando FVL confirme el perfil, cambia la variable a `signed` en los cuatro ambientes y configura `EXPO_PUBLIC_AP_RESOURCE_TRUSTED_KEYS_JSON` con un mapa JSON de `keyId` a llave pública Ed25519 cruda de 32 bytes en hexadecimal. La app verificará la publicación firmada de U-03/U-05 y la compatibilidad exacta del motor. La llave pública corresponde al publicador institucional; la privada permanece fuera de la app y del repositorio. No copies llaves efímeras de los fixtures Docker.

## Trabajo sin conexión

Con internet, Atenciones entrega a la app un permiso firmado que dura hasta 24 horas. La app lo pide al iniciar sesión, lo renueva al volver la red o la app a primer plano (a lo sumo cada hora) y lo guarda en el almacenamiento seguro del equipo. Sin internet permite iniciar y continuar visitas mientras esté vigente, también después de cerrar la app.

| Variable | Contenido |
| --- | --- |
| `EXPO_PUBLIC_AP_OFFLINE_SIGNING_KEY_ID` | Identificador de la llave; igual al de Atenciones. |
| `EXPO_PUBLIC_AP_OFFLINE_PUBLIC_KEY_HEX` | Llave pública Ed25519 de 32 bytes en hexadecimal. |

- Sin estas variables, o si Atenciones no entrega el permiso, AP funciona solo con conexión.
- El permiso se borra al cerrar sesión o cuando el servidor niega el acceso. Queda sin efecto al vencer, al atrasar el reloj del equipo, con otra cuenta o en otra instalación.
- La hora del equipo debe diferir menos de un minuto de la del servidor al recibirlo.

## Rutas de los servicios de AP

`EXPO_PUBLIC_AP_ROUTES` indica cómo publica el gateway los servicios, siempre en el host de `EXPO_PUBLIC_API_HOST`:

| Valor | Atenciones | Reglas Clínicas | Contenidos |
| --- | --- | --- | --- |
| `unified` (por defecto; Docker local) | `/backend/{env}/v1/ap/...` | `/backend/{env}/v1/ap/rule-sets/...` | `/backend/{env}/v1/ap/content-*` |
| `per-service` (API Gateway de dev) | `/ap-atenciones/{env}/v1/...` | `/ap-reglas-clinicas/{env}/v1/rule-sets/...` | `/ap-contenidos/{env}/v1/content-*` |

Login usa `/backend/{env}/v1` en los dos casos.

## Firebase App Distribution (Android)

El APK de prueba se distribuye con Firebase App Distribution (proyecto `fvl-ap`, app Android `co.fvl.ap`).
La app no usa el SDK de Firebase: solo se integra `google-services.json` en el build.

- **Configuración:** copiar `google-services.json` (consola de Firebase → Configuración del proyecto →
  app `co.fvl.ap`) en la raíz de la app, o indicar su ruta en `GOOGLE_SERVICES_JSON`. No se versiona
  (`.gitignore`). `app.config.ts` lo toma si existe: `expo prebuild` lo copia a `android/app/` y aplica el
  plugin `com.google.gms.google-services`. Sin el archivo la app se construye igual.
- **Construir el APK:**

  ```powershell
  npx expo prebuild --platform android --clean
  cd android; .\gradlew assembleRelease; cd ..
  ```

  Resultado: `android/app/build/outputs/apk/release/app-release.apk` (firmado hoy con la llave de depuración).
- **Distribuir** (una vez: `npx firebase-tools login`):

  ```powershell
  npx firebase-tools appdistribution:distribute android/app/build/outputs/apk/release/app-release.apk `
    --app 1:603444419777:android:8c76850263eb8b9d314840 --groups "<grupo-de-testers>" --release-notes "<cambios>"
  ```

  También se puede subir el APK desde la consola de Firebase → App Distribution.
- **Seguridad:** la API key de `google-services.json` identifica el proyecto (no es una credencial), pero
  conviene restringirla en Google Cloud a la app Android `co.fvl.ap` con la huella SHA-1 del certificado de firma.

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
| `npm test` / `npm run test:coverage` | Jest, con mínimo de 90 % en líneas y ramas |

## Convenciones

- Cada feature tiene `domain/`, `application/`, `infrastructure/` y `presentation/`; los puertos de un feature van juntos en `application/ports.ts`.
- El `StyleSheet.create` va al final del archivo de la pantalla o componente; un `*.styles.ts` aparte solo si lo importan dos o más archivos.

## Atención al Parto · U-02

El tablero permite abrir visitas de AP y la entrada «Nuevo Paciente» dirige al nuevo recorrido. La app obtiene contexto AP y verifica reglas y contenidos por el `siteId` operativo antes de abrir la base local. No hay permisos por rol o sede; cada profesional ve sus visitas propias. La captura permanece cerrada si falta la llave pública confiable, la firma o integridad no coincide, la publicación está fuera de vigencia o el motor no es compatible.

La base local de U-02 incluye guardado transaccional de visita y operación, recuperación y aplicación de acuses con pruebas de SQLite. El transporte protegido está implementado como adaptador, pero aún no está vinculado a la preparación normal de la app. La verificación móvil está implementada; el paquete, la llave pública y la referencia de aprobación institucional aún deben entregarse. El backend Docker publica fixtures sintéticos sin lógica clínica y la app los rechaza por incompatibilidad con el motor integrado. El detalle se encuentra en [Build & Test](../aidlc-docs/construction/build-and-test/hu-01-05-local-integration.md).


## Catálogo DANE local

Departamentos y municipios se descargan una vez al primer uso del catálogo (registro o admisión) y se guardan juntos en SQLite: `fvl-reference-catalogs.db`, tabla `dane_catalog_v1`. Las siguientes consultas y reinicios reutilizan esa copia; las búsquedas y los filtros por departamento se realizan localmente. Una sola descarga atiende las consultas simultáneas. La clave `origin` contiene la URL base de API para separar ambientes y hosts.

La base contiene únicamente datos de referencia DANE, sin información de pacientes ni credenciales. No tiene vencimiento automático ni requiere red después de la primera carga. Una descarga fallida o vacía no se guarda; el usuario puede reintentar. Un registro local inválido se descarga de nuevo. Los errores de SQLite se propagan para permitir reintento, sin simular persistencia exitosa. Borrar los datos de la aplicación o reinstalarla requiere descargar de nuevo. Si FVL publica una actualización del catálogo, se deberá definir su versión e invalidación explícita; esta implementación no sondea el servidor en cada admisión.

Implementación: `cached-dane-catalog.ts`, `sqlite-dane-catalog-store.ts` y composición en `auth-services.ts`.


La lista DANE ya preparada para admisión y su índice de búsqueda también se reutilizan en memoria. El modal del selector se monta al abrirse y usa renderizado virtualizado por lotes; los 1.120 municipios permanecen disponibles para búsqueda. Esta preparación no provoca nuevas consultas al backend ni invalida SQLite. Evidencia y archivos: `docs/AP_HU01_HU05_formatos.md`, sección de DANE.
