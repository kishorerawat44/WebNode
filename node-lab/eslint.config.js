import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// Mirrors the NODEWEB root ESLint rules so lab code also passes the root `eslint .`.
export default tseslint.config(
  { ignores: ['dist/', 'node_modules/', '.test-results.json'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.browser, ...globals.node },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/consistent-type-imports': ['error', { prefer: 'type-imports' }],
      'no-console': ['warn', { allow: ['warn', 'error', 'info'] }],
    },
  },
  {
    files: ['**/*.test.ts', 'tools/**/*.ts', 'integration/**/*.ts'],
    rules: { 'no-console': 'off' },
  },
);
