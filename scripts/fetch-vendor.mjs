/* N1KURA LAB — scripts/fetch-vendor.mjs
 * Однократная загрузка Chart.js 4.4.1 в n1kura/vendor/ (для офлайн-сборок).
 * Запуск: node scripts/fetch-vendor.mjs */
import { writeFileSync, mkdirSync } from 'node:fs';

const URL_SRC = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js';
const OUT = new URL('../n1kura/vendor/chart.umd.min.js', import.meta.url);

mkdirSync(new URL('../n1kura/vendor/', import.meta.url), { recursive: true });
const res = await fetch(URL_SRC);
if (!res.ok) throw new Error('HTTP ' + res.status + ' при загрузке Chart.js');
const buf = Buffer.from(await res.arrayBuffer());
if (buf.length < 100000) throw new Error('Подозрительно маленький файл: ' + buf.length + ' байт');
writeFileSync(OUT, buf);
console.log('Chart.js сохранён: ' + OUT.pathname + ' (' + (buf.length / 1024).toFixed(0) + ' КБ)');
