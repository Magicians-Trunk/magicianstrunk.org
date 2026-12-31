import { createVitestConfig, nuxtTestProject, testSetup } from '@magicians/config/vitest';

export default createVitestConfig({
  test: {
    projects: [
      await nuxtTestProject({
        test: {
          name: 'site',
          // Nuxt loads from this folder, not the one Vitest runs from, so a run from the root finds it.
          environmentOptions: { nuxt: { rootDir: import.meta.dirname } },
          include: ['test/**/*.test.ts'],
          setupFiles: testSetup,
          environment: 'nuxt',
        },
      }),
    ],
    coverage: {
      include: ['*.ts'],
      exclude: [
        '**/*.test.ts',
        // The settings of the checks, which the tests run by and never load themselves.
        'vite.config.ts',
        'vitest.config.ts',
      ],
    },
  },
});
