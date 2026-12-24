/* ============================================================
   DUA — the 3D layer
   ------------------------------------------------------------
   Things from the studio, modelled in WebGL (three.js):
     · a Pilates ring, in wine, that frames the hero window;
     · a brass reformer spring, a pink Pilates ball and a pair of
       pastel dumbbells that float beside it, then travel down the
       page to their places (method photo, private card, reformer card);
     · spa stones that fall into a stack on the spa card;
     · an activewear set (crop top and leggings) by "Move. Restore.";
     · a pair of grip socks by "Before your first class";
     · a second ring turning beside the memberships title.

   One transparent canvas, fixed over the page, pointer-events off.
   Objects follow invisible anchors in the page ([data-anchor]), so the
   layout stays in CSS. Loaded after the page, only where WebGL works
   and motion is welcome; nothing depends on it.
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
  const v3 = new THREE.Vector3();
  const place = (obj, x, y, sizePx, unit) => {
    obj.position.set((x - W / 2) * K, -(y - H / 2) * K, 0);
    obj.scale.setScalar((sizePx * K) / unit);
  };

  /* ---------- materials: the studio's palette, soft and girly ---------- */
  const mat = (color, o = {}) => new THREE.MeshPhysicalMaterial(Object.assign({ color, roughness: 0.6, metalness: 0 }, o));
  const wine = mat(0x5c2035, { roughness: 0.3, clearcoat: 0.9, clearcoatRoughness: 0.18 });
  const padMat = mat(0x3b2a2c, { roughness: 0.8, sheen: 0.5, sheenColor: 0x8a6f6a });
  const brass = mat(0xd2ad72, { roughness: 0.26, metalness: 1 });
  const champagne = mat(0xe6cfa8, { roughness: 0.22, metalness: 1 });
  const blush = mat(0xefb8c6, { roughness: 0.55, sheen: 0.8, sheenColor: 0xffffff, clearcoat: 0.25 });
  const rose = mat(0xe39ab0, { roughness: 0.45, clearcoat: 0.4, clearcoatRoughness: 0.4 });
  const lilac = mat(0xdcb7d3, { roughness: 0.42, sheen: 0.6, sheenColor: 0xffffff, clearcoat: 0.3 });
  const fabric = mat(0xeea7bb, { roughness: 0.9, sheen: 1, sheenColor: 0xffffff, sheenRoughness: 0.5, side: THREE.DoubleSide });
  const fabricWine = mat(0x6d2840, { roughness: 0.75, sheen: 0.8, sheenColor: 0xd98ca5, sheenRoughness: 0.45 });
  const ivory = mat(0xf6f0e8, { roughness: 0.85, sheen: 0.6, sheenColor: 0xffffff });
  const stoneMats = [
    mat(0x2f2a28, { roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.5 }),
    mat(0xd9cab6, { roughness: 0.85 }),
    mat(0x8b6c60, { roughness: 0.6, clearcoat: 0.2 })
  ];

  /* ---------- the Pilates ring ---------- */
  const TUBE = 0.075;
  function makeRing() {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.TorusGeometry(1, TUBE, 40, 220), wine));
    const padGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.09, 48).rotateZ(Math.PI / 2);
    const neckGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.1, 16).rotateZ(Math.PI / 2);
    [-1, 1].forEach(sx => {
      const p = new THREE.Mesh(padGeo, padMat); p.position.x = sx * (1 + TUBE + 0.04); g.add(p);
      const n = new THREE.Mesh(neckGeo, wine); n.position.x = sx * (1 + TUBE * 0.6); g.add(n);
    });
    scene.add(g);
    return g;
  }
  const ring = makeRing();
  const ring2 = makeRing();

  /* ---------- the reformer spring ---------- */
  const COIL_L = 2.4;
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
    l.userData.sy = sy; spring.add(l); return l;
  });
  scene.add(spring);

  /* ---------- a mini Pilates ball: soft, with a moulding seam ---------- */
  const ball = new THREE.Group();
  ball.add(new THREE.Mesh(new THREE.SphereGeometry(1, 64, 48), lilac));
  const seam = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.018, 10, 120), mat(0xc79bbd, { roughness: 0.5 }));
  ball.add(seam);
  const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.05, 20), mat(0xb98aac));
  valve.position.set(0, 0.995, 0); ball.add(valve);
  ball.rotation.x = 0.4;
  scene.add(ball);

  /* ---------- a pair of dumbbells: pastel rounded heads, champagne grip ---------- */
  function dumbbell(headMat) {
    const g = new THREE.Group();
    const prof = [[0, -0.17], [0.2, -0.17], [0.27, -0.13], [0.29, 0], [0.27, 0.13], [0.2, 0.17], [0, 0.17]].map(([x, y]) => new THREE.Vector2(x, y));
    const head = new THREE.LatheGeometry(prof, 48).rotateZ(Math.PI / 2);
    [-1, 1].forEach(s => { const h = new THREE.Mesh(head, headMat); h.position.x = s * 0.48; g.add(h); });
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.8, 24).rotateZ(Math.PI / 2), champagne));
    const ridges = new THREE.CylinderGeometry(0.082, 0.082, 0.36, 24, 1, true).rotateZ(Math.PI / 2);
    g.add(new THREE.Mesh(ridges, mat(0xd8bf95, { metalness: 1, roughness: 0.5 })));
    return g;
  }
  const dumbbells = new THREE.Group();
  const db1 = dumbbell(rose), db2 = dumbbell(blush);
  db1.position.set(0, -0.22, 0.1);
  db2.position.set(0.12, 0.2, -0.15); db2.rotation.set(0.2, 0.5, 0.25);
  dumbbells.add(db1, db2);
  scene.add(dumbbells);

  /* ---------- spa stones ---------- */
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
    m.userData.size = size; scene.add(m); return m;
  });

  /* ---------- activewear: a puffy crop top and leggings ---------- */
  const puffy = { depth: 0.08, bevelEnabled: true, bevelThickness: 0.11, bevelSize: 0.07, bevelSegments: 8, curveSegments: 28 };
  function top() {
    const s = new THREE.Shape();
    s.moveTo(-0.74, -0.42);
    s.lineTo(0.74, -0.42);
    s.quadraticCurveTo(0.8, -0.1, 0.6, 0.16);
    s.quadraticCurveTo(0.46, 0.36, 0.38, 0.74);
    s.lineTo(0.24, 0.74);
    s.quadraticCurveTo(0.24, 0.32, 0.02, 0.1);
    s.lineTo(-0.02, 0.1);
    s.quadraticCurveTo(-0.24, 0.32, -0.24, 0.74);
    s.lineTo(-0.38, 0.74);
    s.quadraticCurveTo(-0.46, 0.36, -0.6, 0.16);
    s.quadraticCurveTo(-0.8, -0.1, -0.74, -0.42);
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.ExtrudeGeometry(s, puffy).center(), blush));
    // The underband, in wine.
    const b = new THREE.Shape();
    b.moveTo(-0.76, -0.1); b.lineTo(0.76, -0.1); b.lineTo(0.76, 0.1); b.lineTo(-0.76, 0.1); b.lineTo(-0.76, -0.1);
    const band = new THREE.Mesh(new THREE.ExtrudeGeometry(b, Object.assign({}, puffy, { bevelThickness: 0.13, bevelSize: 0.05 })).center(), fabricWine);
    band.position.set(0, -0.33, 0.03);
    g.add(band);
    return g;
  }
  function leggings() {
    const s = new THREE.Shape();
    s.moveTo(-0.5, 0.9);
    s.lineTo(0.5, 0.9);
    s.quadraticCurveTo(0.56, 0.1, 0.42, -1.1);
    s.lineTo(0.14, -1.1);
    s.quadraticCurveTo(0.1, -0.3, 0.02, 0.08);
    s.lineTo(-0.02, 0.08);
    s.quadraticCurveTo(-0.1, -0.3, -0.14, -1.1);
    s.lineTo(-0.42, -1.1);
    s.quadraticCurveTo(-0.56, 0.1, -0.5, 0.9);
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.ExtrudeGeometry(s, puffy).center(), fabricWine));
    const w = new THREE.Shape();
    w.moveTo(-0.52, -0.09); w.lineTo(0.52, -0.09); w.lineTo(0.52, 0.09); w.lineTo(-0.52, 0.09); w.lineTo(-0.52, -0.09);
    const waist = new THREE.Mesh(new THREE.ExtrudeGeometry(w, Object.assign({}, puffy, { bevelThickness: 0.13, bevelSize: 0.05 })).center(), blush);
    waist.position.set(0, 0.86, 0.03);
    g.add(waist);
    return g;
  }
  const wear = new THREE.Group();
  const wTop = top(), wLeg = leggings();
  wTop.position.set(-0.55, 0.45, 0.3); wTop.rotation.z = 0.12; wTop.scale.setScalar(0.85);
  wLeg.position.set(0.5, -0.15, -0.2); wLeg.rotation.z = -0.1; wLeg.scale.setScalar(0.85);
  wear.add(wTop, wLeg);
  scene.add(wear);

  /* ---------- grip socks: a swept tube that changes width, dots on the sole ---------- */
  function sock(main, accent) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 1.05, 0), new THREE.Vector3(0, 0.55, 0), new THREE.Vector3(0.02, 0.1, 0),
      new THREE.Vector3(0.14, -0.2, 0), new THREE.Vector3(0.45, -0.3, 0), new THREE.Vector3(0.8, -0.3, 0), new THREE.Vector3(1.02, -0.26, 0)
    ]);
    const SEG = 120, RAD = 24;
    const geo = new THREE.TubeGeometry(curve, SEG, 1, RAD, false);
    const pos = geo.attributes.position;
    const radius = u => {
      let r = 0.25 + 0.03 * Math.sin(u * Math.PI);               // a little fuller at the heel
      if (u > 0.86) r *= Math.sqrt(Math.max(0, 1 - Math.pow((u - 0.86) / 0.14, 2)));   // the rounded toe
      return Math.max(r, 0.002);
    };
    const c = new THREE.Vector3(), p = new THREE.Vector3();
    for (let i = 0; i <= SEG; i++) {
      const u = i / SEG;
      curve.getPointAt(u, c);
      for (let j = 0; j <= RAD; j++) {
        const k = i * (RAD + 1) + j;
        p.fromBufferAttribute(pos, k).sub(c);
        p.multiplyScalar(radius(u));
        if (u > 0.4) p.y *= 0.82;                                  // the foot is flatter than the leg
        pos.setXYZ(k, c.x + p.x, c.y + p.y, c.z + p.z);
      }
    }
    geo.computeVertexNormals();
    const g = new THREE.Group();
    g.add(new THREE.Mesh(geo, main));
    // Ribbed cuff and a stripe.
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.05, 14, 48).rotateX(Math.PI / 2), ivory);
    cuff.position.set(0, 1.04, 0); g.add(cuff);
    const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.262, 0.028, 10, 48).rotateX(Math.PI / 2), accent);
    stripe.position.set(0, 0.86, 0); g.add(stripe);
    // Grip dots along the sole.
    const dotGeo = new THREE.SphereGeometry(0.035, 12, 8).scale(1, 0.45, 1);
    const dots = new THREE.InstancedMesh(dotGeo, accent, 42);
    const m4 = new THREE.Matrix4();
    let n = 0;
    for (let a = 0; a < 14; a++) {
      const u = 0.42 + a * 0.034;
      curve.getPointAt(Math.min(u, 0.98), c);
      const r = radius(u) * 0.82;
      for (const z of [-0.12, 0, 0.12]) {
        const zz = z * radius(u) / 0.26;
        m4.makeTranslation(c.x, c.y - Math.sqrt(Math.max(0, r * r - zz * zz)) - 0.005, zz);
        dots.setMatrixAt(n++, m4);
      }
    }
    dots.count = n;
    g.add(dots);
    return g;
  }
  const socks = new THREE.Group();
  const s1 = sock(fabric, wine), s2 = sock(fabric, wine);
  s1.position.set(-0.3, 0, 0.15); s1.rotation.set(0.1, 0.5, 0.05);
  s2.position.set(0.35, -0.12, -0.2); s2.rotation.set(-0.05, 0.9, -0.12);
  socks.add(s1, s2);
  scene.add(socks);

  /* ---------- anchors, travel and arrival ---------- */
  const anchor = name => document.querySelector('[data-anchor="' + name + '"]');
  const box = el => { const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, w: b.width, h: b.height, b }; };
  const smooth = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
  const lerp = (a, b, t) => a + (b - a) * t;
  const onScreen = (y, size) => y > -size * 1.5 && y < H + size * 1.5;
  // From the end of the hero to the moment an anchor sits mid-screen.
  // Quiet version: the objects stay in the hero and leave the screen with it,
  // so nothing floats over the words further down the page.
  function travel(el) {
    return { t: 0, c: box(el), lift: Math.max(0, window.scrollY - M.track) };
  }
  // A local object: comes up into place as its anchor enters the screen.
  function arrive(el) {
    const c = box(el);
    return { q: smooth((H - c.b.top) / (H * 0.55)), c };
  }

  const ptr = { x: 0, y: 0, tx: 0, ty: 0 };
  window.addEventListener('pointermove', e => { ptr.tx = e.clientX / W * 2 - 1; ptr.ty = e.clientY / H * 2 - 1; }, { passive: true });

  const stretch = { x: 1, v: 0 };
  const A = {
    spring: anchor('spring'), ball: anchor('ball'), dumbbells: anchor('dumbbells'),
    // Below-the-hero decorations are off: the photographs carry those sections.
    stones: null, wear: null, socks: null, ring2: null
  };
  [wear, socks, ring2, ...stones].forEach(o => { o.visible = false; });
  const clock = new THREE.Clock();
  let shown = false, wasAny = true;

  function frame() {
    window.requestAnimationFrame(frame);
    if (document.hidden) return;
    const t = clock.getElapsedTime();
    M.update();
    ptr.x += (ptr.tx - ptr.x) * 0.05; ptr.y += (ptr.ty - ptr.y) * 0.05;
    const r = M.r, r0 = M.r0, e = M.e || 0;
    const small = W < 760;
    let any = false;

    /* Ring: frames the window, grows with it, and passes the camera. */
    place(ring, M.cx, M.cy, r * 0.985, 1 - TUBE);
    ring.rotation.set(ptr.y * 0.08 + Math.sin(t * 0.6) * 0.035, ptr.x * 0.1 + Math.cos(t * 0.5) * 0.04, t * 0.12 + M.p * 2.2);
    ring.visible = r < M.rMax * 0.97 && M.heroTop > -M.track - H;
    any = any || ring.visible;

    /* Hero objects that travel: [object, anchor, hero spot (in r0, phone / computer), size in r0, units] */
    const hero = (fx, fy, dx, dy) => ({
      x: M.cx + r0 * fx + e * r0 * dx,
      y: M.cy + r0 * fy + e * r0 * dy
    });

    if (A.spring) {
      const h = hero(small ? 0.92 : 1.42, small ? -1.32 : -0.92, 1.2, -0.9);
      const tr = travel(A.spring);
      const len = lerp(r0 * (small ? 1.25 : 1.45), tr.c.h, tr.t);
      const x = lerp(h.x, tr.c.x, tr.t), y = lerp(h.y - tr.lift, tr.c.y, tr.t);
      const climb = 1 - Math.min(1.2, Math.max(-0.2, tr.c.y / H));
      const target = tr.t < 1 ? 1 + Math.sin(t * 1.4) * 0.04 : 0.82 + climb * 0.55;
      stretch.v += (target - stretch.x) * 0.09; stretch.v *= 0.86; stretch.x += stretch.v;
      place(spring, x - ptr.x * 10, y - ptr.y * 8, len, COIL_L);
      coil.scale.y = stretch.x;
      loops.forEach(l => { l.position.y = l.userData.sy * (COIL_L / 2 * stretch.x + 0.13); });
      spring.rotation.set(0.25, t * 0.5, lerp(-0.62, -0.08, tr.t));
      spring.visible = onScreen(y, len); any = any || spring.visible;
    }

    if (A.ball) {
      const h = hero(small ? -0.95 : -1.5, small ? -1.45 : -0.78, -1.0, -0.8);
      const tr = travel(A.ball);
      const d = lerp(r0 * (small ? 0.46 : 0.5), tr.c.w, tr.t);
      const bounce = tr.t >= 1 ? Math.abs(Math.sin(t * 1.6)) * d * 0.06 : Math.sin(t * 0.9) * 6;
      const x = lerp(h.x, tr.c.x, tr.t), y = lerp(h.y - tr.lift, tr.c.y, tr.t) - bounce;
      place(ball, x - ptr.x * 14, y - ptr.y * 10, d / 2, 1);
      ball.rotation.set(0.4 + t * 0.2, t * 0.35 + window.scrollY * 0.003, 0.2);
      ball.visible = onScreen(y, d); any = any || ball.visible;
    }

    if (A.dumbbells) {
      const h = hero(small ? -0.7 : -1.42, small ? 1.15 : 0.78, -0.9, 0.7);
      const tr = travel(A.dumbbells);
      const w = lerp(r0 * (small ? 0.95 : 1.05), tr.c.w, tr.t);
      const x = lerp(h.x, tr.c.x, tr.t), y = lerp(h.y - tr.lift, tr.c.y, tr.t);
      place(dumbbells, x - ptr.x * 12, y - ptr.y * 9, w, 1.3);
      dumbbells.rotation.set(
        lerp(0.5 + Math.sin(t * 0.5) * 0.15, 0.35, tr.t),
        lerp(t * 0.4, 0.5 + Math.sin(t * 0.4) * 0.12, tr.t),
        lerp(-0.35 + Math.cos(t * 0.45) * 0.12, -0.08, tr.t)
      );
      dumbbells.visible = onScreen(y, w); any = any || dumbbells.visible;
    }

    /* Stones: fall one by one into a balanced stack on the spa card. */
    if (A.stones) {
      const { q, c } = arrive(A.stones);
      const unit = c.w * 0.34;
      let stackY = c.b.bottom;
      stones.forEach((m, i) => {
        const qi = smooth(Math.min(1, Math.max(0, (q - i * 0.18) / 0.64)));
        const size = unit * m.userData.size, h = size * 0.42;
        stackY -= h;
        const x = c.x + [0, size * 0.08, -size * 0.06][i];
        const y = stackY - (1 - qi) * H * 0.35;
        stackY -= h * 0.92;
        place(m, x + ptr.x * (4 + i * 3), y, size, 1);
        m.rotation.set(0.08 * (i - 1) + (1 - qi) * 1.2, i * 1.3 + (1 - qi) * 2, 0.05 * (1 - i));
        m.visible = qi > 0.01 && onScreen(y, size); any = any || m.visible;
      });
    }

    /* Local objects: come up into place, then float. */
    const local = (obj, el, unit, rot) => {
      if (!el) return;
      const { q, c } = arrive(el);
      const y = c.y + (1 - q) * 140 + Math.sin(t * 0.9 + unit) * 5;
      place(obj, c.x - ptr.x * 10, y - ptr.y * 8, c.w * (0.6 + 0.4 * q), unit);
      rot(obj, q);
      obj.visible = q > 0.01 && onScreen(y, c.h); any = any || obj.visible;
    };
    local(wear, A.wear, 2.3, (o, q) => o.rotation.set(0.15 + (1 - q) * 0.8, Math.sin(t * 0.5) * 0.35 - 0.2, (1 - q) * -0.6));
    local(socks, A.socks, 1.9, (o, q) => o.rotation.set(-0.5 + (1 - q) * 1.0, -0.6 + Math.sin(t * 0.45) * 0.3, 0.15 + (1 - q) * 0.8));

    if (A.ring2) {
      const c = box(A.ring2);
      ring2.visible = onScreen(c.y, c.h);
      if (ring2.visible) {
        place(ring2, c.x, c.y, c.w * 0.5, 1 + TUBE + 0.14);
        ring2.rotation.set(0.35 + Math.sin(t * 0.5) * 0.08, window.scrollY * 0.0022 + t * 0.25, 0.2);
        any = true;
      }
    }

    // Render while anything is on screen, plus one frame after, so nothing is left behind.
    if (any || wasAny || !shown) {
      wasAny = any;
      renderer.render(scene, camera);
      if (!shown) { shown = true; canvas.classList.add('is-on'); }
    }
  }
  window.requestAnimationFrame(frame);
}
