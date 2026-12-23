/**
 * Design system guard: token values match the FVL design PDF, text pairs meet WCAG AA and no
 * component writes colors, fonts or measures outside the theme.
 *
 * @author Jhon E. Perez Y.
 * @version 1.0.0
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { colors, designTokens } from '../../../src/core/theme';

const ROOT = join(__dirname, '../../..');
const AA_TEXT = 4.5;

const componentFiles = (folder: string): string[] =>
  readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return componentFiles(path);
    return entry.name.endsWith('.tsx') ? [path] : [];
  });

const luminance = (hex: string): number => {
  const [red, green, blue] = [1, 3, 5]
    .map((start) => parseInt(hex.slice(start, start + 2), 16) / 255)
    .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};

const contrast = (first: string, second: string): number => {
  const [dark, light] = [luminance(first), luminance(second)].sort((a, b) => a - b);
  return (light + 0.05) / (dark + 0.05);
};

describe('FVL design system', () => {
  it('keeps the values measured on the design PDF', () => {
    expect(designTokens.brand).toMatchObject({
      primary: '#023739',
      secondary: '#00B57D',
      background: '#F8F8F8',
      surface: '#FFFFFF',
      text: '#121517',
      muted: '#3A434A',
      placeholder: '#6C7880',
      border: '#DCDEE0',
      disabledBackground: '#DCDEE0',
      disabledText: '#969FA6',
      inputDisabled: '#EFEFEF',
      focusRing: '#BFE9E7',
      errorBorder: '#DF4661',
      errorRing: '#F9D2D7',
      pinError: '#FD0B16',
    });
    expect(designTokens.semantic).toMatchObject({
      critical: '#AC2446',
      criticalBackground: '#FFF5F6',
      warning: '#923804',
      warningBackground: '#FFF5EB',
      success: '#036B41',
      successBackground: '#ECFFF5',
      info: '#001568',
      infoBackground: '#F0F3FF',
    });
    expect(designTokens.radius).toMatchObject({ input: 16, card: 16, button: 26, sheet: 24 });
    expect(designTokens.control).toMatchObject({ button: 52, input: 50, choice: 60, tabBar: 72 });
    expect(designTokens.typography).toMatchObject({ headingMobile: 24, bodySize: 16 });
  });

  it.each([
    ['text on background', colors.text, colors.background],
    ['secondary text on background', colors.textSecondary, colors.background],
    ['placeholder on input', colors.placeholder, colors.surface],
    ['primary button', colors.onPrimary, colors.primary],
    ['secondary button', colors.onSecondary, colors.secondary],
    ['emergency button', colors.onPrimary, colors.emergency],
    ['error on background', colors.critical, colors.background],
    ['critical notice', colors.criticalTitle, colors.criticalBackground],
    ['warning notice', colors.warning, colors.warningBackground],
    ['success notice', colors.success, colors.successBackground],
    ['info notice', colors.info, colors.infoBackground],
    ['version label', colors.authVersion, colors.background],
  ])('meets WCAG AA: %s', (_name, foreground, background) => {
    expect(contrast(foreground, background)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it('leaves no visual value written outside the theme', () => {
    const forbidden = [
      /#[0-9A-Fa-f]{3,8}\b['"]/,
      /rgba?\(/,
      /fontFamily: '/,
      /\b(?:fontSize|lineHeight|gap|rowGap|padding\w*|margin\w*|border\w*(?:Radius|Width)|min(?:Height|Width)|elevation|letterSpacing|fontWeight): -?['"]?[1-9]/,
      /(?<![\w])(?:height|width): [1-9]/,
    ];
    const offenders = [...componentFiles(join(ROOT, 'src')), ...componentFiles(join(ROOT, 'app'))]
      .flatMap((file) =>
        readFileSync(file, 'utf8')
          .split('\n')
          .map((line, index) => ({
            line: line.trim(),
            at: `${file.slice(ROOT.length)}:${index + 1}`,
          })),
      )
      .filter(({ line }) => !line.includes("'47%'") && forbidden.some((rule) => rule.test(line)))
      .map(({ line, at }) => `${at} ${line}`);
    expect(offenders).toEqual([]);
  });
});
