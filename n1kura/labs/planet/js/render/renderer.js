/* N1KURA LAB — PLANET FORGE — render/renderer.js
 * 3D-сцена Three.js (UMD r147, global THREE): планета из готовых массивов
 * surface.js, свет от звезды, атмосфера (rim), кольца, звёздный фон,
 * орбитальная камера (drag — вращение, колесо — зум), осевое вращение.
 * Визуальный рельеф преувеличен ×0.06 (документировано в «Модели»). */
(function () {
  'use strict';
  const g = (typeof window !== 'undefined') ? window : globalThis;
  g.N1KURA = g.N1KURA || {};
  g.N1KURA.render = g.N1KURA.render || {};

  class PlanetRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
      this.renderer.setPixelRatio(Math.max(1, Math.min(2, window.devicePixelRatio || 1)));
      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0x03060d);
      this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
      this.camTheta = 0.6;   // азимут
      this.camPhi = 1.1;     // полярный угол
      this.camDist = 3.2;

      // свет: звезда на +X, слабая подсветка
      this.sun = new THREE.DirectionalLight(0xfff4e0, 1.25);
      this.sun.position.set(6, 1.2, 2.2);
      this.scene.add(this.sun);
      this.scene.add(new THREE.AmbientLight(0x404860, 0.55));

      // визуальная звезда (дальний диск)
      const starGeo = new THREE.SphereGeometry(1.6, 16, 16);
      const starMat = new THREE.MeshBasicMaterial({ color: 0xffe9b0 });
      this.starMesh = new THREE.Mesh(starGeo, starMat);
      this.starMesh.position.set(28, 5.6, 10.3);
      this.scene.add(this.starMesh);

      // звёздный фон (seeded)
      const rng = (g.N1KURA.core || { makeRng: () => Math.random }).makeRng
        ? g.N1KURA.core.makeRng('planet-stars-v1') : (() => 0.5);
      const starPts = [];
      for (let i = 0; i < 900; i++) {
        const th = rng() * Math.PI * 2, ph = Math.acos(2 * rng() - 1), d = 45;
        starPts.push(d * Math.sin(ph) * Math.cos(th), d * Math.cos(ph), d * Math.sin(ph) * Math.sin(th));
      }
      const bgGeo = new THREE.BufferGeometry();
      bgGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPts, 3));
      this.scene.add(new THREE.Points(bgGeo, new THREE.PointsMaterial({ color: 0x9fb8d0, size: 0.28 })));

      this.planetGroup = new THREE.Group();
      this.scene.add(this.planetGroup);
      this.planetMesh = null;
      this.atmoMesh = null;
      this.ringMesh = null;
      this.axisTilt = 0;
      this.spin = 0.0022;
    }

    /** Перестроить планету из массивов surface.generate + параметров. */
    setPlanet(gen, params) {
      if (this.planetMesh) {
        this.planetGroup.remove(this.planetMesh);
        this.planetMesh.geometry.dispose();
        this.planetMesh.material.dispose();
        this.planetMesh = null;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(gen.positions, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(gen.colors, 3));
      geo.setIndex(gen.indices || g.N1KURA.sim.surface.buildIndices(gen.segments, gen.rows));
      geo.computeVertexNormals();
      const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
      this.planetMesh = new THREE.Mesh(geo, mat);
      this.planetGroup.add(this.planetMesh);

      // атмосфера (rim): сфера чуть больше, BackSide
      if (this.atmoMesh) { this.planetGroup.remove(this.atmoMesh); this.atmoMesh.geometry.dispose(); }
      const atmGeo = new THREE.SphereGeometry(1.035, 48, 32);
      const atmMat = new THREE.MeshBasicMaterial({
        color: params.pressure > 0.02 ? 0x5f9fe8 : 0x333333,
        transparent: true, opacity: params.pressure > 0.02 ? Math.min(0.28, 0.08 + params.pressure * 0.06) : 0.05,
        side: THREE.BackSide
      });
      this.atmoMesh = new THREE.Mesh(atmGeo, atmMat);
      this.planetGroup.add(this.atmoMesh);

      // кольца
      if (this.ringMesh) { this.planetGroup.remove(this.ringMesh); this.ringMesh.geometry.dispose(); this.ringMesh.material.dispose(); }
      this.ringMesh = null;
      if (params.rings) {
        const ringGeo = new THREE.RingGeometry(1.45, 2.3, 96);
        const rng = g.N1KURA.core.makeRng(String(params.seed) + '::rings');
        const ringMat = new THREE.MeshBasicMaterial({
          color: new THREE.Color(0.72 + rng() * 0.2, 0.62 + rng() * 0.15, 0.48 + rng() * 0.2),
          transparent: true, opacity: 0.45, side: THREE.DoubleSide
        });
        this.ringMesh = new THREE.Mesh(ringGeo, ringMat);
        this.ringMesh.rotation.x = Math.PI / 2;
        this.planetGroup.add(this.ringMesh);
      }

      // наклон оси
      this.axisTilt = (params.tilt || 0) * Math.PI / 180;
      this.planetGroup.rotation.z = this.axisTilt;
    }

    /** Применить размеры канваса (CSS-размер задаёт main через зум). */
    resize() {
      const w = this.canvas.width, h = this.canvas.height;
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / Math.max(1, h);
      this.camera.updateProjectionMatrix();
    }

    /** Кадр: вращение планеты + камера. */
    frame(spinning) {
      if (spinning && this.planetMesh) this.planetMesh.rotation.y += this.spin;
      const x = this.camDist * Math.sin(this.camPhi) * Math.cos(this.camTheta);
      const y = this.camDist * Math.cos(this.camPhi);
      const z = this.camDist * Math.sin(this.camPhi) * Math.sin(this.camTheta);
      this.camera.position.set(x, y, z);
      this.camera.lookAt(0, 0, 0);
      this.renderer.render(this.scene, this.camera);
    }
  }

  g.N1KURA.render.PlanetRenderer = PlanetRenderer;
})();
