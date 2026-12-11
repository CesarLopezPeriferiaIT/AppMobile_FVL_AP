# Opción Inicio en HU-01 a HU-05

Cambio en `feature/ap-HU01_HU05`: `visit-screen.tsx` reutiliza exactamente `goHome`, texto, ruta `/dashboard`, testID y botón de `feature/ap-HU06_HU11`. Conserva Atrás, bloquea salida durante guardado y confirma antes de descartar borradores. No cierra la visita ni cambia reglas clínicas.

La rama tenía referencias indefinidas en `rules-adapter.ts`: se restauraron las declaraciones existentes en su implementación histórica (8effa7d), los mensajes y el tipado de alertas/conductas. Se conserva la política previa de umbral pendiente; no se incorporó la clasificación ni captura adicional de HU06–11. Una expectativa de la prueba integrada esperaba continuar a P-07, aunque esta rama termina en P-04; se ajustó al límite de HU01–05.

Verificación: las suites de navegación y captura integrada HU01–05 pasan (28 pruebas). TypeScript pasa. ESLint sin errores; conserva dos advertencias previas de estado de preparación de traslado sin uso. La suite del adaptador tiene cuatro discrepancias previas con escenarios de HU06–11 (retorno de prolapso, prefijo de mensaje, transición a P-07 y finalización de clasificación); no se declara toda la rama validada ni se alteraron esas rutas para resolver una solicitud de navegación.

## Preparación del merge

Se simuló el merge del archivo de pantalla contra `feature/ap-HU06_HU11` con `git merge-file`, normalizando CRLF/LF en copias temporales, sin cambiar ramas ni crear commits. La función `goHome` es idéntica y no entra en conflicto. Hay un conflicto en el import de react-native-paper: la rama HU01–05 aún usa TextInput, la rama HU06–11 lo sustituyó por el control nativo de fecha. Al integrar hacia HU06–11, conservar el import sin TextInput si no quedan usos; si se preserva la pantalla antigua, conservarlo. No reemplazar toda la pantalla ni perder los controles y protocolos de HU06–11. Las nuevas pruebas de Inicio en visit-navigation se mantienen separadas de las de HU06–11.

No se realizaron commits, push ni merge real. No se modificaron backend, variables de ambiente ni datos del teléfono.
