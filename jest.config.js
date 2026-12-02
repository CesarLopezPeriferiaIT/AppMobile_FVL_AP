/**
 * Jest configuration (jest-expo preset). Coverage is measured only on the
 * layers without UI: core (except the visual theme) and the domain,
 * application and infrastructure layers of every feature.
 *
 * @author Juan David Romero
 * @version 1.0.0
 */

module.exports = {
  preset: 'jest-expo',
  testMatch: ['<rootDir>/tests/**/*.test.ts?(x)'],
  collectCoverageFrom: [
    'src/core/**/*.{ts,tsx}',
    'src/features/*/domain/**/*.{ts,tsx}',
    'src/features/*/application/**/*.{ts,tsx}',
    'src/features/*/infrastructure/**/*.{ts,tsx}',
    // El tema es configuración visual por app, sin lógica que probar.
    '!src/core/theme/**',
  ],
  coverageThreshold: {
    global: { statements: 80, branches: 80, functions: 80, lines: 80 },
  },
};
