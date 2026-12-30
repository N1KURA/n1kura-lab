/* N1KURA LAB — ARTIFICIAL LIFE 2.0 — sim/population.js
 * Популяция организмов: энергетика, поведение (правила, без обучения),
 * хищничество, размножение с мутациями, смерть, классификация видов,
 * закрытый энергетический аудит.
 *
 * Формулы (за шаг dt = 1):
 *   Затраты:  C = 0.018·(0.5+size)·metabolism + moveCost·0.016·speed²·(0.5+size)
 *   Пастбище: E += world.graze(...) · plantEnergy; интенсивность
 *             выпаса = 0.05·size·(0.6 + aggression·(-0.5) + metabolism·0.5)
 *             (хищники пасутся плохо — честный трейдофф)
 *   Хищничество: если aggression > 0.5 и жертва мельче в пределах атаки —
 *             хищник получает 0.7·E жертвы, остаток (0.3·E) уходит в почву.
 *   Смерть при E ≤ 0; размножение при E ≥ порога (сплит пополам, мутация σ).
 *   Поведение (приоритет): бегство > охота > выпас/поиск растений > блуждание.
 *
 * Аудит: Σ E живых = Σ E начальных + Σ съеденных растений − Σ затрат − Σ энергии
 * в почву от трупов. Счётчики проверяются самотестом (замкнутость).
 * Без DOM: тестируется в Node. */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.sim = g.N1KURA.sim || {};

  const GEN = () => g.N1KURA.sim.genome;

  const SPECIES_THRESHOLD = 0.18;
  const SPECIES_CAP = 40;
  const PLANT_ENERGY = 10;   // энергия единицы биомассы

  class Population {
    constructor(world, params) {
      this.world = world;
      this.p = {
        sigma: 0.08,        // сила мутации
        moveCost: 1.0,      // множитель стоимости движения (рычаг отбора)
        hardCap: 600,       // предохранитель численности (биологический потолок)
        reproCooldown: 200,
        recordSpeciesEvery: 60
      };
      if (params) this.setParams(params);
      this.reset();
    }

    setParams(params) {
      if ('sigma' in params) {
        const v = Number(params.sigma);
        if (!Number.isFinite(v) || v <= 0 || v > 0.5) throw new Error('sigma вне (0, 0.5]');
        this.p.sigma = v;
      }
      if ('moveCost' in params) {
        const v = Number(params.moveCost);
        if (!Number.isFinite(v) || v <= 0 || v > 20) throw new Error('moveCost вне (0, 20]');
        this.p.moveCost = v;
      }
    }

    reset() {
      this.organisms = [];
      this.steps = 0;
      this.births = 0;
      this.deaths = 0;
      this.kills = 0;
      this.speciesList = [];
      this._speciesTimer = 0;
      this._birthMarks = [];   // шаги рождений (окно темпа)
      this._deathMarks = [];
      this._lifespanBuf = [];  // возраст смерти (окно)
      // закрытый аудит энергии
      this.audit = { start: 0, plantIntake: 0, sinkMetab: 0, sinkMove: 0, toPlant: 0 };
      this.hash = new g.N1KURA.core.SpatialHash(this.world.w, this.world.h, 32);
    }

    /** Стартовая популяция: 7/8 травоядных, 1/8 хищников (документировано в UI). */
    spawnInitial(rng, n) {
      const G = GEN();
      n = Math.max(0, Math.min(this.p.hardCap, Math.round(n)));
      for (let k = 0; k < n; k++) {
        const carn = (k % 8 === 7);
        const genes = G.randomGenes(rng, carn);
        this._add(rng, genes, 40 + rng() * 20);
      }
      this._recomputeSpecies();
      return this.organisms.length;
    }

    _add(rng, genes, energy) {
      const G = GEN();
      const t = G.traits(genes);
      const o = {
        x: rng() * this.world.w, y: rng() * this.world.h,
        ang: rng() * Math.PI * 2,
        genes, traits: t,
        E: Math.min(energy, G.energyCap(t.size)),
        age: 0, cd: 0, species: -1
      };
      this.organisms.push(o);
      this.audit.start += o.E;
      return o;
    }

    /** Добавить потомка (рождение). childEnergy — точная доля родителя (аудит замкнут). */
    _birth(parent, genes, rng, childEnergy) {
      const G = GEN();
      const t = G.traits(genes);
      const o = {
        x: parent.x + (rng() * 2 - 1) * 4, y: parent.y + (rng() * 2 - 1) * 4,
        ang: rng() * Math.PI * 2,
        genes, traits: t,
        E: childEnergy,
        age: 0, cd: this.p.reproCooldown, species: -1
      };
      this.organisms.push(o);
      this.births++;
      this._birthMarks.push(this.steps);
      if (this._birthMarks.length > 1500) this._birthMarks.shift();
      return o;
    }

    /** Убрать организм i (swap-remove — детерминированно). leftover — энергия в почву. */
    _kill(i, leftover) {
      const o = this.organisms[i];
      this.deaths++;
      this._deathMarks.push(this.steps);
      if (this._deathMarks.length > 1500) this._deathMarks.shift();
      this._lifespanBuf.push(o.age);
      if (this._lifespanBuf.length > 200) this._lifespanBuf.shift();
      if (leftover > 0) {
        this.world.addCorpse(o.x, o.y, leftover);
        this.audit.toPlant += leftover;
      }
      const last = this.organisms.pop();
      if (i < this.organisms.length) this.organisms[i] = last;
    }

    /** Один шаг симуляции популяции. */
    step(rng) {
      const G = GEN();
      const { world, p } = this;
      // пространственный хеш текущего расположения
      this.hash.clear();
      for (let i = 0; i < this.organisms.length; i++) {
        const o = this.organisms[i];
        this.hash.insert(o.x, o.y, i);
      }

      for (let i = 0; i < this.organisms.length; i++) {
        const o = this.organisms[i];
        const t = o.traits;
        const carn = t.aggression > 0.5;
        let targetAng = null;
        let attackIdx = -1;

        // 1) бегство от более крупного хищника
        let threat = -1, threatD = Infinity;
        this.hash.query(o.x, o.y, t.sense, (j) => {
          if (j === i) return;
          const q = this.organisms[j];
          if (!q || q.traits.aggression <= 0.5 || q.traits.size <= t.size * 1.1) return;
          const dx = q.x - o.x, dy = q.y - o.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < threatD) { threatD = d2; threat = j; }
        });
        if (threat >= 0) {
          const q = this.organisms[threat];
          targetAng = Math.atan2(o.y - q.y, o.x - q.x);
          o.ang = this._steer(o.ang, targetAng, 0.4);
        } else if (carn) {
          // 2) охота: ближайшая жертва меньше себя
          let prey = -1, preyD = Infinity;
          this.hash.query(o.x, o.y, t.sense, (j) => {
            if (j === i) return;
            const q = this.organisms[j];
            if (!q || q.traits.size >= t.size * 0.95) return;
            const dx = q.x - o.x, dy = q.y - o.y;
            const d2 = dx * dx + dy * dy;
            if (d2 < preyD) { preyD = d2; prey = j; }
          });
          if (prey >= 0) {
            const q = this.organisms[prey];
            const dx = q.x - o.x, dy = q.y - o.y;
            const d = Math.sqrt(preyD);
            const reach = 2 + (t.size + q.traits.size) * 0.8;
            if (d <= reach && o.E > 8 && q !== o) {
              attackIdx = prey; // атака после движения
            } else {
              o.ang = this._steer(o.ang, Math.atan2(dy, dx), 0.35);
            }
          } else {
            o.ang += (rng() * 2 - 1) * 0.25; // блуждание
          }
        } else {
          // 3) выпас/поиск растительности: 6 лучей к максимальной биомассе
          let best = -1, bestV = -1, bestA = o.ang;
          for (let k = 0; k < 6; k++) {
            const a = o.ang + (k / 6) * Math.PI * 2;
            const sx = o.x + Math.cos(a) * t.sense * 0.6;
            const sy = o.y + Math.sin(a) * t.sense * 0.6;
            const v = this._plantAt(sx, sy);
            if (v > bestV) { bestV = v; bestA = a; }
          }
          const here = this._plantAt(o.x, o.y);
          if (bestV > here * 1.15 && bestV > 0.05) {
            o.ang = this._steer(o.ang, bestA, 0.2);
          } else {
            o.ang += (rng() * 2 - 1) * 0.2;
          }
        }

        // движение
        o.x += Math.cos(o.ang) * t.speed;
        o.y += Math.sin(o.ang) * t.speed;
        if (o.x < 1) { o.x = 1; o.ang = Math.PI - o.ang; }
        if (o.y < 1) { o.y = 1; o.ang = -o.ang; }
        if (o.x > world.w - 2) { o.x = world.w - 2; o.ang = Math.PI - o.ang; }
        if (o.y > world.h - 2) { o.y = world.h - 2; o.ang = -o.ang; }
        o.age++;
        if (o.cd > 0) o.cd--;

        // энергетика: организм платит только ту энергию, что у него есть (замкнутый аудит)
        const cap = GEN().energyCap(t.size);
        const sinkMetab = 0.03 * (0.5 + t.size) * t.metabolism;
        const sinkMove = p.moveCost * 0.05 * t.speed * t.speed * (0.5 + t.size);
        const cost = sinkMetab + sinkMove;
        const paid = Math.min(Math.max(0, o.E), cost);
        o.E -= paid;
        this.audit.sinkMetab += paid * (sinkMetab / cost);
        this.audit.sinkMove += paid * (sinkMove / cost);
        if (o.E <= 0) {
          this._kill(i, 0); // умер до питания — тело пусто
          i--;
          continue;
        }

        // питание: выпас только в пределах ёмкости хранения (излишек не съедается)
        if (!carn || t.aggression < 0.95) {
          const grazeEff = Math.max(0.1, 1 - t.aggression * 0.85);
          const boost = 0.6 + t.metabolism * 0.5;
          const room = Math.max(0, (cap - o.E) / PLANT_ENERGY);
          const want = Math.min(0.05 * t.size * grazeEff * boost, room);
          const taken = world.graze(o.x, o.y, want);
          const e = taken * PLANT_ENERGY;
          o.E += e;
          this.audit.plantIntake += e;
        }

        // атака: перепроверка дистанции по актуальным позициям (хеш мог устареть после гибели других)
        if (attackIdx >= 0 && attackIdx < this.organisms.length) {
          const prey = this.organisms[attackIdx];
          const dx = prey.x - o.x, dy = prey.y - o.y;
          const reach = 2 + (t.size + prey.traits.size) * 0.8;
          if (dx * dx + dy * dy <= reach * reach) {
            // хищник получает 50% энергии жертвы (в пределах своей ёмкости), всё остальное — в почву
            const gain = Math.min(prey.E * 0.5, Math.max(0, cap - o.E));
            o.E += gain;
            this._kill(attackIdx, prey.E - gain);
            this.kills++;
            if (i >= this.organisms.length) {
              const me = this.organisms.indexOf(o);
              if (me < 0) break;
              i = me;
            }
            continue;
          }
          // жертва ушла из досягаемости (устаревший хеш) — просто преследуем дальше
          o.ang = this._steer(o.ang, Math.atan2(dy, dx), 0.35);
        }

        // смерть от голода (уже после питания; E не может уйти в минус)
        if (o.E <= 0) {
          this._kill(i, 0);
          i--;
          continue;
        }

        // размножение: сплит пополам с overhead 10% в почву (демпфер бума, аудит замкнут)
        if (o.E >= t.reproEnergy && o.cd <= 0 && this.organisms.length < p.hardCap) {
          const childGenes = G.mutate(o.genes, p.sigma, rng);
          const childE = o.E * 0.45;
          this.audit.toPlant += o.E * 0.1;
          this.world.addCorpse(o.x, o.y, o.E * 0.1);
          o.E = childE;
          o.cd = p.reproCooldown;
          this._birth(o, childGenes, rng, childE);
        }
      }

      this.steps++;
      this._speciesTimer++;
      if (this._speciesTimer >= this.p.recordSpeciesEvery) {
        this._speciesTimer = 0;
        this._recomputeSpecies();
      }
    }

    _plantAt(x, y) {
      const xi = Math.floor(x), yi = Math.floor(y);
      if (xi < 0 || yi < 0 || xi >= this.world.w || yi >= this.world.h) return 0;
      return this.world.plant[yi * this.world.w + xi];
    }

    /** Плавный доворот с ограничением скорости. */
    _steer(cur, target, rate) {
      let d = target - cur;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      return cur + Math.sign(d) * Math.min(rate, Math.abs(d));
    }

    /** Классификация видов: представитель + порог дистанции. */
    _recomputeSpecies() {
      const G = GEN();
      const list = [];
      const orgs = this.organisms;
      for (let i = 0; i < orgs.length; i++) {
        const genes = orgs[i].genes;
        let best = -1, bestD = Infinity;
        for (let s = 0; s < list.length; s++) {
          const d = G.distance(genes, list[s].rep);
          if (d < bestD) { bestD = d; best = s; }
        }
        if (best >= 0 && bestD < SPECIES_THRESHOLD) {
          orgs[i].species = best;
          list[best].count++;
        } else if (list.length < SPECIES_CAP) {
          orgs[i].species = list.length;
          list.push({ rep: genes.slice(), count: 1 });
        } else {
          orgs[i].species = -1; // сверх лимита таксономии
        }
      }
      this.speciesList = list;
    }

    speciesCount() { return this.speciesList.length; }

    /** Средние гены [speed, size, sense, aggression]. */
    meanGenes() {
      const n = this.organisms.length;
      if (!n) return [0, 0, 0, 0];
      let s0 = 0, s1 = 0, s2 = 0, s3 = 0;
      for (const o of this.organisms) {
        s0 += o.genes[0]; s1 += o.genes[1]; s2 += o.genes[2]; s3 += o.genes[3];
      }
      return [s0 / n, s1 / n, s2 / n, s3 / n];
    }

    /** Генетическое разнообразие: средняя дистанция по 100 случайным парам. */
    diversity(rng) {
      const n = this.organisms.length;
      if (n < 2) return 0;
      let s = 0;
      const pairs = Math.min(100, n);
      for (let k = 0; k < pairs; k++) {
        const a = this.organisms[Math.floor(rng() * n)];
        const b = this.organisms[Math.floor(rng() * n)];
        s += GEN().distance(a.genes, b.genes);
      }
      return s / pairs;
    }

    birthsRate(window) {
      const w = window || 300, cut = this.steps - w;
      let c = 0;
      for (const t of this._birthMarks) if (t >= cut) c++;
      return c;
    }

    deathsRate(window) {
      const w = window || 300, cut = this.steps - w;
      let c = 0;
      for (const t of this._deathMarks) if (t >= cut) c++;
      return c;
    }

    meanLifespan() {
      if (!this._lifespanBuf.length) return NaN;
      let s = 0;
      for (const a of this._lifespanBuf) s += a;
      return s / this._lifespanBuf.length;
    }

    /** Невязка закрытого энергетического аудита (должна быть ~1e-9). */
    auditResidual() {
      let living = 0;
      for (const o of this.organisms) living += o.E;
      const expect = this.audit.start + this.audit.plantIntake
        - this.audit.sinkMetab - this.audit.sinkMove - this.audit.toPlant;
      return Math.abs(living - expect);
    }

    isSane() {
      if (!Number.isFinite(this.steps)) return false;
      for (const o of this.organisms) {
        if (!Number.isFinite(o.x) || !Number.isFinite(o.y) || !Number.isFinite(o.E)) return false;
        for (let k = 0; k < 6; k++) if (!Number.isFinite(o.genes[k])) return false;
      }
      return true;
    }

    serialize() {
      const G = grid();
      const orgs = this.organisms.map((o) => ({
        x: Math.round(o.x * 100) / 100, y: Math.round(o.y * 100) / 100,
        ang: Math.round(o.ang * 1000) / 1000,
        E: Math.round(o.E * 100) / 100, age: o.age, cd: o.cd,
        g: o.genes.map((v) => Math.round(v * 1000) / 1000)
      }));
      return { format: 'n1kura-alife-1', w: this.world.w, h: this.world.h,
               steps: this.steps, births: this.births, deaths: this.deaths,
               kills: this.kills, climate: this.world.climate,
               plant: G.fieldToBase64(quantize(this.world.plant)),
               organisms: orgs, quantized: true };
    }

    static deserialize(obj, params) {
      if (!obj || obj.format !== 'n1kura-alife-1') throw new Error('Неверный формат состояния ALife');
      const grid = g.N1KURA.core.grid;
      const world = new g.N1KURA.sim.LifeWorld(obj.w, obj.h, 'ckpt');
      world.plant = unquantize(grid.fieldFromBase64(obj.plant, Uint8Array));
      world.climate = obj.climate;
      const pop = new Population(world, params);
      pop.reset();
      pop.steps = obj.steps; pop.births = obj.births; pop.deaths = obj.deaths; pop.kills = obj.kills;
      for (const d of obj.organisms) {
        const t = g.N1KURA.sim.genome.traits(d.g);
        pop.organisms.push({ x: d.x, y: d.y, ang: d.ang, genes: d.g, traits: t,
          E: d.E, age: d.age, cd: d.cd, species: -1 });
      }
      pop._recomputeSpecies();
      return pop;
    }
  }

  function quantize(f32) {
    const u = new Uint8Array(f32.length);
    for (let i = 0; i < f32.length; i++) {
      u[i] = Math.max(0, Math.min(255, Math.round(f32[i] * 255)));
    }
    return u;
  }
  function unquantize(u8) {
    const f = new Float32Array(u8.length);
    for (let i = 0; i < u8.length; i++) f[i] = u8[i] / 255;
    return f;
  }

  function grid() { return g.N1KURA.core.grid; }

  g.N1KURA.sim.Population = Population;
})();
