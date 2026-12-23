// Krumm gebaut im Haus: Bauwerke aus Papier, Basteltisch-Insel, Folgenwand.
export function krummBauen(k) {
  const { THREE, szene, box, zyl, mat, leucht, mix, kanten, CSS2DObject, leinwand, animiert, laternen, raumLampen, SCHATTEN, V, rnd, zackig, TEX, kristall, HOLZ, raumObjekte, FOLGEN, waehleFolge } = k;
  const F = { creme: 0xf4e7cf, orange: 0xff7a2f, rot: 0xd8452e, tuerkis: 0x2ba6a0, gelb: 0xffc93d, tinte: 0x2a2733, papier: 0xfffaf0, karton: 0xc79a68 };
  const SCHNITT = new THREE.LineBasicMaterial({ color: 0xdccfb8, transparent: true, opacity: .55 });   // weiße Schnittkante, wie ausgeschnittenes Papier
  const PLAN = new THREE.LineBasicMaterial({ color: 0x6fc4ea, transparent: true, opacity: .75 });
  const planM = new THREE.MeshStandardMaterial({ color: 0x2c8fd6, emissive: 0x1c6fb8, emissiveIntensity: .35, transparent: true, opacity: .26, depthWrite: false });
  const korn = leinwand(128, 128, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${rnd() < .5 ? '120,90,60' : '255,255,255'},${rnd() * .22})`; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1); } });
  const pap = f => mat(f, { map: korn, roughness: .95 });
  function fertigMachen(g, plan) {
    if (plan) g.traverse(o => { if (o.isMesh) { o.material = planM; o.castShadow = o.receiveShadow = false; } });
    return kanten(g, plan ? PLAN : SCHNITT, 28);
  }
  // Fenster-Raster als Textur: leuchtet warm
  const fensterTex = (cols, rows, an = .55) => leinwand(cols * 14, rows * 14, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { g.fillStyle = rnd() < an ? ['#ffd48a', '#ffbf5e', '#fff0c8'][Math.floor(rnd() * 3)] : '#120d18'; g.fillRect(x * 14 + 2, y * 14 + 4, 10, 7); } }, false);
  const BAU = {
    citi(plan) {   // Citicorp: Turm auf vier Stützen in der Mitte der Seiten, schräges Dach
      const g = new THREE.Group();
      for (const [x, z] of [[1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]]) box(.42, 1.7, .42, pap(F.orange), x, .85, z, g);
      box(.7, 1.7, .7, pap(F.karton), 0, .85, 0, g);
      const fm = new THREE.MeshStandardMaterial({ color: 0xd9a77c, emissive: 0xffffff, emissiveMap: fensterTex(9, 6), emissiveIntensity: .8, roughness: .9 });
      for (let i = 0; i < 4; i++) { const e = box(2.7, 1.42, 2.7, fm, (i % 2 ? .05 : -.04), 2.45 + i * 1.46, (i % 2 ? -.04 : .05), g); e.rotation.y = (i % 2 ? 1 : -1) * .012; }
      const d = new THREE.Mesh(new THREE.CylinderGeometry(0, 0, 0), pap(F.creme)); d.geometry = new THREE.BufferGeometry();
      const a = 1.38, y0 = 7.56, y1 = 9.1; const p = [-a, y0, a, a, y0, a, a, y0, -a, -a, y0, -a, -a, y1, -a, a, y1, -a];
      const ix = [[0, 1, 5], [0, 5, 4], [2, 3, 4], [2, 4, 5], [1, 2, 5], [3, 0, 4]]; const v = []; for (const t of ix) for (const i of t) v.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
      d.geometry.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); d.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(v.length / 3 * 2), 2)); d.geometry.computeVertexNormals(); d.castShadow = SCHATTEN; g.add(d);
      if (!plan) { // rote Warnlampe und Windstreifen
        const l = box(.16, .16, .16, leucht(0xff4030, 3), 1.2, 9.2, -1.2, g); l.userData.ohneKante = true;
      }
      return g;
    },
    tacoma(plan) {   // Hängebrücke, Fahrbahn wellt sich
      const g = new THREE.Group(), L = 9;
      for (const x of [-2.6, 2.6]) { for (const z of [-.55, .55]) box(.24, 4.6, .24, pap(F.tuerkis), x, 2.3, z, g); for (const y of [1.6, 3.0, 4.4]) box(.2, .18, 1.2, pap(F.tuerkis), x, y, 0, g); }
      const n = 22; for (let i = 0; i < n; i++) { const x = -L / 2 + (i + .5) * L / n, w = Math.sin(x * 1.5) * .22, b = box(L / n + .02, .14, 1.3, pap(i % 2 ? F.creme : 0xe9d6b4), x, 1.5 + w, 0, g); b.rotation.x = Math.sin(x * 1.25) * .34; b.rotation.z = Math.cos(x * 1.5) * .3; }
      const kabel = [[-4.5, 1.6, -2.6, 4.6], [2.6, 4.6, 4.5, 1.6]];
      for (const z of [-.6, .6]) {
        for (const [a, b, c, d] of kabel) { const l = Math.hypot(c - a, d - b), s = box(l, .07, .07, pap(F.tinte), (a + c) / 2, (b + d) / 2, z, g); s.rotation.z = Math.atan2(d - b, c - a); }
        for (let i = 0; i < 10; i++) { const x = -2.6 + (i + .5) * .52, y = 2.1 + (x / 2.6) ** 2 * 2.4, s = box(.56, .06, .06, pap(F.tinte), x, y, z, g); s.rotation.z = Math.atan(2 * x / 6.76 * 2.4); const h = y - 1.6; if (i % 2) box(.03, h, .03, pap(F.tinte), x, 1.6 + h / 2, z, g); }
      }
      return g;
    },
    oper() {   // Sydney: Muschelschalen auf einem Sockel
      const g = new THREE.Group(); box(6, .5, 3.4, pap(F.karton), 0, .25, 0, g); box(5.4, .3, 2.9, pap(0xe2c08d), 0, .65, 0, g);
      for (const [x, z, s, r] of [[-1.7, -.5, 1.5, 0], [-.5, -.5, 1.9, 0], [.9, -.5, 1.4, 0], [2.0, -.5, 1.0, 1], [-.9, .9, 1.0, 0], [.2, .9, 1.25, 0], [1.3, .9, .85, 1]]) {
        const m = new THREE.Mesh(new THREE.SphereGeometry(s, 7, 5, 0, Math.PI, 0, Math.PI / 2), mat(F.papier, { map: korn, side: THREE.DoubleSide })); m.scale.set(.62, 1.5, .8); m.rotation.y = r ? -Math.PI / 2 : Math.PI / 2; m.position.set(x, .8, z); m.castShadow = SCHATTEN; g.add(m);
      }
      return g;
    },
    mueng(plan) {   // Müngstener Brücke: Bogen aus zwei Hälften, in der Mitte die Lücke mit dem Funken
      const g = new THREE.Group(), n = 14, R = x => 4.3 - (x / 4.6) ** 2 * 3.9;
      const stab = (x0, y0, x1, y1, z, f, d = .15) => { const s = box(Math.hypot(x1 - x0, y1 - y0) + .04, d, d, pap(f), (x0 + x1) / 2, (y0 + y1) / 2, z, g); s.rotation.z = Math.atan2(y1 - y0, x1 - x0); };
      for (const z of [-.6, .6]) for (let i = 0; i < n; i++) { const x0 = -4.6 + i * 9.2 / n, x1 = x0 + 9.2 / n; stab(x0, R(x0), x1, R(x1), z, F.orange, .2); stab(x0, R(x0) * .86 - .25, x1, R(x1) * .86 - .25, z, F.orange, .16); stab(x0, R(x0), x1, R(x1) * .86 - .25, z, F.rot, .1); }
      box(10.4, .2, 1.5, pap(F.creme), 0, 4.95, 0, g); for (const z of [-.7, .7]) box(10.4, .22, .05, pap(F.karton), 0, 5.2, z, g);
      for (const x of [-4.2, -3.1, -2.1, 2.1, 3.1, 4.2]) for (const z of [-.5, .5]) { const y = R(x); box(.13, 4.9 - y, .13, pap(F.rot), x, y + (4.9 - y) / 2, z, g); }
      if (!plan) { const zug = [F.tuerkis, F.gelb, F.gelb]; zug.forEach((f, i) => { box(1.2, .7, .8, pap(f), -3.4 + i * 1.32, 5.5, 0, g); for (const q of [-.35, 0, .35]) box(.22, .24, .84, leucht(0xffd48a, 1.5), -3.4 + i * 1.32 + q, 5.6, 0, g).userData.ohneKante = true; }); }
      return g;
    },
    kanal() {   // Magdeburg: Trog mit Wasser und Papierschiff
      const g = new THREE.Group(); box(7.2, .3, 2.2, pap(F.creme), 0, 1.9, 0, g); for (const z of [-1, 1]) box(7.2, .7, .18, pap(F.karton), 0, 2.3, z, g);
      box(7, .08, 1.8, pap(F.tuerkis), 0, 2.42, 0, g); for (const x of [-2.8, -.9, .9, 2.8]) { box(.5, 1.8, 1.8, pap(0xe2c08d), x, .9, 0, g); }
      const s = new THREE.Group(); box(1.8, .3, .8, pap(F.rot), 0, .15, 0, s); box(.6, .5, .5, pap(F.papier), -.4, .55, 0, s); s.position.set(-.6, 2.45, 0); g.add(s); return g;
    },
    pisa() {   // schiefer Turm
      const g = new THREE.Group(), t = new THREE.Group(); for (let i = 0; i < 7; i++) { zyl(1.02, 1.02, .72, 12, pap(i % 2 ? F.papier : F.creme), 0, .5 + i * .92, 0, t); zyl(1.2, 1.2, .16, 12, pap(F.karton), 0, .92 + i * .92, 0, t); if (i) for (let q = 0; q < 10; q++) { const a = q / 10 * 6.283; box(.1, .7, .1, pap(F.papier), Math.cos(a) * 1.13, .5 + i * .92, Math.sin(a) * 1.13, t); } }
      zyl(.75, .75, .8, 10, pap(F.papier), 0, 6.95, 0, t); t.rotation.z = -.13; g.add(t); zyl(1.9, 2.1, .25, 14, pap(F.karton), 0, .12, 0, g); return g;
    },
    balkon() {   // Hauswand, der Balkon hängt schief
      const g = new THREE.Group(); box(4.6, 6.4, 1.8, pap(F.creme), 0, 3.2, -1.2, g); box(5, .3, 2.2, pap(F.rot), 0, 6.5, -1.2, g);
      for (const y of [1.3, 4.9]) for (const x of [-1.4, 0, 1.4]) box(.8, 1.1, .1, pap(F.tuerkis), x, y, -.27, g);
      box(1.1, 1.7, .1, pap(F.karton), 0, 3.3, -.27, g);
      const b = new THREE.Group(); box(3.2, .24, 1.7, pap(F.karton), 0, 0, .85, b); box(3.2, .1, .1, pap(F.orange), 0, 1, 1.65, b); for (let i = 0; i < 9; i++) box(.08, 1, .08, pap(F.orange), -1.55 + i * .3875, .5, 1.65, b); for (const x of [-1.55, 1.55]) box(.1, .1, 1.6, pap(F.orange), x, 1, .85, b);
      b.position.set(0, 2.45, -.25); b.rotation.set(.3, 0, -.09); g.add(b); return g;
    },
    loop() {   // Looping als Tropfen, oben enger als unten
      const g = new THREE.Group(), n = 30, P = t => { const a = t * 6.283, q = Math.sin(a / 2) ** 2; return [Math.sin(a) * (3.1 - 1.5 * q), .5 + 6 * q]; };
      const stab = (a, b, z) => { const q = box(Math.hypot(b[0] - a[0], b[1] - a[1]) + .06, .16, .16, pap(F.orange), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z, g); q.rotation.z = Math.atan2(b[1] - a[1], b[0] - a[0]); };
      for (let i = 0; i < n; i++) { const a = P(i / n), b = P((i + 1) / n), z = (i / n - .5) * 1.2; stab(a, b, z - .4); stab(a, b, z + .4); if (i % 2) box(.12, .12, .9, pap(F.creme), a[0], a[1], z, g); }
      for (const q of [-1, 1]) box(3.4, .16, .9, pap(F.orange), q * 2.4, .45, q * .6, g);
      for (const x of [-1.9, 1.9]) box(.16, 4.2, .16, pap(F.karton), x, 2.1, -.9, g);
      for (let i = 0; i < 2; i++) box(1, .6, .8, pap(i ? F.gelb : F.rot), -2.9 + i * 1.15, .95, -.6, g); return g;
    },
    aufzug() {   // Schacht im Schnitt, die Kabine hängt an einem gerissenen Seil
      const g = new THREE.Group(); box(3.2, .3, 2.6, pap(F.karton), 0, .15, 0, g); box(3.2, .4, 2.6, pap(F.rot), 0, 8, 0, g); box(3.2, 7.6, .16, pap(F.creme), 0, 4, -1.2, g);
      for (const x of [-1.5, 1.5]) for (const z of [-1.1, 1.1]) box(.18, 7.6, .18, pap(F.tuerkis), x, 4, z, g);
      for (let i = 1; i < 5; i++) for (const x of [-1.5, 1.5]) box(.12, .12, 2.2, pap(F.tuerkis), x, i * 1.6, 0, g);
      const k = new THREE.Group(); box(2.3, 2.2, 1.7, pap(F.orange), 0, 0, 0, k); for (const x of [-.5, .5]) box(.9, 1.8, .08, pap(F.creme), x, -.05, .88, k); k.position.set(0, 3, 0); k.rotation.z = .07; g.add(k);
      const o = box(.09, 1.9, .09, pap(F.tinte), 0, 6.9, 0, g); o.rotation.z = .12; const u = box(.09, 1.1, .09, pap(F.tinte), -.2, 4.6, 0, g); u.rotation.z = -.35; return g;
    },
    fenster() {   // Flugzeug mit eckigen Fenstern
      const g = new THREE.Group(), t = new THREE.Group(); const r = zyl(1, 1, 6.4, 12, pap(F.papier), 0, 0, 0, t); r.rotation.z = Math.PI / 2; const n = zyl(.35, 1, 1.4, 12, pap(F.orange), -3.9, 0, 0, t); n.rotation.z = Math.PI / 2; const h = zyl(1, .3, 1.9, 12, pap(F.papier), 4.1, .2, 0, t); h.rotation.z = Math.PI / 2;
      for (let i = 0; i < 6; i++) box(.5, .5, 2.06, pap(i === 2 ? F.rot : F.tinte), -2.3 + i * .85, .25, 0, t);
      box(1.7, .16, 8.6, pap(F.tuerkis), .3, -.35, 0, t); box(.9, .12, 3.4, pap(F.tuerkis), 4.5, .4, 0, t); const f = box(1.1, 2, .16, pap(F.orange), 4.6, 1.4, 0, t); f.rotation.z = -.3;
      t.position.y = 3.6; t.rotation.z = -.12; g.add(t); box(.3, 3, .3, pap(F.karton), .2, 1.5, 0, g); box(2.4, .2, 1.8, pap(F.karton), .2, .1, 0, g); return g;
    },
    reib() {   // Auto rutscht quer, die Bremsspur fehlt
      const g = new THREE.Group(); box(8, .16, 4, pap(0x5b5670), 0, .08, 0, g); for (let i = 0; i < 4; i++) box(1, .03, .2, pap(F.papier), -3 + i * 2, .18, 0, g);
      const a = new THREE.Group(); box(3.4, .8, 1.7, pap(F.rot), 0, .8, 0, a); box(1.9, .75, 1.5, pap(F.creme), .15, 1.55, 0, a); for (const z of [-.77, .77]) box(1.5, .45, .06, pap(F.tuerkis), .15, 1.58, z, a); for (const x of [-1.1, 1.1]) for (const z of [-.85, .85]) zyl(.42, .42, .3, 10, pap(F.tinte), x, .42, z, a).rotation.x = Math.PI / 2;
      a.position.set(.6, .2, .1); a.rotation.y = .75; g.add(a); return g;
    },
    eis() {   // Eisfläche mit Rissen, eine Figur mit Helm bricht ein
      const g = new THREE.Group(); box(7.4, .3, 4.6, pap(F.tuerkis), 0, .15, 0, g);
      for (const [x, z, w, d, q] of [[-2.4, -1.1, 2.4, 2.2, .05], [-2.2, 1.2, 2.7, 2, -.06], [2.3, -1, 2.6, 2.3, -.04], [2.5, 1.3, 2.2, 1.8, .08], [0, -1.6, 1.8, 1.2, .1], [.1, 1.75, 2, .9, -.1]]) { const b = box(w, .26, d, pap(F.papier), x, .48, z, g); b.rotation.y = q; b.rotation.z = q * .7; }
      box(.7, 1.2, .5, pap(F.orange), 0, 1.0, .1, g); box(.55, .5, .5, pap(0xf1c9a0), 0, 1.85, .1, g); zyl(.2, .42, .36, 9, pap(F.gelb), 0, 2.25, .1, g); for (const q of [-1, 1]) box(.9, .2, .2, pap(F.orange), q * .7, 1.45, .1, g).rotation.z = q * .5; return g;
    },
    strom() {   // Zwei Masten, eine Leitung liegt auf dem Auto
      const g = new THREE.Group(); box(8, .16, 3, pap(F.karton), 0, .08, 0, g);
      for (const x of [-3.2, 3.2]) { box(.3, 6, .3, pap(F.tuerkis), x, 3, -.7, g); for (const y of [4.4, 5.5]) box(.2, .2, 2.4, pap(F.tuerkis), x, y, -.7, g); }
      const seil = (a, b, h, z) => { for (let i = 0; i < 10; i++) { const t0 = i / 10, t1 = (i + 1) / 10, y = t => a[1] + (b[1] - a[1]) * t - h * 4 * t * (1 - t), x0 = a[0] + (b[0] - a[0]) * t0, x1 = a[0] + (b[0] - a[0]) * t1; const s = box(Math.hypot(x1 - x0, y(t1) - y(t0)) + .03, .07, .07, pap(F.tinte), (x0 + x1) / 2, (y(t0) + y(t1)) / 2, z, g); s.rotation.z = Math.atan2(y(t1) - y(t0), x1 - x0); } };
      seil([-3.2, 5.6], [3.2, 5.6], .6, -1.7); seil([-3.2, 5.6], [.2, 2.1], .5, .3);
      box(2.8, .7, 1.4, pap(F.orange), .4, .8, .3, g); box(1.6, .6, 1.2, pap(F.creme), .5, 1.45, .3, g); for (const x of [-.5, 1.3]) for (const z of [-.45, 1.05]) zyl(.34, .34, .24, 10, pap(F.tinte), x, .4, z, g).rotation.x = Math.PI / 2; return g;
    },
    neu() {   // Folge ohne eigenes Bauwerk: Pappkarton mit Bleistift
      const g = new THREE.Group(); box(3.4, 2.2, 2.6, pap(F.karton), 0, 1.1, 0, g); for (const q of [-1, 1]) { const d = box(3.4, .12, 1.4, pap(0xe2c08d), 0, 2.5, q * 1.7, g); d.rotation.x = q * .6; } const b = box(.3, 3.2, .3, pap(F.gelb), .5, 2.8, 0, g); b.rotation.z = -.25; return g;
    },
  };
  const papierVon = f => { const b = BAU[f.bau] || BAU.neu, g = b(f.fertig < 4);
    if (f.fertig >= 4) return fertigMachen(g, false); if (f.fertig < 2) return fertigMachen(g, true);
    const t = []; g.traverse(o => { if (o.isMesh) t.push(o); }); t.forEach((o, i) => { if (i >= t.length * f.fertig / 5) { o.material = planM; o.castShadow = false; } }); return kanten(g, PLAN, 28); };   // im Bau: halb Papier, halb Bauplan
  // Kartenbild: das Papier-Bauwerk selbst, einmal abfotografiert
  function fotos() {
    let rr; try { rr = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); } catch { return; }
    rr.setSize(186, 312, false); rr.toneMapping = THREE.ACESFilmicToneMapping; rr.toneMappingExposure = 1.15;
    for (const f of FOLGEN) { try {
      const s = new THREE.Scene(), plan = f.fertig < 2; s.background = new THREE.Color(plan ? 0x123f6b : f.fertig < 4 ? 0x3f4c73 : [0xe9a15f, 0x3aa79f, 0xe7c35a, 0xd97a5b][FOLGEN.indexOf(f) % 4]);
      s.add(new THREE.HemisphereLight(0xffffff, 0xb08a6a, 1.6)); const l = new THREE.DirectionalLight(0xfff0dc, 2.6); l.position.set(-4, 8, 7); s.add(l);
      const g = papierVon(f); g.rotation.y = f.bau === 'citi' ? .95 : .5; s.add(g); g.updateMatrixWorld(true); const bx = new THREE.Box3().setFromObject(g), m = bx.getCenter(new THREE.Vector3()), q = bx.getSize(new THREE.Vector3());
      const h = Math.max(q.y * 1.25, Math.max(q.x, q.z) * 1.02 * 312 / 186) / 2, w = h * 186 / 312, c = new THREE.OrthographicCamera(-w, w, h, -h, .1, 80); c.position.copy(m).add(new THREE.Vector3(0, 9, 26)); c.lookAt(m); rr.render(s, c); f.bild = rr.domElement.toDataURL('image/jpeg', .86);
    } catch (e) { console.warn('Kartenbild', f.bau, e); } }
    rr.dispose(); rr.forceContextLoss();
  }
  fotos();
  // ---------------------------------------------------------------- Folgenwand im Krumm-Studio
  function wandBild(f, i) {
    let bild = null; const w = 270, h = 480, tex = leinwand(w, h, g => { male(g); }, false);
    const c = tex.image;
    function male(g) {
      if (bild) { g.drawImage(bild, 0, 0, w, h); return; }
      g.fillStyle = '#123a63'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(143,227,255,.28)'; g.lineWidth = 1.5; for (let x = 0; x < w; x += 27) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } for (let y = 0; y < h; y += 27) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
      g.fillStyle = '#dff6ff'; g.font = '800 38px Segoe UI'; g.textAlign = 'center'; g.fillText(f.ort || '', w / 2, h / 2); g.font = '600 24px Segoe UI'; g.fillStyle = '#8fd8ff'; g.fillText('Bauplan', w / 2, h / 2 + 38);
    }
    if (f.bild) { const im = new Image(); im.onload = () => { bild = im; male(c.getContext('2d')); tex.needsUpdate = true; }; im.src = f.bild; }
    return tex;
  }
  function studio(g, RT) {
    const y = 1.72, z = -RT / 2 + .2;
    FOLGEN.slice(0, 6).forEach((f, i) => {
      const x = -4.75 + i * 1.9; box(1.42, 2.36, .1, mat(0x1b1822), x, y, z, g);
      const p = new THREE.Mesh(new THREE.PlaneGeometry(1.26, 2.2), new THREE.MeshStandardMaterial({ color: 0, emissive: 0xffffff, emissiveMap: wandBild(f, i), emissiveIntensity: f.bild ? 1.0 : .6 })); p.position.set(x, y, z + .06); p.userData.ohneKante = true; g.add(p);
    });
    // Aufnahmetisch in der Mitte: das Bauwerk von heute steht im Licht
    const t = new THREE.Group(); box(2.1, .12, 2.1, HOLZ, 0, .7, 0, t); for (const a of [-1, 1]) for (const b of [-1, 1]) box(.12, .7, .12, mat(0x2a2733), a * .9, .35, b * .9, t);
    box(1.95, .03, 1.95, mat(0x1f7a6d), 0, .775, 0, t); kanten(t);
    const m = fertigMachen((BAU[(FOLGEN[0] || {}).bau] || BAU.citi)(false)); m.scale.setScalar(.27); m.position.set(0, .79, 0); m.rotation.y = .5; t.add(m); t.position.set(0, 0, 1.3); g.add(t);
    for (const [x, zz, r] of [[-1.55, 2.6, .55], [1.6, .1, -2.4]]) {   // Softboxen
      const s = new THREE.Group(); zyl(.03, .03, 2.3, 6, mat(0x171a24), 0, 1.15, 0, s); for (let i = 0; i < 3; i++) box(.05, .05, .7, mat(0x171a24), 0, .06, .25, s).rotation.y = i * 2.09;
      const b = box(.85, .85, .22, mat(0x171a24), 0, 2.35, 0, s); b.rotation.x = .35; const w = box(.78, .78, .04, leucht(0xfff0d8, 2.4), 0, 2.31, .12, s); w.rotation.x = .35; w.userData.ohneKante = true;
      s.position.set(x, 0, zz); s.rotation.y = r + Math.PI; g.add(kanten(s));
    }
    const kam = new THREE.Group(); for (let i = 0; i < 3; i++) { const b = box(.05, 1.3, .05, mat(0x171a24), Math.cos(i * 2.1) * .22, .62, Math.sin(i * 2.1) * .22, kam); b.rotation.z = Math.cos(i * 2.1) * .2; b.rotation.x = -Math.sin(i * 2.1) * .2; }
    box(.5, .36, .62, mat(0x232031), 0, 1.45, 0, kam); zyl(.13, .16, .3, 10, mat(0x0d0f16), 0, 1.45, -.42, kam).rotation.x = Math.PI / 2; zyl(.17, .17, .1, 10, mat(F.orange), .0, 1.75, .05, kam); zyl(.17, .17, .1, 10, mat(F.orange), .0, 1.75, .28, kam);
    const rl = box(.07, .07, .03, leucht(0xff4030, 3), .16, 1.56, -.32, kam); rl.userData.ohneKante = true; kam.position.set(0, 0, 3.7); g.add(kanten(kam));
  }

  // ---------------------------------------------------------------- Basteltisch-Insel (Variante B)
  const orte = new Map();
  function insel(cx, cz) {
    const g = new THREE.Group(), R = 18.4; g.position.set(cx, 0, cz);
    const matte = leinwand(1024, 1024, (c, w, h) => { c.fillStyle = '#17695f'; c.fillRect(0, 0, w, h); for (let i = 0; i <= 32; i++) { c.strokeStyle = i % 4 ? 'rgba(220,255,240,.13)' : 'rgba(230,255,245,.38)'; c.lineWidth = i % 4 ? 1.5 : 2.5; c.beginPath(); c.moveTo(i * 32, 0); c.lineTo(i * 32, h); c.moveTo(0, i * 32); c.lineTo(w, i * 32); c.stroke(); } for (let i = 0; i < 60; i++) { c.strokeStyle = `rgba(10,50,44,${.2 + rnd() * .3})`; c.lineWidth = 1; const x = rnd() * w, y = rnd() * h, a = rnd() * 6; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * 90, y + Math.sin(a) * 90); c.stroke(); } }, false);
    const oben = new THREE.Mesh(zackig(new THREE.CylinderGeometry(R, R - .5, 1, 13, 1), .9, true), [mat(0xe2c08d), new THREE.MeshStandardMaterial({ map: matte, roughness: .8 }), mat(0xe2c08d)]); oben.position.y = -1.3; oben.receiveShadow = SCHATTEN; g.add(oben);
    const lage = [0xf4e7cf, 0xc79a68, 0xf4e7cf, 0xd9b27c]; lage.forEach((f, i) => { const s = new THREE.Mesh(zackig(new THREE.CylinderGeometry(R - .4 - i * .9, R - 1.1 - i * .9, .62, 13, 1), 1.0, true), pap(f)); s.position.y = -2.1 - i * .66; g.add(kanten(s, SCHNITT, 20)); });
    const ft = TEX.fels; const fels = new THREE.Mesh(zackig(new THREE.CylinderGeometry(R - 4.4, 1.6, 12, 12, 3), 2.4), mat(0xffc9a0, { map: ft, roughness: .6 })); fels.position.y = -10.4; g.add(kanten(fels));
    for (let i = 0; i < 9; i++) { const a = rnd() * 6.28, y = -6 - rnd() * 8, r = 10.5 + (y + 6) * 1.05; const kk = kristall([0xff7a2f, 0xffc93d, 0xff5fa2][i % 3], Math.cos(a) * r, Math.sin(a) * r, g, 1.5 + rnd() * 1.6, false); kk.position.y = y; kk.rotation.set(Math.sin(a) * 1.2, 0, -Math.cos(a) * 1.2); }
    for (const [x, y, z, f, st] of [[7, -9, 9, 0xff7a2f, 160], [2, 9, 9, 0xffd2a0, 60], [-9, 7, 4, 0xffb070, 34]]) { const l = new THREE.PointLight(f, st, 34, 1.7); l.position.set(x, y, z); g.add(l); }
    // u = nach rechts im Bild, v = nach vorn
    const ort = (u, v) => new THREE.Vector3((u + v) * .7071, -.8, (v - u) * .7071);
    // Hohe Bauwerke hinten, flache vorn, damit sich nichts verdeckt
    const HOEHE = { citi: 9.3, aufzug: 8.3, pisa: 7.6, loop: 6.9, balkon: 6.8, strom: 6.2, mueng: 6, fenster: 5.6, neu: 4.2, tacoma: 4.8, oper: 4, kanal: 3.6, reib: 2.4, eis: 2.6 }, REIHEN = [[-10.6, [-7.6, 0, 7.6]], [-3.4, [-12, -4, 4, 12]], [3.6, [-12, -4, 4, 12]], [10.2, [-7.6, 0, 7.6]]];
    const PLAETZE = REIHEN.flatMap(([v, us]) => us.map(u => [u, v]));
    [...FOLGEN.slice(0, PLAETZE.length)].sort((x, y) => (HOEHE[y.bau] || 4.2) - (HOEHE[x.bau] || 4.2)).forEach((f, i) => {
      const [u, v] = PLAETZE[i], s = .72, b = papierVon(f), p = ort(u, v), hoch = HOEHE[f.bau] || 4.2; b.position.copy(p); b.rotation.y = Math.PI / 4 + (f.bau === 'citi' ? 1.05 : .1); b.scale.setScalar(s); g.add(b); orte.set(f.titel, new THREE.Vector3(cx + p.x, hoch * s / 2, cz + p.z));
      const e = document.createElement('div'); e.className = 'fschild ' + (f.fertig < 2 ? 'plan' : f.fertig < 4 ? 'plan bau' : 'da') + (f.fertig === 5 ? ' wartet' : ''); const n = document.createElement('b'); n.textContent = f.ort; e.append(n); if (f.fertig === 5) { const t = document.createElement('span'); t.textContent = 'wartet auf dich'; e.append(t); } e.onclick = ev => { ev.stopPropagation(); waehleFolge(f); };
      const o = new CSS2DObject(e); o.position.copy(p).setY(hoch * s - .4); o.center.set(.5, 1); g.add(o);
    });
    // Werkzeug in Übergröße: Bleistift, Klebeband, Papierstapel
    const st = new THREE.Group(); const sc = zyl(.36, .36, 6, 6, pap(F.gelb), 0, 0, 0, st); zyl(.36, 0.02, 1, 6, pap(0xf1d9b2), 0, -3.5, 0, st); zyl(.38, .38, .4, 6, mat(0xb9c0cf), 0, 3.2, 0, st); zyl(.36, .36, .5, 6, pap(F.rot), 0, 3.6, 0, st); st.rotation.set(0, 0, Math.PI / 2); const stg = new THREE.Group(); stg.add(st); stg.position.copy(ort(9.6, 14.2)).setY(-.4); stg.rotation.y = .5; g.add(kanten(stg, SCHNITT));
    const kb = new THREE.Mesh(new THREE.TorusGeometry(.9, .38, 6, 18), pap(F.orange)); kb.rotation.x = Math.PI / 2; kb.position.copy(ort(-14.6, 8.6)).setY(-.4); kb.castShadow = SCHATTEN; g.add(kanten(kb, SCHNITT));
    for (let i = 0; i < 5; i++) { const b = box(2.6, .07, 1.9, pap([F.creme, F.orange, F.tuerkis, F.papier, F.rot][i]), 0, 0, 0, g); b.position.copy(ort(-8.6, 14.4)).setY(-.75 + i * .08); b.rotation.y = .5 + i * .16; kanten(b, SCHNITT); }
    // Scheinwerfer am Rand
    for (const [u, v] of [[-13.6, -9.6], [13.8, -9.6]]) { const s = new THREE.Group(); zyl(.09, .12, 5.4, 6, mat(0x232031), 0, 2.7, 0, s); const kpf = new THREE.Group(); box(1.1, .8, .7, mat(0x232031), 0, 0, 0, kpf); const w = box(.9, .6, .05, leucht(0xffe2b0, 3), 0, 0, .38, kpf); w.userData.ohneKante = true; kpf.position.y = 5.5; kpf.rotation.x = .5; s.add(kpf); s.position.copy(ort(u, v)); s.rotation.y = Math.PI / 4 + (u < 0 ? .7 : -.9); g.add(kanten(s)); }
    szene.add(g); return g;
  }
  // Krummer Zollstock als Steg: das Markenzeichen von Krumm gebaut
  function zollstock(von, nach) {
    const n = 6, d = nach.clone().sub(von), quer = new THREE.Vector3(-d.z, 0, d.x).normalize();
    const tex = leinwand(512, 96, (c, w, h) => { c.fillStyle = '#ffc93d'; c.fillRect(0, 0, w, h); c.fillStyle = '#2a2733'; for (let i = 0; i < 32; i++) c.fillRect(i * 16, 0, 3, i % 4 ? 22 : 40); c.font = '800 34px Segoe UI'; for (let i = 0; i < 8; i++) c.fillText(String(i + 1), i * 64 + 10, 80); }, false);
    const m = new THREE.MeshStandardMaterial({ map: tex, roughness: .7 }), pk = [];
    for (let i = 0; i <= n; i++) pk.push(von.clone().addScaledVector(d, i / n).addScaledVector(quer, i && i < n ? (i % 2 ? .75 : -.75) : 0).setY(von.y + Math.sin(i / n * Math.PI) * .5));
    for (let i = 0; i < n; i++) { const a = pk[i], b = pk[i + 1], l = a.distanceTo(b), s = new THREE.Mesh(new THREE.BoxGeometry(l + .6, .2, 1.7), [mat(0xe0ab22), mat(0xe0ab22), m, mat(0xe0ab22), mat(0xe0ab22), mat(0xe0ab22)]); s.position.copy(a).add(b).multiplyScalar(.5); s.position.y += (i % 2) * .06; s.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x); s.rotation.z = Math.atan2(b.y - a.y, Math.hypot(b.x - a.x, b.z - a.z)); s.castShadow = s.receiveShadow = SCHATTEN; szene.add(kanten(s, SCHNITT)); const nt = zyl(.2, .2, .12, 10, mat(0xd9dde6, { metalness: .7, roughness: .3 }), b.x, b.y + .2, b.z, szene); }
  }
  return { studio, insel, zollstock, BAU, orte };
}
export function helm(k, kopf) {   // gelber Helm mit krummem K, wie die feste Figur in den Folgen
  const { THREE, mat, box } = k; const h = new THREE.Mesh(new THREE.SphereGeometry(.31, 9, 5, 0, 6.283, 0, 1.57), mat(0xffc93d, { roughness: .45 })); h.position.set(0, .4, 0); kopf.add(h);
  box(.66, .04, .72, mat(0xffc93d, { roughness: .45 }), 0, .41, .04, kopf); box(.1, .05, .6, mat(0xffdf7a), 0, .7, 0, kopf); box(.12, .12, .02, mat(0xff7a2f), 0, .53, .3, kopf);
}
