/* N1KURA LAB — scripts/fetch-vendor.mjs
 * Однократная загрузка внешних библиотек в n1kura/vendor/ (для офлайн-сборок):
 * Chart.js 4.4.1 и Three.js r147 (UMD — работает как classic script с file://).
 * Запуск: node scripts/fetch-vendor.mjs */
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';

const VENDOR = new URL('../n1kura/vendor/', import.meta.url);
mkdirSync(VENDOR, { recursive: true });

const FILES = [
  { url: 'https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js',
    out: 'chart.umd.min.js', min: 100000 },
  { url: 'https://cdn.jsdelivr.net/npm/three@0.147.0/build/three.min.js',
    out: 'three.min.js', min: 500000 }
];

for (const f of FILES) {
  const out = new URL(f.out, VENDOR);
  if (existsSync(out)) { console.log(f.out + ' уже существует — пропуск'); continue; }
  const res = await fetch(f.url);
  if (!res.ok) throw new Error('HTTP ' + res.status + ' при загрузке ' + f.url);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < f.min) throw new Error('Подозрительно маленький файл: ' + buf.length + ' байт');
  writeFileSync(out, buf);
  console.log(f.out + ' сохранён (' + (buf.length / 1024).toFixed(0) + ' КБ)');
}
