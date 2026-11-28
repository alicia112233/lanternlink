import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { resolve } from 'node:path';

// Two builds from one config: `--mode client` (browser) and `--mode server` (node).
export default defineConfig(({ mode }) => {
    const here = resolve(import.meta.dirname);
    const out = resolve(here, '.out');
    if (mode === 'server') {
        return {
            resolve: { alias: { '@devvit/web/server': resolve(here, 'mock-server.ts') } },
            build: {
                ssr: resolve(here, 'dev-server.ts'),
                outDir: resolve(out, 'server'),
                emptyOutDir: true,
                rollupOptions: { output: { format: 'cjs', entryFileNames: 'dev-server.cjs' } },
            },
            ssr: { noExternal: ['@devvit/web'] },
        };
    }
    return {
        root: resolve(here, '../../src/client'),
        plugins: [react(), tailwind()],
        resolve: { alias: { '@devvit/web/client': resolve(here, 'mock-client.ts') } },
        build: {
            outDir: resolve(out, 'client'),
            emptyOutDir: true,
            rollupOptions: {
                input: {
                    splash: resolve(here, '../../src/client/splash.html'),
                    game: resolve(here, '../../src/client/game.html'),
                },
            },
        },
    };
});