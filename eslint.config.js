/**
 * ESLint configuration: Expo rules plus the FVL V1.0.7 restrictions
 * (no any, no classes, no console) and Prettier formatting.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const prettierRecommended = require('eslint-plugin-prettier/recommended');

const NO_CLASSES = 'El manual FVL exige estilo funcional: usa funciones y objetos, no clases.';

const FEATURE = './src/features/*';

// Límites entre capas: cada zona lista de dónde NO puede importar su `target`.
const LAYER_BOUNDARIES = [
  {
    target: `${FEATURE}/domain/**`,
    from: [
      `${FEATURE}/application/**`,
      `${FEATURE}/infrastructure/**`,
      `${FEATURE}/presentation/**`,
      './src/core/**',
      './src/shared/**',
      './src/types/**',
      './app/**',
    ],
    message: 'domain solo puede importar domain.',
  },
  {
    target: `${FEATURE}/application/**`,
    from: [
      `${FEATURE}/infrastructure/**`,
      `${FEATURE}/presentation/**`,
      './src/shared/**',
      './app/**',
    ],
    message: 'application no puede importar infrastructure, presentation, shared ni app.',
  },
  {
    target: `${FEATURE}/infrastructure/**`,
    from: [`${FEATURE}/presentation/**`, './src/shared/**', './app/**'],
    message: 'infrastructure no puede importar presentation, shared ni app.',
  },
  {
    target: './src/core/**',
    from: ['./src/features/**', './src/shared/**', './app/**'],
    message: 'core no puede importar features, shared ni app.',
  },
];

module.exports = defineConfig([
  expoConfig,
  prettierRecommended,
  {
    // Windows (CRLF) y Unix (LF) deben validar sin reescribir los finales de línea del checkout.
    rules: {
      'prettier/prettier': ['error', { endOfLine: 'auto' }],
    },
  },
  {
    ignores: ['dist/*', 'ios/*', 'android/*', 'coverage/*', '.expo/*'],
  },
  {
    files: ['**/*.ts', '**/*.tsx'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },
  {
    rules: {
      'no-console': 'error',
      'no-restricted-syntax': [
        'error',
        { selector: 'ClassDeclaration', message: NO_CLASSES },
        { selector: 'ClassExpression', message: NO_CLASSES },
      ],
      'import/no-restricted-paths': ['error', { zones: LAYER_BOUNDARIES }],
    },
  },
  {
    // Las reglas puras no dependen de librerías: solo imports relativos (que la zona anterior limita a domain).
    files: ['src/features/*/domain/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^[^.]',
              message: 'domain no puede importar paquetes externos (React, Expo, axios…).',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/core/network/http-log.ts'],
    rules: {
      'no-console': 'off',
    },
  },
]);
