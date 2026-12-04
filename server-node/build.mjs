// Сборка игрового сервера в один файл (для DoomCity Server Manager): движок правил, данные оригинала, pg и ws —
// всё внутри dist/doomcity-game-server.mjs, папка node_modules на компьютере сервера не нужна.
import { build } from 'esbuild';
await build({
  entryPoints: ['src/server.js'], outfile: 'dist/doomcity-game-server.mjs',
  bundle: true, platform: 'node', format: 'esm', target: 'node20', minify: false, legalComments: 'none',
  external: ['pg-native'],   // необязательная нативная часть pg — не используется
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  logLevel: 'info',
});
