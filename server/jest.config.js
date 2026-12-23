export default {
  testEnvironment: 'node',
  testMatch: ['**/tests/**/*.test.js'],
  extensionsToTreatAsEsm: ['.ts'],
  transform: { '^.+\\.ts$': ['@swc/jest', { jsc: { target: 'es2022' } }] },
  // Source imports use the emitted ".js" names; map them back to the .ts files.
  moduleNameMapper: { '^(\\.{1,2}/.*)\\.js$': '$1' },
  testTimeout: 30000,
  clearMocks: true
};
