// @ts-nocheck
// cerimônia da final: um dirigente entrega o troféu ao vice (de prata) e outro ao campeão, que ergue junto com a dupla. O ambiente
// cresce com o torneio: faixa e amigos no amador; pódio, painel e fotógrafos no BT10–BT100; tapete, boleiros e canhões de confete
// no BT200/BT400; palco com torres de luz e fogos na Sand Series e no Mundial. Vale também para quem perde a final. Qualquer tecla,
// clique ou toque pula. Roda entre o último ponto e a tela do fim (S.mode 'ceremony')
import * as THREE from 'three';
import { $s } from '../state';
import { clamp, hScale, lerp, nameOf, shortOf, smooth } from './00-base';
import { S } from './01-estado';
import { camera, mat, scene } from './02-render';
import { cheerArena, confetti } from './03-cenario';
import { ball } from './07-glb';
import { human } from './06-modelos';
import { sndHit } from './08-audio';
import { trophyMesh } from './28-trofeus';
import { showOver } from './09-interface';
import { TIERS, crTourT } from './14-carreira';
import { money } from './15-carreira-telas';

const CER = { on: false, t: 0, imp: 0, end: 6, g: null, ui: null, stages: {}, info: null, flashT: -1, camPos: new THREE.Vector3(), camLook: new THREE.Vector3() };
const POD = { x: 0, z: 2.6, h1: .55, h2: .35 }; // pódio no seu lado da quadra, de frente para a câmera
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const nivel = imp => imp >= 8 ? 3 : imp >= 6 ? 2 : imp >= 3 ? 1 : 0;
function bx(g, w, h, d, x, y, z, c, o) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c, Object.assign({ roughness: .6 }, o))); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; g.add(m); return m; }
// pessoa com braços e pernas articulados: dirigente, amigos, boleiros e fotógrafos
const PELES = ['#f0c9a4', '#c98f62', '#8a5a3a', '#e3b088', '#6b432b'], CABELO = ['#2a1a12', '#5a3a22', '#111111', '#b98a4a', '#8d8d8d'];
function pessoa(g, x, z, rot, seed, roupa, calca, esc = 1) {
  const o = new THREE.Group(); o.position.set(x, 0, z); o.rotation.y = rot; o.scale.setScalar(esc); g.add(o);
  const pele = mat(PELES[seed % 5], { roughness: .7 }), R = mat(roupa, { roughness: .75 }), C = mat(calca, { roughness: .8 }), cap = (r, l, m, px, py, pz, par) => { const q = new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 4, 12), m); q.position.set(px, py, pz); q.castShadow = true; (par || o).add(q); return q; };
  const tr = cap(.155, .34, R, 0, 1.17, 0); tr.scale.z = .68; cap(.14, .06, C, 0, .93, 0).scale.z = .72; cap(.048, .06, pele, 0, 1.49, 0);
  const cb = new THREE.Mesh(new THREE.SphereGeometry(.105, 18, 14), pele); cb.scale.set(.9, 1.15, 1); cb.position.set(0, 1.63, 0); cb.castShadow = true; o.add(cb);
  const hr = new THREE.Mesh(new THREE.SphereGeometry(.112, 18, 12, 0, Math.PI * 2, 0, Math.PI * .56), mat(CABELO[(seed * 3) % 5], { roughness: .9 })); hr.scale.set(.93, 1.15, 1.02); hr.position.set(0, 1.645, .012); hr.rotation.x = .28; o.add(hr);
  const membro = (px, py, r, l1, l2, m1, m2) => { const a = new THREE.Group(); a.position.set(px, py, 0); o.add(a); cap(r, l1 - r, m1, 0, -l1 / 2, 0, a); const b = new THREE.Group(); b.position.y = -l1; a.add(b); cap(r * .86, l2 - r, m2, 0, -l2 / 2, 0, b); return { a, b }; };
  o.userData = { bE: membro(-.2, 1.38, .046, .28, .27, R, seed % 2 ? pele : R), bD: membro(.2, 1.38, .046, .28, .27, R, seed % 2 ? pele : R), pE: membro(-.085, .9, .068, .43, .45, C, C), pD: membro(.085, .9, .068, .43, .45, C, C), seed }; return o; // (de frente para -z)
}
const braco = (m, x, z, dobra) => { m.a.rotation.set(x, 0, z); m.b.rotation.x = dobra; };
function podium() {
  const g = new THREE.Group();
  const blk = (w, h, x, c, label) => { bx(g, w, h, .9, x, h / 2, 0, c); bx(g, w + .04, .03, .94, x, h - .015, 0, label === '1' ? '#e8b923' : '#aab2bb', { metalness: .4, roughness: .35 });
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 64; const x2 = cv.getContext('2d'); x2.fillStyle = '#ffffff'; x2.font = '900 46px Arial Black, Arial'; x2.textAlign = 'center'; x2.textBaseline = 'middle'; x2.fillText(label, 64, 34);
    const t = new THREE.CanvasTexture(cv); const lb = new THREE.Mesh(new THREE.PlaneGeometry(.5, .25), new THREE.MeshBasicMaterial({ map: t, transparent: true })); lb.position.set(x, h * .52, .456); g.add(lb); };
  blk(1.5, POD.h1, 0, '#1b3a6b', '1'); blk(1.4, POD.h2, 1.6, '#5c6b7d', '2');
  return g;
}
// importância: amador 0–2, estaduais 3, BT10–BT100 3–5, BT200/BT400 6–7, Sand Series 8, Mundial 9; campeonato local 5
function importance() {
  if (S.careerActive && $s.CR && $s.CR.tour) { const t = $s.CR.tour; return t.special === 'estadual' ? 3 : t.special ? 8 : clamp(t.tier, 0, 9); }
  return 5;
}
function painel(nome, sub, w, h, cor) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round(1024 * h / w); const x = c.getContext('2d'), W = c.width, H = c.height, gr = x.createLinearGradient(0, 0, W, H); gr.addColorStop(0, cor[0]); gr.addColorStop(1, cor[1]); x.fillStyle = gr; x.fillRect(0, 0, W, H);
  x.fillStyle = 'rgba(255,255,255,.07)'; for (let i = -4; i < 14; i++) { x.beginPath(); x.moveTo(i * 110, H); x.lineTo(i * 110 + 60, H); x.lineTo(i * 110 + 60 + H * .6, 0); x.lineTo(i * 110 + H * .6, 0); x.fill(); }
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#ffffff'; x.font = '900 italic ' + Math.round(H * .3) + 'px Barlow Condensed, Arial Narrow, Arial'; x.fillText(nome.toUpperCase(), W / 2, H * .22, W * .92); x.fillStyle = '#ffd23f'; x.font = '800 ' + Math.round(H * .13) + 'px Barlow Condensed, Arial Narrow, Arial'; x.fillText(sub, W / 2, H * .43, W * .9);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: .8, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: .25, side: THREE.DoubleSide }));
}
// cenário em volta, conforme o nível
function ambiente(N, nome) {
  const g = CER.g, P = CER.pessoas = [], F = CER.fotos = [], z = POD.z; CER.luzes = [];
  const add = (x, z2, seed, roupa, calca, tipo, esc) => { const o = pessoa(g, x, z2, Math.atan2(x - .5, z2 - z), seed, roupa, calca, esc); o.userData.tipo = tipo; (tipo === 'foto' ? F : P).push(o); return o; };
  const CORES = ['#e2364a', '#2457c5', '#ffd23f', '#4fd18b', '#ff7a1a', '#7fd6db', '#fbf6ea'];
  if (N === 0) { // amador: faixa entre dois postes, mesa com toalha e os amigos em volta
    const f = painel(nome, 'FINAL', 4.4, .8, ['#0fa3a3', '#1f6fd6']); f.position.set(.6, 2.55, z - 1.3); g.add(f); [-1.65, 2.85].forEach(x => bx(g, .06, 3, .06, x, 1.5, z - 1.32, '#8a6a48'));
    bx(g, 1.3, .06, .6, -2.6, .78, z - .7, '#ffffff'); bx(g, 1.28, .6, .58, -2.6, .46, z - .7, '#1f6fd6'); [[-3, '#ff7a1a'], [-2.75, '#4fd18b'], [-2.35, '#7fd6db']].forEach(([x, c]) => bx(g, .1, .2, .1, x, .91, z - .7, c));
    [[-2.7, .9], [-3.3, 1.7], [3.4, .3], [3.7, 1.2], [3.5, 2.1], [-2.2, -1.5], [2.3, -1.6]].forEach(([x, d], i) => add(x, z + d, i + 2, CORES[i % 7], i % 2 ? '#2b3445' : '#c9b48a', 'amigo', .92 + (i % 3) * .05));
    return;
  }
  const w = [0, 7, 9.5, 12][N], h = [0, 2.9, 3.5, 4.4][N], cor = N === 3 ? ['#0b1230', '#7a1fa0'] : N === 2 ? ['#0b1a3a', '#1f4fb8'] : ['#0a5d8a', '#0fa3a3'];
  const f = painel(nome, N === 3 ? 'GRANDE FINAL' : 'FINAL', w, h, cor); f.position.set(.7, h / 2 + .25, z - 1.7); g.add(f); bx(g, w + .3, .14, .14, .7, h + .3, z - 1.72, '#2b2d31'); [-1, 1].forEach(s => bx(g, .14, h + .3, .14, .7 + s * (w / 2 + .1), h / 2 + .15, z - 1.72, '#2b2d31'));
  bx(g, N >= 2 ? 6.6 : 4.6, .02, N >= 2 ? 6 : 2.4, .7, .012, z + (N >= 2 ? 1.6 : .2), N === 1 ? '#1d2a4a' : N === 2 ? '#a3122a' : '#14141c', { roughness: .95 });
  [[-2.4, 2.9], [3.7, 2.7], [-3.1, 2.4], [4.4, 2.1], [-2.9, 3.6], [4.2, 3.6]].slice(0, N * 2).forEach(([x, d], i) => { const o = add(x, z + d, i + 5, '#23262d', '#3a3f4a', 'foto', 1); o.position.y = -.38; bx(o, .16, .12, .1, 0, 1.6, -.22, '#111214'); const l = new THREE.Mesh(new THREE.CylinderGeometry(.045, .05, .16, 14), mat('#1b1c20', { roughness: .3 })); l.rotation.x = Math.PI / 2; l.position.set(0, 1.6, -.34); o.add(l); });
  if (N >= 2) for (let i = 0; i < 8; i++) { const s = i % 2 ? 1 : -1; add(.7 + s * (3.5 + (i >> 1) * .12), z - .9 + (i >> 1) * .75, i, N === 3 ? '#e8b923' : '#1f6fd6', '#ffffff', 'boleiro', .84); }
  if (N >= 2) [-1, 1].forEach(s => { const k = bx(g, .3, .55, .3, .7 + s * 4.2, .3, z + .4, '#111214'); k.rotation.z = -s * .25; });
  if (N === 3) { // torres com refletores, letreiro no topo e mastros com bandeiras
    [-1, 1].forEach(s => { const x = .7 + s * 7.1; bx(g, .35, 6.2, .35, x, 3.1, z - 1.9, '#2b2d31'); for (let i = 0; i < 3; i++) { const y = 5.8 - i * .9, c = new THREE.Mesh(new THREE.ConeGeometry(1.25, 8, 20, 1, true), new THREE.MeshBasicMaterial({ color: ['#ffe7a8', '#9fd0ff', '#ffb0e4'][i], transparent: true, opacity: .1, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })); c.geometry.translate(0, -4, 0); c.position.set(x, y, z - 1.7); c.userData = { s, i }; g.add(c); CER.luzes.push(c); bx(g, .3, .3, .3, x, y, z - 1.7, '#fff3c4', { emissive: new THREE.Color('#ffe08a'), emissiveIntensity: 1.4 }); } });
    [['#0a7d3c', '#ffd23f'], ['#d6332f', '#ffffff'], ['#1f4fb8', '#ffffff'], ['#0a7d3c', '#d6332f'], ['#111214', '#ffd23f'], ['#1f4fb8', '#ffd23f']].forEach((c, i) => { const x = .7 + (i < 3 ? -1 : 1) * (4.4 + (i % 3) * .85); bx(g, .04, 5, .04, x, 2.5, z - 2.6, '#d9dde2'); bx(g, .7, .24, .02, x + .37, 4.75, z - 2.6, c[0]); bx(g, .7, .24, .02, x + .37, 4.51, z - 2.6, c[1]); });
  }
}
// canhões de confete e fogos: nuvens de pontos com gravidade
function nuvem(n, fn, size, grav, dur) {
  const p = new Float32Array(n * 3), c = new Float32Array(n * 3), v = []; for (let i = 0; i < n; i++) { const o = fn(i); p.set(o.p, i * 3); const k = new THREE.Color(o.c); c.set([k.r, k.g, k.b], i * 3); v.push(o.v); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  const m = new THREE.Points(g, new THREE.PointsMaterial({ size, vertexColors: true, transparent: true, depthWrite: false })); m.frustumCulled = false; CER.g.add(m); CER.fx.push({ m, v, t: 0, grav, dur });
}
const rd = (a, b) => a + Math.random() * (b - a), um = a => a[Math.floor(Math.random() * a.length)];
function canhoes(ouro) { const C = ouro ? ['#e8b923', '#ffe08a', '#fff6d8', '#d9982f'] : ['#ff5a1f', '#ffd23f', '#4fd18b', '#2457c5', '#fbf6ea', '#e2364a']; [-1, 1].forEach(s => nuvem(170, () => ({ p: [.7 + s * 4.2, .6, POD.z + .4], c: um(C), v: [-s * rd(.6, 4), rd(5, 9.5), rd(-1, 2.2)] }), .085, 5.2, 5)); sndHit(.7); }
function fogos() { const cx = rd(-7, 8), cy = rd(6, 9), c = um([['#ffd23f', '#fff2b8'], ['#ff4d6d', '#ffc2cf'], ['#4fd1ff', '#d6f4ff'], ['#7dff9b', '#ffffff'], ['#c58bff', '#ffffff']]); nuvem(130, () => { const a = rd(0, 6.283), b = Math.acos(rd(-1, 1)), r = rd(3.2, 4.4); return { p: [cx, cy, POD.z - 13], c: um(c), v: [Math.sin(b) * Math.cos(a) * r, Math.cos(b) * r, Math.sin(b) * Math.sin(a) * r] }; }, .2, 1.6, 1.9); sndHit(.45); }
function fxTick(dt) { CER.fx = CER.fx.filter(f => { f.t += dt; const a = f.m.geometry.attributes.position, k = Math.exp(-dt * .9); for (let i = 0; i < f.v.length; i++) { const v = f.v[i]; v[1] -= f.grav * dt; v[0] *= k; v[1] = Math.max(-1.6, v[1] * k); v[2] *= k; a.setXYZ(i, a.getX(i) + v[0] * dt, Math.max(.03, a.getY(i) + v[1] * dt), a.getZ(i) + v[2] * dt); } a.needsUpdate = true; f.m.material.opacity = clamp((f.dur - f.t) / (f.dur * .5), 0, 1); if (f.t < f.dur) return true; CER.g.remove(f.m); f.m.geometry.dispose(); return false; }); }
const QUOTES = [
  'Foi uma semana muito dura, mas a gente acreditou até o último ponto.',
  'Quero agradecer a minha dupla, a equipe e todo mundo que veio torcer.',
  'Esse título é para a minha família. Trabalhamos muito para chegar aqui.',
  'A defesa fez a diferença hoje. Quando apertou, a gente não deu ponto de graça.',
  'Ainda tem muita temporada pela frente, mas hoje é dia de comemorar.',
];
function ui() {
  let u = document.getElementById('ceremony');
  if (!u) { u = document.createElement('div'); u.id = 'ceremony'; u.innerHTML = '<div class="cer-top"><span class="cer-eb"></span><b class="cer-title"></b></div><div class="cer-check" hidden></div><div class="cer-int" hidden><span class="cer-mic">🎙️</span><div><small class="cer-q"></small><b class="cer-a"></b></div></div><div class="cer-flash"></div><div class="cer-skip">Pressione qualquer tecla para pular</div>'; document.body.appendChild(u); }
  return u;
}
// roteiro (segundos): vice recebe → campeão recebe → olha o troféu → ergue com a dupla → foto → cheque → fala
const T = { v0: .5, v1: 1.7, v2: 2.5, c0: 2.4, c1: 3.7, c2: 4.6, up: 5.7, up2: 6.5 };
function startCeremony() {
  const imp = CER.teste ? CER.teste.imp : importance(), N = nivel(imp), w = S.matchWinner === 1 ? 1 : 0, W = $s.teams[w], L = $s.teams[1 - w];
  Object.assign(CER, { on: true, imp, N, W, L, w, stages: {}, flashT: -1, fx: [], h1: N ? POD.h1 : 0, h2: N ? POD.h2 : 0 });
  CER.t = CER.t0 = N ? 0 : 1.9; // no amador o vice já está com o troféu na mão: cerimônia mais curta
  const vice = w === 1; CER.vice = vice; CER.end = N === 3 ? 17 : N === 2 ? 14 : N === 1 ? 11 : 9.2;
  let name = 'Campeonato', prize = 0;
  if (S.careerActive && $s.CR && $s.CR.tour) { const t = $s.CR.tour, K = crTourT(t); name = (t.special ? K.nome : t.name) || K.nome; prize = (K.prize && K.prize[vice ? 1 : 0]) || 0; }
  if (CER.teste) { name = CER.teste.nome; prize = 25000; } name = String(name).replace(/ · .*$/, '');
  CER.info = { name, prize, team: $s.teams[0].map(p => shortOf(p.char || {})), partner: $s.teams[0][1] && $s.teams[0][1].char ? nameOf($s.teams[0][1].char) : '' };
  const g = CER.g = new THREE.Group(); scene.add(g); if (N) { const pd = podium(); pd.position.set(POD.x, 0, POD.z); g.add(pd); } ambiente(N, name);
  CER.cup = trophyMesh(name, imp, false); CER.cup2 = trophyMesh(name, imp, true); g.add(CER.cup, CER.cup2);
  const sr = N === 0 ? ['#2a9d5b', '#c9b48a'] : N === 1 ? ['#ffffff', '#1d3557'] : ['#16181f', '#16181f']; CER.dirC = pessoa(g, -4, POD.z + .2, -Math.PI / 2, 4, ...sr); CER.dirV = pessoa(g, 5.6, POD.z + .2, Math.PI / 2, 8, ...(N === 0 ? ['#ff7a1a', '#2b3445'] : sr), .97);
  // quem recebe: você, se estiver na dupla; o campeão que recebe fica à esquerda e o vice, à direita (do lado do dirigente)
  CER.rc = W.includes(human) ? human : W[0]; CER.pc = W.find(p => p !== CER.rc) || null; CER.rv = L.includes(human) ? human : L[0]; CER.pv = L.find(p => p !== CER.rv) || null;
  $s.players.forEach(p => { p.vel.set(0, 0, 0); p.forceYaw = Math.PI; p.feet = null; p.dive = null; p.jump = 0; p.cer = { a: V(0, 0, 0), b: V(0, 0, 0), ka: 0, kb: 0 }; });
  S.celebrate = { team: w, t: .85, title: true, hold: true };
  ball.state = 'dead'; ball.pos.set(0, -5, 0); ball.vel.set(0, 0, 0);
  S.mode = 'ceremony';
  document.body.classList.add('cer');
  const u = ui(); u.classList.add('show'); u.querySelector('.cer-eb').textContent = (vice ? 'VICE-CAMPEÕES' : imp >= 9 ? 'CAMPEÕES DO MUNDO' : 'CAMPEÕES') + ' · ' + name.toUpperCase();
  u.querySelector('.cer-title').textContent = CER.info.team.join(' / ').toUpperCase();
  u.querySelector('.cer-check').hidden = true; u.querySelector('.cer-int').hidden = true;
  cheerArena(N ? 2.5 : 1.2); posiciona();
  addEventListener('keydown', skipKey, true); u.addEventListener('pointerdown', endCeremony);
}
function posiciona() {
  const dC = CER.pc ? .36 - .09 * smooth(T.c2 + .2, T.up, CER.t) : 0, dV = CER.pv ? .34 : 0, put = (p, x, h) => { if (!p) return; p.pos.set(x, 0, POD.z); p.liftY = h; p.vel.set(0, 0, 0); p.swing.t = -1; p.charging = false; };
  put(CER.rc, POD.x - dC, CER.h1); put(CER.pc, POD.x + dC, CER.h1); put(CER.rv, POD.x + 1.6 + dV, CER.h2); put(CER.pv, POD.x + 1.6 - dV, CER.h2);
}
function skipKey(e) { e.preventDefault(); e.stopPropagation(); endCeremony(); }
function endCeremony() {
  if (!CER.on) return; CER.on = false;
  removeEventListener('keydown', skipKey, true);
  document.body.classList.remove('cer');
  const u = ui(); u.classList.remove('show'); u.removeEventListener('pointerdown', endCeremony);
  if (CER.g) { scene.remove(CER.g); CER.g.traverse(o => { if (o.geometry) o.geometry.dispose(); }); CER.g = null; }
  $s.players.forEach(p => { p.liftY = 0; p.forceYaw = null; p.cer = null; });
  S.celebrate = null; S.ceremonyDone = true; S.mode = 'dead';
  showOver();
}
function stage(k, at, fn) { if (!CER.stages[k] && CER.t >= at) { CER.stages[k] = true; fn(); } }
const _g = new THREE.Vector3(), _m = new THREE.Vector3();
// entrega: o dirigente chega andando com o troféu, passa para as mãos do jogador e recua batendo palmas. Devolve o ponto por onde o troféu é segurado
function entrega(D, lado, t, a, b, c, rec, h) {
  const xf = rec.pos.x + lado * .86, x0 = xf + lado * 2.6, k = smooth(a, b, t), sai = smooth(c + .5, c + 1.6, t), y = h > .3 ? 1.2 : 1.1; const o = CER[D], q = o.userData;
  o.position.x = lerp(x0, xf, k) + lado * .55 * sai; o.rotation.y = lado * Math.PI / 2; // (de frente para o jogador)
  const and = (t > a && t < b ? 1 : 0) + (sai > .02 && sai < .98 ? .6 : 0), ps = Math.sin(t * 7.5) * .5 * and; q.pE.a.rotation.x = ps; q.pD.a.rotation.x = -ps; q.pE.b.rotation.x = -Math.max(0, -ps) * 1.2; q.pD.b.rotation.x = -Math.max(0, ps) * 1.2;
  const da = smooth(b, c, t), solta = smooth(c, c + .35, t), al = h > .3 ? .35 * da : .1 * da, pal = solta * (sai > .5 ? 1 : 0), cl = Math.abs(Math.sin(t * 9)) * .14;
  const ax = lerp(1.02 + al, pal ? .85 : .25, solta), az = lerp(.12, .02, solta); braco(q.bE, ax, az + pal * cl, lerp(.35, pal ? 1.05 : .2, solta)); braco(q.bD, ax, -az - pal * cl, lerp(.35, pal ? 1.05 : .2, solta));
  _g.set(o.position.x - lado * .42, y + al * .25, o.position.z); _m.set(rec.pos.x + lado * .1, h + 1.17 * hScale(rec), POD.z + .36); return _g.lerp(_m, da);
}
const seg = (p, P2, r, k) => { p.cer.a.set(P2.x - r, P2.y, P2.z); p.cer.b.set(P2.x + r, P2.y, P2.z); p.cer.ka = p.cer.kb = k; };
const palmas = (p, t, k) => { const d = .035 + Math.abs(Math.sin(t * 8.5 + p.pos.x)) * .1, y = p.liftY + 1.2 * hScale(p); p.cer.a.set(p.pos.x - d, y, POD.z + .33); p.cer.b.set(p.pos.x + d, y, POD.z + .33); p.cer.ka = p.cer.kb = k; };
// a cada quadro (depois da física): segura todo mundo no pódio e avança o roteiro
function ceremonyTick(dt) {
  if (!CER.on) return;
  CER.t += dt; const t = CER.t, imp = CER.imp, N = CER.N, u = ui(), { rc, pc, rv, pv } = CER, tt = t - CER.t0; posiciona();
  // vice: recebe, segura no peito e mostra um pouco mais alto
  const gv = entrega('dirV', 1, t, T.v0, T.v1, T.v2, rv, CER.h2), kv = smooth(T.v2 + .3, T.v2 + 1.1, t); gv.x -= .1 * kv; gv.y += .1 * kv; CER.cup2.position.copy(gv); CER.cup2.position.y -= CER.cup2.userData.bh * .5; CER.cup2.rotation.y = lerp(Math.PI / 2, 0, smooth(T.v1, T.v2 + .5, t));
  const tv = smooth(T.v1 - .5, T.v1 + .2, t) * (1 - smooth(T.v2 + .1, T.v2 + .8, t)); rv.forceYaw = Math.PI + tv * .95; if (t < T.v1) palmas(rv, t, .9 * smooth(0, .3, tt) * (1 - smooth(T.v1 - .5, T.v1 - .1, t))); else seg(rv, gv, .09, smooth(T.v1 + .1, T.v2 - .15, t)); if (pv) palmas(pv, t, .95 * smooth(0, .3, tt) * (t < T.up2 + 2 ? 1 : 0));
  // campeão: recebe, olha para o troféu junto ao peito e ergue com a dupla
  const gc = entrega('dirC', -1, t, T.c0, T.c1, T.c2, rc, CER.h1), up = smooth(T.up, T.up2, t), hm = pc ? Math.min(hScale(rc), hScale(pc)) : hScale(rc);
  const pulso = t > T.up2 ? Math.max(0, Math.sin((t - T.up2) * 5.2)) * .07 * Math.exp(-Math.max(0, t - T.up2 - 2.2) * .8) : 0, perto = smooth(T.c2, T.c2 + .5, t) * (1 - up);
  _m.set(POD.x, CER.h1 + 1.88 * hm + pulso, POD.z + .12); if (perto > 0) { gc.y += .1 * perto; gc.z -= .06 * perto; } gc.lerp(_m, up);
  // no alto, o troféu fica exatamente entre as mãos que o seguram (posição real das mãos no quadro anterior)
  let gp = gc; if (up > 0) { const M = rc.model, q = V(0, 0, 0); [M.armR, M.armL].forEach(h => q.addScaledVector(h.wrist.getWorldPosition(_m), .5)); q.y += .05; q.z += .03; gp = gc.clone().lerp(q, up); }
  CER.cup.position.copy(gp); CER.cup.position.y -= CER.cup.userData.bh * .5; CER.cup.rotation.y = lerp(-Math.PI / 2, 0, smooth(T.c1, T.c2 + .4, t)) + (t > T.up2 ? Math.sin((t - T.up2) * .9) * .25 : 0);
  const tc = smooth(T.c1 - .5, T.c1 + .2, t) * (1 - smooth(T.c2 + .1, T.c2 + .8, t)); rc.forceYaw = Math.PI - tc * .95;
  if (t < T.c1) palmas(rc, t, .9 * smooth(0, .3, tt) * (1 - smooth(T.c1 - .5, T.c1 - .1, t))); else { seg(rc, gc, .09, smooth(T.c1 + .1, T.c2 - .15, t)); if (up > 0) { const x = lerp(gc.x, rc.pos.x + (pc ? .06 : 0), up); rc.cer.a.set(x - .1, gc.y, gc.z); rc.cer.b.set(x + .1, gc.y, gc.z); } }
  if (pc) { palmas(pc, t, .95 * smooth(0, .3, tt)); if (up > 0) { _g.set(rc.pos.x + .2, CER.h1 + 1.5 * hScale(rc), POD.z - .12); pc.cer.a.lerp(_g, up); _g.set(pc.pos.x + .3, CER.h1 + 1.86 * hScale(pc) + pulso, POD.z + .1); pc.cer.b.lerp(_g, up); } }
  // público em volta
  CER.pessoas.forEach((o, i) => { const q = o.userData, f = t > T.up ? smooth(T.up, T.up2, t) : 0, s = Math.sin(t * 8 + i * 1.7), pula = q.tipo === 'amigo' ? Math.max(0, Math.sin(t * 6 + i)) * .16 * f : 0; o.position.y = pula; const alto = f * (q.tipo === 'amigo' || i % 3 === 0 ? 1 : 0); [q.bE, q.bD].forEach((b, j) => braco(b, lerp(.95, 2.9 + s * .12, alto), (j ? -1 : 1) * lerp(.04 + Math.abs(s) * .13, -.3, alto), lerp(1, .2, alto))); });
  CER.fotos.forEach(o => { const q = o.userData; braco(q.bE, 1.5, .28, 1.1); braco(q.bD, 1.5, -.28, 1.1); q.pE.a.rotation.x = 1.45; q.pE.b.rotation.x = -1.5; q.pD.a.rotation.x = .1; q.pD.b.rotation.x = -1.6; });
  CER.luzes.forEach(c => { c.rotation.z = -c.userData.s * (.75 + Math.sin(t * .8 + c.userData.i * 1.3) * .35); c.rotation.x = -.5 + Math.sin(t * .6 + c.userData.i) * .3; });
  fxTick(dt);
  stage('pv', T.v2, () => { sndHit(.12); cheerArena(1.6); }); stage('pc', T.c2, () => { sndHit(.2); cheerArena(N + 1.2); });
  // o erguer: a festa do tamanho do título
  stage('up', T.up2 - .15, () => { cheerArena(2 + N); if (N) confetti(); if (N >= 2) canhoes(N === 3); if (N === 0) sndHit(.2); });
  if (N >= 2) stage('up1', T.up2 + 2.4, () => { canhoes(N === 3); cheerArena(3); });
  if (N === 3) { for (let i = 0; i < 14; i++) stage('fg' + i, T.up2 + .2 + i * .62, fogos); stage('c3', 11.5, () => { confetti(); cheerArena(4); }); }
  // foto oficial
  [0, .35, .8].slice(0, N ? 3 : 1).forEach((d, i) => stage('fl' + i, T.up2 + 1 + d, () => { CER.flashT = 0; sndHit(.05); }));
  if (CER.flashT >= 0) { CER.flashT += dt; u.querySelector('.cer-flash').style.opacity = String(Math.max(0, .8 - CER.flashT / .25)); if (CER.flashT > .3) CER.flashT = -1; }
  if (N && CER.info.prize) { stage('check', T.up2 + 2.2, () => { const c = u.querySelector('.cer-check'); c.innerHTML = '<small>PRÊMIO</small><b>' + money(CER.info.prize) + '</b><span>' + CER.info.name + '</span>'; c.hidden = false; sndHit(.12); }); if (t > T.up2 + (N >= 2 ? 4.6 : 4.2)) u.querySelector('.cer-check').hidden = true; }
  if (N >= 2 && !CER.vice) stage('int', T.up2 + 4.8, () => { const q = u.querySelector('.cer-int'); u.querySelector('.cer-q').textContent = 'Repórter: o que esse título significa para vocês?';
    u.querySelector('.cer-a').textContent = '"' + um(QUOTES) + (CER.info.partner ? ' ' + shortOf({ name: CER.info.partner }) + ' jogou demais.' : '') + '"'; q.hidden = false; });
  if (t >= CER.end) endCeremony();
}
// câmera: mostra o cenário, acompanha cada entrega de perto, sobe junto com o troféu e termina aberta, com a festa
function ceremonyCam(dt) {
  if (!CER.on) return;
  const t = CER.t, look = CER.camLook, pos = CER.camPos, h1 = CER.h1, h2 = CER.h2, z = POD.z, N = CER.N, fim = N === 3 ? 1 : N === 2 ? .6 : .2;
  let a, b;
  if (t < 1.2) { a = [2.6 - t * .5, 2.3, z + 7.2 - t]; b = [.6, h1 + 1.2, z]; }
  else if (t < T.c0 + .3) { a = [2.1, h2 + 1.65, z + 3.1]; b = [2.05, h2 + 1.2, z]; }
  else if (t < T.up - .1) { a = [CER.vice ? .6 : -.1, h1 + 1.55, z + 2.9]; b = [-.35, h1 + 1.2, z]; }
  else if (t < T.up2 + .9) { a = [.35, h1 + 1.0, z + 3.3]; b = [0, h1 + 1.62, z]; }
  else if (t < T.up2 + 2.2) { a = CER.vice ? [1.9, h2 + 1.6, z + 3.2] : [.5, h1 + 1.5, z + 3.7]; b = CER.vice ? [1.6, h2 + 1.25, z] : [.25, h1 + 1.5, z]; }
  else { const d = t - T.up2 - 2.2; a = [.4 + Math.sin(d * .25) * 1.4, 1.9 + fim * .4, z + 5 + fim * 3.4]; b = [.5, h1 + 1.25 + fim * .9, z]; }
  const corte = t < CER.t0 + .05, k = 1 - Math.exp(-dt * 3);
  if (corte) { pos.set(...a); look.set(...b); }
  pos.x += (a[0] - pos.x) * k; pos.y += (a[1] - pos.y) * k; pos.z += (a[2] - pos.z) * k;
  look.x += (b[0] - look.x) * k; look.y += (b[1] - look.y) * k; look.z += (b[2] - look.z) * k;
  camera.fov = 42; camera.updateProjectionMatrix(); camera.position.copy(pos); camera.lookAt(look);
}
if (typeof window !== 'undefined') window.__pdoCER = Object.assign(CER, { start: startCeremony, tick: d => ceremonyTick(d), cam: d => ceremonyCam(d) });
export { startCeremony, ceremonyTick, ceremonyCam, CER };
