// @ts-nocheck
// animação procedural com cinemática inversa e câmera
import './17-bola';
import * as THREE from 'three';
import { $s } from '../state';
import { C, HALF_W, TOSS_T, V3, clamp, hScale, lerp, smooth, nameOf, overall, rand, shortOf, attrOf } from './00-base';
import { NET, S } from './01-estado';
import { SUN_DIR, camera, camera2, sun } from './02-render';
import { livreCam, pressCam, hubCam } from './27-livre';
import { mocapReady, mocapDrive, mocapLoad } from './25-mocap';
import { sky } from './03-cenario';
import { pickStyle, styleSwing, ACT, KU, P, READY, SERVE_KEYS, SERVE_KEYS_LOW, SERVE_U, mirrorPose, newPose, poseAt, swingKey, uOf, swingVar, predictPt, tailRate, mirrorKey } from './04-poses';
import { ALL, human } from './06-modelos';
import { RING_MATE, RING_MINE, TRAIL_N, ball, ballMesh, ballShadow, driveSkin, fpArm, fpWrist, landRing, particles, puff, reachRing, scuffMark, stamp, trail, trailGeo, trailPos, updateParticles } from './07-glb';
import { $, dupla, el, placeHeldBall, shotBtns } from './09-interface';
import { canHit, predictLanding, reachOf } from './10-fisica';
import { defRing, updateAimMarker } from './11-mira';
import { LOB_MAX, MTR, timeToReach, p2MeterFrame, P2, splitOn } from './12-controles';
import { assignee } from './16-ia';
// ---------- Animação: cinemática inversa em braços e pernas ----------
const _iE = new V3(), _iP = new V3(), _iM = new V3();
const _id = new V3(), _iu = new V3(), _iw = new V3(), _in = new V3(), _iX = new V3(), _iY = new V3(), _iZ = new V3(), _im = new THREE.Matrix4();
const _pv = new V3();
// flecha na borda da tela para onde a bola vai cair (quando o ponto está fora da vista) e aviso de linha no rali
function hudHints(incoming) {
  const la = $('landArrow'), lw = $('lineWarn');
  if (la) {
    let show = false;
    if (incoming && S.settings.assistMark && S.settings.landArrow !== 'off') {
      const l = predictLanding(); _pv.set(l.x, .05, l.z).project(camera);
      const behind = _pv.z > 1; let x = _pv.x, y = _pv.y; if (behind) { x = -x; y = -y; }
      if (behind || Math.abs(x) > .94 || Math.abs(y) > .9) {
        const ang = Math.atan2(y, x), r = Math.min(.9 / Math.max(1e-3, Math.abs(Math.cos(ang))), .82 / Math.max(1e-3, Math.abs(Math.sin(ang))));
        la.style.left = ((Math.cos(ang) * r + 1) / 2 * 100) + '%'; la.style.top = ((1 - Math.sin(ang) * r) / 2 * 100) + '%';
        la.style.transform = 'translate(-50%,-50%) rotate(' + (-ang).toFixed(3) + 'rad)'; show = true;
      }
    }
    if (la.hidden === show) la.hidden = !show;
  }
  if (lw) {
    const hw = dupla() ? HALF_W.dupla : HALF_W.simples, d = Math.min(hw - Math.abs(human.pos.x), C.halfL - human.pos.z);
    const st = S.mode === 'rally' && S.settings.lineWarn !== 'off' && !S.spectate ? (d < 0 ? 'out' : d < .45 ? 'near' : '') : '';
    if (lw.dataset.s !== st) { lw.dataset.s = st; lw.hidden = !st; lw.textContent = st === 'out' ? 'FORA DA QUADRA' : 'PERTO DA LINHA'; }
  }
}
// parceiro avisa no lob: "Fora!" (deixa) ou "Joga!" (dentro), olhando para onde a bola vai cair; pode errar na bola rente
const MCALL = { id: -1, t: 0, who: -1, pt: -1, cel: 0, elo: false };
// gritos gravados do parceiro (ferramentas/vozes/gritos.py): public/assets/voz/grito/<m|f>/<arquivo>.ogg; o índice diz o texto de cada um
const GRITO = { idx: null, load: false, au: {}, cur: null, last: '', txt: { fora: 'Fora!', dentro: 'Dentro!', minha: 'Minha!', sua: 'Sua!', ponto: 'Vamos!', elogio: 'Monstro!' } };
const gritoUrl = f => import.meta.env.BASE_URL + 'assets/voz/grito/' + f;
function gritoLoad(g) { // baixa antes, para o grito sair na hora
  if (!GRITO.load && typeof fetch !== 'undefined') { GRITO.load = true; fetch(gritoUrl('index.json')).then(r => r.ok ? r.json() : null).then(j => { GRITO.idx = j; }).catch(() => {}); }
  if (GRITO.idx && GRITO.idx[g] && !GRITO.au[g]) { const o = GRITO.au[g] = {}; for (const c in GRITO.idx[g]) for (const [f] of GRITO.idx[g][c]) { const x = new Audio(gritoUrl(g + '/' + f + '.ogg')); x.preload = 'auto'; o[f] = x; } }
}
// sorteia um grito do tipo (uma vez, repetido ou esticado), toca respeitando som, vozes e volume, e devolve o texto do balão
function callVoice(tipo, mate) {
  const g = mate.char && mate.char.fem ? 'f' : 'm', L = GRITO.idx && GRITO.idx[g] && GRITO.idx[g][tipo]; if (!L || !L.length) return GRITO.txt[tipo];
  let i = Math.floor(Math.random() * L.length); if (L[i][0] === GRITO.last && L.length > 1) i = (i + 1) % L.length; const [f, txt] = L[i]; GRITO.last = f;
  try { const vs = S.settings.vol || {}, v = S.muted || S.settings.voices === false ? 0 : clamp((vs.master == null ? 1 : vs.master) * (vs.voz == null ? .9 : vs.voz), 0, 1), x = GRITO.au[g] && GRITO.au[g][f];
    if (v > 0 && x) { if (GRITO.cur) GRITO.cur.pause(); GRITO.cur = x; x.currentTime = 0; x.volume = v; const pr = x.play(); if (pr) pr.catch(() => {}); } } catch (e) {}
  return txt;
}
function mateCall(incoming, dt) {
  const bx = $('mateCall'); if (!bx) return;
  const mate = $s.teams && $s.teams[0] && $s.teams[0].find(p => p !== human);
  if (mate && dupla() && S.settings.mateCall !== false) gritoLoad(mate.char && mate.char.fem ? 'f' : 'm');
  if (incoming && mate && S.settings.mateCall !== false && !S.spectate && dupla() && MCALL.id !== S.hitId && (ball.apex || 0) >= 3.8 && (ball.vel.y < 1.5 || ball.pos.z > -1)) { // logo que o lob passa do alto (ou da rede), para dar tempo de reagir
    MCALL.id = S.hitId; const l = predictLanding(), hw = HALF_W.dupla + C.ballR;
    const dx = hw - Math.abs(l.x), dz = C.halfL + C.ballR - l.z, d = Math.min(dx, dz); // > 0 dentro; < 0 fora
    if (l.z > 0 && d < 1.4) { // só avisa quando a bola vem perto da linha
      const lv = mate.char ? attrOf(mate.char.a, 'leitura') : 75, err = Math.abs(d) < .25 ? clamp((100 - lv) / 100 * (1 - Math.abs(d) / .25) * .6, 0, .35) : 0;
      const out = (d < 0) !== (Math.random() < err);
      const dele = !out && assignee(0) === mate; // a bola é dele e vai dentro: ele só diz que vai ("Minha!", na 1ª pessoa), sem dizer que é boa
      if (!dele || S.settings.cam === '1p') { MCALL.txt = callVoice(out ? 'fora' : dele ? 'minha' : 'dentro', mate); bx.dataset.s = out ? 'out' : dele ? 'mate' : 'in'; MCALL.p = mate; MCALL.who = S.hitId;
      { const y = ball.pos.y - C.ballR, vy = ball.vel.y, g = 9.81; MCALL.t = clamp((vy + Math.sqrt(Math.max(0, vy * vy + 2 * g * y))) / g + .5, 1.3, 4); } } // fica até a bola cair
    }
  }
  // ponto da dupla: o parceiro vibra ("Vamossss!") ou, se o ponto foi seu, elogia ("Monstro!"); nem todo ponto, para não cansar
  if (S.mode === 'dead' && MCALL.pt !== S.ptN) { MCALL.pt = S.ptN; MCALL.cel = 0;
    if (mate && dupla() && !S.spectate && !S.drill && S.settings.mateCall !== false && S.ptWin === 0 && (S.celebrate || Math.random() < (S.ptBig ? .75 : .4))) { MCALL.cel = .35; const L = S.lastPoint, H = S.lastHit; MCALL.elo = !!(L && L.kind === 'in' && H && H.p === human); } }
  if (MCALL.cel > 0) { MCALL.cel -= dt; if (MCALL.cel <= 0 && S.mode === 'dead' && mate) { MCALL.txt = callVoice(MCALL.elo && Math.random() < .7 ? 'elogio' : 'ponto', mate); bx.dataset.s = 'in'; MCALL.p = mate; MCALL.t = 1.4; } }
  // 1ª pessoa: de quem é a bola — o parceiro grita "Minha!" ou "Sua!" assim que a bola vem para o lado de vocês
  if (incoming && mate && S.settings.cam === '1p' && S.settings.mateCall !== false && !S.spectate && dupla() && MCALL.who !== S.hitId && ball.pos.z > -2.5) {
    const a = assignee(0); if (a) { MCALL.who = S.hitId; const l = predictLanding(), g = 9.81, vy = ball.vel.y, y = Math.max(0, ball.pos.y - C.ballR);
      const tq = (vy + Math.sqrt(vy * vy + 2 * g * y)) / g, tp = ball.vel.z > .1 ? Math.max(0, a.pos.z - ball.pos.z) / ball.vel.z : 9; // tempo até cair e até chegar em quem recebe
      const dentro = l.z > 0 && l.z < C.halfL + C.ballR && Math.abs(l.x) < HALF_W.dupla + C.ballR;
      if (dentro && Math.min(tq, tp) >= .75) { const mineB = a === human; MCALL.txt = callVoice(mineB ? 'sua' : 'minha', mate); bx.dataset.s = mineB ? 'in' : 'mate'; MCALL.p = mate; MCALL.t = 1.1; } } } // bola rápida ou que vai fora: calado
  if (MCALL.t > 0) { MCALL.t -= dt; const p = MCALL.p; _pv.set(p.pos.x, (p.height || 1.8) + .85, p.pos.z).project(camera);
    // com a câmera subindo atrás do lob o parceiro sai da tela: aí o aviso fica fixo embaixo, no meio, com o nome dele
    const show = MCALL.t > 0, onScr = _pv.z < 1 && Math.abs(_pv.x) < .92 && _pv.y > -.85 && _pv.y < .8;
    if (show) { if (onScr) { bx.style.left = ((_pv.x + 1) / 2 * 100) + '%'; bx.style.top = ((1 - _pv.y) / 2 * 100) + '%'; } else { bx.style.left = '50%'; bx.style.top = '72%'; }
      const nm = p.char ? shortOf(p.char) + ': ' : '', tx = (onScr ? '' : nm) + MCALL.txt; if (bx.textContent !== tx) bx.textContent = tx; }
    if (bx.hidden === show) bx.hidden = !show; }
  else if (!bx.hidden) bx.hidden = true;
}
const RING_ERR = { id: -1, x: 0, z: 0 }; // desvio do anel de queda (noção de jogo baixa)
// cerimônia: cada mão vai a um ponto do mundo (o troféu, o punho no alto…); p.cer = { a, b, k }: alvo da mão que está mais para x- e da mais para x+
function cerHand(p, arm, sh, sd) {
  const C = p.cer; arm.sh.getWorldPosition(_v2); const lx = _v2.x < p.pos.x, T = lx ? C.a : C.b, k = lx ? C.ka : C.kb; if (!T || !(k > 0)) return;
  _v2.copy(T); p.model.spine.worldToLocal(_v2); _c.lerp(_v2, k); _e.set(sd * .75, _v2.y > sh.y + .3 ? .1 : -.7, .25); _b.lerp(_e, k);
}
function ik2(upper, lower, origin, target, pole, L1, L2) {
  _id.subVectors(target, origin);
  const dist = clamp(_id.length(), .05, L1 + L2 - .002);
  _id.normalize();
  const a1 = Math.acos(clamp((L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist), -1, 1));
  const bend = Math.PI - Math.acos(clamp((L1 * L1 + L2 * L2 - dist * dist) / (2 * L1 * L2), -1, 1));
  _in.crossVectors(_id, pole); if (_in.lengthSq() < 1e-8) _in.set(1, 0, 0); _in.normalize();
  _iw.crossVectors(_in, _id).normalize();
  _iu.copy(_id).multiplyScalar(Math.cos(a1)).addScaledVector(_iw, Math.sin(a1));
  _iZ.copy(_id).addScaledVector(_iu, -_id.dot(_iu));
  if (_iZ.lengthSq() < 1e-8) _iZ.copy(_iw).negate();
  _iZ.normalize().negate();
  _iY.copy(_iu).negate();
  _iX.crossVectors(_iY, _iZ).normalize();
  _iZ.crossVectors(_iX, _iY);
  _im.makeBasis(_iX, _iY, _iZ);
  upper.quaternion.setFromRotationMatrix(_im);
  lower.rotation.set(bend, 0, 0);
}
// tronco "sólido" (no espaço da coluna, frente em −z): mão e cotovelo não atravessam o corpo — na troca de forehand para
// backhand a mão contorna o tronco em vez de passar por dentro dele
const BODY_W = { compacto: [1.1, 1.18], forte: [1.1, 1.08], esguio: [.92, .88], fino: [.84, .78] };
function keepOut(v, p, rx0, rz0) {
  if (v.y < -.28 || v.y > .5) return false;
  const bw = BODY_W[p.look && p.look.build] || [1, 1], top = clamp((v.y - .3) / .2, 0, 1);
  const rx = rx0 * bw[0] * (1 - top * .25), rz = (v.z < 0 ? rz0 * bw[1] : rz0 * .9) * (1 - top * .3);
  const e = (v.x / rx) ** 2 + (v.z / rz) ** 2; if (e >= 1) return false;
  if (e < 1e-6) { v.z = -rz; return true; }
  const k = 1 / Math.sqrt(e); v.x *= k; v.z *= k; return true;
}
function armIK(p, arm, sh, target, pole) {
  keepOut(target, p, .21, .16);
  ik2(arm.sh, arm.el, sh, target, pole, .285, .27);
  _iE.copy(sh).addScaledVector(_iu, .285);
  // cotovelo (e o meio do braço) por fora do corpo: a dobra vai para o lado de fora
  _iM.addVectors(sh, _iE).multiplyScalar(.5);
  if (keepOut(_iE, p, .19, .14) || keepOut(_iM, p, .17, .13)) { _iP.set(_iE.x, -.15, _iE.z).normalize(); ik2(arm.sh, arm.el, sh, target, _iP, .285, .27); _iE.copy(sh).addScaledVector(_iu, .285); }
  // meio do antebraço dentro do tronco: a mão vai mais para fora/frente
  _iM.addVectors(_iE, target).multiplyScalar(.5); _iP.copy(_iM);
  if (keepOut(_iM, p, .19, .14)) { target.addScaledVector(_iM.sub(_iP), 2); ik2(arm.sh, arm.el, sh, target, pole, .285, .27); }
}
// passos por segundo (os dois pés somados) para a velocidade no chão
const RLX_WX = .55, RLX_WR = .9; // punho andando solto
const IDL_WX = 1.1, IDL_WR = 0; // punho com o braço caído: raquete apontando para baixo/frente
const stepCad = sp => clamp(1.8 + .4 * sp, 1.8, 3.8);
// forma do golpe pela posição da bola: curta por baixo (raquete deitada) na bola baixa; voleio de backhand quando a bola
// vem no lado contrário; leque (ventaglio) no backhand acima do ombro; gancho no smash com a bola passando para o lado da mão livre
// O que o time espera receber enquanto a bola está com o adversário: 0 = ataque (smash/acelerada: bola alta para eles ou
// já armando) → espera de frente, base aberta; 1 = bola baixa para eles (só dá para devolver curta ou lob) → espera meio
// de lado, um pé à frente, pronto para correr para a frente ou para trás. Calculado uma vez por posição da bola
const EXP = { key: '', v: [0, 0] };
function expectSoft(team) {
  if (ball.state !== 'live' || S.mode !== 'rally' || S.lastTeam !== team) return 0;
  const key = S.hitId + '|' + Math.round(ball.pos.z * 3) + '|' + Math.round(ball.pos.y * 3);
  if (EXP.key !== key) { EXP.key = key;
    for (const t of [0, 1]) { const opp = $s.teams[1 - t] || []; let v = 0;
      if (opp.length && !opp.some(o => (o.charging && (o.mtr || MTR).type !== 'lob') || (o.swing.t >= 0 && o.swing.type === 'smash'))) {
        let y = 9, bd = 1e9; for (const o of opp) { const pt = predictPt(o), d = Math.hypot(pt.x - o.pos.x, pt.z - o.pos.z); if (d < bd) { bd = d; y = pt.y; } }
        v = clamp((1.95 - y) / .5, 0, 1); }
      EXP.v[t] = v; } }
  return EXP.v[team];
}
const LAND_T = .38; // tempo de amortecer a queda de um salto
const SPLIT_T = .44; // duração do split step (pulinho + pouso)
function visKey(ak, v) {
  if (ak === 'curta' && v.y < .85) return 'curta_baixa';
  if (ak === 'smash_vfh' && v.side < -.15) ak = 'smash_vbh';
  if (ak === 'smash_vbh' && v.y >= 1.5) return 'smash_ventaglio';
  if (/^smash(_salto|_curto|_avanco|_lateral)?$/.test(ak) && v.side < -.3) return 'smash_gancho';
  return ak;
}
function sideOf(p, pt) { const q = pt || ball.pos; return (q.x - p.pos.x) * (p.team === 0 ? 1 : -1) * (p.lefty ? -1 : 1); }
const _a = new V3(), _b = new V3(), _c = new V3(), _e = new V3(), _g = new V3(), _v2 = new V3(), _q1 = new THREE.Quaternion(), _hq = new THREE.Quaternion();
// mola amortecida (pouco abaixo do crítico): a postura chega com velocidade, passa um tico e assenta — o golpe tem
// continuação e as trocas de pose têm inércia, em vez do "deslizar liso" de um filtro simples
function springPose(dst, src, vel, w, z, dt) {
  const n = Math.max(1, Math.ceil(dt * w / .35)), h = dt / n, w2 = w * w, c = 2 * z * w;
  for (let it = 0; it < n; it++) for (const key in src) {
    if (Array.isArray(src[key])) { const V = vel[key] || (vel[key] = [0, 0, 0]); for (let j = 0; j < 3; j++) { V[j] += (w2 * (src[key][j] - dst[key][j]) - c * V[j]) * h; dst[key][j] += V[j] * h; } }
    else { vel[key] = (vel[key] || 0) + (w2 * (src[key] - dst[key]) - c * (vel[key] || 0)) * h; dst[key] += vel[key] * h; }
  }
}
function blendPose(dst, src, k) {
  for (const key in src) { if (Array.isArray(src[key])) { for (let j = 0; j < 3; j++) dst[key][j] += (src[key][j] - dst[key][j]) * k; } else dst[key] += (src[key] - dst[key]) * k; }
}
const READY_KEYS = [READY, READY], READY_U = [0, 1];
const READY_FP = P({ rh: [.26, .42, -.46], rp: [.9, -.6, .3], wx: 1.35, wr: 1.0, lh: [-.06, .3, -.4] });
const READY_FP_KEYS = [READY_FP, READY_FP];
// preparação do smash: corpo de lado (ombro da mão livre para a rede), mão livre apontando a bola
// 1 enquanto se prepara; no golpe o corpo desenrola até o contato
// terminação do smash pelo efeito do contato (p.smFin, do doHit): pancada termina cruzando o corpo (a pose normal);
// slice cruza mais baixo com o punho virando para fora; topspin escova para cima e termina alta do lado da raquete
const SM_FIN = {
  slice: { rh: [-.3, -.02, -.2], rp: [.8, .1, -.45], wr: -1.95, tw: .42, lean: .52 },
  top: { rh: [.3, .52, -.34], rp: [.55, .85, -.15], wr: -.85, wx: .3, tw: .1, lean: .28 },
};
const SM_FAM = /^smash(_(salto|avanco|curto|recuo|costas|lateral|gancho))?$/;
function smFinish(p, ak, au, cu, pose) {
  const F = SM_FIN[p.smFin === 'mix' ? 'top' : p.smFin]; if (!F || !SM_FAM.test(ak) || au <= cu) return;
  const B = ACT[ak][4], w0 = au < .72 ? (au - cu) / Math.max(.05, .72 - cu) : (1 - au) / .28, w = smooth(0, 1, w0) * (p.smFin === 'mix' ? .5 : 1);
  for (const k in F) { if (Array.isArray(F[k])) for (let i = 0; i < 3; i++) pose[k][i] += (F[k][i] - B[k][i]) * w; else pose[k] += (F[k] - (B[k] || 0)) * w; }
}
function smashPrep(p, swingU) {
  // lançamento do saque: vai ficando de lado como no smash (no saque por baixo, só meio de lado)
  // saque: quem saca já espera de lado para a quadra (~75°) e segue assim no lançamento (por baixo, só meio de lado)
  if ((S.mode === 'toss' || S.mode === 'serve') && S.serverPlayer === p && !p.pendingServe) return S.mode === 'toss' && S.serveType === 'lob' ? .6 : 1.35;
  // verônica: vira para o outro lado (ombro da raquete para a rede); no golpe o giro vem das próprias poses (yw)
  if (p.charging && (p.mtr || MTR).type === 'smash') return clamp((p.mtr || MTR).t / .2, 0, 1) * (p.chVar === 'veronica' ? -1 : 1);
  if (swingU >= 0 && p.swing.type === 'smash' && ball.pos.y >= 1.7) return p.swing.var === 'veronica' ? 0 : clamp(1 - swingU / .45, 0, 1); // (gancho e verônica: o giro do corpo vem das poses, yw)
  if (!p.isHuman && S.mode === 'rally' && ball.state === 'live' && S.lastTeam !== p.team && p.swing.t < 0 && p.ai.planId === S.hitId && p.ai.shot === 'smash' && p.ai.plan && p.ai.plan.pt.y >= 1.9 && assignee(p.team) === p) return provVar(p, 'smash', p.ai.plan.pt) === 'veronica' ? -1 : 1;
  return 0;
}
// golpe provável antes de começar (CPU esperando a bola / humano carregando a barra): já prepara o corpo do jeito certo
// (de lado no smash, de costas na verônica). Refeito a cada ~0,12 s
function provVar(p, type, pt) {
  const c = p.pvC || (p.pvC = { t: -1, id: -1, v: '', ty: '' });
  if (c.id === S.hitId && c.ty === type && p.gT - c.t < .12) return c.v;
  const q = pt || predictPt(p); c.t = p.gT || 0; c.id = S.hitId; c.ty = type; c.v = ball.state === 'live' ? swingVar(type, q.y, p, undefined, { pt: q, prepared: true }) : '';
  return c.v;
}
// estilo do saque no lançamento: agacha mais ou menos no troféu (e arqueia junto); o lançamento de lado/à frente leva o braço livre
function srvStyle(p, pose, u) {
  const st = p.srvSt; if (!st) return;
  const k = clamp((u - .15) / .5, 0, 1); pose.crouch = Math.min(.3, pose.crouch * lerp(1, st.crouch, k)); /* (agachado: no máximo um joelho bem dobrado, nunca ajoelhado) */ pose.lean += (st.crouch - 1) * -.05 * k; pose.lh[0] += (st.tossX - .22) * .5 * k; pose.lh[2] -= (st.tossZ - .62) * .3 * k;
}
// prévia animada (editor da carreira): anima e move o modelo realista de um jogador que não está em quadra
S.previewAnim = (p, dt) => { animateAthlete(p, dt); if (p.skin) driveSkin(p); };
const FP_RDY = { up: -.1, fwd: 0, side: -.08, back: 0, lift: 0, tilt: .5 }; (window as any).__fpRdy = FP_RDY; // 1ª pessoa: o ponto de vista fica sempre nos olhos do boneco
// preparo antecipado: com a bola vindo para você, os ombros viram e a raquete já vai para o lado do golpe (forehand ou backhand)
function antecipa(p, pose, dt) {
  let a = 0; if (S.mode === 'rally' && ball.state === 'live' && S.lastTeam !== p.team && !p.dive && assignee(p.team) === p) { const c = p.antC || (p.antC = { t: -1, id: -1 });
    if (c.id !== S.hitId || (p.gT || 0) - c.t > .08) { const q = predictPt(p); c.t = p.gT || 0; c.at = q.t ?? 9; c.d = Math.hypot(q.x - p.pos.x, q.z - p.pos.z); const sd = sideOf(p, q); if (c.id !== S.hitId || Math.abs(sd) > .3) c.bh = sd < -.1; c.y = q.y; c.id = S.hitId; }
    const falta = c.at - ((p.gT || 0) - c.t); if (c.y < 1.7 && c.d < 2.4) a = 1 - smooth(.2, .62, falta); }
  p.antK = (p.antK || 0) + (a - (p.antK || 0)) * Math.min(1, dt * 9); if (p.antK < .01 || !p.antC) return;
  const y = p.antC.y, k = p.antK * .7, q = p.antP || (p.antP = newPose()), ak = (y > 1.3 ? 'defesa_alta' : 'defesa') + (p.antC.bh ? '' : '_fh'); poseAt(ACT[ak], KU, .26, q); if (p.antC.bh) mirrorPose(q);
  for (const i in pose) if (Array.isArray(pose[i])) for (let j = 0; j < 3; j++) pose[i][j] = lerp(pose[i][j], q[i][j], k); else if (i !== 'lunge') pose[i] = lerp(pose[i], q[i], k);
}
function animateAthlete(p, dt) {
  const m = p.model; let pose = p.poseT || (p.poseT = newPose());
  const sp = Math.hypot(p.vel.x, p.vel.z), run = clamp(sp / 4.2, 0, 1);
  let mirror = false, swingU = -1, tailOn = false;
  p.animK = ''; // (fase do golpe para a camada de captura de movimento do modo Ultrarrealista: 25-mocap)
  if (p.debug) {
    if (p.debug.type === 'serve' || p.debug.type === 'servelow') { poseAt(p.debug.type === 'servelow' ? SERVE_KEYS_LOW : SERVE_KEYS, SERVE_U, p.debug.u, pose); if (p.debug.type === 'serve') srvStyle(p, pose, p.debug.u); }
    else { swingU = p.debug.u; p.curAk = p.debug.type; poseAt(ACT[p.debug.type], uOf(p.debug.type), swingU, pose); styleSwing(pose, p.debug.type, swingU, p.debug.st); if (p.debug.fin) { p.smFin = p.debug.fin; smFinish(p, p.debug.type, swingU, .45, pose); } mirror = mirrorKey(p.debug.type) && p.debug.side < 0; p.animK = 'swing'; p.animU = swingU; p.animAk = p.debug.type; p.animMir = mirror; }
  } else if (S.mode === 'toss' && S.serverPlayer === p && p.swing.t < 0) { const u = clamp(p.tossT / (p.tossDur || TOSS_T), 0, 1); p.animK = 'toss'; p.animU = u; p.animAk = S.serveType === 'lob' ? 'smash_saquebaixo' : 'smash_saque'; p.animMir = false; /* (o golpe do saque, quando começa, já aparece: antes só surgia na batida e a raquete saltava do troféu para o meio do golpe) */ poseAt(S.serveType === 'lob' ? SERVE_KEYS_LOW : SERVE_KEYS, SERVE_U, u, pose);
    // estilo do saque: agacha mais ou menos no troféu (e arqueia junto); o lançamento de lado abre o braço livre
    if (S.serveType !== 'lob') srvStyle(p, pose, u); }
  else if (S.mode === 'replay' && p.rpToss >= 0) poseAt(SERVE_KEYS, SERVE_U, p.rpToss, pose); // replay: lançamento do saque
  else if (p.charging) { const M = p.mtr || MTR, ty = M.type === 'lob' ? 'lob' : 'smash';
    // carregando a barra: a preparação já é a do golpe que a situação pede (gancho, verônica, bandeja…)
    const v = (p.chVar = ball.state === 'live' && S.lastTeam !== p.team ? provVar(p, ty) : ''), ck = ty === 'smash' ? 'smash' : ACT[ty + '_' + v] && !mirrorKey(ty + '_' + v) ? ty + '_' + v : ty; // smash: arma sempre como o smash normal
    poseAt(ACT[ck], uOf(ck), .3 * clamp(M.t / .18, 0, 1), pose); p.animK = 'charge'; p.animU = clamp(M.t / .18, 0, 1); p.animAk = ck; p.animMir = false; }
  else if (p.swing.t >= 0) { swingU = clamp(p.swing.t / p.swing.dur, 0, 1); let ak = swingKey(p);
    // variação só de imagem (não muda o efeito do golpe): onde a bola vai estar no contato — altura e lado — escolhe a forma do golpe
    if (!p.swVis || swingU < (p.swU0 ?? 1) - .2) { const pt = ball.state === 'live' && !p.swing.hit ? predictPt(p) : ball.pos; p.swVis = { y: pt.y, side: p.swing.side }; }
    ak = visKey(ak, p.swVis);
    mirror = mirrorKey(ak) && p.swing.side < -.15; if (ak === 'curta_alta' && !mirror) ak = 'curta_alta_fh'; else if ((ak === 'defesa' || ak === 'defesa_alta') && !mirror) ak += '_fh'; // defesa de forehand: no jeito da curta de forehand
    // terminação no ritmo de cada golpe: depois do contato a pose anda mais devagar nos golpes grandes (rate < 1) e continua
    // depois do fim do golpe no jogo (p.tail, abaixo) — nada de voltar de uma vez para a espera
    if (p.swing.hit && p.contact && p.swCuId !== p.contact.hitId) { p.swCuId = p.contact.hitId; p.swCu = p.contact.u; }
    const rate = tailRate(ak) * (/^(curta|toque)/.test(ak) ? .82 : 1) * (p.fpSkinBody ? .42 : 1), cu = p.swing.hit ? (p.swCu ?? .45) : 1, au = swingU > cu ? Math.min(1, cu + (swingU - cu) * rate) : swingU;
    poseAt(ACT[ak], uOf(ak), au, pose); p.animK = 'swing'; p.animU = au; p.animAk = ak; p.animMir = mirror;
    if (!p.swSty || swingU < (p.swU0 ?? 1) - .2 || p.swSty.ak !== ak) { p.swSty = pickStyle(ak, p.char) || {}; p.swSty.ak = ak; } p.swU0 = swingU; styleSwing(pose, ak, au, p.swSty);
    if (p.swing.hit) smFinish(p, ak, au, cu, pose);
    p.tail = au < 1 ? { ak, au, rate, mirror, dur: p.swing.dur, sty: p.swSty, cu } : null; p.curAk = ak;
    // curta alta de forehand: depois do toque a face da raquete acompanha para onde a curta foi
    if (ak === 'curta_alta_fh' && p.swing.hit && ball.state === 'live' && S.lastTeam === p.team) { const f = p.team === 0 ? 1 : -1; pose.wr += clamp(Math.atan2(ball.vel.x * f * (p.lefty ? -1 : 1), -ball.vel.z * f), -.7, .7); } }
  else if (p.tail && !p.dive) { const T = p.tail; T.au = Math.min(1, T.au + dt / T.dur * T.rate); poseAt(ACT[T.ak], uOf(T.ak), T.au, pose); styleSwing(pose, T.ak, T.au, T.sty); smFinish(p, T.ak, T.au, T.cu ?? .45, pose); mirror = T.mirror; tailOn = true; p.animK = 'swing'; p.animU = T.au; p.animAk = T.ak; p.animMir = T.mirror; if (T.au >= 1) p.tail = null; }
  else { p.tail = null; poseAt(p === human && fpBodyOn ? READY_FP_KEYS : READY_KEYS, READY_U, 0, pose); antecipa(p, pose, dt); }
  if (swingU >= 0 || p.charging || tailOn) p.antK = 0;
  if (mirror) mirrorPose(pose);
  // backhand de verdade: na preparação os ombros giram bem (as costas meio viradas para a rede, o ombro da raquete na
  // frente), abrem até o contato e passam um pouco depois; o quadril acompanha menos
  const bhTw = mirror && swingU >= 0 ? (swingU < .25 ? .48 * swingU / .25 : swingU < .45 ? .48 - .33 * (swingU - .25) / .2 : swingU < .75 ? .15 - .22 * (swingU - .45) / .3 : -.07 * (1 - (swingU - .75) / .25)) : 0;
  p.bhTw = (p.bhTw || 0) + (bhTw - (p.bhTw || 0)) * Math.min(1, dt * 20);
  // backhand baixo com as duas mãos: a mão livre vai junto no cabo
  const defBh = mirror && swingU >= 0 && /^defesa/.test(p.curAk || '') && p.curAk !== 'defesa_reflexo' ? (swingU < .5 ? 1 : clamp(1 - (swingU - .5) / .2, 0, 1)) : 0; // defesa de backhand: a mão livre apoia a raquete até logo depois do contato
  p.twoH = Math.max(defBh, mirror && swingU >= 0 && pose.rh[1] < .38 ? Math.min(1, (.38 - pose.rh[1]) / .15) : 0);
  // a postura real persegue a postura-alvo: sem estalos ao começar, trocar de lado ou terminar um golpe
  const acting = swingU >= 0 || tailOn || p.charging || (S.mode === 'toss' && S.serverPlayer === p) || (S.mode === 'replay' && p.rpToss >= 0);
  if (p.debug) blendPose(p.pose, pose, 1); else springPose(p.pose, pose, p.poseV || (p.poseV = {}), acting ? 38 : 15, acting ? .72 : .9, dt);
  pose = p.pose;
  p.breath = (p.breath || Math.random() * 6) + dt;
  // tronco e quadril
  const f = p.team === 0 ? 1 : -1;
  let yawT = clamp(-p.vel.x * f * .05, -.3, .3);
  // o giro do grupo é no mundo (não espelha): para o canhoto o lado da raquete precisa ser desfeito
  if (ball.state === 'live') yawT += clamp(Math.atan2(-sideOf(p) * (p.lefty ? -1 : 1), Math.abs(ball.pos.z - p.pos.z) + 1.2) * .45, -.45, .45);
  p.yaw += (yawT - p.yaw) * Math.min(1, dt * 6);
  const prepT = p.debug ? (p.debug.prep === 'auto' ? (p.debug.type === 'smash_veronica' ? 0 : /^smash_(?!v|reflexo|spinto|saque)/.test(p.debug.type) || p.debug.type === 'smash' ? clamp(1 - swingU / .45, 0, 1) : 0) : (p.debug.prep || 0)) : smashPrep(p, swingU);
  p.prep = (p.prep || 0) + (prepT - (p.prep || 0)) * Math.min(1, dt * (prepT > (p.prep || 0) ? 7 : 12));
  // recuar não é andar de costas: o corpo vira de lado e as pernas cruzam (idem numa corrida lateral longa)
  const fT = p.team === 0 ? 1 : -1, back = p.vel.z * fT, latV = p.vel.x * fT;
  const busy = swingU >= 0 || tailOn || p.charging || (S.mode === 'toss' && S.serverPlayer === p) || (S.mode === 'replay' && p.rpToss >= 0) || !!p.dive;
  // um ou dois passos para trás: de costas mesmo; acelerando, vira de lado (corre cruzando as pernas)
  const backK = busy ? 0 : clamp((back - 1.2) / 1.4, 0, 1), latK = busy ? 0 : clamp((Math.abs(latV) - 2.6) / 1.6, 0, 1) * (1 - backK);
  const turnSign = Math.abs(latV) > .6 ? -Math.sign(latV) : (p.lefty ? 1 : -1);
  const mtT = (backK * 1.35 + latK * .55) * turnSign;
  p.moveTurn = (p.moveTurn || 0) + (mtT - (p.moveTurn || 0)) * Math.min(1, dt * 6);
  // base baixa: bola rápida vindo na direção do jogador → abaixa e abre as pernas (prontidão para defender)
  const bsp = Math.hypot(ball.vel.x, ball.vel.z);
  const lowT = !busy && ball.state === 'live' && S.lastTeam !== p.team && bsp > 10 && Math.hypot(ball.pos.x - p.pos.x, ball.pos.z - p.pos.z) < 8 ? clamp((bsp - 10) / 6, .5, 1) : 0;
  p.lowK = (p.lowK || 0) + (lowT - (p.lowK || 0)) * Math.min(1, dt * 10);
  // locomoção solta: entre pontos (ou com a bola longe, indo para o outro lado) o jogador anda/corre ereto, pés sob o
  // corpo, braços balançando e o corpo virado para onde vai — a base baixa de jogo fica para quando a bola vem
  const away = ball.state === 'live' && S.lastTeam === p.team && ball.vel.z * fT < -3;
  // troca de lado: anda de frente para onde vai (o corpo vira inteiro, até de costas para a rede) e só no fim se vira
  const swk = !!(S.sideWalk && S.mode === 'dead');
  const rlxT = (S.mode === 'livre' || S.mode === 'hub' || S.mode === 'press') && p.isHuman ? 1 : busy || p.lowK > .2 ? 0 : swk && sp > .3 ? 1 : (ball.state !== 'live' || S.mode === 'dead' ? 1 : away ? .55 : 0) * clamp((sp - .4) / .8, 0, 1);
  p.rlx = (p.rlx || 0) + (rlxT - (p.rlx || 0)) * Math.min(1, dt * (rlxT > (p.rlx || 0) ? (swk ? 8 : 3) : 9));
  const hd = Math.atan2(latV, -back), r0 = p.rlxTurn || 0;
  const turnT = swk && sp > .5 ? r0 + Math.atan2(Math.sin(-hd - r0), Math.cos(-hd - r0)) : p.rlx > .3 && sp > 1 && Math.abs(hd) < 1.9 ? clamp(-hd, -1.5, 1.5) * p.rlx : 0;
  p.rlxTurn = r0 + (turnT - r0) * Math.min(1, dt * (swk ? 7 : 5));
  const prA = Math.abs(p.prep); // (verônica: prep negativo, vira para o outro lado)
  // espera meio de lado quando a bola foi baixa para o adversário (ver expectSoft); de frente quando vem ataque
  { const dT = !busy && sp < 2.4 && !(p === human && fpBodyOn) ? expectSoft(p.team) : 0; p.diagK = (p.diagK || 0) + (dT - (p.diagK || 0)) * Math.min(1, dt * (dT > (p.diagK || 0) ? 8 : 9)); }
  let yaw = (p.team === 0 ? 0 : Math.PI) + p.yaw * (1 - p.rlx) + p.diagK * .85 * (p.lefty ? 1 : -1) * (1 - p.rlx) + p.prep * .95 * (p.lefty ? 1 : -1) + (pose.yw || 0) * (p.lefty ? -1 : 1) + p.moveTurn * (1 - prA) * (1 - p.rlx) + p.rlxTurn * (1 - prA);
  const cel = (S.mode === 'dead' || S.mode === 'ceremony') && S.celebrate && S.celebrate.team === p.team ? S.celebrate : null;
  const mateC = cel && $s.teams[p.team].length > 1 ? $s.teams[p.team].find(o => o !== p) : null;
  // comemoração entre pontos (tapa de mão / toque baixo / raquete com raquete): vira para o parceiro quando ele chega perto
  const pc = !cel && S.mode === 'dead' && !S.sideWalk && S.ptCel && S.ptCel[p.team], pMate = pc && $s.teams[p.team].length > 1 ? $s.teams[p.team].find(o => o !== p) : null;
  const pDist = pMate ? Math.hypot(pMate.pos.x - p.pos.x, pMate.pos.z - p.pos.z) : 9;
  const pgW = pc && pc.met != null ? clamp((pc.t - pc.met) / .18, 0, 1) * clamp((pc.met + .75 - pc.t) / .22, 0, 1) : 0;
  // no título se viram de frente um para o outro; entre pontos só giram um pouco (pc.turn) e esticam a mão/raquete de lado
  const faceMate = (mateC && cel.t > .7) || (pMate && pc.t > .3 && pc.t < 1.6 && pDist < 2.2);
  if (faceMate) { const mt = mateC || pMate; let fy = Math.atan2(-(mt.pos.x - p.pos.x), -(mt.pos.z - p.pos.z));
    if (!mateC) { const base = p.team === 0 ? 0 : Math.PI; fy = base + Math.atan2(Math.sin(fy - base), Math.cos(fy - base)) * (pc.turn ?? .2); }
    p.celYaw = p.celYaw === undefined ? yaw : p.celYaw + Math.atan2(Math.sin(fy - p.celYaw), Math.cos(fy - p.celYaw)) * Math.min(1, dt * 8); yaw = p.celYaw; }
  else p.celYaw = undefined;
  if (p.forceYaw != null) yaw = p.forceYaw; // cerimônia: todos de frente para a câmera
  m.group.rotation.set(0, yaw, 0); // (inteira: o tombo do peixinho não pode acumular de um quadro para o outro)
  // peixinho de verdade: o corpo inteiro se lança na direção da bola, fica quase deitado na areia (de lado ou de peito) e
  // depois se levanta; a esticada curta (sev baixo) continua só o afundo. tiltK: 0 em pé → 1 deitado
  let tiltK = 0, tiltA = 0;
  if (p.dive && !(Number.isFinite(p.dive.dx) && Number.isFinite(p.dive.dz))) { p.dive.dx = 0; p.dive.dz = p.team === 0 ? -1 : 1; } // (sem direção: a inclinação dava NaN e o corpo sumia)
  if (p.dive && !p.debug) { const D = p.dive, sevF = clamp(((D.sev ?? 1) - .35) / .45, 0, 1), up = Math.min(.45, D.dur * .4);
    const tk = D.t < .26 ? smooth(0, .26, D.t) : D.t > D.dur - up ? smooth(0, up, D.dur - D.t) : 1;
    tiltK = tk * sevF; tiltA = tiltK * 1.38;
    if (tiltA > .01) { const ld = [Math.cos(yaw) * D.dx - Math.sin(yaw) * D.dz, Math.sin(yaw) * D.dx + Math.cos(yaw) * D.dz]; // direção do mergulho no espaço do jogador
      _e.set(ld[1], 0, -ld[0]).normalize(); _q1.setFromAxisAngle(_e, tiltA); m.group.quaternion.multiply(_q1); } }
  p.tiltK = tiltK;
  if (p.jump > 0) p.jump = Math.max(0, p.jump - dt);
  // mais split steps: (1) adversário armando o smash → pulinho antes do contato, para aterrissar pronto para defender;
  // (2) voltou correndo para a posição (ex.: depois de uma curta) e parou → pulinho de prontidão
  if (S.mode === 'rally' && ball.state === 'live' && !(p.split > 0) && !busy && p.jump <= 0) {
    const sm = ($s.teams[1 - p.team] || []).some(o => (o.charging && (o.mtr || MTR).type !== 'lob') || (o.swing.t >= 0 && o.swing.type === 'smash' && !o.swing.hit && ball.pos.y > 1.9 && o.swing.t > o.swing.dur * .12));
    const soft = !sm && sp < 2.5 && ($s.teams[1 - p.team] || []).some(o => o.swing.t >= 0 && !o.swing.hit && o.swing.type !== 'smash' && o.swing.t > o.swing.dur * .12);
    if ((sm || soft) && S.lastTeam === p.team && p.splitFor !== S.hitId) { p.splitFor = S.hitId; p.split = SPLIT_T; }
    else if (sp < .5 && (p.prevSp || 0) > 2.2 && S.lastTeam === p.team && p.splitBack !== S.hitId) { p.splitBack = S.hitId; p.split = SPLIT_T * .85; }
  }
  p.prevSp = sp;
  if (p.split > 0) { p.split = Math.max(0, p.split - dt); if (p.split === 0) p.burst = .3; }
  if (p.burst > 0) p.burst = Math.max(0, p.burst - dt);
  // split step: pulinho com os dois pés quando o adversário bate, aterrissando abaixado e com as pernas abertas
  const spU = p.split > 0 ? 1 - p.split / SPLIT_T : -1;
  const jy = (p.jump > 0 ? Math.sin((1 - p.jump / (p.jumpDur || .35)) * Math.PI) * (p.jumpH || .3) : 0) + (spU >= 0 && spU < .6 ? 4 * (spU / .6) * (1 - spU / .6) * .15 : 0); // (split mais expressivo: ~15 cm) // (pulinho de ~11 cm em ~0,26 s: o tempo de voo que essa altura pede; antes eram 15 cm em 0,16 s, rápido demais)
  m.group.position.set(p.pos.x, jy + (p.liftY || 0), p.pos.z); // liftY: em cima do pódio
  if (tiltK > 0) { const D = p.dive, la = D.t < .26 ? Math.sin(Math.PI * D.t / .26) * .14 : 0, sh = Math.sin(tiltA) * .5; m.group.position.x -= D.dx * sh; m.group.position.z -= D.dz * sh; m.group.position.y += la + Math.sin(tiltA) * .05; } // voo curto na saída; o corpo deitado fica centrado onde o jogador está
  // passada: cresce e some aos poucos (sem o pé estalar no chão ao parar); a fase continua girando enquanto ainda há passada
  p.strK = (p.strK || 0) + ((sp > .25 ? 1 : 0) - (p.strK || 0)) * Math.min(1, dt * (sp > .25 ? 10 : 6));
  const gF = stepCad(sp) / 2; // ciclos por segundo (por perna), igual à cadência dos pés
  if (p.strK > .01 && !p.feet) p.gait += dt * Math.PI * 2 * gF; // (com pés plantados a fase vem dos próprios passos, lá embaixo)
  const spLand = spU >= .45 ? Math.sin(Math.PI * (spU - .45) / .55) : 0;
  // mergulho: corpo vai baixo e para a frente, uma perna em afundo; depois no chão e levantando
  const dv = p.dive ? p.dive.t / p.dive.dur : -1, diveK = (dv < 0 ? 0 : dv < .3 ? dv / .3 : dv > .75 ? (1 - dv) / .25 : 1) * (p.dive ? .45 + .55 * (p.dive.sev ?? 1) : 1) * (1 - .85 * tiltK); // esticada curta: só abaixa (no peixinho deitado o tombo já faz isso)
  // bola longe do corpo no golpe: o jogador se estica (passo em afundo para o lado dela, tronco inclinado, mais baixo se a bola é baixa)
  let reachK = 0, reachS = 1, reachLow = 0;
  if (swingU >= 0 && swingU < .8 && ball.state === 'live' && p.swing.type !== 'smash') {
    const tgt = p.swing.hit && p.contact ? p.contact : ball.pos;
    _e.set(tgt.x, tgt.y, tgt.z); m.group.worldToLocal(_e);
    const lat = Math.hypot(_e.x, _e.z);
    reachK = clamp((lat - .5) / .5, 0, 1) * clamp(1 - Math.abs(swingU - .45) / .5, 0, 1);
    reachS = Math.sign(_e.x) || 1; reachLow = clamp((.9 - _e.y) / .6, 0, 1);
  }
  p.reachK = (p.reachK || 0) + (reachK - (p.reachK || 0)) * Math.min(1, dt * 14);
  // altura do contato muda o corpo: bola baixa → agacha e inclina mais; bola alta (fora do smash) → o corpo sobe e estica
  let hgtT = 0;
  if (swingU >= 0 && swingU < .85 && p.swVis && !/^smash($|_(?!v|reflexo|spinto))/.test(p.curAk || '')) { const y = p.swing.hit && p.contact ? p.contact.y : p.swVis.y, w = clamp(1 - Math.abs(swingU - .45) / .45, 0, 1);
    hgtT = (y < .6 ? clamp((.6 - y) / .4, 0, 1) : y > 1.25 ? -clamp((y - 1.25) / .6, 0, 1) : 0) * w; }
  p.hgtK = (p.hgtK || 0) + (hgtT - (p.hgtK || 0)) * Math.min(1, dt * 12);
  const defLow = swingU >= 0 && p.swing.type === 'defesa' ? Math.sin(Math.PI * clamp(swingU, 0, 1)) * .09 : 0; // na defesa o corpo abaixa
  // salto com peso: as pernas empurram na saída (o quadril ainda baixo enquanto os pés estão na areia) e amortecem na queda
  // (afunda e volta), mais quanto mais alto foi o pulo
  const jH = Math.min(1, (p.jumpH || .3) / .34), jp0 = p.jump > 0 && p.jumpDur ? 1 - p.jump / p.jumpDur : -1;
  if (p.airPrev && !(jy > .02) && !(p.split > 0)) p.landT = LAND_T;
  p.airPrev = jy > .02 && p.jump > 0;
  if (p.landT > 0) p.landT = Math.max(0, p.landT - dt);
  // queda: afunda rápido (30% do tempo) e sobe devagar, com o tronco indo um pouco à frente
  const lx = p.landT > 0 ? 1 - p.landT / LAND_T : -1, landK = lx < 0 ? 0 : (lx < .3 ? Math.sin(Math.PI / 2 * lx / .3) : Math.cos(Math.PI / 2 * (lx - .3) / .7)) * jH;
  // saque: nos últimos 0,2 s antes de sair do chão as pernas carregam (o joelho dobra mais) e então empurram
  let srvLoad = 0;
  if (S.mode === 'toss' && S.serverPlayer === p && !(p.jump > 0) && !p.serveJumped && S.serveType !== 'lob' && ((p.srvSt || {}).jump ?? .34) > .02) { const tl = (p.tossDur || TOSS_T) - .22 - (p.tossT || 0); if (tl >= 0 && tl < .2) srvLoad = smooth(0, 1, 1 - tl / .2); }
  const jumpCr = (jp0 >= 0 && jp0 < .14 ? (1 - jp0 / .14) * .16 : 0) * jH + landK * .24 + srvLoad * .14;
  const srvAir = p.jumpMode && p.jumpMode.serve && jy > .03 ? clamp(jy / .12, 0, 1) : 0; // saque no ar: as pernas empurraram, o quadril estende
  const crouch = pose.crouch * (1 - run * .6) * (1 - .8 * (p.rlx || 0)) * (1 - .9 * srvAir) + spLand * .24 + jumpCr + Math.abs(p.prep) * .05 + diveK * .42 + p.reachK * reachLow * .18 + (p.hgtK > 0 ? p.hgtK * .15 : p.hgtK * .1) + p.lowK * .11 * (1 - run * .5) + defLow;
  const crouchD = Math.min(.5, crouch) * (1 - .8 * tiltK); // deitado no peixinho: pernas esticadas · (no máximo agachamento fundo: o quadril nunca desce até a areia)
  // lob pego na frente: também entra com a perna contrária (o passo cresce até o contato e volta na terminação)
  const lobL = p.animK === 'swing' && p.animAk === 'lob' && !(p.jump > 0) && !p.dive && (p.lvzP ?? 0) < .8 ? Math.sin(Math.PI * clamp((p.animU || 0) / .85, 0, 1)) * .5 : 0, lgP = Math.max(Math.abs(pose.lunge), lobL);
  const lungeA = Math.max(lgP, diveK * .95, p.reachK * .85), lungeS = p.reachK * .85 > lgP ? reachS : lobL > Math.abs(pose.lunge) ? (Math.sign(p.swing.side) || 1) : Math.sign(pose.lunge) || 1;
  // curtas e aceleradas: a entrada é com a perna contrária ao lado da bola (forehand: o pé do lado sem raquete cruza à frente;
  // backhand: o pé do lado da raquete) — base fechada, o peso vai para a frente na perna que entrou
  const crossL = lgP > .05 && p.reachK * .85 <= lgP && diveK < .1 && /^(curta|toque|lob$|smash_lateral|smash_curto|smash_ventaglio)/.test(p.animAk || '') ? clamp(lgP / .4, 0, 1) : 0;
  m.hips.position.set(lungeS * (.2 - .08 * crossL) * lungeA + reachS * p.reachK * .22 + (p.wsx || 0), Math.min(.92 - crouchD - .08 * lungeA, p.hipCap ?? 9) + (p.bobY || 0) - (p.dip || 0), -(.05 + .1 * crossL) * lungeA);
  const RD = p.ride; // em cima do skate/bike (modo livre): sentado no selim ou agachado na prancha
  if (RD && RD.k === 'swim') m.hips.position.set(0, .92, 0);
  else if (RD) { if (RD.k === 'bike') m.hips.position.set(0, .86 + (RD.stand || 0) * .12, .16 - (RD.stand || 0) * .1); else m.hips.position.set(0, .8 - RD.air * .14 + (RD.push || 0) * .04 * Math.sin(RD.ph * 2), 0); }
  const idle = (1 - run) * (acting ? 0 : 1);
  if (!p.prevVel) p.prevVel = new V3();
  const acx = dt > 0 ? (p.vel.x - p.prevVel.x) / dt : 0, acz = dt > 0 ? (p.vel.z - p.prevVel.z) / dt : 0; p.prevVel.copy(p.vel);
  const cya = Math.cos(yaw), sya = Math.sin(yaw);
  p.accF = (p.accF || 0) + (clamp(-(sya * acx + cya * acz), -14, 14) - (p.accF || 0)) * Math.min(1, dt * 8);
  p.accR = (p.accR || 0) + (clamp(cya * acx - sya * acz, -14, 14) - (p.accR || 0)) * Math.min(1, dt * 8);
  const accLean = clamp(p.accF * .018, -.18, .18), accRoll = clamp(p.accR * .009, -.08, .08); // na arrancada de lado o tronco tombava antes da perna sair
  m.hips.position.x += clamp(-p.accR * .006, -.05, .05);
  // quadril dos golpes (hp): abre antes do tronco (o tronco é filho do quadril: tw é a torção do tronco sobre o quadril)
  p.hpY = (pose.hp || 0) + p.bhTw * .35;
  m.hips.rotation.set(0, Math.cos(p.gait) * .11 * Math.max(run, p.rlx * .6) + p.hpY - lungeS * .32 * crossL * lungeA, Math.sin(p.gait) * .035 * Math.max(run, p.rlx * .6));
  // com o corpo já de lado, o tronco torce menos (senão gira demais)
  m.spine.rotation.set(-(pose.lean * (1 - .6 * p.rlx) + run * .17 + diveK * .75 + p.reachK * (.15 + reachLow * .35) + landK * .1 + crossL * lungeA * .14 + (p.hgtK > 0 ? p.hgtK * .22 : p.hgtK * .12)) - accLean + Math.sin(p.breath * 1.9) * .012 * idle, pose.tw + p.bhTw * .65 + p.prep * .45 - Math.cos(p.gait) * .16 * Math.max(run, p.rlx * .6) * (1 - prA * .6), -pose.bend - Math.cos(p.gait) * .03 * run - accRoll - reachS * p.reachK * .32);
  if (RD && RD.k === 'swim') m.spine.rotation.set(0, Math.sin(RD.ph) * .25, 0); // nadando: o tronco gira junto com a braçada
  else if (RD) { m.spine.rotation.x = RD.k === 'bike' ? -.5 + (RD.stand || 0) * .2 : -.22 - RD.air * .25; m.spine.rotation.z = RD.k === 'skate' ? 0 : -(RD.lean || 0) * .4; }
  _hq.copy(m.hips.quaternion).invert();
  m.group.updateMatrixWorld(true);
  // pernas: cada pé fica plantado no mundo até ficar longe de onde deveria estar (posição da pose + um pouco à frente, onde o
  // corpo vai estar); aí dá um passo em arco até lá. Um pé de cada vez (correndo rápido os passos se sobrepõem: fase de voo).
  // Vale para qualquer direção, giro do corpo, golpe e afundo — o pé só se move dando passo, nunca desliza
  const cy = Math.cos(yaw), sy = Math.sin(yaw), mx = p.lefty ? -1 : 1, hs = Math.abs(m.group.scale.y) || 1;
  const lvx = cy * p.vel.x - sy * p.vel.z, lvz = sy * p.vel.x + cy * p.vel.z; // velocidade no espaço do jogador (m/s)
  p.lvzP = lvz; const fwd = -lvz, lvu = Math.abs(lvz) / (Math.hypot(lvx, lvz) || 1); // para a frente (m/s) · fração do movimento que é frente/trás
  const toW = (lx, lz) => [p.pos.x + (cy * lx * mx + sy * lz) * hs, p.pos.z + (-sy * lx * mx + cy * lz) * hs];
  const toL = (w) => { const dx = (w[0] - p.pos.x) / hs, dz = (w[1] - p.pos.z) / hs; return [(cy * dx - sy * dz) * mx, sy * dx + cy * dz]; };
  const air = jy > .05;
  p.gT = (p.gT || 0) + dt;
  // suor: cresce com o tempo em quadra e com a corrida (~10 min de partida para ficar bem molhado)
  if (p.skinU) { p.sweat = Math.min(1, (p.sweat || 0) + dt * (.0006 + sp * .0004)); p.skinU.uSweat.value = .15 + .85 * p.sweat; }
  // recolocado (novo ponto, troca de lado): os pés nascem de novo embaixo do corpo, sem passo voando até lá
  if (p.lastPos && Math.hypot(p.pos.x - p.lastPos.x, p.pos.z - p.lastPos.z) > .45) p.feet = null;
  (p.lastPos || (p.lastPos = new V3())).copy(p.pos);
  if (!p.feet) p.feet = [{ w: null, st: null }, { w: null, st: null }];
  // salto: parado sai e cai com as duas pernas; correndo/de lado/para trás (smash de trás, saque) sai em uma perna, faz a
  // tesoura no ar e cai na outra (a segunda apoia logo depois)
  if (air && !p.wasAir) {
    const one = spU < 0 && (sp > 1.3 || (S.mode === 'toss' && S.serverPlayer === p) || (p.swing.t >= 0 && p.swing.type === 'smash' && lvz > .6));
    const tk = p.feet[0].st ? 1 : p.feet[1].st ? 0 : (lvz > .3 ? (p.lefty ? 1 : 0) : (p.lefty ? 0 : 1)); // perna de impulso: a que está apoiada
    // saque: do troféu as duas pernas empurram e saem quase retas, o corpo vai para cima e para a frente; a perna de trás
    // (lado da raquete) dá um coice para trás e a da frente estica para pousar primeiro dentro da quadra
    const srv = (S.mode === 'toss' && S.serverPlayer === p) || (p.swing.t >= 0 && p.swing.var === 'saque');
    p.jumpMode = srv ? { tk: 1, serve: true } : one ? { tk } : null;
    p.jumpVar = { lead: Math.random() < .5 ? 0 : 1, k: .75 + Math.random() * .45 }; // cada salto sai um pouco diferente: um pé vai à frente, sobe mais e pousa antes
  }
  p.wasAir = air;
  const jp = p.jumpDur ? clamp(1 - p.jump / p.jumpDur, 0, 1) : .5;
  // passada: cadência de gente (≈2 passos/s andando, ≈3,8 correndo) → cada pé fica no chão por uma distância thrW (pousa
  // metade à frente, sai metade atrás) e voa o resto do ciclo; de lado os passos são mais curtos; gente mais baixa, passada
  // um pouco menor. Tudo em metros no mundo; thr/limites no espaço do modelo (÷ hs)
  const cad = stepCad(sp), swF = .4 + .2 * clamp((sp - 2.6) / 2.4, 0, 1), dirK = .75 + .25 * lvu;
  // alcance da perna no chão: depende da altura do quadril (agachado alcança menos); o pé apoia de reach à frente até reach atrás
  const hipY = m.hips.position.y, reach = Math.sqrt(Math.max(.01, .83 * .83 - (hipY - .07) * (hipY - .07)));
  // passada que a velocidade pede → quanto o quadril precisa descer para a perna alcançar (gente de verdade abaixa uns
  // centímetros num passo longo); vale no quadro seguinte, suave
  { const need = Math.min(sp * (2 / cad) * (1 - swF) * dirK, .9) / hs * .4 + .03, hc = Math.max(.7, .07 + Math.sqrt(Math.max(0, .83 * .83 - need * need)));
    p.hipCap = sp > .4 ? (p.hipCap ?? hc) + (hc - (p.hipCap ?? hc)) * Math.min(1, dt * 8) : Math.min(9, (p.hipCap ?? 9) + dt * .6); }
  const T0 = 2 / cad, capW = Math.min(1.7 * reach, .9) * Math.sqrt(hs) * dirK; // (gente mais baixa: passada proporcionalmente maior, não passinhos) // ciclo de cada pé (s) · distância que o pé fica no chão (m)
  const thrW = clamp(Math.min(sp * T0 * (1 - swF) * dirK, capW), .14, .8);
  const Te = sp > .3 ? Math.min(T0, thrW / (sp * (1 - swF))) : T0; // perna curta para a velocidade: passos mais rápidos, não mais longos
  // o pé pousa à frente de onde o corpo está indo (de lado bem mais: no deslocamento lateral a perna da frente abre primeiro
  // e o corpo vem atrás, sem o tronco passar dos pés)
  const shufK = clamp(Math.abs(lvx) / 1.4, 0, 1) * (1 - lvu);
  const leadD = thrW * (.45 + .3 * shufK), thr = thrW / hs * (p.burst > 0 || (p.accF * p.accF + p.accR * p.accR > 30 && sp < 1.6) ? .6 : 1), stepDur = clamp(swF * Te, .12, .4) * (crossL > 0 ? 1.3 : 1), spn = Math.max(sp, .01);
  // corrida cruzada (de lado para trás ou lateral longa): pés perto da linha do corpo e o de trás cruza pela frente
  const crossK = clamp((Math.abs(lvx) - 1.8) / 1.5, 0, 1) * clamp(Math.abs(p.moveTurn || 0) / .6, 0, 1);
  // deslocamento lateral de jogo (sem cruzar): base mais aberta, os pés não se juntam
  const shuf = clamp(Math.abs(lvx) / 1.4, 0, 1) * (1 - lvu) * (1 - crossK) * (1 - (p.rlx || 0));
  const wants = [0, 0], loc = [];
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1;
    let fx = s * (1 - .7 * crossK) * (1 + .45 * shuf) * (.17 - .07 * p.rlx + (spLand * .21 + (spU >= 0 && spU < .45 ? .13 : 0)) * (1 - .45 * (p.diagK || 0)) + p.lowK * .07 * (1 - run)) * (pose.feet ?? 1), fz = Math.max(pose.stag || 0, (p.diagK || 0) * .9 * (1 - run)) * (s > 0 ? .36 : -.08); // stag: pé de trás (do lado da raquete) recuado
    if (lungeA > .01) { if (crossL > 0) { if (s === -lungeS) { fx = lungeS * (.04 + .22 * lungeA) * crossL + s * .19 * (1 - crossL); fz = -(.28 + .22 * crossL) * lungeA; } else { fx = s * (.19 + .12 * lungeA); fz = (.12 + .1 * crossL) * lungeA; } } // perna contrária cruza à frente
      else if (s === lungeS) { fx = s * (.19 + .55 * lungeA); fz = -.28 * lungeA; } else fz = .12 * lungeA; }
    loc.push([fx + lvx / spn * mx * leadD / hs, fz + lvz / spn * leadD / hs]); // onde o pé deveria estar (local)
  }
  for (let i = 0; i < 2; i++) {
    const F = p.feet[i], O = p.feet[1 - i], D = loc[i];
    if (!F.w && !F.st) F.w = toW(D[0], D[1]);
    if (F.w && !air && !p.dive) { const l = toL(F.w); wants[i] = Math.hypot(l[0] - D[0], l[1] - D[1]); }
  }
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1, L = m.legs[i], F = p.feet[i], O = p.feet[1 - i], D = loc[i];
    let fx, fz, fy = .07;
    if (air || p.dive) {
      // no ar / mergulho: o pé segue a pose (solto do chão)
      fx = D[0]; fz = D[1];
      if (air && p.jumpMode && spU < 0) {
        const tk = i === p.jumpMode.tk; // impulso: sai atrás, cruza para a frente no meio (tesoura) e volta atrás; a outra sobe o joelho e desce para pousar primeiro
        if (p.jumpMode.serve) { const e = smooth(.35, .75, jp) * (1 - smooth(.88, 1, jp)); // corpo esticado até o contato; a perna de trás só chuta depois dele
          if (tk) { fz += .1 + .26 * e; fy += .03 + .16 * e; } else { fz += -.05 - .14 * jp; fy += .02 + .03 * Math.sin(Math.PI * jp); } }
        else if (tk) { fz += .26 - .5 * Math.sin(Math.PI * jp) + .02; fy += .1 + .2 * Math.sin(Math.PI * jp) + .1 * jp; }
        else { fz += -.22 * Math.sin(Math.PI * Math.min(1, jp * 1.25)); fy += .26 * Math.sin(Math.PI * Math.min(1, jp * 1.2)) * (1 - jp * .6); }
      } else if (air && spU >= 0) { const V = p.jumpVar || { lead: 0 }; fy += .02 + .06 * Math.sin(Math.PI * clamp(spU / .6 + (i === V.lead ? .1 : -.1), 0, 1)); } // split step: pés abertos, um sai e pousa um instante antes do outro
      else if (air) { // salto parado (duas pernas): um joelho sobe mais e vai à frente, o outro calcanhar vai atrás; o da frente desce antes para pousar primeiro
        const V = p.jumpVar || { lead: 0, k: 1 }, ld = i === V.lead, a = Math.sin(Math.PI * jp), a2 = Math.sin(Math.PI * Math.min(1, jp * (ld ? 1.18 : 1))), hk = Math.min(1.2, (p.jumpH || .3) / .3);
        fy += .03 + (ld ? .17 : .09) * a2 * V.k * hk; fz += ((ld ? -.12 : .16) * a + (ld ? -.03 : .03)) * V.k; }
      F.w = null;
      F.st = { from: toW(fx, fz), y0: fy - .07, t: 0, dur: air && p.jumpMode ? (i === p.jumpMode.tk ? .16 : .06) : air && p.jumpVar && i !== p.jumpVar.lead ? (spU >= 0 ? .1 : .14) : .05, h: .02 }; // (o segundo pé pousa um pouco depois)
    } else if (F.st) {
      // passo em andamento: arco até o alvo (que acompanha o corpo até o pé pousar)
      if (!F.st.y0) { F.st.dur = Math.min(F.st.dur, Math.max(stepDur, .14)); F.st.h = Math.min(F.st.h, .035 + Math.min(sp, 6) * .014); } // parou no meio do passo: o pé desce logo
      F.st.t += dt / F.st.dur; const t = Math.min(1, F.st.t), k = t * t * (3 - 2 * t), tg = toW(D[0], D[1]);
      const w = [F.st.from[0] + (tg[0] - F.st.from[0]) * k, F.st.from[1] + (tg[1] - F.st.from[1]) * k];
      [fx, fz] = toL(w); if (crossK > 0 && s * mx * Math.sign(lvx) < 0) fz -= Math.sin(Math.PI * t) * .16 * crossK; fy += (F.st.y0 || 0) * (1 - k) + Math.pow(Math.sin(Math.PI * t), .9 - .3 * run) * F.st.h; // andando: arco baixo e redondo; correndo: sai e chega rápido
      if (t >= 1) {
        const land = F.st.y0; F.w = tg; F.st = null; p.dip = Math.max(p.dip || 0, .008 + .022 * run + (land ? .03 : 0)); // o peso cai no pé: joelho cede um pouco
        // pisada que tumultua a areia: pouso de salto, arrancada/freada forte ou corrida rápida (de vez em quando) arrasta areia
        if (m.group.visible && (land || Math.abs(p.accF || 0) > 7 || Math.abs(p.accR || 0) > 7 || (sp > 3.2 && Math.random() < .5))) {
          const hard = clamp(Math.max(Math.abs(p.accF || 0), Math.abs(p.accR || 0)) / 14, 0, 1);
          if (land || hard > .4 || Math.random() < .8) scuffMark(tg[0], tg[1], p.vel.x || -Math.sin(yaw) * .1, p.vel.z || -Math.cos(yaw) * .1, .22 + .2 * hard + (land ? .12 : 0) + Math.random() * .08); }
        if ((sp > .5 || land) && m.group.visible) { stamp(tg[0], tg[1], yaw, s * mx, clamp((sp - 3) / 3, 0, 1)); if (particles.visible && (sp > 3.5 || land)) puff(tg[0], tg[1], land ? 8 : 3, land ? .55 : .38, p.vel.x * .1, p.vel.z * .1, land ? .35 : 0); }
      }
    } else {
      // plantado: fica onde está; passo quando se afastou do lugar certo (o mais longe vai primeiro; correndo, sobrepõe)
      [fx, fz] = toL(F.w);
      // andando: um pé de cada vez. Correndo: alternado por fase — este pé sai meio ciclo depois do outro ter saído (se
      // atrasado, sai mesmo assim um pouco depois do limite), senão os dois acabam pousando juntos (galope)
      let go;
      if (sp <= 2.6) go = wants[i] > thr * (O.st ? 1 : .999) && !O.st && (wants[i] >= wants[1 - i] || wants[1 - i] <= thr);
      else { const since = p.gT - (O.lt ?? -9); go = (wants[i] > thr * .8 && since >= .9 / cad) || (wants[i] > thr * 1.25 && since > .08); }
      if (go || wants[i] > Math.max(.75, thr * 1.6)) {
        F.lt = p.gT;
        const st = { from: F.w.slice(), y0: 0, t: 0, dur: stepDur, h: .025 + Math.min(sp, 6) * .014 };
        F.st = st; F.w = null;
      }
    }
    // rolagem do pé: no fim do apoio o calcanhar sobe (gira na ponta), na saída a ponta empurra para baixo, no ar os dedos
    // ficam esticados; o modelo 3D inclina o pé com isso (L.roll)
    let rollT = 0;
    if (air) rollT = .35;
    else if (p.jump > 0 && jp < .2 && !F.st) rollT = .8; // saída do salto: empurra na ponta do pé
    else if (F.st) { const t = Math.min(1, F.st.t); rollT = t < .4 ? .65 * (1 - t / .4) : 0; }
    else if (!p.dive && thr > 0) { const rr = wants[i] / thr; rollT = rr > .45 ? .75 * clamp((rr - .45) / .55, 0, 1) * Math.min(1, sp / 1.2) : 0; fy += Math.sin(L.roll || 0) * .14; } // saída: o calcanhar sobe e a ponta empurra (a perna de trás estica sem o quadril afundar)
    L.roll = (L.roll || 0) + (rollT - (L.roll || 0)) * Math.min(1, dt * 22);
    if (RD) { // pés nos pedais (girando) ou na prancha (o de trás rema no chão para dar impulso; no ar, os joelhos encolhem)
      if (RD.k === 'swim') { fx = s * .1; fy = .06; fz = Math.sin(RD.ph * 3 + (i ? Math.PI : 0)) * .13; } // pernada de crawl (batida curta e rápida)
      else if (RD.k === 'bike') { const a = RD.ph + (i ? Math.PI : 0); fx = s * .13; fy = .33 + Math.sin(a) * .17 + RD.air * .02; fz = -.04 + Math.cos(a) * .17; }
      else { const back = s * mx < 0; fx = s * .25; fz = .02; fy = .07 + RD.air * .22;
        if (back && RD.push > .05 && RD.air < .05) { const c = RD.ph % (Math.PI * 2), plant = Math.sin(c) < 0; fx = s * (.05 + .38 * (.5 - .5 * Math.cos(c))); fz = -.2 * RD.push; fy = .07 - .1 * RD.push + (plant ? 0 : Math.sin(c) * .1 * RD.push); } } }
    _a.set(fx - m.hips.position.x, fy - m.hips.position.y, fz - m.hips.position.z).applyQuaternion(_hq);
    _b.set(s * (.12 + .55 * clamp((Math.abs(fx) - .17) / .25, 0, 1)), 0, -1).applyQuaternion(_hq); // base aberta: joelho aponta para fora (sobre o pé), não para dentro
    ik2(L.thigh, L.knee, L.thigh.position, _a, _b, .42, .43);
    _q1.copy(m.hips.quaternion).multiply(L.thigh.quaternion).multiply(L.knee.quaternion).invert();
    L.ankle.quaternion.copy(_q1);
  }
  // ao pousar de um salto em uma perna: a de impulso apoia um pouco depois (o passo dela já está armado acima)
  if (!air && p.jumpMode) p.jumpMode = null;
  // ritmo do corpo a partir dos pés: fase do passo (braços e quadril balançam junto), sobe e desce (andando o corpo passa
  // por cima da perna de apoio e sobe; correndo afunda no apoio e sobe no voo) e o joelho que cede ao pisar
  { const F0 = p.feet[0].st, F1 = p.feet[1].st, sw = !air && !p.dive ? (F0 ? F0 : F1) : null;
    if (sw) { const ph = (F0 ? 0 : Math.PI) + Math.PI * Math.min(1, sw.t), d = Math.atan2(Math.sin(ph - p.gait), Math.cos(ph - p.gait)); p.gait += d; }
    const bobT = sw ? (lerp(.014, -.026, clamp((sp - 2.2) / 2, 0, 1)) * Math.sin(Math.PI * Math.min(1, sw.t)) * p.strK) : 0;
    p.bobY = (p.bobY || 0) + (bobT - (p.bobY || 0)) * Math.min(1, dt * 18);
    // peso sobre o pé de apoio: andando o quadril passa por cima da perna que está no chão (correndo quase não)
    const wsT = sw ? (F0 ? 1 : -1) * .032 * (1 - run * .7) * p.strK : 0; p.wsx = (p.wsx || 0) + (wsT - (p.wsx || 0)) * Math.min(1, dt * 10);
    p.dip = (p.dip || 0) * Math.exp(-dt * 11); }
  // roupa: mola frouxa puxada pela aceleração (arrancou → a barra fica para trás; freou → vai para a frente), pelo vento
  // da corrida e pelo pisão (espaço do modelo: +z frente, +x esquerda)
  if (p.skinU && p.skinU.uSway) { const c = p.cloth || (p.cloth = { x: 0, z: 0, vx: 0, vz: 0 }), W = 11, Z = .32;
    const tx = clamp((p.accR || 0) * .005, -.06, .06), tz = clamp(-(p.accF || 0) * .005 - fwd * .009, -.08, .06);
    const n = Math.max(1, Math.ceil(dt / .008)), h = dt / n;
    for (let k = 0; k < n; k++) { c.vx += (W * W * (tx - c.x) - 2 * Z * W * c.vx) * h; c.vz += (W * W * (tz - c.z) - 2 * Z * W * c.vz) * h; c.x += c.vx * h; c.z += c.vz * h; }
    p.skinU.uSway.value.set(c.x, (p.dip || 0) * .5, c.z); }
  // braços
  const shR = m.armR.sh.position, shL = m.armL.sh.position;
  _c.fromArray(pose.rh);
  if (swingU >= 0 && ball.state !== 'held') {
    // antes do contato a raquete vai buscando a bola; depois, fica no ponto onde bateu e acompanha o movimento
    const hitDone = p.swing.hit && p.contact && p.contact.hitId === S.hitId;
    const pre = !hitDone && S.mode === 'replay' && p.contact && p.contact.pre; // replay: já se sabe onde e quando vai bater
    const cu = hitDone || pre ? p.contact.u : .45;
    // o peso do alvo muda de regra na batida (antes: perto do contato previsto; depois: decai desde o contato real): quando a
    // batida não cai exatamente no meio do golpe isso dava um salto no braço — o peso agora persegue o alvo rapidamente
    // (contato adiantado — raquete ainda atrás das costas na pose — solta mais devagar, para o braço não voltar de um salto)
    // (golpe por cima: a raquete só vai buscar a bola bem perto do contato — antes ela fica atrás da cabeça, como na pose)
    const preW = p.curAk && ACT[p.curAk] && ACT[p.curAk].length === 6 ? .12 : .3;
    const wT = hitDone ? clamp(1 - (swingU - cu) / (.24 + 1.4 * Math.max(0, .45 - cu)), 0, 1) : clamp(1 - Math.abs(swingU - cu) / (swingU < cu ? preW : .3), 0, 1);
    if (p.armW === undefined || swingU < .04) p.armW = wT; else p.armW += (wT - p.armW) * Math.min(1, dt * 12);
    const w = p.armW;
    if (w > 0) {
      if (hitDone || pre) _e.set(p.contact.x, p.contact.y, p.contact.z); else _e.copy(ball.pos);
      m.spine.worldToLocal(_e);
      // perto do limite a raquete solta a bola aos poucos (antes ligava/desligava de uma vez: tranco no smash)
      const dd = _e.distanceTo(shR), fade = clamp((2.6 - dd) / .5, 0, 1);
      if (fade > 0) { _g.copy(_e).sub(shR).normalize(); _e.addScaledVector(_g, -.34); _c.lerp(_e, Math.min(1, w * 1.1) * fade); }
    }
  }
  else if (!p.charging && run > .3) { const fk = p.fpSkinBody ? .25 : 1; _c.z += Math.cos(p.gait) * .13 * run * lvu * fk; _c.y += Math.abs(Math.sin(p.gait)) * .03 * run * fk; } // braço da raquete balança pouco na corrida
  // solto: raquete desce ao lado do corpo e o braço balança (ao contrário da perna do mesmo lado)
  if (swingU < 0 && !p.charging && p.rlx > .01) { const am = .05 + .1 * run; _e.set(.27 - .05 * run, -.02 + .1 * run + Math.sin(p.gait * 2) * .012, -.1 + Math.cos(p.gait) * am); _c.lerp(_e, p.rlx); }
  _b.fromArray(pose.rp);
  const celPh = cel ? (!mateC ? (cel.title || cel.t < 1.7 ? 'up' : '') : cel.t < .75 && !cel.hold ? 'up' : cel.t < 1.0 ? '' : !cel.title && cel.t > 1.7 && cel.t < 2.6 ? 'up' : cel.t < 1.6 ? 'five' : cel.title && cel.t < 3.4 ? 'hug' : cel.title ? 'up' : '') : '';
  // quem perdeu o ponto reage (um jeito por ponto e por jogador): mão na cabeça, raquete batendo na areia, mãos na cintura
  // ou balança a cabeça; entra e sai suave
  // quem ganhou às vezes vibra (punho cerrado / raquete para cima); quem perdeu quase sempre reage
  const rk = ((S.ptN || 0) * 7 + p.team * 3 + (p.slot > 0 ? 5 : 0)) % 8, won = S.ptWin === p.team;
  const lose = !cel && !pc && !S.sideWalk && S.mode === 'dead' && S.ptWin !== undefined && (!won || rk < 4 || S.ptBig) ? { t: S.ptT || 0 } : null;
  const lsW = lose ? clamp((lose.t - .35) / .25, 0, 1) * clamp((1.9 - lose.t) / .35, 0, 1) : 0;
  const lsK = lose ? (won ? (S.ptBig ? ['two', 'roar', 'rkup', 'fist'][rk % 4] : ['fist', 'rkup', 'fist'][rk % 3]) : ['head', 'tap', 'hips', 'shake', 'tap', 'head', 'shake', 'hips'][rk]) : '';
  if (celPh === 'hug') { _c.set(.2, .5, -.32); _b.set(.9, -.3, .2); }
  else if (celPh === 'up') { _c.set(.18, 1.05, -.05); _b.set(.8, 0, .3); }
  // gesto com o parceiro: o braço estica na direção dele (de frente ou de lado, conforme o quanto viraram). Raquete com
  // raquete usa o braço da raquete; tapa/toque usa a mão do lado em que o parceiro está
  let pgDir = null, pgR = false;
  // (direção pelo worldToLocal: inclui o espelho do canhoto; o quaternion do mundo não inclui e mandava a mão para o lado errado)
  if (pgW > 0 && pMate) { m.spine.getWorldPosition(_v2); _v2.x += pMate.pos.x - p.pos.x; _v2.z += pMate.pos.z - p.pos.z; m.spine.worldToLocal(_v2); _v2.y = 0;
    pgDir = _v2.lengthSq() > 1e-6 ? _v2.normalize() : null; pgR = !!pgDir && (pc.kind === 'rk' || pgDir.x > .15); }
  if (pgDir && pgR) { _e.copy(shR).addScaledVector(pgDir, .6); _e.y += pc.kind === 'five' ? .45 : pc.kind === 'rk' ? .12 : -.25; _e.z -= .12; _c.lerp(_e, pgW); }
  if (lsW > 0) { if (lsK === 'rkup' || lsK === 'two') _e.set(.2, .95, -.15); else if (lsK === 'roar') _e.set(.3, .16 + .05 * Math.abs(Math.sin(lose.t * 11)), -.22); else if (lsK === 'fist') _e.set(.22, .3, -.28); else if (lsK === 'head') _e.set(.12, .8, .02); else if (lsK === 'tap') _e.set(.28, -.28 + .07 * Math.abs(Math.sin(lose.t * 13)), -.34); else if (lsK === 'hips') _e.set(.22, .02, .03); else _e.set(.2, .0, -.12); _c.lerp(_e, lsW); }
  // peixinho: o braço da raquete vai esticado para a frente do mergulho (para onde a bola está)
  if (tiltK > .05 && p.dive) { _g.set(p.dive.dx, 0, p.dive.dz).applyQuaternion(m.spine.getWorldQuaternion(_q1).invert()); _e.copy(shR).addScaledVector(_g, .62); _c.lerp(_e, tiltK * (swingU >= 0 && !p.swing.hit ? .45 : .85)); }
  // parado entre os pontos: os braços soltam (nada da raquete segura no peito em "V"). Cada um do seu jeito, que muda a
  // cada ponto: braços caídos balançando de leve, raquete na mão de baixo com a outra mão mexendo nas cordas, ou girando a
  // raquete no punho. Andando solto (rlx) a raquete já desce ao lado do corpo e balança com o passo
  // esperando o saque também: o parceiro de quem saca fica solto até a bola entrar em jogo; quem recebe segura a raquete baixa
  // e solta na frente do corpo (só no lançamento entra na prontidão)
  // esperando o saque: quem recebe e você ficam em posição de espera (raquete à frente); só o parceiro (da CPU) de quem saca fica um pouco solto
  const srvW = (S.mode === 'serve' || S.mode === 'toss') && S.serverPlayer !== p && p.team === S.server && !p.isHuman ? .6 : 0;
  const idlT = !busy && !p.charging && !cel && !celPh && !(pgW > 0) && !(lsW > 0) && sp < .6 ? (S.mode === 'menu' || S.mode === 'livre' || S.mode === 'press' || S.mode === 'hub' || (S.mode === 'dead' && (S.ptT || 0) > .35) ? 1 : srvW) : 0; // (no menu os jogadores ficam soltos, à vontade)
  p.idl = (p.idl || 0) + (idlT - (p.idl || 0)) * Math.min(1, dt * (idlT ? 2.2 : 8));
  const idv = ((S.ptN || 0) * 5 + (p.slot > 0 ? 3 : 0) + p.team * 7) % 5, idk = S.mode === 'serve' && p.team !== S.server ? 'strings' : idv < 2 ? 'hang' : idv < 4 ? 'strings' : 'twirl', ph = p.team * 2 + (p.slot > 0 ? 1.3 : 0);
  const noRk = (S.mode === 'livre' || S.mode === 'hub' || S.mode === 'press') && p.isHuman && swingU < 0 || S.mode === 'ceremony'; // sem raquete na mão (está na raqueteira)
  if (p.idl > .01 && !noRk) { const sw = Math.sin(p.gT * 1.3 + ph);
    if (idk === 'hang') { _e.set(shR.x + .06, shR.y - .52, -.03 + sw * .025); _b.set(.4, -.2, 1); }
    else { _e.set(shR.x - .03, shR.y - .44, -.24 + sw * .015); _b.set(.6, -.3, .8); }
    _c.lerp(_e, p.idl); }
  // modo livre: sem raquete na mão (está na raqueteira): os dois braços soltos ao lado do corpo, balançando com o passo
  if (noRk) { const am = (.06 + .14 * run) * (1 - p.idl), br = Math.sin(p.gT * 1.3) * .012 * p.idl; _e.set(.25 - .05 * run, -.04 + .1 * run + br, -.04 + Math.cos(p.gait) * am); _c.copy(_e); _b.set(.5, -.1, 1); } // parado: braço solto ao lado do corpo, respirando
  if (RD && RD.k === 'swim') { const a = RD.ph; _c.set(.17 + Math.max(0, -Math.sin(a)) * .12, .2 + .5 * Math.cos(a), -.27 * Math.sin(a)); _b.set(1, 0, .3); } // braçada: estica à frente, puxa por baixo do corpo, volta por cima da água
  else if (RD) { if (RD.k === 'bike') { _c.set(.23, -.02, -.44); _b.set(.7, -.4, .4); } else { const sw = Math.sin(RD.t * 1.7) * .05; _c.set(.42, -.12 + RD.air * .3 + sw, -.06); _b.set(.3, -1, .2); } }
  if (p.fpSkinBody) { const g = p.grip2 || 0; _c.y += FP_RDY.up * g; _c.z -= FP_RDY.fwd * g; _c.x += FP_RDY.side * g; } // 1ª pessoa: raquete da espera mais alta, para aparecer na tela
  if (p.cer) cerHand(p, m.armR, shR, 1);
  armIK(p, m.armR, shR, _c, _b);
  { const rl = swingU < 0 && !p.charging ? (p.rlx || 0) : 0; let wx = lerp(pose.wx, RLX_WX, rl), wr = lerp(pose.wr, RLX_WR, rl);
    if (noRk) { wx = .15; wr = 0; } // mão relaxada, sem girar a raquete que não está ali
    else if (p.idl > .01) { const tw = idk === 'twirl' ? Math.sin(p.gT * 5 + ph) * 1.4 : 0; wx = lerp(wx, idk === 'hang' ? IDL_WX : .9, p.idl); wr = lerp(wr, (idk === 'hang' ? IDL_WR : .4) + tw, p.idl); }
    if (p.fpSkinBody) wx -= FP_RDY.tilt * (p.grip2 || 0); // 1ª pessoa: cabeça da raquete inclinada para a frente, mais longe dos olhos
    m.armR.wrist.rotation.set(wx, wr, 0); } // andando solto: raquete inclinada para a frente, na cintura
  _c.fromArray(pose.lh); _b.fromArray(pose.lp);
  if (celPh === 'five') { _c.set(-.12, 1.0, -.4); _b.set(-.8, 0, .4); }
  else if (celPh === 'hug') { _c.set(-.2, .52, -.32); _b.set(-.9, -.3, .2); }
  else if (celPh === 'up') { _c.set(-.18, 1.05, -.05); _b.set(-.8, 0, .3); }
  if (pgDir && !pgR) { _e.copy(shL).addScaledVector(pgDir, .6); _e.y += pc.kind === 'five' ? .45 : -.25; _e.z -= .12; _c.lerp(_e, pgW); } // tapa de mão no alto ou toque baixo
  // braço livre balança ao contrário da perna do mesmo lado (mais na corrida para frente/trás que na lateral)
  if (swingU < 0 && !p.charging && run > .3 && !celPh) { const fk = p.fpSkinBody ? .25 : 1; _c.y += Math.sin(p.gait) * .04 * run * fk; _c.z -= Math.cos(p.gait) * .17 * run * lvu * fk; }
  // andando solto entre os pontos: a mão livre vai ao lado do corpo e balança com o passo (sem segurar a raquete no peito)
  if (noRk && !celPh) { const am = (.06 + .14 * run) * (1 - p.idl), br = Math.sin(p.gT * 1.3 + .6) * .012 * p.idl; _e.set(-.25 + .05 * run, -.04 + .1 * run + br, -.04 - Math.cos(p.gait) * am); _c.copy(_e); _b.set(-.5, -.1, 1); }
  else if (swingU < 0 && !p.charging && p.rlx > .01 && !celPh && p.prep < .05) { const am = .06 + .12 * run; _e.set(-.27 + .05 * run, -.02 + .1 * run, -.08 - Math.cos(p.gait) * am); _c.lerp(_e, p.rlx); } // mão livre solta ao lado, balançando
  if (p.prep > .05 && ball.state === 'live' && !celPh) { // mão livre aponta a bola
    _e.copy(ball.pos); m.spine.worldToLocal(_e); _g.copy(_e).sub(shL);
    if (_g.lengthSq() > 1e-4) { _g.normalize(); _e.copy(shL).addScaledVector(_g, .552); _c.lerp(_e, Math.min(1, p.prep)); }
  }
  // mão livre: no peixinho vai à areia para apoiar; esticando para uma bola longe, abre para o outro lado (equilíbrio)
  if (p.twoH > 0 && !celPh) { _e.fromArray(pose.rh); _e.x += .07; _e.y += .03; _e.z += .04; _c.lerp(_e, p.twoH); }
  if (tiltK > .05) { _g.set(0, -1, 0).applyQuaternion(_q1.copy(m.spine.getWorldQuaternion(_q1)).invert()); _e.set(-.12, .35, -.25).addScaledVector(_g, .45); _c.lerp(_e, tiltK); } // peixinho: a mão livre vai à areia embaixo do peito
  else if (diveK > .05) { _e.set(-.3, -.6, -.4); _c.lerp(_e, clamp(diveK * 1.4, 0, 1)); }
  else if (swingU >= 0 && p.reachK > .15 && !celPh) { _e.set(-reachS * .48, .28, -.04); _c.lerp(_e, .7 * p.reachK); }
  if (lsW > 0) { if (lsK === 'fist') _e.set(-.2, .5 + .08 * Math.abs(Math.sin(lose.t * 10)), -.2); else if (lsK === 'two') _e.set(-.2, .95, -.12); else if (lsK === 'roar') _e.set(-.3, .16 + .05 * Math.abs(Math.sin(lose.t * 11)), -.22); else if (lsK === 'head') _e.set(-.12, .8, .02); else if (lsK === 'hips') _e.set(-.22, .02, .03); else _e.set(-.2, .02, -.1); _c.lerp(_e, lsW); }
  if (p.idl > .01 && !noRk) { const sw = Math.sin(p.gT * 1.3 + ph + 1.2);
    if (idk === 'strings') { _e.set(.06, shL.y - .4 + Math.sin(p.gT * 3 + ph) * .03, -.42); _b.set(-.6, -.3, .6); }
    else { _e.set(shL.x - .06, shL.y - .52, -.02 + sw * .03); _b.set(-.4, -.2, 1); }
    _c.lerp(_e, p.idl); }
  if (RD && RD.k === 'swim') { const a = RD.ph + Math.PI; _c.set(-.17 - Math.max(0, -Math.sin(a)) * .12, .2 + .5 * Math.cos(a), -.27 * Math.sin(a)); _b.set(-1, 0, .3); }
  else if (RD) { if (RD.k === 'bike') { _c.set(-.23, -.02, -.44); _b.set(-.7, -.4, .4); } else { const sw = Math.sin(RD.t * 1.7 + 1) * .05; _c.set(-.42, -.1 + RD.air * .3 + sw, .06); _b.set(-.3, -1, .2); } }
  { const gk = swingU < 0 && !p.charging && !noRk && !RD && !celPh && lsW <= 0 && tiltK <= .05 && diveK <= .05 && !pgDir ? (1 - p.idl) * (1 - (p.rlx || 0)) * (p.fpSkinBody ? 1 : 1 - clamp((run - .35) / .4, 0, 1)) * (1 - clamp((p.prep || 0) * 3, 0, 1)) * (1 - (p.twoH || 0)) * (1 - (p.antC && !p.antC.bh ? clamp((p.antK || 0) * 2.5, 0, 1) : 0)) : 0;
    p.grip2 = lerp(p.grip2 || 0, gk, 1 - Math.exp(-dt * 12)); } // espera: a mão livre vai ao coração da raquete (modelo 3D)
  if (p.fpSkinBody) { const g = p.grip2 || 0; _c.y += FP_RDY.up * g; _c.z -= FP_RDY.fwd * g; _c.x += FP_RDY.side * g; }
  if (p.cer) cerHand(p, m.armL, shL, -1);
  armIK(p, m.armL, shL, _c, _b);
  m.armL.wrist.rotation.set(.2, 0, 0);
  // cabeça acompanha a bola
  if (ball.state !== 'held' || S.serverPlayer === p) {
    _e.copy(ball.pos); m.spine.worldToLocal(_e); _e.y -= .72;
    const hy = clamp(Math.atan2(-_e.x, -_e.z), -1.1, 1.1);
    const hp = clamp(Math.atan2(_e.y, Math.hypot(_e.x, _e.z)), -.5, .85);
    p.headYaw += (hy - p.headYaw) * Math.min(1, dt * 8); p.headPitch += (hp - p.headPitch) * Math.min(1, dt * 8);
  } else { p.headYaw *= .9; p.headPitch *= .9; }
  m.headG.rotation.set(p.headPitch + lsW * (lsK === 'head' ? -.15 : lsK === 'two' || lsK === 'roar' ? -.22 : lsK === 'fist' || lsK === 'rkup' ? -.1 : .3), p.headYaw + (lsK === 'shake' ? Math.sin((lose ? lose.t : 0) * 9) * .35 * lsW : 0), -(m.spine.rotation.z + m.hips.rotation.z) * .7); // cabeça fica nivelada (olhos na horizontal) quando o tronco inclina
  if (m.tail) {
    m.tail.rotation.x += (-(.25 + clamp(fwd * .06, -.2, .5) + jy * 1.5) - m.tail.rotation.x) * Math.min(1, dt * 5);
    m.tail.rotation.z += (clamp(lvx * .05, -.4, .4) - m.tail.rotation.z) * Math.min(1, dt * 5);
  }
  m.blob.position.y = .012 - jy; const bs = 1 - jy; m.blob.scale.set(bs, bs, 1);
  m.group.updateMatrixWorld(true);
}
// braço em primeira pessoa usa rotações simples
// sh: braço, ph: abertura, tw: giro, fw: punho (1,57 = raquete em pé; 0 = raquete na linha do antebraço)
const FP_UP = Math.PI / 2;
const FPKF = {
  smash:  { sh: [.5, 3.0, 3.3, 1.0, .5],  ph: [.2, .35, .2, .1, .2],   tw: [0, -.6, -.4, .5, 0],   fw: [0, .2, 0, .3, 0] },
  lob:    { sh: [.5, -.5, -.4, 2.4, .5],  ph: [.2, .5, .5, .2, .2],    tw: [0, -.6, -.6, .4, 0],   fw: [0, -.3, 0, .5, 0] },
  curta:  { sh: [.5, .65, .75, 1.1, .5],  ph: [.2, .45, .45, .3, .2],  tw: [0, -.3, -.3, .15, 0],  fw: [0, .15, -.1, .2, 0] },
  defesa: { sh: [.5, 1.0, 1.1, 1.5, .5],  ph: [.2, 1.0, 1.0, .5, .2],  tw: [0, -.8, -.8, .2, 0],   fw: [0, 1.1, 1.2, 1.3, 0] },
  // curta alta de forehand: braço à frente e alto, raquete em pé com a face para a rede
  curta_alta_fh: { sh: [.5, 1.6, 1.75, 1.55, .5], ph: [.2, .25, .25, .2, .2], tw: [0, -.1, .1, .15, 0], fw: [0, 1.45, 1.57, 1.5, 0] },
  // defesa de forehand: como a curta de forehand, um pouco mais alta (a de backhand continua a 'defesa')
  defesa_fh: { sh: [.5, .8, .9, 1.15, .5], ph: [.2, .45, .45, .3, .2], tw: [0, -.3, -.3, .1, 0], fw: [0, .15, -.1, .2, 0] },
  // ventaglio: começa cruzado do lado do backhand com a raquete baixa, sobe pela frente girando o punho e termina
  // com a mão na frente do corpo e a raquete apontando para a frente
  smash_ventaglio: { sh: [.5, 1.25, 1.85, 1.6, .5], ph: [.2, .3, .3, .15, .2], tw: [0, .75, .7, .35, 0], fw: [0, .1, 1.57, .2, 0] },
};
function kf(arr, u, rest) {
  for (let i = 0; i < 4; i++) {
    if (u <= KU[i + 1]) {
      let t = (u - KU[i]) / (KU[i + 1] - KU[i]); t = t * t * (3 - 2 * t);
      const a = i === 0 ? rest : arr[i];
      const b = i === 3 ? rest : arr[i + 1];
      return lerp(a, b, t);
    }
  }
  return rest;
}
// variação do golpe na 1ª pessoa (a mesma escolha da animação do corpo)
function fpKey(p) {
  const ak = swingKey(p), bh = (p.swing.type === 'defesa' || p.swing.type === 'curta' || p.swing.type === 'lob') && p.swing.side < -.15;
  if (!bh && (ak === 'defesa' || ak === 'defesa_alta')) return ak === 'defesa' ? 'defesa_fh' : 'curta_alta_fh';
  return ak === 'curta_alta' && !bh ? 'curta_alta_fh' : ak;
}
function animateFP() {
  const p = human; let th = 1.2, ph = .12, ry = -.35, fw = FP_UP;
  if (p.charging) { const c = clamp(MTR.t / .18, 0, 1); th = lerp(1.2, MTR.type === 'lob' ? -.4 : 3.0, c); fw = lerp(FP_UP, MTR.type === 'lob' ? -.2 : .2, c); }
  else if (S.mode === 'toss' && S.serverPlayer === p) { const c = clamp(p.tossT / (p.tossDur || TOSS_T) / .75, 0, 1); th = lerp(1.2, 3.0, c); fw = lerp(FP_UP, .2, c); }
  else if (p.fpDebug) { const k = FPKF[p.fpDebug.key], u = p.fpDebug.u; th = kf(k.sh, u, 1.2); ph = kf(k.ph, u, .12) * .6; ry = -.35 + kf(k.tw, u, 0) * .5; fw = kf(k.fw, u, FP_UP); }
  else if (p.swing.t >= 0) {
    const u = clamp(p.swing.t / p.swing.dur, 0, 1), ak = fpKey(p), k = FPKF[ak] || FPKF[p.swing.type];
    th = kf(k.sh, u, 1.2); ph = kf(k.ph, u, .12) * .6; ry = -.35 + kf(k.tw, u, 0) * .5; fw = kf(k.fw, u, FP_UP);
  } else { th += Math.sin(p.gait) * .04 * Math.min(1, Math.hypot(p.vel.x, p.vel.z) / 4); }
  fpArm.rotation.set(th, ry, ph);
  if (fpArm.parent) fpArm.parent.scale.x = p.lefty ? -1 : 1; // canhoto: braço e raquete do lado esquerdo
  if (fpWrist) fpWrist.rotation.set(fw, 0, -.15);
}
const camPos = new V3(0, 6, 16), camLook = new V3(0, 1, 0), tmpA = new V3(), tmpB = new V3();
const camPos2 = new V3(0, 6, -16), camLook2 = new V3(0, 1, 0);
let fpBodyOn = false;
function setFpBody(on) {
  if (on === fpBodyOn && human.model.__fpModel === human.model) return;
  fpBodyOn = on; human.model.__fpModel = human.model;
  const m = human.model;
  const sk = !!(human.skin && human.skinOn); // modelo realista: o desenhado fica todo escondido (senão o boné/cabelo dele aparecia por cima)
  m.headG.traverse(o => { if (o.isMesh) o.visible = !on && !o.userData.off && !sk; });
  // tronco, pescoço e braço de cima somem (passariam colados no olho); antebraço, mão e raquete continuam
  (m.fpHide || []).forEach(o => { o.visible = !on && !sk; });
}
const _eye = new V3();
// ângulos da 3ª pessoa ([simples, dupla]): altura, recuo, quanto segue o jogador de lado, para onde olha.
// zf: quanto a câmera acompanha a profundidade do jogador (1 = colada nele; menos = mais fixa, como na TV)
const CAM3 = {
  padrao: { nome: 'Padrão', h: [3.4, 3.7], back: [5.8, 6.4], fx: [.75, .55], lx: [.35, .2], ly: 1.0, lz: -6.5, zf: 1 },
  alta: { nome: 'Alta (TV)', h: [6.4, 7.0], back: [7.6, 8.4], fx: [.4, .3], lx: [.15, .1], ly: .2, lz: -5.5, zf: .55 },
  perto: { nome: 'Perto', h: [2.6, 2.75], back: [3.9, 4.3], fx: [.9, .85], lx: [.5, .4], ly: .85, lz: -6, zf: 1 },
};
function updateCamera(dt) {
  if (S.mode === 'livre' || S.mode === 'hub' || S.mode === 'press') { fpArm.visible = false; setFpBody(false); human.fpSkinBody = false; } // (saindo de uma partida em 1ª pessoa: o corpo e a cabeça voltam, o braço da câmera some)
  if (S.mode === 'livre' && livreCam(dt)) return; // modo livre da carreira: câmera própria
  if (S.mode === 'press' && pressCam(dt)) return; // cena da entrevista
  if (S.mode === 'hub' && hubCam(dt)) return; // início da carreira: o seu jogador em casa
  const k = 1 - Math.exp(-dt * 7);
  const fp = S.settings.cam === '1p' && S.mode !== 'menu' && S.mode !== 'replay';
  const fpBody = fp && !(human.skin && human.skinOn);
  setFpBody(fpBody);
  // na espera mostra a raquete em pé no canto; armando ou batendo, entra o braço animado do jogador
  human.fpBk = lerp(human.fpBk || 0, fp ? (human.grip2 || 0) : 0, Math.min(1, dt * 5)); // a câmera recua na espera e volta devagar ao rosto no golpe
  { const nr = fp ? .02 : .08; if (camera.near !== nr) { camera.near = nr; camera.updateProjectionMatrix(); } } // 1ª pessoa: a raquete perto do rosto (saque) não é cortada
  const fpSk = fp && !!(human.skin && human.skinOn); human.fpSkinBody = fpSk; // modelo 3D: o seu corpo aparece (mão livre, pés), sem a cabeça e o braço da raquete
  human.model.group.visible = !fp || fpBody || fpSk;
  // 1ª pessoa: sempre o braço da câmera (com a sua raquete); os braços do corpo somem (não aparecem do nada nem trocam de raquete)
  human.model.armR.el.visible = !fpBody; human.model.armL.el.visible = !fpBody;
  fpArm.visible = fp && !fpSk; // (modelo 3D: o braço e a raquete do próprio corpo, com todos os golpes)
  if (S.mode === 'menu' && S.menuHero) {
    // tela inicial: o seu jogador em destaque, do lado direito da tela (a câmera fica à frente dele e balança devagar)
    S.orbit += dt * .22; const hp = human.pos, hh = (human.height || 1.8), sg = human.team === 0 ? 1 : -1;
    tmpA.set(hp.x - sg * (.6 + Math.sin(S.orbit) * .25), hh * .76 + Math.sin(S.orbit * .6) * .05, hp.z - sg * (2.55 + Math.cos(S.orbit * .8) * .12));
    camPos.lerp(tmpA, .05); tmpB.set(hp.x + sg * .86, hh * .6, hp.z); camLook.lerp(tmpB, .05);
  } else if (S.mode === 'menu') {
    S.orbit += dt * .06;
    tmpA.set(Math.sin(S.orbit) * 12, 3.2 + Math.sin(S.orbit * .7) * 1.2, Math.cos(S.orbit) * 12);
    camPos.lerp(tmpA, .04); tmpB.set(0, 1.2, 0); camLook.lerp(tmpB, .04);
  } else if (!fp) {
    const d = dupla() ? 1 : 0, V = CAM3[S.settings.cam3] || CAM3.padrao, dk = (S.settings.camDist || 100) / 100, hk = (S.settings.camHeight || 100) / 100;
    const bz = lerp(6, human.pos.z, V.zf); // profundidade que a câmera acompanha
    tmpA.set(human.pos.x * V.fx[d], V.ly + (V.h[d] - V.ly) * dk * hk, bz + V.back[d] * dk); camPos.lerp(tmpA, k);
    // bola muito alta (lob alto): a câmera olha um pouco para cima, para ela não sumir da tela e "reaparecer" já caindo
    const hb = ball.state === 'live' ? clamp((ball.pos.y - 4) * .45, 0, 2.6) : 0;
    tmpB.set(human.pos.x * V.lx[d], V.ly + hb, bz + V.lz); camLook.lerp(tmpB, k);
  } else {
    const bob = Math.abs(Math.sin(human.gait)) * .025 * Math.min(1, Math.hypot(human.vel.x, human.vel.z) / 4);
    // olhos na cabeça do jogador: a altura acompanha a altura dele (e o agachar, o pulo do smash, o peixinho)
    if (fpBodyOn || fpSk) { human.model.headG.localToWorld(_eye.set(-.04, .11 + (fpSk ? FP_RDY.lift * (human.fpBk || 0) : 0), -.06 + (fpSk ? FP_RDY.back * (human.fpBk || 0) : 0))); camPos.copy(_eye);
      // sem sacudir a cabeça na corrida (enjoa): a câmera segue os olhos suavizada, mais no sobe-e-desce que para os lados
      // (suavizada em relação ao corpo, e não ao mundo: assim ela não fica para trás da cabeça na corrida, entrando no pescoço)
      _eye.sub(human.pos); const E = S.fpEye || (S.fpEye = _eye.clone()); if (E.distanceToSquared(_eye) > 1) E.copy(_eye);
      const gol = human.swing.t >= 0 || human.tail ? 1 : 0, kh = 1 - Math.exp(-dt * (14 + gol * 8)), kv = 1 - Math.exp(-dt * (7 + gol * 7)); // (no golpe a câmera segue o corpo de perto: entra e abaixa junto com o passo) E.x += (_eye.x - E.x) * kh; E.z += (_eye.z - E.z) * kh; E.y += (_eye.y - E.y) * kv; E.y = clamp(E.y, _eye.y - .06, _eye.y + .08); camPos.copy(E).add(human.pos);
      const HB = fpSk && human.skin.B && human.skin.B.Head; // os olhos ficam sempre à frente e acima da base da cabeça, para o lado em que se olha
      if (HB) { HB.getWorldPosition(tmpA); const gy = S.fpYaw || 0, gx = Math.sin(gy), gz = -Math.cos(gy), dx = camPos.x - tmpA.x, dz = camPos.z - tmpA.z, f = dx * gx + dz * gz, l = clamp(dx * -gz + dz * gx, -.05, .05), ff = clamp(f, .11, .16) + (S.fpLg = (S.fpLg || 0) + ((gol ? clamp(Math.abs(human.pose.lunge || 0), 0, 1) : 0) - (S.fpLg || 0)) * Math.min(1, dt * 6)) * .16; // passo à frente: o olhar avança com o corpo
        camPos.x = tmpA.x + gx * ff - gz * l; camPos.z = tmpA.z + gz * ff + gx * l; camPos.y = Math.max(camPos.y - (S.fpLg || 0) * .05, tmpA.y + .07); } }
    else camPos.set(human.pos.x, (human.model.hips.position.y + .78) * hScale(human) + bob + human.model.group.position.y * .8, human.pos.z + .05);
    // direção base: quadra adversária; quando a bola vem para você, a cabeça segue a bola (até olhar para cima no smash)
    tmpB.set(human.pos.x * .6, 1.35, human.pos.z - 9).sub(camPos).normalize();
    let yaw = Math.atan2(tmpB.x, -tmpB.z), pitch = Math.asin(clamp(tmpB.y, -1, 1));
    const live = ball.state === 'live' || ball.state === 'toss' || ball.state === 'dead';
    const myToss = ball.state === 'toss' && S.serverPlayer === human; // seu saque: olha a bola subir no lançamento
    const w = !live ? 0 : (ball.state === 'live' && S.lastTeam === 1) ? .92 : myToss ? 1 : ball.state === 'toss' ? .6 : .45;
    if (w > 0) {
      tmpA.copy(ball.pos).sub(camPos);
      if (tmpA.lengthSq() > 1e-4) {
        tmpA.normalize();
        const by = clamp(Math.atan2(tmpA.x, -tmpA.z), -1.35, 1.35), bp = clamp(Math.asin(clamp(tmpA.y, -1, 1)), -.6, 1.25);
        yaw = lerp(yaw, by, w); pitch = lerp(pitch, bp, w);
      }
    }
    // golpe com o braço do próprio corpo (modelo 3D): o olhar acompanha um pouco a raquete, para o golpe aparecer na tela
    const hsw = human.swing, hu = hsw.t >= 0 ? clamp(hsw.t / (hsw.dur || .5), 0, 1) : 0;
    const tl = human.tail, rw = human.debug ? 1 : hsw.t >= 0 && !/^saque/.test(hsw.var || '') ? 1 - .45 * smooth(.5, 1, hu) : tl && !/saque/.test(tl.ak || '') ? .55 * (1 - tl.au) : 0; // no saque não (o olhar segue a bola); depois do contato o olhar volta devagar
    if (fpSk && rw > 0 && human.skin) {
      tmpA.copy(human.skin.racket.position).sub(camPos);
      if (tmpA.lengthSq() > 1e-4) { tmpA.normalize(); const ry2 = clamp(Math.atan2(tmpA.x, -tmpA.z), -1.35, 1.35), rp = clamp(Math.asin(clamp(tmpA.y, -1, 1)), -1.15, 1.25);
        const sk = hsw.type === 'smash' ? .5 : 1; yaw = lerp(yaw, ry2, .55 * rw * sk); pitch = lerp(pitch, rp, .75 * rw * sk); } // (no smash, metade: a raquete passa rápido por cima)
    }
    const kk = 1 - Math.exp(-dt * (fpSk && rw > 0 ? 6 : 9)); // 1ª pessoa: o olhar acompanha a raquete de forma contínua
    S.fpYaw = (S.fpYaw === undefined || !isFinite(S.fpYaw)) ? yaw : S.fpYaw + (yaw - S.fpYaw) * kk;
    S.fpPitch = (S.fpPitch === undefined || !isFinite(S.fpPitch)) ? pitch : S.fpPitch + (pitch - S.fpPitch) * kk;
    if (S.fpKick > 0) { S.fpKick = Math.max(0, S.fpKick - dt * 4); pitch = S.fpPitch - S.fpKick * .05; camPos.y -= S.fpKick * .025; } else pitch = S.fpPitch;
    const cp = Math.cos(S.fpPitch);
    camLook.set(camPos.x + Math.sin(S.fpYaw) * cp * 5, camPos.y + Math.sin(pitch) * 5, camPos.z - Math.cos(S.fpYaw) * cp * 5);
    // inclinação da cabeça: no smash (para o lado do braço) e no peixinho (para o lado do mergulho)
    const sw = human.swing, sm = sw.t >= 0 && sw.type === 'smash' && !/^saque/.test(sw.var || '') ? Math.sin(clamp(sw.t / sw.dur, 0, 1) * Math.PI) * .035 * (human.lefty ? 1 : -1) : 0;
    const dv = human.dive ? -Math.sign(human.dive.dx || 0) * .3 * Math.sin(clamp(human.dive.t / (human.dive.dur || .9), 0, 1) * Math.PI) : 0;
    S.fpRoll = (S.fpRoll || 0) + (sm + dv - (S.fpRoll || 0)) * (1 - Math.exp(-dt * 10));
  }
  if (!isFinite(camPos.x + camPos.y + camPos.z)) camPos.set(0, 3.4, 12);
  if (!isFinite(camLook.x + camLook.y + camLook.z)) camLook.set(0, 1, 0);
  if (S.debugCam) { camPos.fromArray(S.debugCam.pos); camLook.fromArray(S.debugCam.look); }
  if (splitOn()) { // tela dividida: a câmera do jogador 2 é a mesma conta da 3ª pessoa, espelhada para o outro lado da rede
    const q = P2.c.p, d = dupla() ? 1 : 0, V = CAM3[S.settings.cam3] || CAM3.padrao, dk = (S.settings.camDist || 100) / 100, hk = (S.settings.camHeight || 100) / 100;
    const bz = lerp(6, -q.pos.z, V.zf), hb = ball.state === 'live' ? clamp((ball.pos.y - 4) * .45, 0, 2.6) : 0;
    tmpA.set(q.pos.x * V.fx[d], V.ly + (V.h[d] - V.ly) * dk * hk, -(bz + V.back[d] * dk)); camPos2.lerp(tmpA, k);
    tmpB.set(q.pos.x * V.lx[d], V.ly + hb, -(bz + V.lz)); camLook2.lerp(tmpB, k);
    camera2.position.copy(camPos2); camera2.lookAt(camLook2); camera2.fov = camera.fov; }
  camera.position.copy(camPos);
  if (S.shake > 0) { S.shake = Math.max(0, S.shake - dt); const s = S.shake * .12; camera.position.x += rand(-s, s); camera.position.y += rand(-s, s); }
  camera.lookAt(camLook);
  if (fp && S.fpRoll) camera.rotateZ(S.fpRoll);
  sky.position.copy(camera.position);
  // a área de sombra acompanha a jogada
  sun.target.position.set(human.pos.x * .5, 0, human.pos.z * .3);
  sun.position.copy(sun.target.position).addScaledVector(SUN_DIR, 40);
}
const _mv = new V3();
function placeMeter(fp) {
  p2MeterFrame(1 / 60); // barra do jogador 2 (2 jogadores no mesmo PC)
  if (el.meter.hidden) return;
  let mx, my;
  if (fp) { mx = innerWidth * .63; my = innerHeight * .64; }
  else {
    _mv.set(human.pos.x, 1.75 + human.model.group.position.y, human.pos.z).project(camera);
    mx = splitOn() ? (_mv.x * .5 + .5) * innerWidth / 2 + 40 : (_mv.x * .5 + .5) * innerWidth + 60; my = (-_mv.y * .5 + .5) * innerHeight;
  }
  el.meter.style.left = clamp(mx, 30, innerWidth - 120) + 'px';
  el.meter.style.top = clamp(my, 150, innerHeight - 40) + 'px';
  if (MTR.active) {
    const v = MTR.v;
    el.mFill.style.height = (clamp(v, 0, 1) * 100) + '%';
    if (MTR.kind === 'lob') { el.mFill.style.height = (clamp(v / (MTR.lmax || LOB_MAX), 0, 1) * 100) + '%'; el.meter.classList.toggle('over', v > 1); }
    else el.meter.classList.toggle('in', Math.abs(v - MTR.center) <= MTR.half);
  }
}
// etiqueta com nome e overall acima de cada jogador
const _tv = new V3();
const TAGS = new Map();
function tagFor(p) {
  let t = TAGS.get(p);
  if (!t) { t = document.createElement('div'); t.className = 'tag'; $('tags').appendChild(t); TAGS.set(p, t); }
  return t;
}
function updateTags(fp) {
  for (const p of ALL) {
    const t = tagFor(p);
    const show = S.mode !== 'menu' && S.mode !== 'replay' && $s.players.includes(p) && !(fp && p === human);
    if (!show) { t.hidden = true; continue; }
    _tv.set(p.pos.x, 2.12 * hScale(p) + p.model.group.position.y, p.pos.z).project(camera);
    if (_tv.z > 1 || Math.abs(_tv.x) > 1.2 || Math.abs(_tv.y) > 1.2) { t.hidden = true; continue; }
    t.hidden = false;
    const me = p === human && !S.spectate;
    const nn = !me && NET.role && p.netName ? p.netName : ''; // online: nome de quem joga com o boneco
    const key = (p.char ? p.char.id + nameOf(p.char) + overall(p.char.a) : p.name) + me + nn; // (com o overall: na carreira o mesmo 'crme' muda de uma partida para outra — energia, equipamento — e a etiqueta ficava com o número velho)
    if (t.dataset.k !== key) {
      t.dataset.k = key;
      t.className = 'tag t' + p.team + (me ? ' me' : nn ? ' net' : '');
      t.innerHTML = '';
      if (me || nn) { const e = document.createElement('em'); e.textContent = me ? 'VOCÊ' : nn.toUpperCase(); t.append(e); }
      t.append(p.char ? shortOf(p.char) : p.name);
      if (p.char) { const b = document.createElement('b'); b.textContent = overall(p.char.a); t.append(b); }
    }
    // barrinha de stamina embaixo do nome (verde → amarelo → vermelho)
    { let bar = t.querySelector('.sta'); if (!bar) { bar = document.createElement('i'); bar.className = 'sta'; bar.append(document.createElement('i')); t.append(bar); }
      const sv = Math.round((p.sta ?? 1) * 50) / 50; if (bar.dataset.v !== String(sv)) { bar.dataset.v = String(sv); const f = bar.firstChild; f.style.width = (sv * 100) + '%'; f.style.background = sv > .6 ? '#4fd18b' : sv > .35 ? '#ffd23f' : '#e5484d'; } }
    t.style.left = ((_tv.x * .5 + .5) * innerWidth) + 'px';
    t.style.top = ((-_tv.y * .5 + .5) * innerHeight) + 'px';
  }
}
function updateVisuals(dt) {
  updateAimMarker();
  if ($s.defRingT > 0) { $s.defRingT = Math.max(0, $s.defRingT - dt); const k = 1 - $s.defRingT / .5; defRing.scale.setScalar(1 + k * 1.6); defRing.material.opacity = .7 * (1 - k); if ($s.defRingT === 0) defRing.visible = false; }
  for (const p of ALL) if (p.model.group.visible || p === human) animateAthlete(p, dt);
  // captura de movimento (passos reais, tronco nos golpes, ombros): no Ultrarrealista e também no Realista com gráficos em
  // Alto (custa ~0,2 ms por jogador por quadro; no Leve fica desligada para poupar o celular)
  { const want = S.settings.players === 'ultra' || (S.settings.players === '3d' && S.settings.gfx !== 'leve') || S.mcForce; if (want && !mocapReady()) mocapLoad();
    const mc = want && mocapReady();
    for (const p of ALL) if (p.skin && p.skinOn) { driveSkin(p); if (mc) mocapDrive(p, dt); } }
  animateFP();
  updateParticles(dt);
  ballMesh.position.copy(ball.pos);
  ballMesh.rotation.x += dt * ball.vel.length() * 2; ballMesh.rotation.y += dt * 3;
  ballMesh.visible = S.mode !== 'menu' && S.mode !== 'livre' && !ball.ghostHide; // (bola fantasma do modo Caos: some no meio do caminho)
  ballShadow.visible = ballMesh.visible;
  ballShadow.position.set(ball.pos.x, .014, ball.pos.z);
  const sh = clamp(1 - ball.pos.y / 8, .35, 1); ballShadow.scale.set(sh, sh, 1); ballShadow.material.opacity = sh * .8;
  if (ball.state === 'live' || ball.state === 'toss') {
    trailPos.copyWithin(3, 0, (TRAIL_N - 1) * 3);
    trailPos[0] = ball.pos.x; trailPos[1] = ball.pos.y; trailPos[2] = ball.pos.z;
    trailGeo.attributes.position.needsUpdate = true; trail.visible = !ball.ghostHide;
  } else trail.visible = false;
  const incoming = ball.state === 'live' && S.lastTeam === 1 && S.mode === 'rally';
  const mine = incoming && assignee(0) === human;
  if (incoming && S.settings.assistMark) {
    // noção de jogo de quem você controla: no 87 o anel é o normal; abaixo, maior e um pouco fora do lugar (no 40, ~2× o raio)
    const lv = human.char ? attrOf(human.char.a, 'leitura') : 87, rk = lv >= 87 ? lerp(1, .85, (lv - 87) / 12) : 1 + (87 - lv) / 47;
    // a bola cai em qualquer ponto dentro do anel (não só no meio): o anel é a área de incerteza; quanto maior, menos você sabe
    if (RING_ERR.id !== S.hitId) { const an = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * .2 * rk; RING_ERR.id = S.hitId; RING_ERR.x = Math.cos(an) * d; RING_ERR.z = Math.sin(an) * d; }
    const l = predictLanding(); landRing.position.set(l.x + RING_ERR.x, .02, l.z + RING_ERR.z); landRing.visible = !ball.ghostHide;
    landRing.material.color.copy(mine ? RING_MINE : RING_MATE); landRing.material.opacity = mine ? .8 : 1; // o do parceiro mais forte
    const pulse = (1 + Math.sin(performance.now() / 90) * .12) * rk * (mine ? 1 : 1.12); landRing.scale.set(pulse, pulse, 1);
  } else landRing.visible = false;
  hudHints(incoming); mateCall(incoming, dt);
  const fp = S.settings.cam === '1p' && S.mode !== 'replay';
  reachRing.visible = S.mode !== 'menu' && S.mode !== 'livre' && S.mode !== 'replay' && !fp && !S.spectate;
  reachRing.position.set(human.pos.x, .02, human.pos.z);
  { const rs = reachOf('defesa', human) / 1.335; reachRing.scale.set(rs, rs, 1); } // anel do tamanho real do alcance da defesa
  const ready = incoming && canHit(human, 'lob');
  const readyDef = incoming && canHit(human, 'defesa');
  const high = ball.pos.y >= 1.9;
  // dica de timing (curta/defesa): amarelo = vem aí, verde = aperte agora, laranja = já está no alcance (atrasado)
  const ttr = incoming && human.swing.t < 0 && !human.charging && ball.pos.y < 2.2 ? timeToReach(human) : null;
  const cue = readyDef ? 0xffb11f : ttr !== null && ttr >= .05 && ttr <= .28 ? 0x4fd18b : ttr !== null && ttr <= .5 ? 0xffd23f : 0xffffff;
  reachRing.material.color.setHex(cue);
  { const tc = document.getElementById('tcue'); if (tc) { const k = cue === 0x4fd18b ? 'now' : cue === 0xffd23f ? 'prep' : cue === 0xffb11f && ttr !== null ? 'late' : ''; tc.hidden = !k || ball.pos.y > 2.2 || !!S.spectate; if (k && tc.className !== k) { tc.className = 'hud ' + k; const sp = tc.querySelector && tc.querySelector('span'); if (sp) sp.textContent = k === 'now' ? 'AGORA' : k === 'prep' ? 'PREPARA' : 'ATRASADO'; } } }
  reachRing.material.opacity = cue === 0xffffff ? (S.settings.assistMark ? .18 : 0) : .65;
  placeMeter(fp);
  updateTags(fp);
  if (ball.state === 'held') placeHeldBall();
  const serveMine = S.mode === 'serve' && S.serverPlayer === human;
  shotBtns.smash.classList.toggle('ready', serveMine || (ready && high) || human.charging);
  shotBtns.lob.classList.toggle('ready', serveMine || ready);
  shotBtns.curta.classList.toggle('ready', serveMine || ready);
  shotBtns.defesa.classList.toggle('ready', serveMine || readyDef);
  const showMate = dupla() && incoming && !mine && !(ready || readyDef);
  el.reach.classList.toggle('on', S.mode !== 'menu' && !S.spectate && (ready || readyDef || showMate));
  el.reach.classList.toggle('mate', showMate);
  el.reach.textContent = showMate ? 'BOLA DA PARCEIRA' : ready && high ? 'BOLA ALTA · SMASH' : ready ? 'NO ALCANCE' : 'SÓ DEFESA ALCANÇA';
}

export { CAM3, READY_FP, sideOf, updateCamera, updateVisuals };
