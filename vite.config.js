import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

const root = fileURLToPath(new URL('.', import.meta.url));

// Сборки (0.14.7): версия для тестировщиков — без инструментов разработчика; версия разработчика — с ними.
//   npm run build                 → dist/                  тестировщики: игра без меню «Разработчик»
//   npm run build:dev             → dist-dev/              разработчик: + отладка, тест боя, сброс, редактор
//   npm run build:standalone      → dist-standalone/       один HTML-файл, версия для тестировщиков
//   npm run build:standalone-dev  → dist-standalone-dev/   один HTML-файл, версия разработчика
// В версии для тестировщиков код инструментов вырезается при сборке (__DEV_TOOLS__ = false).
// version.json рядом с сайтом: игра раз в несколько минут сверяет с ним свою версию (окно «Доступно обновление»)
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const notes = JSON.parse(readFileSync(new URL('./release-notes.json', import.meta.url), 'utf8'));
const versionJson = () => ({ name: 'version-json', apply: 'build', generateBundle() {
  this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version: pkg.version, versions: notes.versions.slice(0, 8) }) });
} });

export default defineConfig(({ mode }) => {
  const standalone = mode.startsWith('standalone');
  const devTools = mode === 'development' || mode === 'dev' || mode === 'standalone-dev';
  const out = (standalone ? 'dist-standalone' : 'dist') + (devTools && mode !== 'development' ? '-dev' : '');
  return {
    base: './',
    define: { __DEV_TOOLS__: JSON.stringify(devTools), __APP_VERSION__: JSON.stringify(pkg.version) },
    // версия для тестировщиков: строки разметки с data-dev (меню «Разработчик», окно отладки) не попадают в сборку
    plugins: [...(devTools ? [] : [{ name: 'strip-dev', transformIndexHtml: (html) => html.split('\n').filter(l => !l.includes(' data-dev')).join('\n') }]), ...(standalone ? [viteSingleFile()] : [versionJson()])],
    build: standalone
      ? { outDir: out, emptyOutDir: true }
      : {
          outDir: out,
          emptyOutDir: true,
          chunkSizeWarningLimit: 1200,
          rollupOptions: {
            input: devTools ? { main: root + 'index.html', editor: root + 'editor/index.html' } : { main: root + 'index.html' }
          }
        },
    test: {
      include: ['tests/**/*.test.js'],
      environment: 'node'
    }
  };
});
