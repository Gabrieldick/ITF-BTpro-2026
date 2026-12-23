// @ts-nocheck
// ---------- troféus: um modelo por torneio ----------
// O formato, o metal, a cor de destaque, a base e os detalhes saem do nome do torneio (sempre iguais para o mesmo torneio);
// dentro do mesmo nível os formatos não se repetem. O tamanho cresce com o nível. O do vice é o mesmo desenho, menor e em prata.
import * as THREE from 'three';
import { mat } from './02-render';

const hash = s => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };
const rng = seed => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const FORMAS = ['taça', 'taça com tampa', 'ânfora', 'tigela', 'prato', 'raquete', 'onda', 'concha', 'estrela', 'cristal', 'bola na coluna', 'coluna torcida', 'vela de barco', 'sol', 'coqueiro', 'farol', 'coroa', 'globo'];
// nível → formatos possíveis (o amador fica com os mais simples; o globo é só do Mundial)
const POOL = t => t <= 2 ? [0, 8, 5, 10, 4, 7, 13, 6] : t <= 5 ? [9, 4, 3, 6, 12, 7, 15, 10, 8, 14, 5, 13] : [1, 2, 6, 11, 5, 0, 12, 16, 15, 14, 13, 3, 7, 10, 9, 8, 4];
const OUROS = ['#e8b923', '#f1c96a', '#d9982f', '#e3a07c', '#f0d48a'], DESTAQUES = ['#1f6fd6', '#e2364a', '#0fa3a3', '#ff7a1a', '#2a9d5b', '#7b4fc9', '#e86fa0', '#0b1a3a'];
const BASES = [['#111214', .35], ['#5a3a24', .6], ['#f2efe9', .3], ['#1d3557', .35], ['#3a2a20', .55]];
const limpa = n => String(n || 'Torneio').replace(/ · .*$/, '').trim();
let CIDADES = null; // (preenchido pela carreira: lista de torneios de cada nível, para não repetir formato no mesmo nível)
const setTournaments = l => { CIDADES = l; };
function trophyLook(name, tier) {
  const n = limpa(name), R = rng(hash(n)), P = POOL(tier), L = CIDADES && CIDADES[tier], i = L ? L.findIndex(c => limpa(c) === n) : -1;
  const forma = tier >= 9 ? 17 : P[(i >= 0 ? i + (tier % 3) * 5 : Math.floor(R() * P.length)) % P.length];
  return { n, forma, nome: FORMAS[forma], ouro: OUROS[Math.floor(R() * OUROS.length)], cor: DESTAQUES[Math.floor(R() * DESTAQUES.length)], base: BASES[Math.floor(R() * BASES.length)], redonda: R() < .5, aneis: 1 + Math.floor(R() * 3), esbelto: .88 + R() * .26, gemas: R() < .5 };
}
// altura em metros do troféu do campeão, por nível
const ALT = [.26, .3, .34, .38, .42, .46, .52, .58, .66, .74];
// reflexo do metal: céu claro, horizonte quente e chão escuro com janelas de luz (uma textura só para todos)
let ENV = null;
function env() { if (ENV) return ENV; const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 128); [[0, '#dfeaf5'], [.38, '#ffffff'], [.5, '#c9a878'], [.56, '#7d6a52'], [1, '#54483a']].forEach(([k, v]) => g.addColorStop(k, v)); x.fillStyle = g; x.fillRect(0, 0, 256, 128);
  x.fillStyle = '#6b7888'; [[20, 14], [92, 10], [150, 18], [214, 12]].forEach(([a, w]) => x.fillRect(a, 18, w, 44)); x.fillStyle = '#ffffff'; [[50, 26], [120, 18], [185, 20]].forEach(([a, w]) => x.fillRect(a, 10, w, 34)); ENV = new THREE.CanvasTexture(c); ENV.mapping = THREE.EquirectangularReflectionMapping; ENV.colorSpace = THREE.SRGBColorSpace; return ENV; }
function trophyMesh(name, tier, vice) {
  const K = trophyLook(name, tier), g = new THREE.Group(), oC = vice ? '#cfd6de' : K.ouro;
  const M = mat(oC, { metalness: 1, roughness: .2, envMap: env(), envMapIntensity: 1.25 }), A = mat(vice ? new THREE.Color(K.cor).lerp(new THREE.Color('#8f99a6'), .45) : K.cor, { metalness: .35, roughness: .22, envMap: env() }), V = mat(vice ? '#dfe9f2' : new THREE.Color(K.cor).lerp(new THREE.Color('#ffffff'), .55), { metalness: .1, roughness: .05, transparent: true, opacity: .68, envMap: env(), envMapIntensity: 1.3 });
  M.side = THREE.DoubleSide;
  const add = (geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = true; g.add(o); return o; };
  const cyl = (rt, rb, h, y, m = M, s = 24) => add(new THREE.CylinderGeometry(rt, rb, h, s), m, 0, y), ball = (r, y, m = M) => add(new THREE.SphereGeometry(r, 20, 14), m, 0, y);
  const lathe = (p, m = M) => add(new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), 28), m);
  const alca = (r, x, y, inc = 0) => [-1, 1].forEach(s => add(new THREE.TorusGeometry(r, r * .17, 8, 18, Math.PI), M, s * x, y, 0, 0, 0, s > 0 ? -Math.PI / 2 - inc : Math.PI / 2 + inc));
  const placa = (pts, d, m, z = 0) => { const s = new THREE.Shape(); pts.forEach(([x, y], i) => i ? s.lineTo(x, y) : s.moveTo(x, y)); const geo = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: .008, bevelThickness: .008, bevelSegments: 2 }); return add(geo, m, 0, 0, z - d / 2); };
  // base com a plaquinha do torneio
  const bM = mat(K.base[0], { roughness: K.base[1] }), bh = .1 + Math.min(.05, tier * .006);
  if (K.redonda) { cyl(.17, .185, bh * .6, bh * .3, bM); cyl(.145, .16, bh * .4, bh * .8, bM); } else { add(new THREE.BoxGeometry(.34, bh * .6, .34), bM, 0, bh * .3); add(new THREE.BoxGeometry(.27, bh * .4, .27), bM, 0, bh * .8); }
  cyl(.1, .13, .02, bh + .01);
  { const c = document.createElement('canvas'); c.width = 256; c.height = 56; const x = c.getContext('2d'); x.fillStyle = oC; x.fillRect(0, 0, 256, 56); x.fillStyle = '#1b1510'; x.textAlign = 'center'; x.font = '700 24px Barlow Condensed, Arial Narrow, Arial'; x.fillText(K.n.toUpperCase(), 128, 26, 240); x.font = '600 18px Barlow Condensed, Arial Narrow, Arial'; x.fillText(vice ? 'VICE-CAMPEÃO' : 'CAMPEÃO', 128, 48, 240);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; add(new THREE.PlaneGeometry(.24, .052), new THREE.MeshBasicMaterial({ map: t }), 0, bh * .3, K.redonda ? .187 : .172); }
  const y0 = bh + .02, w = K.esbelto, anel = (r, y) => add(new THREE.TorusGeometry(r, .009, 8, 30), A, 0, y, 0, Math.PI / 2);
  const f = K.forma;
  if (f === 0) { lathe([[.03, y0], [.045, y0 + .03], [.022, y0 + .1], [.03, y0 + .17], [.09 * w, y0 + .22], [.15 * w, y0 + .36], [.17 * w, y0 + .52], [.155 * w, y0 + .52], [.13 * w, y0 + .36], [0, y0 + .24]]); alca(.075, .165 * w, y0 + .4); for (let i = 0; i < K.aneis; i++) anel((.12 + i * .02) * w, y0 + .29 + i * .055); }
  else if (f === 1) { lathe([[.05, y0], [.025, y0 + .06], [.03, y0 + .14], [.13 * w, y0 + .22], [.15 * w, y0 + .4], [.14 * w, y0 + .42]]); lathe([[.15 * w, y0 + .425], [.12 * w, y0 + .5], [.03, y0 + .56], [.02, y0 + .6], [0, y0 + .6]]); ball(.032, y0 + .63, A); alca(.08, .15 * w, y0 + .33, .2); anel(.15 * w, y0 + .42); }
  else if (f === 2) { lathe([[.06, y0], [.03, y0 + .05], [.12 * w, y0 + .2], [.14 * w, y0 + .32], [.06, y0 + .48], [.05, y0 + .56], [.09, y0 + .62], [.075, y0 + .62]]); alca(.1, .085, y0 + .46); for (let i = 0; i < K.aneis; i++) anel((.137 - i * .008) * w, y0 + .27 + i * .04); }
  else if (f === 3) { lathe([[.07, y0], [.03, y0 + .06], [.035, y0 + .12], [.13, y0 + .17], [.23 * w, y0 + .3], [.24 * w, y0 + .33], [.2 * w, y0 + .29], [0, y0 + .19]]); alca(.05, .235 * w, y0 + .27); anel(.235 * w, y0 + .315); }
  else if (f === 4) { cyl(.014, .02, .12, y0 + .06); const p = cyl(.22 * w, .22 * w, .02, y0 + .33); p.rotation.x = Math.PI / 2 - .12; const q = cyl(.165 * w, .165 * w, .03, y0 + .33, A); q.rotation.x = Math.PI / 2 - .12; const r = cyl(.1 * w, .1 * w, .038, y0 + .33); r.rotation.x = Math.PI / 2 - .12; }
  else if (f === 5) { cyl(.018, .022, .2, y0 + .1, A); cyl(.026, .02, .07, y0 + .22); const r = cyl(.14, .14, .035, y0 + .4, M, 30); r.rotation.x = Math.PI / 2; r.scale.z = 1.2; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (i * i + j * j < 7) { const h = cyl(.009, .009, .04, y0 + .4 + j * .042, A, 8); h.position.x = i * .042; h.rotation.x = Math.PI / 2; } }
  else if (f === 6) { const onda = (k, d, m, z, dx) => { const q = new THREE.Shape(); q.moveTo(-.2 * k + dx, y0); q.bezierCurveTo(-.16 * k + dx, y0 + .2 * k, -.1 * k + dx, y0 + .46 * k, .08 * k + dx, y0 + .47 * k); q.bezierCurveTo(.2 * k + dx, y0 + .46 * k, .23 * k + dx, y0 + .34 * k, .17 * k + dx, y0 + .27 * k); q.bezierCurveTo(.16 * k + dx, y0 + .36 * k, .04 * k + dx, y0 + .38 * k, .02 * k + dx, y0 + .25 * k); q.bezierCurveTo(0 + dx, y0 + .14 * k, .08 * k + dx, y0 + .04 * k, .2 * k + dx, y0); q.lineTo(-.2 * k + dx, y0); add(new THREE.ExtrudeGeometry(q, { depth: d, bevelEnabled: true, bevelSize: .007, bevelThickness: .007, bevelSegments: 2, curveSegments: 18 }), m, 0, 0, z - d / 2); }; onda(1, .05, M, -.045, 0); onda(.74, .05, V, .03, -.02); ball(.04, y0 + .3, A).position.x = .1; }
  else if (f === 7) { for (let i = -4; i <= 4; i++) { const a = i * .24, o = add(new THREE.CapsuleGeometry(.024, .3, 4, 10), i % 2 ? A : M, Math.sin(a) * .17, y0 + .06 + Math.cos(a) * .19, 0, 0, 0, -a); o.scale.set(1.25, 1, .8); } ball(.05, y0 + .05); ball(.035, y0 + .12, mat('#fbf6ea', { roughness: .15 })).position.z = .05; }
  else if (f === 8) { cyl(.016, .03, .16, y0 + .08); const p = []; for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? .08 : .19; p.push([Math.cos(a) * r * w, y0 + .32 + Math.sin(a) * r]); } placa(p, .05, M); ball(.045, y0 + .32, A).scale.z = 1.1; }
  else if (f === 9) { const c = add(new THREE.CylinderGeometry(.05, .12 * w, .36, 6), V, 0, y0 + .18); const d = add(new THREE.ConeGeometry(.05, .1, 6), V, 0, y0 + .41); c.rotation.y = d.rotation.y = .4; add(new THREE.OctahedronGeometry(.055), M, 0, y0 + .18).scale.y = 1.7; anel(.115 * w, y0 + .02); }
  else if (f === 10) { cyl(.035, .05, .28, y0 + .14, K.gemas ? V : M, 12); cyl(.07, .04, .04, y0 + .3); ball(.1, y0 + .42, mat(vice ? '#d3d9de' : '#ff8a1f', { roughness: .45 })); const s = add(new THREE.TorusGeometry(.1, .007, 6, 30), M, 0, y0 + .42, 0, .5, .6); s.scale.setScalar(1.005); for (let i = 0; i < K.aneis; i++) anel(.047 - i * .004, y0 + .07 + i * .07); }
  else if (f === 11) { for (let k = 0; k < 3; k++) { const pts = []; for (let i = 0; i <= 26; i++) { const u = i / 26, a = u * Math.PI * 2 + k * Math.PI * 2 / 3, r = (.05 + .09 * u * u) * w; pts.push(new THREE.Vector3(Math.cos(a) * r, y0 + u * .46, Math.sin(a) * r)); } add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, .019, 8), k ? M : A); } ball(.075, y0 + .5, V); ball(.035, y0 + .5); }
  else if (f === 12) { cyl(.01, .012, .54, y0 + .27); placa([[.02, y0 + .08], [.2 * w, y0 + .08], [.02, y0 + .52]], .015, M); placa([[-.02, y0 + .1], [-.15 * w, y0 + .1], [-.02, y0 + .42]], .015, V); placa([[-.17, y0 + .06], [-.12, y0], [.14, y0], [.2, y0 + .06]], .09, A); }
  else if (f === 13) { cyl(.014, .03, .14, y0 + .07); const c = cyl(.095, .095, .04, y0 + .33, A, 30); c.rotation.x = Math.PI / 2; const n = 10 + K.aneis * 2; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, l = i % 2 ? .07 : .11; add(new THREE.ConeGeometry(.02, l, 4), M, Math.cos(a) * (.1 + l / 2), y0 + .33 + Math.sin(a) * (.1 + l / 2), 0, 0, 0, a - Math.PI / 2); } }
  else if (f === 14) { const c = new THREE.CatmullRomCurve3([[0, 0], [.05, .14], [.045, .3], [.0, .44]].map(([x, y]) => new THREE.Vector3(x, y0 + y, 0))); add(new THREE.TubeGeometry(c, 20, .02, 8), M); for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2, q = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, y0 + .44, 0), new THREE.Vector3(Math.cos(a) * .11, y0 + .55, Math.sin(a) * .11), new THREE.Vector3(Math.cos(a) * .2, y0 + .4, Math.sin(a) * .2)); add(new THREE.TubeGeometry(q, 10, .013, 6), i % 2 ? A : M); } [0, 2, 4].forEach(a => { const b = ball(.026, y0 + .41, A); b.position.x = Math.cos(a) * .035; b.position.z = Math.sin(a) * .035; }); }
  else if (f === 15) { cyl(.05, .09 * w, .34, y0 + .17); [.07, .19].forEach(y => cyl(.082 * w - y * .1, .09 * w - y * .1, .05, y0 + y, A)); cyl(.07, .07, .015, y0 + .35); cyl(.036, .036, .07, y0 + .395, V); add(new THREE.ConeGeometry(.055, .07, 20), A, 0, y0 + .465); }
  else if (f === 16) { cyl(.03, .05, .1, y0 + .05); lathe([[.12, y0 + .1], [.16 * w, y0 + .24], [.15 * w, y0 + .24], [.11, y0 + .11]]); for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2, x = Math.cos(a) * .155 * w, z = Math.sin(a) * .155 * w; add(new THREE.ConeGeometry(.036, .15, 6), M, x, y0 + .3, z); const b = ball(.02, y0 + .385, A); b.position.x = x; b.position.z = z; } ball(.07, y0 + .2, A); }
  else { for (let k = 0; k < 3; k++) { const a = k * Math.PI * 2 / 3, c = new THREE.CatmullRomCurve3([new THREE.Vector3(Math.cos(a) * .1, y0, Math.sin(a) * .1), new THREE.Vector3(Math.cos(a + .7) * .035, y0 + .16, Math.sin(a + .7) * .035), new THREE.Vector3(Math.cos(a + 1.4) * .12, y0 + .32, Math.sin(a + 1.4) * .12)]); add(new THREE.TubeGeometry(c, 24, .018, 8), M); }
    ball(.15, y0 + .45, A); for (let i = 0; i < 4; i++) add(new THREE.TorusGeometry(.152, .006, 6, 36), M, 0, y0 + .45, 0, 0, i * Math.PI / 4); anel(.152, y0 + .45).material = M; const o = add(new THREE.TorusGeometry(.2, .011, 8, 44), M, 0, y0 + .45, 0, 1.2, 0, .3); ball(.028, y0 + .62, mat('#ff8a1f', { roughness: .4 })); }
  if (K.gemas && tier >= 6) for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; add(new THREE.OctahedronGeometry(.012), A, Math.cos(a) * .122, bh + .022, Math.sin(a) * .122); }
  const h = new THREE.Box3().setFromObject(g).max.y, s = ALT[Math.max(0, Math.min(9, tier))] * (vice ? .74 : 1) / h; g.scale.setScalar(s);
  g.userData = { h: h * s, bh: (bh + .02) * s, look: K }; return g;
}
if (typeof window !== 'undefined') window.__pdoTrof = { trophyMesh, trophyLook };
export { trophyMesh, trophyLook, setTournaments };
