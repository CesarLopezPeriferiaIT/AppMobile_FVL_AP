# Revisión de formatos de HU-01 a HU-05

> **Nota de renumeración (2026-12-15).** Revisión histórica: conserva la numeración vigente en su fecha. Hoy HU-05 es Bienestar fetal (P-05), HU-06 Tamizaje de emergencias (P-06) y HU-07 Evaluación ginecológica (P-04); estas dos últimas se implementan desde `feature/ap-HU06_HU11`. Equivalencia: `../../aidlc-docs/inception/requirements/hu-renumeracion-20261215.md`.

Fecha: 2026-12-09. Fuente clínica: `../../Variables clínicas · Aplicación atención del parto (versión 3).docx`, respuestas de HU-01 a HU-05 y tablas de elegibilidad, admisión, signos vitales y evaluación ginecológica. Contraste funcional: `../../PRD.md`, HU-01 a HU-05. Metadatos vigentes: `../../motor_reglas_ap/reglas/reglas_ap.json`.

## Resultado por campo

| HU / pantalla | Campo de captura | Formato y control móvil | Dato guardado / contrato |
| --- | --- | --- | --- |
| HU-01 / P-01 | Edad gestacional · semanas (`eg_semanas`) | Teclado numérico; entero sin decimales. Rango de referencia: 20–44. | `number` entero; no trunca ni redondea. |
| HU-01 / P-01 | Edad gestacional · días (`eg_dias`) | Teclado numérico; entero sin decimales. Rango de referencia: 0–6. | `number` entero; no trunca ni redondea. |
| HU-01 / P-01 | Embarazo gemelar o múltiple (`embarazo_gemelar`) | Dos casillas visibles Sí / No, de selección exclusiva. | `boolean`; ausencia sigue siendo distinta de No. Al marcar una excepción se limpia a `null` solo la medida afectada. |
| HU-01 / P-01 | Cesárea previa (`cesarea_previa`) | Dos casillas visibles Sí / No, de selección exclusiva. | `boolean`; ausencia sigue siendo distinta de No. Al marcar una excepción se limpia a `null` solo la medida afectada. |
| HU-01 / P-01 | Presentación fetal (`presentacion`) | Lista desplegable de selección única: Cefálica, Podálica, Transversa. | `string` de la opción documentada; las opcionales se pueden limpiar a `null` mediante «Limpiar selección». |
| HU-02 / P-02 | Fecha de nacimiento (`fecha_nacimiento`) | Calendario; DD/MM/AAAA; no futura. | `string` AAAA-MM-DD, sin convertir a UTC. |
| HU-02 / P-02 | Fecha y hora de ingreso (`fecha_ingreso`) | Calendario y hora; DD/MM/AAAA HH:mm; propone ahora; editable. | `string` ISO con segundos y zona local (ej.: `2026-12-09T23:30:00-05:00`). El motor rechaza ingreso futuro. |
| HU-02 / P-02 | Municipio registrado en el catálogo DANE (`municipio`) | Selector DANE con búsqueda y caché SQLite; opcional. | `string` con municipio, departamento y código DANE; formato existente. |
| HU-02 / P-02 | Gestaciones (`gestaciones`) | Teclado numérico; entero sin decimales. Rango de referencia: 0–20. | `number` entero; no trunca ni redondea. |
| HU-02 / P-02 | Partos (`partos`) | Teclado numérico; entero sin decimales. Rango de referencia: 0–20. | `number` entero; no trunca ni redondea. |
| HU-02 / P-02 | Cesáreas (`cesareas`) | Teclado numérico; entero sin decimales. Rango de referencia: 0–20. | `number` entero; no trunca ni redondea. |
| HU-02 / P-02 | Abortos (`abortos`) | Teclado numérico; entero sin decimales. Rango de referencia: 0–20. | `number` entero; no trunca ni redondea. |
| HU-04 / P-03 | Presión arterial sistólica (`tas`) | Teclado numérico; entero sin decimales. Rango de referencia: 50–250. | `number` entero; no trunca ni redondea. |
| HU-04 / P-03 | Presión arterial diastólica (`tad`) | Teclado numérico; entero sin decimales. Rango de referencia: 20–150. | `number` entero; no trunca ni redondea. |
| HU-04 / P-03 | Frecuencia cardiaca materna (`fc_materna`) | Teclado numérico; entero sin decimales. Rango de referencia: 30–220. | `number` entero; no trunca ni redondea. |
| HU-04 / P-03 | Frecuencia respiratoria (`fr`) | Teclado numérico; entero sin decimales. Rango de referencia: 5–60. | `number` entero; no trunca ni redondea. |
| HU-04 / P-03 | Temperatura (`temperatura`) | Teclado decimal; coma o punto; hasta un decimal. Rango de referencia: 32–43. | `number` finito (ej.: `37.9`), no texto localizado. |
| HU-04 / P-03 | Sin pulsioxímetro (`sin_pulsioximetro`) | Dos casillas visibles Sí / No, de selección exclusiva; la excepción afecta solo esta medida. | `boolean`; ausencia sigue siendo distinta de No. Al marcar una excepción se limpia a `null` solo la medida afectada. |
| HU-04 / P-03 | Saturación de oxígeno (`spo2`) | Teclado numérico; entero sin decimales. Rango de referencia: 50–100. | `number` entero; no trunca ni redondea. |
| HU-04 / P-03 | Peso no disponible (`peso_no_disponible`) | Dos casillas visibles Sí / No, de selección exclusiva; la excepción afecta solo esta medida. | `boolean`; ausencia sigue siendo distinta de No. Al marcar una excepción se limpia a `null` solo la medida afectada. |
| HU-04 / P-03 | Talla no disponible (`talla_no_disponible`) | Dos casillas visibles Sí / No, de selección exclusiva; la excepción afecta solo esta medida. | `boolean`; ausencia sigue siendo distinta de No. Al marcar una excepción se limpia a `null` solo la medida afectada. |
| HU-04 / P-03 | Peso (`peso_kg`) | Teclado decimal; coma o punto; hasta un decimal. Rango de referencia: 30–200. | `number` finito (ej.: `37.9`), no texto localizado. |
| HU-04 / P-03 | Talla (`talla_cm`) | Teclado numérico; entero sin decimales. Rango de referencia: 120–200. | `number` entero; no trunca ni redondea. |
| HU-05 / P-04 | Contracciones en 10 minutos (`contracciones_10`) | Teclado numérico; entero sin decimales. Rango de referencia: 0–7. | `number` entero; no trunca ni redondea. |
| HU-05 / P-04 | Duración de las contracciones (`duracion_contracciones`) | Teclado numérico; entero sin decimales. Rango de referencia: 0–120. | `number` entero; no trunca ni redondea. |
| HU-05 / P-04 | Dilatación (`dilatacion`) | Teclado numérico; entero sin decimales. Rango de referencia: 0–10. | `number` entero; no trunca ni redondea. |
| HU-05 / P-04 | Borramiento (`borramiento`) | Teclado numérico; entero sin decimales. Rango de referencia: 0–100. | `number` entero; no trunca ni redondea. |
| HU-05 / P-04 | Estado de las membranas (`membranas`) | Lista desplegable de selección única: Íntegras, Rotas. | `string` de la opción documentada; las opcionales se pueden limpiar a `null` mediante «Limpiar selección». |

## HU-03 y valores derivados

- HU-03 muestra ingreso en DD/MM/AAAA HH:mm, edad en años, edad gestacional como semanas+días y fase calculada. No solicita nombres ni documentos.
- El cierre conocido usa calendario y hora para parto vaginal, cesárea o remisión; entrega `at` como ISO con zona. «Se desconoce» conserva el cierre sin exigir fecha. Se mantienen las validaciones de fecha no futura de `visit-lifecycle.ts`.
- Elegibilidad, edad, tipo de paciente, paridad, IMC y fase siguen calculados por las reglas existentes; no se convierten en campos editables.
- P-05 y P-06 son pasos intermedios del recorrido a HU-05: conservan listas, booleanos y lógica clínica. El control numérico compartido preserva igualmente sus tipos.

## Decisiones y compatibilidad

- Los decimales se conservan como texto solo mientras se escriben. Antes de llamar al guardado se convierten a números finitos; entradas incompletas, notación científica, fracciones en enteros y precisión excesiva muestran un error al lado del campo. No se redondean ni se pierden datos silenciosamente.
- El formato se valida en la interfaz. Rangos clínicos, confirmaciones de valores fuera del rango, reglas cruzadas y alertas permanecen bajo el motor vigente. Un rango de referencia mostrado no sustituye el flujo documentado de confirmación.
- Nacimiento permanece como fecha sin hora. Ingreso y desenlace incluyen segundos y zona horaria; así el motor usa el día local correcto para la edad. Los ISO previamente guardados con Z siguen siendo aceptados. Una fecha sin hora o de calendario imposible no se presenta como un instante válido.
- El Word contiene «Membranas obligatorio» en la tabla 6 y, en las respuestas de HU-02, permite continuar y completar después. Se conserva esta aclaración del cliente, coincidente con PRD HU-05 y el motor: membranas opcional, solo Íntegras / Rotas. No se añade «Trabajo de parto confirmado» a P-04: pertenece a la clasificación posterior según el flujo vigente.
- El borramiento admite todo entero de 0 a 100. Las bandas sugeridas de Bishop siguen siendo ayuda; no se elige automáticamente un porcentaje dentro de una banda.
- No requiere migración de visitas ni cambios de backend. `Back_FVL_AP_Atenciones/src/contracts/attention-operation.ts` valida el sobre de sincronización y los bloques protegidos; la captura conserva claves, tipos JSON y perfil de transporte. `capturedAt` no cambia. La revisión no certifica un E2E contra SQL Server o en dispositivo.

## Archivos de implementación

- `presentation/clinical-number.ts`: lectura y ayuda de enteros/decimales.
- `presentation/visit-step-form.tsx`: controles, casillas, mensajes de formato y normalización antes de guardar.
- `presentation/date-only.ts` y `date-only-field.tsx`: formatos visibles, ISO local y selectores Android/iOS.
- `presentation/visit-closure-controls.tsx`: selector de desenlace conocido.
- `infrastructure/rules-adapter.ts`: exposición tipada de rango y precisión existentes, sin modificar el motor.

## Verificación ejecutada

- 87 pruebas móviles en 7 suites, con TZ=America/Bogota: formularios, reglas, persistencia SQLite, recorrido integrado HU-01 a HU-05 y ciclo de cierre. Todas correctas.
- Compilación de Back_FVL_AP_Atenciones y 3 pruebas del contrato del sobre: correctas.
- TypeScript móvil y ESLint de archivos modificados: correctos.
- Selectores Android e iOS verificados con pruebas de componentes; no equivale a un E2E físico en ambas plataformas.


## Corrección de presentación solicitada por el cliente

Los campos con formato Lista usan el selector desplegable existente del proyecto. Presentación fetal muestra Cefálica (de cabeza), Podálica (de nalgas o pies) y Transversa (atravesado), pero guarda solo Cefálica, Podálica o Transversa, como espera el motor. Membranas usa otra lista, con Íntegras o Rotas; conserva la aclaración de opcionalidad de FVL documentada arriba. Los selectores de los pasos intermedios de bienestar fetal usan el mismo control.

Todos los campos booleanos del formulario AP muestran Sí y No como dos casillas con selección exclusiva. Elegir Sí guarda `true`; elegir No guarda `false`, incluso al pulsar No dos veces. No se selecciona No por defecto: la ausencia de una respuesta continúa diferenciándose de una respuesta negativa. Esta convención incluye embarazo gemelar, cesárea previa, tamizajes y las excepciones de medición. Peso, talla y SpO2 se limpian solo al responder Sí a su excepción; sus valores disponibles se conservan en los demás casos. Los controles reflejan el patrón visual aportado por el cliente sin enviar arrays ni cadenas Sí/No al servidor.

Verificación de esta corrección: 97 pruebas móviles en 7 suites correctas, incluidos formularios, motor clínico, recorrido HU-01 a HU-05 y recuperación SQLite. TypeScript y ESLint correctos. E2E backend local con servicios Docker y SQL Server correcto: registro, login, recursos de prueba, cuatro escrituras de eventos de HU-01/02/04/05, consulta/retoma HU-03, recuperación de booleanos true/false y listas canónicas, idempotencia, aislamiento por usuario y revocación. Se usan cuentas y datos sintéticos; no equivale a homologación institucional ni a una prueba completa sobre dispositivo físico.

Archivos adicionales: `src/features/authentication/presentation/components/select-field.tsx` añade un identificador opcional para comprobar el selector en los tests; `../../Back_FVL_AP_Atenciones/tests/http/attention.test.ts` y `../../scripts/test-ap-backend-e2e.mjs` verifican preservación del contenido protegido. El contrato backend existente ya conserva los tipos de captura: no necesitó modificación funcional o de esquema SQL. Su README documenta esa responsabilidad.


Comprobaciones adicionales de la corrección de listas y booleanos: 46 pruebas de regresión de registro móvil y 12 pruebas HTTP de Atenciones correctas. No hubo cambios de runtime en el backend: solo documentación y una prueba HTTP de conservación del snapshot, además de la ampliación del E2E SQL del workspace. La versión móvil se sirve en el dev client conectado a Metro y al backend Docker local; el recorrido completo en el teléfono sigue siendo una comprobación distinta del recorrido automatizado de formularios y SQLite.


## DANE: reutilización de la lista preparada y carga del selector

Se comprobó en la SQLite del teléfono `co.fvl.app`, base `fvl-reference-catalogs.db`, tabla `dane_catalog_v1`, una copia persistente de 33 departamentos y 1.120 municipios para `http://localhost:4320/backend/dev/v1`. En el tramo observado del registro de Metro no aparecieron nuevas descargas de catálogos. La copia ya existía; se encontró preparación repetida de las opciones al montar admisión.

`presentation/municipality-options.ts` conserva las etiquetas y la lista ordenada por identidad del snapshot en una caché débil en memoria. La ordenación usa un único `Intl.Collator`, en lugar de invocar `localeCompare` en cada comparación. Al volver a admisión con el mismo catálogo, se reutiliza la misma lista sin reconstruir etiquetas ni volver a ordenarlas. Un snapshot nuevo regenera las opciones; no se modifica el valor de municipio guardado.

El selector compartido monta su modal solo cuando se abre. El índice de búsqueda normalizado también se guarda por snapshot y se reutiliza entre aperturas. La lista virtualizada renderiza inicialmente 12 filas, con lotes de 12 y una ventana de 5 pantallas. Búsqueda y selección siguen usando el catálogo completo, sin truncarlo a los primeros 12 municipios. Las entradas de formulario con el selector cerrado no construyen ni renderizan su hoja de opciones.

La política de red sigue siendo una descarga exitosa por catálogo y origen: se reutiliza memoria y, tras reiniciar, SQLite. Solo una carga inicial fallida, la falta de una copia válida, un cambio de origen o el borrado de datos de la app pueden requerir otra descarga. La optimización del selector no invalida la copia existente ni cambia las reglas clínicas.

Pruebas específicas: 1.120 municipios guardados en SQLite real, cierre de conexión y nueva instancia sin llamadas HTTP adicionales; llamadas concurrentes con una sola descarga; diez preparaciones de admisión que reutilizan las mismas opciones sin volver a leer nombres; aperturas repetidas que no normalizan otra vez los 1.120 nombres; modal sin montar al entrar o editar con el selector cerrado. La ausencia de bloqueo en una prueba física prolongada es una comprobación adicional a estas pruebas automatizadas.


## Navegación hacia pasos anteriores de la visita

Los controles de regreso de la cabecera y del pie de `VisitScreen` regresaban directamente al historial de rutas (`router.back()`), aunque los pasos de ingreso se presentan dentro de una sola ruta. Ahora usan el paso mostrado para navegar internamente por Elegibilidad → Admisión → Signos vitales → Bienestar fetal → Tamizaje → Evaluación ginecológica. Desde el primer paso, «Atrás» conserva la salida normal de la visita. Expo Router `usePreventRemove` aplica la misma lógica a GO_BACK/POP del sistema; las sustituciones de ruta de sesión pueden continuar.

Durante el ingreso inicial en curso, «Atrás» abre los pasos anteriores para editar los datos y «Guardar y continuar» valida y registra la corrección. Los borradores de cada etapa se conservan en memoria. Las etapas de un ingreso ya completado o de una emergencia conservan la navegación de consulta. La consulta por sí sola no modifica la revisión ni genera operaciones de sincronización.

Archivos: `src/features/atencion-parto/presentation/visit-screen.tsx` y `visit-step-form.tsx`. Pruebas: `tests/features/atencion-parto/presentation/visit-navigation.test.tsx`. Resultado: 107 pruebas en 9 suites correctas, incluyendo los formularios HU-01 a HU-05, reglas, SQLite, ciclo de cierre y ocho casos nuevos de navegación, borradores, regreso del sistema, consulta tras completar HU-05 y ramas de emergencia. No se necesita migración SQL ni modificación del backend: la navegación de consulta no genera operaciones de guardado.

El texto final del botón de regreso es «Atrás», según la última indicación del usuario.

Comprobación final de navegación: nueve pruebas específicas correctas, incluyendo la salida a visitas activas si no existe historial de rutas. Esto evita intentar GO_BACK sin una ruta anterior. Los botones muestran «Atrás».


## Edición al regresar durante una visita nueva

Mientras se diligencia el ingreso inicial, los pasos anteriores tienen controles editables y la misma acción «Guardar y continuar» que la captura ordinaria. El cursor persistido no se cambia al pulsar «Atrás». Al guardar se envían solo los campos del paso editado al servicio local, que valida la etapa solicitada, aplica el motor y guarda visita y evento en la misma transacción con control de revisión. El evento registra el `screenId` realmente corregido; no se suplanta el paso actual para guardar.

La corrección reanuda el flujo desde la siguiente etapa que determine el motor. Edad, elegibilidad, alertas y demás derivadas se recalculan. Los datos capturados de las etapas siguientes permanecen para validarlos de nuevo antes de completar HU-05. Una corrección no elegible sigue el resultado y cierre documentados; una entrada inválida conserva los datos previos y muestra los errores en el paso que se está editando. La interfaz preserva borradores por pantalla, separados de los campos de otras etapas, para no sobrescribir una corrección con valores antiguos ni perder lo escrito al navegar.

La operación permite corregir etapas anteriores de un ingreso no completado. Conserva las restricciones ya existentes para visitas cerradas, ingreso completado y emergencias abiertas; rechaza saltos a etapas futuras. No añade ni cambia reglas clínicas, tablas SQL o contratos HTTP del backend.

Archivos: `domain/intake-flow.ts`, `application/save-visit-step.ts`, `infrastructure/visit-services.ts`, `presentation/visit-screen.tsx` y `visit-step-form.tsx`. `authentication/session-state.ts` expone el acceso imperativo al mismo estado de sesión, para que el adaptador respete las fronteras entre capas sin importar directamente la presentación de otro módulo. Pruebas: `visit-navigation.test.tsx` y `hu-01-05-integrated.test.tsx`.

Resultado: 118 pruebas de formularios, navegación, servicios, reglas, SQLite y ciclo de cierre correctas. Incluye edición de admisión y elegibilidad, conservación de borradores, cambio de edad con reanudación tras reabrir SQLite, evento de corrección con etapa correcta, rechazo de fechas inválidas sin escritura y revalidación hasta HU-05. TypeScript y ESLint de los archivos modificados correctos. Esto cubre la integración local automatizada; no equivale a una prueba física completa de todos los escenarios.
