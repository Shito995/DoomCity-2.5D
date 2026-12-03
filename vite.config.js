import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));

// Две сборки:
//   npm run build             → dist/            (обычный сайт: игра + редактор, для GitHub Pages)
//   npm run build:standalone  → dist-standalone/ (один автономный index.html для телефона)
export default defineConfig(({ mode }) => {
  const standalone = mode === 'standalone';
  return {
    base: './',
    plugins: standalone ? [viteSingleFile()] : [],
    build: standalone
      ? { outDir: 'dist-standalone', emptyOutDir: true }
      : {
          outDir: 'dist',
          emptyOutDir: true,
          chunkSizeWarningLimit: 1200,
          rollupOptions: {
            input: {
              main: root + 'index.html',
              editor: root + 'editor/index.html'
            }
          }
        },
    test: {
      include: ['tests/**/*.test.js'],
      environment: 'node'
    }
  };
});
