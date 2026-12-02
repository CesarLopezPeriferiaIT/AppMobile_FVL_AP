/**
 * Provisional color palette estimated from the HemoCare/GESTApp reference.
 * Replace these values when the FVL brand manual arrives. The header
 * gradient is built from the same palette.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

export const colors = {
  primary: '#F25068',
  primaryDark: '#C8102E',
  accent: '#FBD9DE',
  background: '#F5F5F5',
  surface: '#FFFFFF',
  text: '#1C1B1F',
  textSecondary: '#6B6B6B',
  onPrimary: '#FFFFFF',
  shadow: '#000000',
  // PENDIENTE: los de abajo se muestrearon de las capturas del Figma de Control Prenatal (login y PIN);
  // son marcadores hasta tener el hex exacto del Figma.
  authBackground: '#F8F9FA',
  authAction: '#023739',
  authOnAction: '#FFFFFF',
  authText: '#212529',
  authPlaceholder: '#6C757D',
  authOutline: '#E9ECEF',
  authVersion: '#077276',
  // El Figma usa #E53935 en el login y #FD0B16 en el PIN; se unifica en uno hasta confirmarlo.
  authError: '#E53935',
  // PENDIENTE: rojo del error del PIN y raya de las casillas vacías, muestreados del Figma.
  authPinError: '#FD0B16',
  authPinPlaceholder: '#B5BABE',
  // PENDIENTE: muestreados del menú principal del Figma (degradado del botón de emergencia y su aro).
  // La barra de pestañas usa authVersion (activa) y authText (inactiva), que coinciden con la captura.
  emergency: '#E80A14',
  emergencyDark: '#710207',
  emergencyRing: '#D8DCE0',
  emergencyRingDark: '#ADB5BD',
} as const;

export const headerGradient = {
  colors: [colors.primary, colors.primaryDark],
  locations: [0, 0.55],
} as const;
