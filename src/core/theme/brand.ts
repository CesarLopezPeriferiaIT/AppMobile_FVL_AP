/**
 * Identity of this app (name, title, ids, native colors); with colors.ts and brand-assets.ts it
 * is what changes per FVL app.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

export const brand = {
  appName: 'FVL',
  // Título de la pantalla inicial y del menú principal.
  title: 'Atención de Parto App',
  slug: 'fvl-app',
  // Paquete de Android, bundle de iOS y esquema de enlaces (co.fvl.ap://). Definido el 2026-12-21.
  // Cambiarlo después de publicar invalida instalaciones y llaves del keychain.
  bundleId: 'co.fvl.ap',
  tagline: 'Tu cuenta, en un solo lugar y de forma segura.',
  // Nombre de MaterialCommunityIcons (@expo/vector-icons) que se muestra en la cabecera del login.
  headerIcon: 'heart-pulse',
  // Etapa que acompaña la versión en el login ("Versión x.y.z (Beta)"); la versión sale de app.config.ts.
  releaseStage: 'Beta',
  // Colores nativos que se pintan antes de cargar JavaScript (ícono adaptativo de Android y splash).
  androidIconBackground: '#F8F8F8',
  splashBackground: '#F8F8F8',
  // PENDIENTE de confirmar con el diseño y FVL: tiempo mínimo visible de la pantalla inicial.
  splashMinDurationMs: 1500,
} as const;
