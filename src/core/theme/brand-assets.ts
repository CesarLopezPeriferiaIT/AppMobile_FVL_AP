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

// PENDIENTE: estos PNG son recortes de las capturas del Figma, en baja resolución, para ver el layout.
// Reemplazarlos por las exportaciones originales (@2x/@3x) con los mismos nombres.
export const brandAssets: BrandAssets = {
  partnerLogos: [
    {
      source: require('../../../assets/brand/logo-fvl.png'),
      label: 'Fundación Valle del Lili',
      width: 143,
      height: 43,
    },
    {
      source: require('../../../assets/brand/logo-hospital-padrino.png'),
      label: 'Hospital Padrino',
      width: 135,
      height: 50,
    },
  ],
  programLogo: {
    source: require('../../../assets/brand/logo-clic.png'),
    label: 'CLIC, Comunidad de Liderazgo e Inteligencia Colectiva',
    width: 162,
    height: 101,
  },
  appIcon: {
    source: require('../../../assets/brand/app-icon.png'),
    label: 'Atención de Parto',
    width: 134,
    height: 134,
  },
};
