/* ============================================================
   DUA — the 3D layer
   ------------------------------------------------------------
   Three things from the studio, modelled in WebGL (three.js):
     · a Pilates ring, in wine, that frames the hero window;
     · a reformer spring, in brass, that leaves the hero and comes
       to rest on the method photograph, stretching as you scroll;
     · three spa stones that fall into a stack on the spa card;
   and a second ring turning beside the memberships title.

   One transparent canvas, fixed over the page, pointer-events off.
   The objects follow invisible anchors in the page ([data-anchor]),
   so the layout stays in CSS. Loaded after the page, only where
   WebGL works and motion is welcome; nothing depends on it.
   ============================================================ */

const M = window.DUAmotion;
const root = document.documentElement;

function wanted() {
  if (!M || !root.classList.contains('x-motion')) return false;
  const c = navigator.connection;
  if (c && (c.saveData || /(^|-)2g$/.test(c.effectiveType || ''))) return false;
  try {
    const t = document.createElement('canvas');
    return !!(t.getContext('webgl2') || t.getContext('webgl'));
  } catch (e) { return false; }
}

if (wanted()) {
  const go = () => setTimeout(() => start().catch(() => {}), 120);
  if (document.readyState === 'complete') go(); else window.addEventListener('load', go, { once: true });
}

async function start() {
  const THREE = await import('/assets/vendor/three/three.module.min.js');
  const { RoomEnvironment } = await import('/assets/vendor/three/RoomEnvironment.js');

  /* ---------- renderer, camera, light ---------- */
  const canvas = document.createElement('canvas');
  canvas.className = 'x-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(canvas);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const key = new THREE.DirectionalLight(0xfff1e0, 1.6);
  key.position.set(-4, 6, 8);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xffd9c2, 0.7);
  rim.position.set(5, -2, -4);
  scene.add(rim);

  const FOV = 30, CAM_Z = 12;
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
  camera.position.set(0, 0, CAM_Z);
  let W = 0, H = 0, K = 1;           // K: world units per CSS pixel on the z = 0 plane
  function resize() {
    W = window.innerWidth; H = window.innerHeight;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    K = (2 * CAM_Z * Math.tan(THREE.MathUtils.degToRad(FOV / 2))) / H;
  }
  resize();
  window.addEventListener('resize', resize);
  const toWorld = (x, y, v) => v.set((x - W / 2) * K, -(y - H / 2) * K, 0);

  /* ---------- materials ---------- */
  const wine = new THREE.MeshPhysicalMaterial({ color: 0x5c2035, roughness: 0.3, metalness: 0, clearcoat: 0.9, clearcoatRoughness: 0.18 });
  const pad = new THREE.MeshPhysicalMaterial({ color: 0x3b2a2c, roughness: 0.8, metalness: 0, sheen: 0.5, sheenColor: 0x8a6f6a });
  const brass = new THREE.MeshPhysicalMaterial({ color: 0xd2ad72, roughness: 0.26, metalness: 1 });
  const stoneMats = [
    new THREE.MeshPhysicalMaterial({ color: 0x2f2a28, roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.5 }),
    new THREE.MeshPhysicalMaterial({ color: 0xd9cab6, roughness: 0.85 }),
    new THREE.MeshPhysicalMaterial({ color: 0x8b6c60, roughness: 0.6, clearcoat: 0.2 })
  ];

  /* ---------- the Pilates ring: a torus with a pad on each side ---------- */
  const TUBE = 0.075;
  function makeRing() {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.TorusGeometry(1, TUBE, 40, 220), wine));
    const padGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.09, 48);
    padGeo.rotateZ(Math.PI / 2);
    [-1, 1].forEach(sx => {
      const m = new THREE.Mesh(padGeo, pad);
      m.position.x = sx * (1 + TUBE + 0.04);
      g.add(m);
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.1, 16).rotateZ(Math.PI / 2), wine);
      neck.position.x = sx * (1 + TUBE * 0.6);
      g.add(neck);
    });
    scene.add(g);
    return g;
  }
  const ring = makeRing();
  const ring2 = makeRing();

  /* ---------- the reformer spring: a coil with a loop at each end ---------- */
  const COIL_L = 2.4;               // length at rest, world units
  class Helix extends THREE.Curve {
    getPoint(t, v = new THREE.Vector3()) {
      const a = t * Math.PI * 2 * 13;
      return v.set(Math.cos(a) * 0.2, (t - 0.5) * COIL_L, Math.sin(a) * 0.2);
    }
  }
  const spring = new THREE.Group();
  const coil = new THREE.Mesh(new THREE.TubeGeometry(new Helix(), 900, 0.032, 8, false), brass);
  spring.add(coil);
  const loops = [1, -1].map(sy => {
    const l = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.03, 12, 48), brass);
    l.userData.sy = sy;
    spring.add(l);
    return l;
  });
  scene.add(spring);

  /* ---------- three spa stones: squashed spheres with a little irregularity ---------- */
  function stoneGeo(seed) {
    const g = new THREE.SphereGeometry(1, 64, 40);
    const p = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const n = 1 + 0.045 * Math.sin(v.x * 3.1 + seed) * Math.cos(v.z * 2.7 + seed * 1.7) + 0.03 * Math.sin(v.y * 4 + seed * 2.3);
      v.multiplyScalar(n);
      p.setXYZ(i, v.x, v.y * 0.42, v.z * 0.82);
    }
    g.computeVertexNormals();
    return g;
  }
  const stones = [1.0, 0.78, 0.58].map((size, i) => {
    const m = new THREE.Mesh(stoneGeo(i * 2.1 + 0.7), stoneMats[i]);
    m.userData.size = size;
    scene.add(m);
    return m;
  });

  /* ---------- where things rest in the page ---------- */
  const anchor = name => document.querySelector('[data-anchor="' + name + '"]');
  const A = { spring: anchor('spring'), stones: anchor('stones'), ring2: anchor('ring2') };
  const centre = el => { const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, w: b.width, h: b.height, b }; };
  const smooth = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
  const lerp = (a, b, t) => a + (b - a) * t;
  // How far the page has travelled from the end of the hero to the moment an anchor sits mid-screen.
  function travel(el) {
    const y = window.scrollY;
    const heroEnd = M.track;                         // scroll at which the hero lets go
    const start = heroEnd * 0.86;
    const c = centre(el);
    const end = Math.max(start + 1, y + c.y - H * 0.5);
    return { t: smooth((y - start) / (end - start)), c, lift: Math.max(0, y - heroEnd) };
  }

  /* ---------- pointer, for a little parallax ---------- */
  const ptr = { x: 0, y: 0, tx: 0, ty: 0 };
  window.addEventListener('pointermove', e => { ptr.tx = e.clientX / W * 2 - 1; ptr.ty = e.clientY / H * 2 - 1; }, { passive: true });

  /* ---------- a spring that behaves like one ---------- */
  const stretch = { x: 1, v: 0 };

  const v = new THREE.Vector3();
  const clock = new THREE.Clock();
  let shown = false;

  function frame() {
    window.requestAnimationFrame(frame);
    if (document.hidden) return;
    const t = clock.getElapsedTime();
    const dt = Math.min(0.05, clock.getDelta() || 0.016);
    M.update();
    ptr.x += (ptr.tx - ptr.x) * 0.05; ptr.y += (ptr.ty - ptr.y) * 0.05;

    const r = M.r, r0 = M.r0, e = M.e || 0;
    const small = W < 760;
    let any = false;

    /* Ring: frames the window, grows with it, and passes the camera. */
    {
      const inner = (1 - TUBE) * 1.0;
      const s = (r * 0.985 * K) / inner;
      toWorld(M.cx, M.cy, v);
      ring.position.copy(v);
      ring.scale.setScalar(s);
      ring.rotation.set(ptr.y * 0.08 + Math.sin(t * 0.6) * 0.035, ptr.x * 0.1 + Math.cos(t * 0.5) * 0.04, t * 0.12 + M.p * 2.2);
      ring.visible = r < M.rMax * 0.97 && M.heroTop > -M.track - H;
      any = any || ring.visible;
    }

    /* Spring: beside the window in the hero, then onto the method photograph. */
    if (A.spring) {
      const hx = M.cx + r0 * (small ? 0.92 : 1.42) + e * r0 * 1.2;
      const hy = M.cy - r0 * (small ? 1.32 : 0.92) - e * r0 * 0.9;
      const hl = r0 * (small ? 1.25 : 1.45);                  // length on screen, px
      const tr = travel(A.spring);
      const x = lerp(hx, tr.c.x, tr.t);
      const y = lerp(hy - tr.lift, tr.c.y, tr.t);
      const len = lerp(hl, tr.c.h, tr.t);
      // Pulled longer as its photograph climbs the screen; it overshoots and settles.
      const climb = 1 - Math.min(1.2, Math.max(-0.2, tr.c.y / H));
      const target = tr.t < 1 ? 1 + Math.sin(t * 1.4) * 0.04 : 0.82 + climb * 0.55;
      stretch.v += (target - stretch.x) * 0.09;
      stretch.v *= 0.86;
      stretch.x += stretch.v;
      const sc = (len * K) / COIL_L;
      toWorld(x + ptr.x * -10, y + ptr.y * -8, v);
      spring.position.copy(v);
      spring.scale.setScalar(sc);
      coil.scale.y = stretch.x;
      loops.forEach(l => { l.position.y = l.userData.sy * (COIL_L / 2 * stretch.x + 0.13); });
      spring.rotation.set(0.25, t * 0.5, lerp(-0.62, -0.08, tr.t));
      spring.visible = y > -len && y < H + len;
      any = any || spring.visible;
    }

    /* Stones: a loose group in the hero, a balanced stack on the spa card. */
    if (A.stones) {
      const tr = travel(A.stones);
      const base = { x: tr.c.x, y: tr.c.b.bottom };
      const hxs = M.cx - r0 * (small ? 0.78 : 1.45) - e * r0 * 0.8;
      const hys = M.cy + r0 * (small ? 1.08 : 0.72) + e * r0 * 0.5 - tr.lift;
      const unit = lerp(r0 * (small ? 0.3 : 0.34), tr.c.w * 0.34, tr.t);
      let stackY = base.y;
      stones.forEach((m, i) => {
        const ti = smooth(Math.min(1, Math.max(0, (tr.t - i * 0.12) / 0.76)));
        const size = unit * m.userData.size;
        // In the hero: spread out, drifting.
        const sx = hxs + [0, size * 1.6, -size * 1.1][i] + Math.sin(t * 0.7 + i) * 4;
        const sy = hys + [0, -size * 1.2, -size * 0.6][i] + Math.cos(t * 0.6 + i * 2) * 5;
        // On the card: stacked, the largest at the bottom.
        const h = size * 0.42;
        stackY -= h;
        const px = base.x + [0, size * 0.08, -size * 0.06][i];
        const py = stackY;
        stackY -= h * 0.92;
        const x = lerp(sx, px, ti), y = lerp(sy, py, ti) - (1 - ti) * Math.sin(ti * Math.PI) * 30;
        toWorld(x + ptr.x * (6 + i * 4), y + ptr.y * (5 + i * 3), v);
        m.position.copy(v);
        m.scale.setScalar(size * K);
        m.rotation.set(
          lerp(0.5 + Math.sin(t * 0.5 + i) * 0.25, 0.08 * (i - 1), ti),
          t * 0.15 * (1 - ti) + i * 1.3,
          lerp(0.4 * (i - 1) + Math.cos(t * 0.4 + i) * 0.2, 0.05 * (1 - i), ti)
        );
        m.visible = y > -size * 2 && y < H + size * 2;
        any = any || m.visible;
      });
    }

    /* Second ring: turning in 3D beside the memberships title. */
    if (A.ring2) {
      const c = centre(A.ring2);
      ring2.visible = c.y > -c.h && c.y < H + c.h;
      if (ring2.visible) {
        toWorld(c.x, c.y, v);
        ring2.position.copy(v);
        ring2.scale.setScalar((c.w * 0.5 * K) / (1 + TUBE + 0.14));
        const spin = window.scrollY * 0.0022;
        ring2.rotation.set(0.35 + Math.sin(t * 0.5) * 0.08, spin + t * 0.25, 0.2);
        any = true;
      }
    }

    if (any || !shown) {
      renderer.render(scene, camera);
      if (!shown) { shown = true; canvas.classList.add('is-on'); }
    }
    void dt;
  }
  window.requestAnimationFrame(frame);
}
