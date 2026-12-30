/* N1KURA LAB — scripts/build-genesis.mjs
 * Сборка автономной версии GENESIS ENGINE (все модули инлайнятся в один HTML).
 * Запуск: node scripts/build-genesis.mjs */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const root = new URL('../n1kura/labs/genesis/', import.meta.url);
const vendor = new URL('../n1kura/vendor/chart.umd.min.js', import.meta.url);
if (!existsSync(vendor)) {
  console.error('Нет n1kura/vendor/chart.umd.min.js — выполните один раз: node scripts/fetch-vendor.mjs');
  process.exit(1);
}

let html = readFileSync(new URL('index.html', root), 'utf8');

const css = readFileSync(new URL('css/style.css', root), 'utf8');
html = html.replace(
  '<link rel="stylesheet" href="css/style.css">',
  () => '<style>\n' + css + '\n</style>'
);

html = html.replace(/<script src="([^"]+)"><\/script>/g, (m, src) => {
  if (/^https?:/i.test(src)) return m;
  const code = readFileSync(new URL(src, root), 'utf8');
  return '<script>\n' + code + '\n</script>';
});

const out = new URL('../n1kura/labs/genesis/N1KURA_GENESIS.html', import.meta.url);
writeFileSync(out, html);
console.log('Собрано: ' + out.pathname + ' (' + (html.length / 1024).toFixed(0) + ' КБ)');
