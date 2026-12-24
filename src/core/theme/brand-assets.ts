/**
 * Images of this app on the authentication screens and the main menu: partner logos, program
 * logo and app icon.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import type { ImageSourcePropType } from 'react-native';

export type BrandLogo = {
  readonly source: ImageSourcePropType;
  // Nombre que lee el lector de pantalla.
  readonly label: string;
  readonly width: number;
  readonly height: number;
};

export type BrandAssets = {
  readonly partnerLogos: readonly BrandLogo[];
  readonly programLogo: BrandLogo | null;
  readonly appIcon: BrandLogo | null;
};

// Logos extraídos del PDF de diseño de FVL, con transparencia.
// PENDIENTE: la ilustración de app-icon viene en baja resolución; reemplazarla por el original de FVL.
export const brandAssets: BrandAssets = {
  partnerLogos: [
    {
      source: require('../../../assets/brand/logo-fvl.png'),
      label: 'Fundación Valle del Lili',
      width: 150,
      height: 36,
    },
    {
      source: require('../../../assets/brand/logo-hospital-padrino.png'),
      label: 'Hospital Padrino',
      width: 142,
      height: 46,
    },
  ],
  programLogo: {
    source: require('../../../assets/brand/logo-clic.png'),
    label: 'CLIC, Comunidad de Liderazgo e Inteligencia Colectiva',
    width: 158,
    height: 95,
  },
  appIcon: {
    source: require('../../../assets/brand/app-icon.png'),
    label: 'Atención de Parto',
    width: 140,
    height: 140,
  },
};
