/**
 * Design tokens for spacing, radius, typography and elevation.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */
import { Platform } from 'react-native';

/** Tokens from AP_Design_System_v2; the Android selected-tab color follows its mockup CSS. */
export const designTokens = {
  version: '2.0',
  brand: {
    primary: '#023739',
    accent: '#95D31D',
    background: '#EEF4F3',
    surface: '#FFFFFF',
    text: '#163C3D',
    muted: '#566D6D',
    border: '#DCE6E3',
    selectedSurface: '#C9E4D6',
  },
  semantic: {
    critical: '#B42337',
    criticalBackground: '#FFF0F1',
    warning: '#805500',
    warningBackground: '#FFF5DD',
    success: '#176342',
    successBackground: '#E9F6EE',
    info: '#215E83',
    infoBackground: '#EDF5FB',
  },
  typography: {
    heading: 'Aloevera-SemiBold',
    headingRegular: 'Aloevera-Regular',
    body: 'Gilroy-Regular',
    bodyBold: 'Gilroy-Bold',
    bodySize: Platform.OS === 'ios' ? 17 : 16,
    labelSize: 14,
    secondarySize: 12,
    headingMobile: 27,
  },
  space: { xxs: 4, xs: 8, sm: 12, md: 16, lg: 20, xl: 24, xxl: 32, xxxl: 40 },
  radius: {
    input: 10,
    button: Platform.OS === 'android' ? 24 : 13,
    card: 18,
    phone: 49,
  },
  control: { minHeight: 48, viewport: 390 },
  platform: {
    ios: { touchTarget: 44, bodySize: 17, buttonRadius: 13 },
    android: { touchTarget: 48, bodySize: 16, buttonRadius: 24 },
  },
} as const;
