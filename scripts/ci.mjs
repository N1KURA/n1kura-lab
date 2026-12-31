/* N1KURA LAB — scripts/ci.mjs
 * Единая точка входа CI: синтаксическая проверка всех JS-модулей и полный
 * набор тестов ядра и лабораторий. Любой провал → код выхода 1.
 * Запуск: node scripts/ci.mjs */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const fail = (msg) => { console.error('CI FAIL: ' + msg); process.exit(1); };

// ---------- 1) синтаксическая проверка всех JS/MJS (кроме vendor и сборок) ----------
const jsFiles = [];
const walk = (dir, rel) => {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'vendor' || name === '.git') continue;
    const full = new URL(rel + name + '/', root);
    const abs = fileURLToPath(full);
    let st;
    try { st = statSync(abs); } catch (_) { continue; }
    if (st.isDirectory()) walk(dir === root ? full : full, full);
    else if (/\.(js|mjs)$/.test(name) && !name.includes('N1KURA_')) jsFiles.push(abs);
  }
};
// walk с корректными путями: соберём список вручную
const collect = (dirPath, prefix) => {
  for (const name of readdirSync(dirPath)) {
    const full = dirPath + '/' + name;
    const st = statSync(full);
    if (st.isDirectory()) {
      if (name === 'vendor' || name === 'node_modules' || name === '.git') continue;
      collect(full, prefix + name + '/');
    } else if (/\.(js|mjs)$/.test(name) && !name.startsWith('N1KURA_')) {
      jsFiles.push(full);
    }
  }
};
collect(fileURLToPath(root).replace(/\/$/, ''), '');
console.log(`Синтаксическая проверка: ${jsFiles.length} файлов`);
for (const f of jsFiles) {
  const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
  if (r.status !== 0) fail(`синтаксическая ошибка: ${f}\n${r.stderr}`);
}
console.log('Синтаксис OK');

// ---------- 2) тесты ----------
const suites = [
  'n1kura/core/tests/core.test.mjs',
  'n1kura/labs/gravity/tests/gravity.test.mjs',
  'n1kura/labs/genesis/tests/genesis.test.mjs',
  'n1kura/labs/swarm/tests/swarm.test.mjs',
  'n1kura/labs/alife/tests/alife.test.mjs',
  'n1kura/labs/mind/tests/mind.test.mjs',
  'n1kura/labs/observatory/tests/observatory.test.mjs'
];
for (const suite of suites) {
  console.log(`\n=== ${suite} ===`);
  const r = spawnSync(process.execPath, [suite], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const out = (r.stdout || '') + (r.stderr || '');
  // печатаем только итоговые строки (PASS/FAIL/ИТОГ), чтобы CI-лог был читаемым
  for (const line of out.split('\n')) {
    if (/^(PASS|FAIL)\s|ИТОГ|Бенчмарк/.test(line)) console.log(line);
  }
  if (r.status !== 0) fail(`тест-сьют провален: ${suite}`);
}
console.log('\nCI: все проверки пройдены ✓');
