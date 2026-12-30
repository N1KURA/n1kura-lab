/* N1KURA LAB — scripts/build-gravity.mjs
 * Сборка автономной версии GRAVITY LAB: все модули (CSS + JS + Chart.js)
 * инлайнятся в один HTML-файл. Исходники остаются модульными — это
 * дистрибутив «открыл файл и работает», не замена исходникам.
 * Запуск: node scripts/build-gravity.mjs */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const root = new URL('../n1kura/labs/gravity/', import.meta.url);
const vendor = new URL('../n1kura/vendor/chart.umd.min.js', import.meta.url);
if (!existsSync(vendor)) {
  console.error('Нет n1kura/vendor/chart.umd.min.js — выполните один раз: node scripts/fetch-vendor.mjs');
  process.exit(1);
}

let html = readFileSync(new URL('index.html', root), 'utf8');

// CSS → <style>
const css = readFileSync(new URL('css/style.css', root), 'utf8');
html = html.replace(
  '<link rel="stylesheet" href="css/style.css">',
  () => '<style>\n' + css + '\n</style>'
);

// локальные <script src> → инлайн; внешние URL не трогаем
html = html.replace(/<script src="([^"]+)"><\/script>/g, (m, src) => {
  if (/^https?:/i.test(src)) return m;
  const code = readFileSync(new URL(src, root), 'utf8');
  return '<script>\n' + code + '\n</script>';
});

const out = new URL('../n1kura/labs/gravity/N1KURA_GRAVITY_LAB.html', import.meta.url);
writeFileSync(out, html);
console.log('Собрано: ' + out.pathname + ' (' + (html.length / 1024).toFixed(0) + ' КБ)');
