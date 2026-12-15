# Revisión de merge y captura de HU-06 a HU-11

> **Nota de renumeración (2026-12-15).** Revisión histórica: conserva la numeración vigente en su fecha (HU-05 evaluación ginecológica, HU-06 bienestar fetal, HU-07 tamizaje). Hoy HU-05 es Bienestar fetal (P-05), HU-06 Tamizaje de emergencias (P-06) y HU-07 Evaluación ginecológica (P-04). Equivalencia: `../../aidlc-docs/inception/requirements/hu-renumeracion-20261215.md`.

Fecha: 2026-12-09. Repositorio móvil: `feature/ap-HU06_HU11`, merge `e924069`. Los repositorios `Back_FVL_Login`, `Back_FVL_AP_Atenciones`, `Back_FVL_AP_ReglasClinicas` y `Back_FVL_AP_Contenidos` también se encontraron en esa rama. El árbol móvil estaba limpio al comenzar. No se hizo commit ni push.

## Fuente y respaldo

La fuente de captura elegida expresamente por el usuario es `../../Variables clínicas · Aplicación atención del parto (versión 3).docx`, secciones 4–7 y anexo de remisión. Presentación: `../../AP_Design_System_v2/AP_design_tokens_v2.json`. El respaldo de reglas y documentos anteriores está en `../../backups/HU06_HU11-merge-v3-before-20261209-150441/`. El DOCX original no se modifica.

## Fallos encontrados tras el merge

- El adaptador de reglas tenía 15 errores TypeScript: faltaban declaraciones de gates y mensajes y tipos de `conductas`/códigos de alerta.
- P-04 volvió a marcar el ingreso como completado y se perdió la ruta a P-07, aunque la regresión del segundo incremento ya esperaba clasificación.
- La categoría fetal se ocultaba detrás de un texto de cálculo pendiente, contradiciendo v3: es una lista obligatoria seleccionada por el profesional.
- P-07 no estaba en el conjunto de destinos permitidos y se habían perdido la presentación de resultado/conductas y la preparación de traslado P-25.
- Las fechas de traslado aún usaban texto técnico ISO y faltaban dolor abdominal y Rh de la sección A de v3.
- El criterio único Sí/No de remisión no representaba los cuatro grupos de selección múltiple del anexo.

## Resultado por historia

| HU | Controles y comportamiento actuales | Datos y validación |
| --- | --- | --- |
| HU-06 / P-05 | FCF con teclado entero; listas de variabilidad, aceleraciones, desaceleraciones y categoría. Categoría obligatoria: I, II, III o Sin monitoría (solo auscultación). Las bandas de variabilidad se muestran en las etiquetas. | FCF 50–220; referencia basal 110–160. Se conservan las cadenas canónicas. No se calcula categoría a partir de FCF, variabilidad o desaceleraciones. |
| HU-07 / P-06 | Sí/No en casillas de selección exclusiva. Dos negativos llevan a P-04. Prolapso positivo abre P-22; al descartarlo vuelve al tamizaje sin inventar la respuesta de sangrado. | Sangrado positivo en una visita que pasó la elegibilidad AP abre P-09. Esto cubre el ingreso desde 37+0, no decide 20 frente a 24 semanas fuera de ese recorrido. Un doble positivo no escoge prioridad automática. |
| HU-08 / P-07 | Cuatro grupos plegables de selección múltiple, cada uno con Ninguno; criterios automáticos del anexo. Resultado y conductas en tarjetas semánticas, con texto además del color. | Debe existir al menos una elección o Ninguno por grupo. Auto: partos ≥4, IMC >30, edad <15 o >38. Fuente: anexo v3. Criterio calculado no puede desmarcarse con Ninguno. En P-03 el IMC no genera por sí solo una remisión; se reutiliza en P-07 según el anexo. |
| HU-09 / P-09 | Protocolo con instrucciones ordenadas, hora de apertura local y precaución previa al examen. No exige un checklist ABC como condición para preparar el traslado. | Abrir o leer el protocolo no declara acciones clínicas realizadas ni llamadas externas. La hora corresponde al registro de apertura en la app. |
| HU-10 / P-09 | Ecografía en lista; dolor abdominal opcional como booleano Sí/No. Texto de precaución y causas posibles. | No se infiere un diagnóstico de dolor/tono ni se agrega un algoritmo que no esté definido. Se conserva la precaución de placenta previa y la aclaración del equipo para abruptio. |
| HU-11 / P-09 y preparación de remisión | Rh opcional en lista Positivo / Negativo / Desconocido. Fecha/hora nativa, visible DD/MM/AAAA HH:mm, guardada ISO con zona. Registrar traslado abre preparación; la confirmación explícita registra el cierre. | Rh Negativo muestra MSG-12. Preparar no cierra; la fecha no puede ser futura. Al confirmar, `hora_salida_traslado` y `fecha_hora_remision` conservan el mismo instante. |

## Decisiones de compatibilidad

- Las preguntas Sí/No guardan booleanos; las selecciones de listas guardan sus cadenas canónicas. Los criterios múltiples se representan mediante indicadores booleanos, sin introducir arrays ni cambiar `Capture` o el sobre de sincronización U-04.
- Para registros anteriores sin detalle de grupos se conserva la compatibilidad con el indicador agregado `criterio_remision`; la nueva captura exige completar los cuatro grupos. Los campos añadidos son opcionales en el esquema del motor para permitir leer registros antiguos.
- Continúan «Atrás», borradores por etapa, edición durante el ingreso no completado, control de revisión, SQLite transaccional y caché DANE de la primera descarga. No se reabren implícitamente episodios históricos ya completados o cerrados.
- La continuidad normal queda P-01 → P-02 → P-03 → P-05 → P-06 → P-04 → P-07. La captura de HU-01 a HU-05 conserva los datos y llega a su siguiente etapa. P-07 no abre automáticamente HU-17 ni otro incremento.
- AP-017 se corrige conforme al operador OR de v3: TAS ≥160 o TAD ≥110 produce Rojo. Se mantienen identificadores de reglas y se regenera la demo local con el mismo candidato JSON.
- No se añadieron permisos por rol o sede, endpoints, tablas SQL, migraciones, variables de ambiente ni dependencias nativas. No se cambió el perfil de cifrado/transporte ni la política de confianza de recursos.
- No se publicó ni firmó una versión remota de reglas. El candidato local y la demo se actualizaron; su publicación institucional debe registrar la versión y el digest correspondientes.

## Archivos modificados

**AppMobile_FVL_AP:**

- `src/features/atencion-parto/infrastructure/rules-adapter.ts`: reparación del merge, categoría manual, rutas, grupos, mensajes y conductas.
- `src/features/atencion-parto/domain/intake-flow.ts`: continuidad a clasificación.
- `src/features/atencion-parto/domain/referral-criteria.ts`: anexo v3, selección explícita, agregación y criterios automáticos.
- `src/features/atencion-parto/presentation/visit-step-form.tsx`: formatos reutilizados, categoría, grupos y fechas nativas.
- `src/features/atencion-parto/presentation/referral-criteria-fields.tsx`: grupos plegables y casillas con el DS v2.
- `src/features/atencion-parto/presentation/visit-screen.tsx`: clasificación, protocolo, preparación/confirmación de traslado y resumen con etiquetas legibles.
- `src/features/atencion-parto/application/visit-lifecycle.ts`: coherencia entre las dos fechas del cierre por remisión.
- Pruebas de dominio, adaptador, navegación, formularios HU-06/HU-11 y recorrido integrado con SQLite.

**Workspace y documentación:**

- `../../motor_reglas_ap/reglas/reglas_ap.json`: campos opcionales de v3, metadatos de grupos, AP-017 y retorno AP-051. `tests/motor.test.js` y artefactos regenerados mediante `node scripts/generar.js`.
- `../../PRD.md`, `../../AP_analisis_funcional-v3.md` y `.html`: se aclara captura manual de HU-06 y Rh; el HTML conserva su plantilla visual. El PRD aclara la separación entre el aviso IMC de HU-04 y el criterio del anexo en HU-08.
- `../../aidlc-docs/construction/hu-06-11/functional-design/clinical-decision-disposition.md`: disposiciones actualizadas frente a v3.
- Resumen de implementación HU-06/HU-11, estado y auditoría AI-DLC: se registra la revisión sin declarar aceptación institucional u Operations cerradas.

## Verificación ejecutada

| Comprobación | Resultado |
| --- | --- |
| Móvil, suite completa | 1.257 pruebas / 95 suites correctas. |
| Atención al Parto, dirigida | 180 pruebas / 15 suites correctas; incluye regresión de HU-01 a HU-05, corrección de etapas, recuperación SQLite y nueva captura. |
| Motor local | 106 pruebas correctas, incluida equivalencia entre JSON y demo. |
| TypeScript móvil y ESLint dirigido | Correctos. |
| Back_FVL_AP_Atenciones | Build y 43 pruebas correctos. |
| Back_FVL_AP_ReglasClinicas | Build y 18 pruebas correctos. |
| Back_FVL_AP_Contenidos | Build y 28 pruebas correctos. |
| Back_FVL_Login | Compilación correcta. |
| E2E backend Docker y SQL Server | Registro/login, sesión, DANE, recursos técnicos, escritura/recuperación de visitas, aislamiento, revocación e idempotencia correctos con datos de prueba. No equivale al E2E físico de HU-06 a HU-11. |

## Límites específicos

- La fuente no define prioridad única para el doble positivo de emergencias: se mantienen ambos hallazgos y el gate correspondiente.
- El anexo incluye referencias de anemia <11 g/dL y una precisión <10 para nivel I. Se registra el criterio profesional; no se calcula anemia automáticamente ni se decide ese límite sin definición adicional.
- Se usan las referencias de captura v3; una publicación clínica institucional, directorio telefónico y las integraciones externas requieren los artefactos correspondientes. No se inventó un contacto ni se efectuaron llamadas.
- Las pruebas de componentes Android/iOS y el E2E local no acreditan homologación clínica ni una prueba física completa de todos los escenarios. La instalación móvil se informa por separado al completar la carga en el dispositivo.


## Artefacto y revisión final

La exportación Android se genera en `../../outputs/AP_HU06_HU11_android/`, con fuentes y recursos de marca del proyecto. La copia de compilación corta `C:/fvlap` se sincronizó con la rama revisada; `package.json` y `package-lock.json` son semánticamente equivalentes al repositorio, por lo que no se agregaron dependencias nativas. El dispositivo dejó de aparecer en ADB durante esta revisión; no se informa una instalación física nueva como realizada.

Después de la suite completa se ejecutaron nuevamente 33 pruebas de navegación, formularios e integración SQLite con el último ajuste de presentación de los grupos. Las instrucciones del protocolo se presentan antes de sus campos de captura, respetando el orden de v3. TypeScript y ESLint se vuelven a comprobar para el ajuste final de orden visual.


## Corrección de cierre por remisión — 10 de diciembre de 2026

En el celular se observó simultáneamente el estado «Cierre guardado en este dispositivo. Pendiente de sincronizar», el aviso de emergencia abierta y el botón «Registrar remisión y cerrar». La pantalla no excluía las visitas cerradas del bloque de cierre de emergencia. Al reintentar sobre una visita ya cerrada, el dominio rechaza la operación (VISIT_ALREADY_CLOSED) y la pantalla mostraba un error genérico.

Cambios: `src/features/atencion-parto/presentation/visit-screen.tsx` oculta los controles de remisión en visitas cerradas; el manejador comprueba `visit.closed` y utiliza el bloqueo inmediato `saving.current` para evitar envíos simultáneos. Se conserva la prohibición de reabrir y de duplicar cierres del dominio. No se modificaron contratos, backend, base de datos ni datos existentes.

Regresión: `tests/features/atencion-parto/presentation/hu-06-11.test.tsx` verifica que tras confirmar la remisión desaparecen sus controles y que al reabrir visitas cerradas de hemorragia o prolapso no se ofrece otro cierre ni el mensaje de emergencia activa. Pasaron 23 pruebas en las suites de HU06–11, ciclo de vida y navegación. TypeScript, ESLint de los archivos modificados y `git diff --check` pasaron.

Despliegue: archivo móvil sincronizado a `C:\fvlap` y recarga solicitada al cliente Android por Metro; el bundle Android se regeneró correctamente. La observación previa confirma el cierre local; no acredita por sí sola su recepción por el backend. No se ejecutó una nueva remisión clínica real ni se eliminaron visitas del dispositivo.


## Navegación al inicio — 10 de diciembre de 2026

Se añadió el botón visible «Inicio» en la barra superior de `visit-screen.tsx`, disponible durante el flujo. Navega a `/dashboard` y mantiene «Atrás» para recorrer los pasos. No cierra ni sincroniza automáticamente la visita. Los registros guardados permanecen en SQLite. Si existen borradores en memoria o cambios sin confirmar en la hora del traslado, solicita confirmación: cancelar permite seguir editando; salir descarta exclusivamente esos cambios no guardados. No se persisten borradores incompletos como registros clínicos válidos. Mientras se guarda, el botón está deshabilitado.

Verificación: 21 pruebas de presentación y navegación aprobadas, incluida salida sin cerrar la visita y confirmación/cancelación ante cambios sin guardar. TypeScript, ESLint y comprobación de diferencias aprobados. Actualización de código sincronizada al proyecto Android servido por Metro en `C:\fvlap`.
