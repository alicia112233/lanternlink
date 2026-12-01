import { build } from 'vite';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const here = import.meta.dirname;
const out = resolve(here, '.out', 'tests');
await build({
  configFile: false,
  plugins: [{
    name: 'test-client-stub',
    enforce: 'pre',
    resolveId(id) { if (id === '@devvit/web/client') return '\0test-client'; },
    load(id) {
      if (id === '\0test-client') return 'export const showLoginPrompt = () => {}; export const showToast = () => {};';
    },
  }],
  resolve: { alias: { '@devvit/web/server': resolve(here, 'mock-server.ts') } },
  build: {
    ssr: resolve(here, 'regression.test.ts'),
    outDir: out,
    emptyOutDir: true,
    rollupOptions: { output: { format: 'es', entryFileNames: 'regression.test.mjs' } },
  },
  ssr: { noExternal: ['@devvit/web'] },
});
const result = spawnSync(process.execPath, ['--test', resolve(out, 'regression.test.mjs')], { stdio: 'inherit' });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
