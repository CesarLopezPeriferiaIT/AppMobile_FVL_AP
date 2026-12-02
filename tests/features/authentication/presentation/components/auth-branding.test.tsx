/**
 * Render tests for the brand pieces of the authentication screens once the app
 * provides its logos and icon, and for the version label.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

import { render, screen } from '@testing-library/react-native';

import { toVersionLabel } from '../../../../../src/features/authentication/presentation/app-version';
import {
  AppIcon,
  LoginBranding,
} from '../../../../../src/features/authentication/presentation/components/auth-branding';

jest.mock('../../../../../src/core/theme/brand-assets', () => ({
  brandAssets: {
    partnerLogos: [
      { source: 1, label: 'Fundación Valle del Lili', width: 136, height: 32 },
      { source: 2, label: 'Hospital Padrino', width: 128, height: 40 },
    ],
    programLogo: { source: 3, label: 'CLIC', width: 152, height: 88 },
    appIcon: { source: 4, label: 'Control Prenatal', width: 120, height: 120 },
  },
}));

jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: {} } }));

describe('auth branding', () => {
  it('shows every logo the app provides, in order, with its name', async () => {
    await render(<LoginBranding />);
    const names = screen
      .getAllByRole('image')
      .map((image) => String(image.props.accessibilityLabel));
    expect(names).toEqual([
      'Fundación Valle del Lili',
      'Hospital Padrino',
      'CLIC',
      'Control Prenatal',
    ]);
  });

  it('hides the version label when the build has no version', async () => {
    await render(<LoginBranding />);
    expect(screen.queryByText(/Versión/)).toBeNull();
  });

  it('uses the app icon instead of the generic icon', async () => {
    await render(<AppIcon />);
    expect(screen.getByLabelText('Control Prenatal')).toBeTruthy();
  });

  it('builds the version label with the release stage', () => {
    expect(toVersionLabel('2.0.1')).toBe('Versión 2.0.1 (Beta)');
    expect(toVersionLabel(undefined)).toBeNull();
  });
});
