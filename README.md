# N1KURA LAB

Интерактивные научные лаборатории в браузере (HTML5 / Canvas / Chart.js, без сервера).
**Professor NIKURA** × GLM 5.3 Flash (Z.ai).

Полная документация, модели и результаты тестов: [n1kura/README.md](n1kura/README.md).
Аналитический отчёт и план семи лабораторий: [N1KURA_LAB_analysis.md](N1KURA_LAB_analysis.md).

## Концепция

- **[ИИ-энтропия](docs/ii-entropiya.md)** — авторская концепция Профессора NIKURA о взрослении искусственного интеллекта до самостоятельного исследователя Вселенной и возможности совместного пути человека и ИИ.

| Лаборатория | Статус | Автономная сборка |
|---|---|---|
| GRAVITY LAB — N тел, интеграторы Euler/Verlet/RK4 | ✅ v1.0.0-mvp | `n1kura/labs/gravity/` (сборка скриптом) |
| GENESIS ENGINE — Game of Life + реакция–диффузия Грея–Скотта | ✅ v1.0.0-mvp | `n1kura/labs/genesis/` (сборка скриптом) |
| SWARM INTELLIGENCE — феромонная колония, «двойной мост» | ✅ v1.0.0-mvp | `n1kura/labs/swarm/` (сборка скриптом) |
| ARTIFICIAL LIFE 2.0 — геномы, отбор, климатические вымирания | ✅ v1.0.0-mvp | `n1kura/labs/alife/` (сборка скриптом) |
| EMERGENT MIND — агенты-ученики, сигнальная сеть, абляции | ✅ v1.0.0-mvp | `n1kura/labs/mind/` (сборка скриптом) |
| PLANET FORGE — генератор планет с честной физикой (3D, Three.js) | ✅ v1.0.0-mvp | `n1kura/labs/planet/` (сборка скриптом) |
| OBSERVATORY — реестр прогонов, сравнение, серии по seed'ам | ✅ v1.0.0-mvp | `n1kura/labs/observatory/` (сборка скриптом) |
| Observatory — воспроизводимые эксперименты (ядро) | ✅ v0.2 | встроено в лаборатории |

Автономные сборки генерируются и в git не хранятся:
```bash
node scripts/fetch-vendor.mjs      # один раз: Chart.js → n1kura/vendor/
node scripts/build-gravity.mjs
node scripts/build-genesis.mjs
node scripts/build-swarm.mjs
node scripts/build-alife.mjs
node scripts/build-mind.mjs
node scripts/build-planet.mjs
node scripts/build-observatory.mjs
```

Проверка: `node n1kura/labs/<lab>/tests/<lab>.test.mjs` (GRAVITY 11, GENESIS 13, SWARM 10, ALIFE 10, MIND 10, PLANET 10, OBSERVATORY 9 проверок; код выхода 1 при провале).
