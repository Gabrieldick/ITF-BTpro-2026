// @ts-nocheck
// teclado, toque, barras de força e menus
import './11-mira';
import { canHit } from './10-fisica';
import { smashZoneK, bCurve, ATTRS, C, HEIGHTS, NAMES, PLAY_STYLES, RACKET_STATS, ROSTER, SWING_DUR, TOSS_T, V3, bG, charById, clamp, hScale, heightOf, lerp, nameOf, overall, attrN, attrK, attrOf, cleanName } from './00-base';
import { S, isMobile, NET } from './01-estado';
import { camera, camera2 } from './02-render';
import { swingVar, predictPt } from './04-poses';
import { human, partner, cpuA } from './06-modelos';
import { ball, BALL_STYLES, setBallStyle, drawBall } from './07-glb';
import { ac, surf, applyGfx, applyVol, VOL_DEF, musicNext } from './08-audio';
import { sidePress, chalPress, $, dupla, el, feedback, isTouch, shotBtns, shotFeedback, COURTS } from './09-interface';
import { startJump, startToss } from './11-mira';
import { caosActivate, caosGold } from './23-caos';
import { adjustFov, rkInfo, startFromMenu, syncAssistButtons, toggleAssist } from './15-carreira-telas';
import { humanPlan, playStyleOf } from './16-ia';
import { CAM3, sideOf } from './18-animacao';
// ---------- Controles ----------
const keys = {};
const touch = { x: 0, z: 0, id: null };
const PAD = { x: 0, z: 0 }; // controle (Xbox/PS): analógico esquerdo e direcional
const newMeter = () => ({ active: false, kind: null, type: null, t: 0, v: 0, rate: 0, fill: .75, center: .78, half: .068, armedTap: false, showT: 0 });
const MTR = newMeter();
human.mtr = MTR;
// controle de um jogador humano: o local (teclado/toque, barra na tela) ou um remoto do modo online
// (entradas chegam pela rede; barra e mensagens vão para a fila "out" e são enviadas ao convidado)
let LOCAL = null;
const localCtl = () => LOCAL || (LOCAL = { p: human, m: MTR, plan: humanPlan, remote: false });
function makeRemoteCtl(p) { const m = newMeter(); p.mtr = m; return { p, m, plan: { id: -1, plan: null }, remote: true, ix: 0, iz: 0, assistMove: false, lag: 0, out: [] }; }
function ctlFeedback(c, main, small, kind) { if (c && c.remote) c.out.push(['fb', main, small || null, kind || null]); else shotFeedback(main, small, kind); }
const ZONE = { facil: .095, medio: .068, dificil: .048 };
// dificuldade de timing de quem joga (1 a 6 estrelas): janela do perfeito maior com menos estrelas, menor com mais.
// Carreira: as estrelas da carreira; fora dela: a configuração de cada um (no online, a de cada jogador)
const TIMING_K = [1.45, 1.2, 1, .87, .75, .66];
function timingLv(c) { const v = c && c.remote ? c.pd : S.tutorial ? 1 : S.careerActive ? S.careerStars : S.settings.playerDiff; /* tutorial: sempre 1 estrela */ return clamp(Math.round(+v || 3), 1, 6); }
const timingK = c => TIMING_K[timingLv(c) - 1];
const RES_WORD = { perfeito: 'PERFEITO', cedo: 'CEDO', tarde: 'TARDE', voleio: 'VOLEIO' };
const LOB_MAX = 1.25;
const KICK = [.15, .32]; // faixa do lob chutado perfeito, no começo da barra (~75 ms)
// bola que vem de um lob alto cai mais rápido: a faixa perfeita do smash fica menor
function smashZoneScale() { return clamp(1.2 - ((ball.apex || 3.5) - 3.5) * .12, .45, 1.2); }
const _optPt = new V3();
// altura ótima do smash: o contato mais alto, com o braço esticado no salto (~2,65 m para 1,87 m de altura)
const smashOptH = p => 2.65 * hScale(p);
function smashIdealPoint(p) {
  if (ball.state !== 'live') return null;
  const pos = ball.pos.clone(), vel = ball.vel.clone(); const dt = .01, h = p ? smashOptH(p) : 2.45;
  for (let t = 0; t < 3; t += dt) {
    vel.y -= bG() * dt; bCurve(vel, dt); pos.addScaledVector(vel, dt);
    if (vel.y < 0 && pos.y <= h) return pos;
    if (pos.y < C.ballR) return pos;
  }
  return null;
}
function startMeter(kind, type, c = localCtl()) {
  const M = c.m, p = c.p;
  Object.assign(M, { active: true, kind, type, t: 0, v: 0, rate: 0, tr: null, seen: false, armedTap: false, showT: 0 });
  // carreira: dificuldade em estrelas (3 = padrão) deixa a faixa verde maior ou menor
  M.tk = timingK(c); const half = ZONE[S.settings.diff] * M.tk; // janela do perfeito pela dificuldade de timing de quem joga
  if (kind === 'smash') {
    // a faixa verde fica parada; a velocidade da barra se ajusta para o verde coincidir com a chegada da bola
    // a faixa verde muda de lugar a cada smash (a velocidade da barra se ajusta para ela coincidir com a chegada da bola)
    M.fill = .75; M.half = half * .8; M.center = c.smC || (.5 + Math.random() * .42); p.charging = true; M.ideal = smashIdealPoint(p);
  }
  // lob: a barra sobe um pouco mais rápido que antes (.45 s até o fim da faixa normal) e a zona de erro lá em cima (LONGO) é menor para quem tem lob bom
  // dificuldade de timing: com menos estrelas, faixas do chutado e do alto maiores e a do lob longo (ruim) menor
  else if (kind === 'lob') { M.fill = .45; M.center = -1; M.half = 0; M.lmax = 1 + lerp(.25, .1, Math.min(1, attrK(p, 'lob'))) / M.tk; M.altoLo = clamp(.75 - (M.tk - 1) * .4, .55, .86); p.charging = true; }
  else { M.fill = .9 * (p.tossMul || 1); M.center = ((p.tossDur || TOSS_T) - SRV_LEAD) / M.fill; // o verde varia com a altura de cada lançamento; −SRV_LEAD: a raquete leva esse tempo da soltura ao contato
    M.half = half * ({ defesa: 1.5, lob: 1.3, curta: 1.2, smash: 1 }[type] || 1); }
  // faixa verde: menor com atributo baixo e, no smash, longe da rede
  if (kind === 'smash') M.half *= smashZoneScale() * smashZoneK(p.char.a.smash, Math.abs(p.pos.z)) * (1 - .5 * clamp((Math.abs(p.pos.z) - 3.5) / 3.5, 0, 1)); // do fundo a faixa encolhe bem
  if (kind === 'serve') M.half *= type === 'lob'
    ? clamp(Math.pow(attrN((p.char.a.saque + attrOf(p.char.a, 'lob')) / 2), 1.9), .08, 1.1) * .7 // lob por baixo: depende de saque e lob; perfeito difícil com atributo baixo
    : clamp(Math.pow(attrN(p.char.a.saque), 1.5), .12, 1.15) * (type === 'smash' ? .45 : 1); // saque por cima: perfeito bem mais difícil (e mais forte), mesmo com saque bom
  // tolerância em volta do verde (amarelo/laranja): com atributo baixo fica estreita, errar por pouco já custa caro
  M.pw = .2 * lerp(.45, 1.1, Math.pow(attrN(kind === 'smash' ? p.char.a.smash : p.char.a.saque), 1.5));
  { const exp = clamp((overall(p.char.a) - 60) / 35, 0, 1); M.half *= (S.pressure ? lerp(.78, .97, exp) : 1) * (1 + (S.streak && S.streak.team === p.team ? Math.min(1, (S.streak.n - 1) / 3) : 0) * .12); }
  if (c.remote) c.out.push(['ms', M.kind, M.type, M.center, M.half, M.pw, M.lmax, M.tk, M.altoLo, M.fill]); else meterDom(M);
}
// desenha a barra recém-armada (local, ou do convidado com os dados vindos do anfitrião)
function meterDom(M) {
  const kind = M.kind;
  el.meter.className = kind === 'lob' ? 'lobm' : ''; el.meter.hidden = false; el.mRes.textContent = '';
  // barra invisível (opção): continua valendo igual, só não aparece — você se guia pela altura da bola
  el.meter.style.visibility = (kind === 'smash' && S.settings.barSmash === 'off') || (kind === 'lob' && S.settings.barLob === 'off') ? 'hidden' : '';
  el.mLbl.textContent = kind === 'smash' ? 'SMASH' : kind === 'lob' ? 'LOB' : 'SAQUE';
  if (kind === 'lob') {
    const LM = M.lmax || LOB_MAX;
    el.mZone.style.bottom = (100 / LM) + '%'; el.mZone.style.height = (100 - 100 / LM) + '%'; el.mZone.style.background = '';
    const az = el.meter.querySelector('.az'); if (az) { const lo = M.altoLo || .75; az.style.bottom = (lo / LM * 100) + '%'; az.style.height = ((1 - lo) / LM * 100) + '%'; }
    const kz = el.meter.querySelector('.kz'); if (kz) { const kc = (KICK[0] + KICK[1]) / 2, kh = (KICK[1] - KICK[0]) / 2 * (M.tk || 1); kz.style.bottom = ((kc - kh) / LM * 100) + '%'; kz.style.height = (kh * 2 / LM * 100) + '%'; }
  }
  else {
    // faixa inteira em degradê: verde no ponto certo, amarelo e laranja perto, vermelho longe (a penalidade cresce junto)
    const c = M.center, h = M.half, w = M.pw || .2, P = v => (clamp(v, -.2, 1.2) * 100).toFixed(1) + '%';
    el.mZone.style.bottom = '0'; el.mZone.style.height = '100%';
    el.mZone.style.background = 'linear-gradient(0deg, #e5484d 0%, #e5484d ' + P(c - h - w) + ', #ff8a1f ' + P(c - h - w / 2) + ', #ffd23f ' + P(c - h - w * .175) + ', #4fd18b ' + P(c - h) + ', #4fd18b ' + P(c + h) + ', #ffd23f ' + P(c + h + w * .175) + ', #ff8a1f ' + P(c + h + w / 2) + ', #e5484d ' + P(c + h + w) + ', #e5484d 100%)';
  }
  el.mFill.style.height = '0%';
}
// resultado da barra (palavra e cor); no remoto vai para o convidado
function meterResult(c, cls, word, fillPct) {
  if (c.remote) { c.out.push(['mr', cls, word, fillPct]); return; }
  el.meter.className = cls; el.mRes.textContent = word; el.mFill.style.height = fillPct + '%';
}
const _ts = new V3();
// segundos até a bola, descendo do lado de quem vai bater, passar pela altura ótima do smash (null se ela não sobe até lá)
function timeToSmashOpt(p) {
  if (ball.state !== 'live' || S.lastTeam === p.team) return null;
  const pos = ball.pos.clone(), vel = ball.vel.clone(), h = smashOptH(p), dt = .01;
  for (let t = 0; t < 2.5; t += dt) {
    const side = p.team === 0 ? pos.z > .05 : pos.z < -.05;
    if (side && vel.y < 0 && pos.y <= h) { _optPt.copy(pos); return pos.y >= h - .3 ? t : null; } // (já estava abaixo: não é bola de smash alto)
    vel.y -= bG() * dt; bCurve(vel, dt); pos.addScaledVector(vel, dt);
    if (pos.y < C.ballR) return null;
  }
  return null;
}
function timeToSmash(p) {
  if (ball.state !== 'live' || S.lastTeam === p.team) return null;
  p.model.armR.sh.getWorldPosition(_ts); _ts.y += Math.max(0, .25 - p.model.group.position.y);
  const pos = ball.pos.clone(), vel = ball.vel.clone(); const dt = .01;
  for (let t = 0; t < 2.5; t += dt) {
    const side = p.team === 0 ? pos.z > .05 : pos.z < -.05;
    if (side && pos.y >= 1.75 && pos.distanceTo(_ts) <= .95 * hScale(p)) return t;
    if (side && pos.y < 1.75 && pos.y >= .12 && Math.hypot(pos.x - p.pos.x, pos.z - p.pos.z) <= 1.2) return t;
    vel.y -= bG() * dt; bCurve(vel, dt); pos.addScaledVector(vel, dt);
    if (pos.y < C.ballR) return null;
  }
  return null;
}
// segundos até a bola entrar no alcance do jogador (null se não entra)
function timeToReach(p) {
  if (ball.state !== 'live' || S.lastTeam === p.team) return null;
  const pos = ball.pos.clone(), vel = ball.vel.clone(); const dt = .01;
  for (let t = 0; t < 2.5; t += dt) {
    const f0 = p.team === 0 ? 1 : -1;
    if ((p.team === 0 ? pos.z > .05 : pos.z < -.05) && pos.y >= 1.75 && Math.hypot(pos.x - (p.pos.x + .2 * f0), pos.y - 1.75, pos.z - p.pos.z) <= 1.0) return t;
    if ((p.team === 0 ? pos.z > .05 : pos.z < -.05) && pos.y < 1.75 && pos.y >= .12 && Math.hypot(pos.x - p.pos.x, pos.z - p.pos.z) <= 1.2) return t;
    vel.y -= bG() * dt; bCurve(vel, dt); pos.addScaledVector(vel, dt);
    if (pos.y < C.ballR) return null;
  }
  return null;
}
// mergulho: bola baixa que vai cair um pouco além do alcance → o jogador se joga nela
function tryDive(type, p = human) {
  if (ball.state !== 'live' || S.lastTeam === p.team || canHit(p, type)) return;
  // se a bola vai passar ao alcance normal em algum momento, não precisa mergulhar
  { const q = ball.pos.clone(), w = ball.vel.clone();
    for (let t = 0; t < 1.2; t += .01) { w.y -= bG() * .01; bCurve(w, .01); q.addScaledVector(w, .01); if (q.y < C.ballR) break;
      if ((p.team === 0 ? q.z > .05 : q.z < -.05) && q.y >= .12 && q.y <= 2.4 && Math.hypot(q.x - p.pos.x, q.z - p.pos.z) <= 1.3) return; } }
  const pos = ball.pos.clone(), vel = ball.vel.clone(), dt = .01;
  for (let t = 0; t < .7; t += dt) {
    vel.y -= bG() * dt; bCurve(vel, dt); pos.addScaledVector(vel, dt);
    if (pos.y < C.ballR) break;
    if ((p.team === 0 ? pos.z > .05 : pos.z < -.05) && pos.y < 1.1) {
      const dx = pos.x - p.pos.x, dz = pos.z - p.pos.z, d = Math.hypot(dx, dz), r = 1.35;
      if (d > r * .95 && d < r + 1.25 && t > .12) {
        // quanto precisou se esticar: só abaixar/esticar para uma bola baixa levanta rápido; peixinho no limite demora
        const sev = clamp((d - r * .95) / 1.3, 0, 1);
        S.hadDive = true; p.dive = { t: 0, sev, dur: .45 + .9 * Math.pow(sev, 1.3), rec: .2 + .6 * sev, dx: dx / d, dz: dz / d, spd: Math.min(7, (d - r * .7) / .28) }; return;
      }
    }
  }
}
// altura em que a bola vai chegar ao jogador (quando ela entrar a ~1 m dele)
function contactY(p) {
  if (ball.state !== 'live') return ball.pos.y;
  const pos = ball.pos.clone(), vel = ball.vel.clone(), dt = .01;
  for (let t = 0; t < 2.5; t += dt) {
    if ((p.team === 0 ? pos.z > .05 : pos.z < -.05) && Math.hypot(pos.x - p.pos.x, pos.z - p.pos.z) <= 1.0) return pos.y;
    vel.y -= bG() * dt; bCurve(vel, dt); pos.addScaledVector(vel, dt);
    if (pos.y < C.ballR) return 0;
  }
  return ball.pos.y;
}
function cancelMeter(c = localCtl()) {
  c.m.active = false; c.p.charging = false;
  if (c.remote) c.out.push(['mh']); else el.meter.hidden = true;
}
function releaseMeter(c = localCtl()) {
  const M = c.m, p = c.p;
  if (!M.active) return;
  // online: a barra do smash depende da bola, que o convidado vê atrasada; desconta esse atraso.
  // (lob e saque só dependem do tempo: o convidado desenha a barra pelo relógio dele e o tempo entre apertar e soltar chega igual)
  if (c.remote && c.lag > 0 && M.kind === 'smash') M.v = Math.max(0, M.v - M.rate * c.lag);
  const gold = caosGold(p), v = gold ? (M.kind === 'lob' ? Math.min(M.v, 1) : M.center) : M.v, diff = v - M.center; // (mão de ouro do modo Caos: no verde)
  if (M.kind === 'lob') {
    const LM = M.lmax || LOB_MAX, lv = Math.min(v, LM);
    // começo da barra: lob chutado (perfeito só na faixa verde de baixo); meio: médio; fim: alto; passou: longo
    const kc = (KICK[0] + KICK[1]) / 2, kh = (KICK[1] - KICK[0]) / 2 * (M.tk || 1), kick = lv >= kc - kh && lv <= kc + kh; // lob chutado: faixa pela dificuldade de timing
    const aLo = M.altoLo || .75, kHi = kc + kh;
    const word = kick ? 'CHUTADO PERFEITO' : lv < kc - kh ? 'CHUTADO FRACO' : lv < aLo ? 'MÉDIO' : lv <= 1 ? 'ALTO' : 'LONGO';
    // força do lob: a faixa do alto (maior com menos estrelas) sempre vira um lob alto de verdade
    const power = kick || lv > 1 || lv <= kHi ? lv : lv >= aLo ? .75 + (lv - aLo) / Math.max(.01, 1 - aLo) * .25 : kHi + (lv - kHi) / Math.max(.01, aLo - kHi) * (.75 - kHi);
    M.active = false; M.showT = .9;
    meterResult(c, 'lobm ' + (kick ? 'perfeito' : lv < kc - kh ? 'cedo' : lv <= 1 ? (lv >= aLo ? 'perfeito' : '') : 'tarde'), word, lv / LM * 100);
    p.charging = false;
    const sw = p.swing; sw.dur = SWING_DUR; sw.t = sw.dur * .3; sw.type = 'lob'; sw.hit = false; sw.meter = null; sw.lob = { power, word, kick }; sw.side = sideOf(p); { const cp = ball.state === 'live' ? predictPt(p) : ball.pos; sw.var = swingVar('lob', cp.y, p, undefined, { pt: cp, prepared: true }); } // (bola alta no backhand: verônica lob)
    return;
  }
  let res = Math.abs(diff) <= M.half ? 'perfeito' : diff < 0 ? 'cedo' : 'tarde';
  // amt: 0 na borda do verde (amarelo) até 1 no começo do vermelho; a penalidade segue as cores da faixa
  const amt = clamp((Math.abs(diff) - M.half) / (M.pw || .2), 0, 1);
  // smash pouco carregado numa bola a meia altura é um voleio (golpe curto e rápido), não um smash ruim
  if (M.kind === 'smash' && res === 'cedo' && contactY(p) < 2.05) res = 'voleio';
  const word = res === 'perfeito' || res === 'voleio' ? RES_WORD[res] : (amt < .2 ? 'UM POUCO ' : amt > .85 ? 'MUITO ' : '') + RES_WORD[res];
  M.active = false; M.showT = .9;
  meterResult(c, res + (res !== 'perfeito' && amt < .2 ? ' quase' : ''), word, clamp(v, 0, 1) * 100);
  if (M.kind === 'smash') {
    p.charging = false;
    const sw = p.swing; sw.dur = SWING_DUR; sw.t = sw.dur * .3; sw.type = 'smash'; sw.hit = false; sw.meter = { res, amt, word, ideal: M.ideal }; sw.hold = 0; const cp = ball.state === 'live' ? predictPt(p) : ball.pos; sw.var = swingVar('smash', cp.y, p, undefined, { pt: cp, late: res === 'tarde' && amt > .5, prepared: true }); // (golpe pela situação: bola alta atrás → gancho/verônica, atrasado → bandeja)
  } else serveRelease(res, amt, word, p);
}
// do soltar da barra até a raquete chegar na bola: o golpe do saque sai do troféu (início do golpe) e bate a 45% dele
const SRV_LEAD = SWING_DUR * .45;
function serveRelease(res, amt, word, human) {
  if (S.mode !== 'toss' || S.serverPlayer !== human) return;
  const type = S.serveType; let q, mod;
  const svN = Math.min(1, attrN(human.char.a.saque)); // atributo de saque
  // perfeito: bem mais força e precisão (no saque por cima a faixa é menor)
  if (res === 'perfeito') { q = lerp(.88, 1, svN); mod = { speedMul: type === 'smash' ? lerp(1.1, 1.3, svN) : 1, noiseMul: lerp(.85, .55, svN), oppMissBoost: type === 'smash' ? .08 + .14 * svN : .03 * svN, // saque forte perfeito: bem mais forte e mais difícil de devolver
    misBoost: type === 'smash' ? lerp(.05, .01, Math.pow(svN, 1.5)) : lerp(.02, .008, svN), perfect: true }; } // perfeito por cima ainda erra de vez em quando (saque baixo ~1 em 20; saque 95 ~1 em 80)
  // fora do perfeito o saque perde bastante: cedo sai fraco, tarde sai impreciso e erra mais
  else if (res === 'cedo') { q = lerp(.8, .45, amt); mod = { speedMul: amt < .6 ? lerp(.97, .9, amt / .6) : lerp(.9, .62, (amt - .6) / .4), noiseMul: lerp(1.1, 1.4, amt), misBoost: amt * .1 }; } // só o muito cedo sai fraco e alto
  else { q = lerp(.72, .32, amt); mod = { speedMul: amt < .6 ? lerp(.97, .9, amt / .6) : lerp(.9, .8, (amt - .6) / .4), noiseMul: lerp(1.25, 1.8, amt), misBoost: lerp(.06, .5, amt) * (type === 'smash' ? 1 : .5) }; }
  // a batida acontece quando a raquete chega na bola (meio do movimento)
  human.pendingServe = { type, q, mod, res, word };
  const sw = human.swing; sw.dur = SWING_DUR; sw.t = 0; sw.type = 'smash'; sw.var = type === 'lob' ? 'saquebaixo' : 'saque'; sw.hit = false; sw.meter = null; // animação própria do saque (por baixo no lob)
}
function pressShot(type, c) {
  if (!c) {
    ac();
    const b = shotBtns[type]; if (b) b.classList.add('press');
    if (NET.role === 'guest') { if (NET.shot) NET.shot(type, true); return; } // convidado: o anfitrião é quem bate
    if (S.paused || S.spectate) return;
    c = localCtl();
  }
  const M = c.m, p = c.p, plan = c.plan;
  if (M.active && M.kind === 'serve' && M.armedTap) { releaseMeter(c); return; }
  if (S.mode === 'serve' && S.serverPlayer === p) { startToss(p, type, c.tossF); startMeter('serve', type, c); return; }
  if (S.mode === 'rally' || S.mode === 'toss') {
    if (M.active && (M.kind === 'smash' || M.kind === 'lob')) cancelMeter(c);
    const sw = p.swing;
    if (sw.t >= 0 && sw.t < sw.dur * .8) return;
    // lob numa bola baixa (uma curta, bola no pé ou longe): sai direto, sem barra, e pode dar o pulo/abaixada como a curta e a defesa
    const lowLob = type === 'lob' && S.mode === 'rally' && ball.state === 'live' && S.lastTeam !== p.team && contactY(p) < .9;
    if ((type === 'smash' || type === 'lob') && S.mode === 'rally' && !lowLob) { sw.t = -1; sw.lob = null; startMeter(type, type, c); return; }
    if ((type === 'curta' || type === 'defesa' || lowLob) && S.mode === 'rally' && !p.dive) tryDive(type, p);
    sw.t = 0; sw.type = type; sw.dur = type === 'curta' ? .5 : SWING_DUR; sw.hit = false; sw.meter = null; sw.lob = null;
    if (lowLob) sw.lob = { power: .85, word: 'LOB DE RECUPERAÇÃO', kick: false };
    sw.pressT = S.mode === 'rally' && ball.state === 'live' && S.lastTeam !== p.team ? timeToReach(p) : null; // para o timing: quanto faltava a bola chegar
    if (sw.pressT !== null && c.remote) sw.pressT += c.lag; // o convidado apertou vendo a bola um pouco atrasada
    sw.side = sideOf(p, plan.id === S.hitId && plan.plan ? plan.plan.pt : ball.state === 'live' && S.lastTeam !== p.team ? predictPt(p) : null); // sem plano: o ponto previsto do contato (a bola agora ainda está longe e dava o lado trocado)
    const pp = plan.id === S.hitId && plan.plan ? plan.plan.pt : null; // tempo até a bola: bem pouco → bloqueio reflexo
    sw.var = swingVar(type, pp ? pp.y : ball.pos.y, p, undefined, { pt: pp || undefined, tt: sw.pressT !== null ? sw.pressT : S.mode === 'rally' && canHit(p, type) ? 0 : undefined });
  }
}
function releaseShot(type, c) {
  if (!c) {
    const b = shotBtns[type]; if (b) b.classList.remove('press');
    if (NET.role === 'guest') { if (NET.shot) NET.shot(type, false); return; }
    if (S.spectate) return;
    c = localCtl();
  }
  const M = c.m;
  if (!M.active) return;
  if (M.kind === 'serve') { if (M.t < .15) { M.armedTap = true; return; } releaseMeter(c); }
  else if (type === M.type) releaseMeter(c);
}
// barra de força andando a cada passo da simulação (de cada jogador humano)
function meterStep(c, dt) {
  const M = c.m;
  if (M.active) {
    M.t += dt;
    if (M.kind === 'smash') {
      // a barra chega no verde quando a bola chega no ponto de smash; bola alta = barra lenta
      // o verde é a bola na altura ótima (o contato mais alto), não quando ela entra no alcance de onde você está: chegar
      // atrasado embaixo dela já não dá o perfeito. Bola que não sobe até lá: quando entra no alcance
      let tr = timeToSmashOpt(c.p); const trOpt = tr; if (tr === null) tr = timeToSmash(c.p);
      // salto antes do golpe (pico do salto no contato): só na finalização clara (perto da rede, embaixo da bola) ou quando
      // está bem preparado — parado embaixo dela e armando há tempo; nos outros smashes bate com os pés no chão
      if (trOpt !== null && trOpt <= .21 && !(c.p.jump > 0)) {
        const dOpt = Math.hypot(_optPt.x - c.p.pos.x, _optPt.z - c.p.pos.z), sp = Math.hypot(c.p.vel.x, c.p.vel.z);
        if ((Math.abs(c.p.pos.z) < 3.2 && dOpt < 1.1) || (dOpt < .7 && M.t > .35 && sp < 2)) startJump(c.p, .42, .3);
      }
      if (tr === null && M.tr != null && M.tr > dt) tr = M.tr - dt; // alcance some por um instante (correndo): mantém a estimativa
      M.tr = tr;
      if (tr !== null) { M.seen = true; if (M.v < M.center) { const nr = clamp((M.center - M.v) / Math.max(tr - .03, .04), .06, 1 / .25); M.rate = tr < .08 ? Math.max(M.rate, nr) : nr; } } // (no fim não desacelera: chega no verde junto com a bola)
      else if (M.seen) M.rate = Math.max(M.rate, 1);
      else M.rate = Math.max(0, M.center * .55 - M.v) * 1.4; // bola ainda fora de alcance: a barra sobe devagar e espera (se a bola já passou, segue até estourar)
      M.v += M.rate * dt;
    } else M.v = M.t / M.fill;
    const v = M.v;
    if ((M.kind === 'smash' || M.kind === 'lob') && S.mode !== 'rally') cancelMeter(c);
    else if (M.kind === 'smash' && v >= 1.15) releaseMeter(c);
    else if (M.kind === 'lob' && v >= (M.lmax || LOB_MAX)) releaseMeter(c);
    else if (M.kind === 'serve' && S.mode !== 'toss') cancelMeter(c);
    else if (M.kind === 'serve' && ball.vel.y < 0 && ball.pos.y < (S.serveType === 'lob' ? .7 : 1.75)) releaseMeter(c); // lob (por baixo): a bola é batida na cintura, só solta sozinho bem depois
  } else if (!c.remote && M.showT > 0) { M.showT -= dt; if (M.showT <= 0) el.meter.hidden = true; }
}
const SHOT_KEYS = { j: 'smash', '1': 'smash', k: 'lob', '2': 'lob', l: 'curta', '3': 'curta', ' ': 'defesa', '4': 'defesa' };
// teclas configuráveis: cada ação tem a sua tecla padrão; a tecla escolhida é traduzida para a padrão antes de tudo,
// então o resto do jogo continua lendo w/a/s/d, j/k/l, espaço etc. Setas, 1–4 e Esc valem sempre.
const BIND_ACTIONS = [['up', 'Mover para frente / mira funda', 'w'], ['down', 'Mover para trás / mira curta', 's'], ['left', 'Mover para a esquerda', 'a'], ['right', 'Mover para a direita', 'd'],
  ['smash', 'Smash', 'j'], ['lob', 'Lob', 'k'], ['curta', 'Curta', 'l'], ['defesa', 'Defesa', ' '], ['cam', 'Trocar câmera', 'c'], ['pause', 'Pausa', 'p'], ['sound', 'Som', 'm'], ['aim', 'Flecha de mira', 'v']];
const FIXED_KEYS = new Set(['arrowup', 'arrowdown', 'arrowleft', 'arrowright', '1', '2', '3', '4', 'escape', 'enter', 'tab']);
function bindKey(k) {
  const b = S.settings.binds; if (!b || FIXED_KEYS.has(k)) return k;
  for (const [id, , def] of BIND_ACTIONS) if (b[id] && b[id] === k) return def; // tecla escolhida → a padrão da ação
  for (const [id, , def] of BIND_ACTIONS) if (def === k && b[id] && b[id] !== def) return '§' + k; // a padrão foi trocada: não vale mais
  return k;
}
const keyName = k => k === ' ' ? 'Espaço' : k.length === 1 ? k.toUpperCase() : k.replace(/^arrow/, 'seta ').replace(/^./, c => c.toUpperCase());
addEventListener('keydown', e => {
  // digitando ou mexendo num campo visível (texto, senha, e-mail, controle deslizante, lista, opção): as teclas são do campo
  // (antes só texto/número eram respeitados: no login o 'b'/'c'/'m'/'v' mudavam ajustes, o espaço não entrava na senha e as
  // setas não mexiam nos controles deslizantes); o Esc continua valendo
  { const t = e.target; if (t && t.closest && t.closest('input,select,textarea,[contenteditable]') && t.offsetParent !== null && e.key !== 'Escape') return; }
  if (BINDCAP.on) return;
  const k = bindKey(e.key.toLowerCase());
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  if (p2Keyboard() && inPlay() && el.pause.hidden) { // jogador 2 no teclado (sem controle)
    const kk = e.key.toLowerCase();
    if (kk.startsWith('arrow')) { keys[kk] = true; p2KeyDir(); return; }
    if (kk === '9') { caosActivate(P2.c.p); return; } // poder do jogador 2 (modo Caos)
    if (P2_SHOT[kk]) { e.preventDefault(); if (!e.repeat && !keys['p2' + kk]) { keys['p2' + kk] = true; if (!S.paused) pressShot(P2_SHOT[kk], P2.c); } return; }
  }
  // alguns teclados/programas mandam a repetição automática como aperto novo (sem e.repeat): tecla já segurada não conta de novo
  const held = keys[k];
  keys[k] = true;
  if (e.repeat || held) return;
  if (!el.menu.hidden || !el.over.hidden) { if (k === 'enter' && !el.menu.hidden && el.menu.dataset.step === 'q' && !(document.activeElement && document.activeElement.tagName === 'BUTTON')) startFromMenu(); return; }
  if (SHOT_KEYS[k]) pressShot(SHOT_KEYS[k]);
  else if (k === 'e') caosActivate(human); // modo Caos: usa o seu poder
  else if (k === 'c') toggleCam();
  else if (k === 'x') chalPress(); // desafio da marcação
  else if (k === 't') sidePress(); // troca de lado com o parceiro (no próximo ponto)
  else if (k === 'h' && S.mode !== 'livre' && S.mode !== 'hub') setClean(!S.settings.clean); // tela limpa: esconde dicas e botões
  else if (k === 'p' || k === 'escape') togglePause();
  else if (k === 'm') toggleSound();
  else if (k === '[' || k === ']') adjustCamHeight(k === '[' ? -10 : 10);
  else if (k === '-' || k === '=' || k === '+') { if (S.settings.cam === '1p') adjustFov(k === '-' ? -5 : 5); else adjustCamDist(k === '-' ? -10 : 10); }
  else if (k === 'b') toggleAssist('assistMove');
  else if (k === 'n') toggleAssist('assistMark');
  else if (k === 'v') { S.settings.aimArrow = S.settings.aimArrow === false; saveSettings(); feedback('MIRA', S.settings.aimArrow ? 'LIGADA' : 'DESLIGADA', null); }
});
addEventListener('keyup', e => {
  const kk = e.key.toLowerCase();
  if (P2.c && (kk.startsWith('arrow') || keys['p2' + kk])) { keys[kk] = false; if (keys['p2' + kk]) { keys['p2' + kk] = false; releaseShot(P2_SHOT[kk], P2.c); return; } if (p2Keyboard()) { p2KeyDir(); return; } }
  const k = bindKey(kk); keys[k] = false; if (SHOT_KEYS[k]) releaseShot(SHOT_KEYS[k]);
});
addEventListener('blur', () => { for (const k in keys) keys[k] = false; if (inPlay() && !NET.role) setPaused(true); });
document.addEventListener('visibilitychange', () => { if (document.hidden && inPlay() && !NET.role) setPaused(true); });
const inPlay = () => ['serve', 'toss', 'rally', 'dead'].includes(S.mode);
// ---------- controle de Xbox / PS4 (Gamepad API, mapeamento padrão) ----------
// jogo: analógico/direcional movem; LT/L2 defesa, B/○ curta, Y/△ lob (A/✕ também), X/□ smash (RT/R2 também);
// Start/Options pausa, Back/Share câmera, RB/R1 flecha de mira. Menus: direcional/analógico escolhem, A/✕ confirma, B/○ volta
const PADB = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, back: 8, start: 9, up: 12, down: 13, left: 14, right: 15 };
// ações do controle e o botão padrão de cada uma (trocáveis em Teclas/Controle: S.settings.padBinds)
const PAD_ACTIONS = [['defesa', 'Defesa', PADB.lt], ['curta', 'Curta', PADB.b], ['lob', 'Lob', PADB.y], ['smash', 'Smash', PADB.x], ['smash2', 'Smash (2º botão)', PADB.rt], ['lob2', 'Lob (2º botão)', PADB.a],
  ['pause', 'Pausa', PADB.start], ['cam', 'Trocar câmera', PADB.back], ['aim', 'Flecha de mira', PADB.rb], ['poder', 'Poder (modo Caos)', PADB.lb]];
const PAD_NAMES = { 0: 'A / ✕', 1: 'B / ○', 2: 'X / □', 3: 'Y / △', 4: 'LB / L1', 5: 'RB / R1', 6: 'LT / L2', 7: 'RT / R2', 8: 'Back / Share', 9: 'Start / Options', 10: 'L3', 11: 'R3', 12: '↑', 13: '↓', 14: '←', 15: '→', 16: 'Xbox / PS' };
const padBtn = id => { const b = S.settings.padBinds || {}, a = PAD_ACTIONS.find(x => x[0] === id); return b[id] !== undefined ? +b[id] : a ? a[2] : -1; };
const PADCAP = { on: null };
const padPrev = {}; let padOn = false, padNavT = 0, padName = '';
const padDown = (gp, i) => !!(gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > .5));
function padFirst() { const l = navigator.getGamepads ? navigator.getGamepads() : []; for (const g of l) if (g && g.connected) return g; return null; }
function topOverlay() { const l = [...document.querySelectorAll('.overlay')].filter(o => !o.hidden && getComputedStyle(o).display !== 'none'); return l.length ? l[l.length - 1] : null; }
function padFocusables(root) { return [...root.querySelectorAll('button, select, input, label.cr-file, [data-goto]')].filter(e => !e.disabled && e.offsetParent !== null && !(e.tagName === 'INPUT' && e.type === 'file')); }
// navegação espacial: o mais próximo na direção apertada
function padMove(dx, dy) {
  const root = topOverlay(); if (!root) return; const list = padFocusables(root); if (!list.length) return;
  const cur = list.includes(document.activeElement) ? document.activeElement : null;
  if (!cur) { list[0].focus(); list[0].classList.add('pad-focus'); return; }
  const r0 = cur.getBoundingClientRect(), cx = r0.left + r0.width / 2, cy = r0.top + r0.height / 2;
  let best = null, bs = Infinity;
  for (const e of list) { if (e === cur) continue; const r = e.getBoundingClientRect(), ex = r.left + r.width / 2 - cx, ey = r.top + r.height / 2 - cy;
    const along = ex * dx + ey * dy, side = Math.abs(ex * dy - ey * dx); if (along <= 4) continue;
    const sc = along + side * 2.2; if (sc < bs) { bs = sc; best = e; } }
  if (best) { cur.classList.remove('pad-focus'); best.focus(); best.classList.add('pad-focus'); best.scrollIntoView({ block: 'nearest' }); }
}
function padConfirm() {
  const e = document.activeElement; if (!e || e === document.body) { padMove(0, 1); return; }
  if (e.tagName === 'SELECT') { e.selectedIndex = (e.selectedIndex + 1) % e.options.length; e.dispatchEvent(new Event('change', { bubbles: true })); }
  else e.click();
}
function padBack() {
  if (!el.pause.hidden) { setPaused(false); return; }
  const root = topOverlay(); if (!root) return;
  const b = [...root.querySelectorAll('button')].filter(x => x.offsetParent !== null && !x.disabled).find(x => /^(voltar|fechar|continuar|menu|sair)/i.test(x.textContent.trim()));
  if (b) b.click();
}
function padLoop() { try { padStep(); } catch (e) { console.warn('controle', e); } requestAnimationFrame(padLoop); }
function padStep() {
  const gp = padFirst();
  if (!gp) { PAD.x = PAD.z = 0; padOn = false; return; }
  if (!padOn) { padOn = true; padName = /dualshock|playstation|054c|wireless controller/i.test(gp.id) ? 'PlayStation' : /xbox|xinput|045e/i.test(gp.id) ? 'Xbox' : 'controle'; feedback('CONTROLE', padName.toUpperCase() + ' CONECTADO', null); }
  // trocando um botão (tela de teclas): o próximo botão apertado vira o dessa ação
  if (PADCAP.on) { for (let i = 0; i < gp.buttons.length; i++) { const d = padDown(gp, i); if (d && !padPrev[i]) { const id = PADCAP.on, old = padBtn(id), nb = Object.assign({}, S.settings.padBinds, { [id]: i }); const other = PAD_ACTIONS.find(x => x[0] !== id && padBtn(x[0]) === i); if (other) nb[other[0]] = old; S.settings.padBinds = nb; PADCAP.on = null; /* botão já usado: as duas ações trocam */ saveSettings(); padPrev[i] = true; renderBinds(); return; } padPrev[i] = d; } return; }
  const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0, dz = .22;
  let x = Math.abs(ax) > dz ? (ax - Math.sign(ax) * dz) / (1 - dz) : 0, z = Math.abs(ay) > dz ? (ay - Math.sign(ay) * dz) / (1 - dz) : 0;
  if (padDown(gp, PADB.left)) x = -1; if (padDown(gp, PADB.right)) x = 1; if (padDown(gp, PADB.up)) z = -1; if (padDown(gp, PADB.down)) z = 1;
  const playing = inPlay() && el.pause.hidden && S.mode !== 'replay';
  const edge = i => { const d = padDown(gp, i), was = !!padPrev[i]; padPrev[i] = d; return d && !was ? 1 : !d && was ? -1 : 0; };
  if (playing) {
    const c2 = P2.c; // 2 jogadores no mesmo PC: o controle é do jogador 2 (o teclado continua com o 1)
    if (c2) { PAD.x = PAD.z = 0; c2.ix = x; c2.iz = z; } else { PAD.x = x; PAD.z = z; }
    for (const id of ['defesa', 'curta', 'lob', 'smash', 'smash2', 'lob2']) { const e = edge(padBtn(id)), t = id.replace('2', ''); if (e === 1) { if (c2) { if (!S.paused) pressShot(t, c2); } else pressShot(t); } else if (e === -1) { if (c2) releaseShot(t, c2); else releaseShot(t); } }
    if (edge(padBtn('poder')) === 1) caosActivate(c2 ? c2.p : human); // modo Caos
    if (edge(padBtn('pause')) === 1) togglePause();
    if (edge(padBtn('cam')) === 1) toggleCam();
    if (edge(padBtn('aim')) === 1) { S.settings.aimArrow = S.settings.aimArrow === false; saveSettings(); feedback('MIRA', S.settings.aimArrow ? 'LIGADA' : 'DESLIGADA', null); }
    for (let i = 0; i < 17; i++) edge(i); // atualiza o resto (sem ação)
  } else {
    PAD.x = PAD.z = 0;
    ['defesa', 'curta', 'lob', 'smash', 'smash2', 'lob2'].forEach(id => { const i = padBtn(id); if (padPrev[i] && !padDown(gp, i) && MTR.active) releaseShot(id.replace('2', '')); });
    const now = performance.now(), dir = Math.abs(x) > .5 || Math.abs(z) > .5;
    if (dir && now > padNavT) { if (Math.abs(x) > Math.abs(z)) padMove(Math.sign(x), 0); else padMove(0, Math.sign(z)); padNavT = now + 190; }
    if (!dir) padNavT = 0;
    if (edge(PADB.a) === 1) padConfirm();
    if (edge(PADB.b) === 1) padBack();
    if (edge(PADB.start) === 1) { if (inPlay()) togglePause(); else padConfirm(); }
    [PADB.x, PADB.y, PADB.lb, PADB.rb, PADB.lt, PADB.rt, PADB.back, PADB.up, PADB.down, PADB.left, PADB.right].forEach(edge);
  }
}
if (typeof window !== 'undefined' && navigator.getGamepads) { requestAnimationFrame(padLoop); window.__padStep = () => padStep(); }
// ---------- 2 jogadores no mesmo PC: o 1 no teclado (time de baixo), o 2 no controle ----------
// contra: o 2 joga do outro lado da rede; juntos (dupla): o 2 é o seu parceiro. Usa o mesmo controle de "humano extra"
// do online (barra e mensagens saem pela fila "out"), mas desenhado aqui numa segunda barra
const P2 = { c: null, dom: null, mrT: 0, split: false };
// sem controle conectado, o jogador 2 joga no mesmo teclado: setas para andar e 1 smash, 2 lob, 3 curta, 0 defesa;
// o jogador 1 fica com WASD e J/K/L/Espaço
const P2_SHOT = { '1': 'smash', '2': 'lob', '3': 'curta', '0': 'defesa' };
const p2Keyboard = () => !!P2.c && !padFirst();
function p2KeyDir() { const c = P2.c; if (!c || !p2Keyboard()) return; let x = (keys.arrowright ? 1 : 0) - (keys.arrowleft ? 1 : 0), z = (keys.arrowdown ? 1 : 0) - (keys.arrowup ? 1 : 0); const l = Math.hypot(x, z); if (l > 1) { x /= l; z /= l; } c.ix = x; c.iz = z; }
function setupLocal2() {
  if (P2.c) { const q = P2.c.p; q.isHuman = false; q.netHuman = false; q.netName = ''; q.mtr = null; q.charging = false; NET.remote = NET.remote.filter(c => c !== P2.c); P2.c = null; }
  if (P2.dom) P2.dom.meter.hidden = true;
  const on = S.settings.local2 && !NET.role && !S.careerActive && !S.champActive && !S.drill && !S.tutorial;
  P2.split = !!on && S.settings.local2 !== 'coop' && S.settings.split2 !== false; // contra: tela dividida (dá para desligar)
  document.body.classList.toggle('local2', !!on); document.body.classList.toggle('split2', P2.split);
  if (!on) return;
  const p = S.settings.local2 === 'coop' && dupla() ? partner : cpuA;
  const c = makeRemoteCtl(p); c.local2 = true; c.pd = S.settings.playerDiff || 3; p.pdRemote = c.pd;
  p.isHuman = true; p.netHuman = true; p.netName = 'Jogador 2';
  NET.remote.push(c); P2.c = c;
  if (!P2.dom) { const m = el.meter.cloneNode(true); m.id = 'meter2'; m.hidden = true; document.body.append(m);
    P2.dom = { meter: m, mFill: m.querySelector('.fill'), mZone: m.querySelector('.zone'), mRes: m.querySelector('.res'), mLbl: m.querySelector('.lbl') }; }
}
// desenha na barra do jogador 2 (as funções da barra escrevem em el.meter…: troca por um instante)
function onP2Meter(fn) { const keep = { meter: el.meter, mFill: el.mFill, mZone: el.mZone, mRes: el.mRes, mLbl: el.mLbl }; Object.assign(el, P2.dom); try { fn(); } finally { Object.assign(el, keep); } }
// tela dividida só durante o jogo (replay, cerimônia e menus voltam à tela inteira)
const splitOn = () => P2.split && !!P2.c && S.mode !== 'menu' && S.mode !== 'replay' && S.mode !== 'ceremony';
function p2MeterFrame(dt) {
  const c = P2.c; if (!c || !P2.dom) return;
  for (const e of c.out.splice(0)) {
    if (e[0] === 'ms') onP2Meter(() => meterDom(c.m));
    else if (e[0] === 'mr') { const D = P2.dom; D.meter.className = e[1]; D.mRes.textContent = e[2]; D.mFill.style.height = e[3] + '%'; D.meter.hidden = false; P2.mrT = .9; }
    else if (e[0] === 'mh') { P2.dom.meter.hidden = true; P2.mrT = 0; }
    else if (e[0] === 'fb') shotFeedback(e[1], e[2], e[3]);
  }
  const D = P2.dom, M = c.m;
  if (P2.mrT > 0 && !M.active) { P2.mrT -= dt; if (P2.mrT <= 0) D.meter.hidden = true; }
  if (D.meter.hidden) return;
  const sp = splitOn(), v3 = new V3(c.p.pos.x, 1.75 + c.p.model.group.position.y, c.p.pos.z).project(sp ? camera2 : camera);
  D.meter.style.left = (sp ? clamp(innerWidth / 2 + (v3.x * .5 + .5) * innerWidth / 2 + 40, innerWidth / 2 + 30, innerWidth - 60) : clamp((v3.x * .5 + .5) * innerWidth + 60, 30, innerWidth - 120)) + 'px';
  D.meter.style.top = clamp((-v3.y * .5 + .5) * innerHeight, 150, innerHeight - 40) + 'px';
  if (M.active) {
    const v = M.v;
    if (M.kind === 'lob') { D.mFill.style.height = (clamp(v / (M.lmax || LOB_MAX), 0, 1) * 100) + '%'; D.meter.classList.toggle('over', v > 1); }
    else { D.mFill.style.height = (clamp(v, 0, 1) * 100) + '%'; D.meter.classList.toggle('in', Math.abs(v - M.center) <= M.half); }
  }
}

// modelos de quadra (partida rápida/online) e de bolinha (todos os modos)
function fillLooks() {
  const opt = (obj, cur) => Object.entries(obj).map(([k, v]) => '<option value="' + k + '"' + (k === cur ? ' selected' : '') + '>' + v.nome + '</option>').join('');
  renderCourtPickers();
  renderBallPickers();
}
// bolinhas desenhadas para escolher (configurações, partida rápida e online)
const BALL_PREV = {};
function ballPreview(k) {
  if (BALL_PREV[k]) return BALL_PREV[k];
  const tex = document.createElement('canvas'); tex.width = 128; tex.height = 64; drawBall(tex.getContext('2d'), 128, 64, BALL_STYLES[k]);
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  x.save(); x.beginPath(); x.arc(32, 32, 28, 0, Math.PI * 2); x.clip(); x.drawImage(tex, 0, 0, 128, 64, -32, 4, 128, 56);
  const sh = x.createRadialGradient(22, 20, 4, 32, 32, 30); sh.addColorStop(0, 'rgba(255,255,255,.45)'); sh.addColorStop(.5, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(0,0,0,.35)');
  x.fillStyle = sh; x.fillRect(0, 0, 64, 64); x.restore();
  return (BALL_PREV[k] = c.toDataURL());
}
// aparência da barra de força (tamanho e opacidade), escolhida nas configurações
function applyMeterLook() {
  const st = document.documentElement.style;
  st.setProperty('--msc', String({ pequena: .72, normal: 1, grande: 1.25 }[S.settings.meterSize || 'normal'] || 1));
  st.setProperty('--mop', String((+(S.settings.meterOp || 100)) / 100));
  // nomes sobre os jogadores: tamanho/estilo e opacidade
  st.setProperty('--tagop', String((+(S.settings.tagOp || 100)) / 100)); document.body.dataset.tags = S.settings.tagStyle || 'normal'; { const bt = document.getElementById('btnTags'); if (bt && bt.querySelector('b')) bt.querySelector('b').textContent = ({ normal: 'normal', pequena: 'pequenos', simples: 'simples', off: 'escondidos' }[S.settings.tagStyle || 'normal']); }
  if (typeof gsSync === 'function') try { gsSync(); } catch (e) {}
  document.querySelectorAll('select[data-setting]').forEach(e => { e.value = String(S.settings[e.dataset.setting] ?? ({ meterOp: '100', barSmash: 'on', barLob: 'on', landArrow: 'on', lineWarn: 'on', tagStyle: 'normal', tagOp: '100', challenge: 'on', playerDiff: '3' }[e.dataset.setting] || 'normal')); });
}
// velocidade do jogo: deslizante de 1 em 1% (Configurações e pausa), vale na hora
function gsSync() { const f = () => { const v = Math.round(+(S.settings.gameSpeed ?? 90) || 100); document.querySelectorAll('input[data-gspeed]').forEach(r => { r.value = String(v); }); document.querySelectorAll('[data-gspeedv]').forEach(e => { e.textContent = v + '%'; }); }; f(); }
document.querySelectorAll('input[data-gspeed]').forEach(r => { r.addEventListener('input', () => { S.settings.gameSpeed = +r.value; gsSync(); }); r.addEventListener('change', () => { S.settings.gameSpeed = +r.value; gsSync(); saveSettings(); }); r.addEventListener('keydown', e => e.stopPropagation()); });
gsSync();
document.querySelectorAll('select[data-setting]').forEach(e => e.addEventListener('change', () => { S.settings[e.dataset.setting] = e.value; saveSettings(); applyMeterLook(); if (e.dataset.setting === 'playerDiff' && S.onPd) S.onPd(e.value); }));
applyMeterLook();
function renderBallPickers() {
  const cur = S.settings.ballStyle || 'laranja';
  document.querySelectorAll('[data-ballpick]').forEach(box => {
    box.innerHTML = Object.entries(BALL_STYLES).map(([k, v]) => '<button type="button" class="bp' + (k === cur ? ' sel' : '') + '" data-ball="' + k + '" title="' + v.nome + '"><img alt="" src="' + ballPreview(k) + '"><small>' + v.nome.replace(' (padrão)', '').replace(' (costura azul)', '') + '</small></button>').join('');
    box.querySelectorAll('[data-ball]').forEach(b => b.addEventListener('click', () => { S.settings.ballStyle = b.dataset.ball; saveSettings(); setBallStyle(b.dataset.ball); renderBallPickers(); }));
  });
}
// miniaturas das quadras vistas de cima (partida rápida e sala online)
const COURT_PREV = {};
function courtPreview(k) {
  if (COURT_PREV[k]) return COURT_PREV[k];
  const a = COURTS[k].a, c = document.createElement('canvas'); c.width = 120; c.height = 80; const x = c.getContext('2d');
  x.fillStyle = a.size ? (a.sand || '#f3e7cf') : '#ead8b4'; x.fillRect(0, 0, 120, 80);
  if (a.indoor || a.urban) { x.fillStyle = a.indoor ? '#a7abaf' : '#cfc6b6'; x.fillRect(0, 0, 120, 80); x.fillStyle = a.sand || '#ead8b4'; x.fillRect(30, 12, 60, 66); if (a.indoor && a.hall !== 'small') { x.fillRect(2, 12, 24, 66); x.fillRect(94, 12, 24, 66); } }
  else if (!a.size) { x.fillStyle = '#5fb3d9'; x.fillRect(0, 0, 120, 10); }
  const seat = a.seat || '#2457c5', ppl = n => { for (let i = 0; i < n; i++) { x.fillStyle = ['#ff5a1f', '#fbf6ea', '#17324d', '#ffd23f', '#e2364a'][i % 5]; x.fillRect(Math.random() * 120, Math.random() * 80, 2, 2); } };
  if (a.size >= 1) { x.fillStyle = seat; x.fillRect(4, 14, 16, 56); }
  if (a.size >= 2) { x.fillRect(100, 14, 16, 56); x.fillStyle = (a.board || ['#111'])[0]; x.fillRect(22, 14, 3, 56); x.fillRect(95, 14, 3, 56); }
  if (a.size >= 3) { x.fillStyle = seat; x.fillRect(24, 2, 72, 9); }
  if (a.amateur) { x.strokeStyle = '#1f4fb8'; x.lineWidth = 1; x.strokeRect(2, 22, 14, 46); x.strokeRect(104, 22, 14, 46); for (let i = 0; i < 26; i++) { x.fillStyle = ['#ff5a1f', '#fbf6ea', '#17324d', '#ffd23f'][i % 4]; x.fillRect(i % 2 ? 22 + Math.random() * 6 : 92 + Math.random() * 6, 22 + Math.random() * 40, 2, 2); } }
  x.strokeStyle = a.line || '#1f4fb8'; x.lineWidth = 2; x.strokeRect(36, 18, 48, 54); x.beginPath(); x.moveTo(36, 45); x.lineTo(84, 45); x.strokeStyle = a.trim || '#ffffff'; x.lineWidth = 2.5; x.stroke();
  return (COURT_PREV[k] = c.toDataURL());
}
function renderCourtPickers(onlineCur, canPick) {
  document.querySelectorAll('[data-courtpick]').forEach(box => {
    const online = box.dataset.courtpick === 'online', cur = online ? (onlineCur || S.settings.court || 'praia') : S.settings.court || 'praia', can = online ? canPick !== false : true;
    box.innerHTML = Object.entries(COURTS).map(([k, v]) => '<button type="button" class="cp' + (k === cur ? ' sel' : '') + '" data-court="' + k + '"' + (can ? '' : ' disabled') + '><img alt="" src="' + courtPreview(k) + '"><small>' + v.nome.replace(' (padrão)', '').replace(' (público e quadras ao lado)', '') + '</small></button>').join('');
    box.querySelectorAll('[data-court]').forEach(b => b.addEventListener('click', () => { S.settings.court = b.dataset.court; saveSettings(); renderCourtPickers(onlineCur && b.dataset.court, canPick); if (online && NET.onCourt) NET.onCourt(); }));
  });
}
// tela de teclas: clicar numa ação e apertar a nova tecla (se já for de outra ação, as duas trocam)
const BINDCAP = { on: null };
function renderBinds() {
  const boxes = document.querySelectorAll('.bind-list'); if (!boxes.length) return;
  const b = S.settings.binds || {};
  const row = ([id, nm, def]) => '<div class="bind-row"><span>' + nm + '</span><button type="button" class="kcap' + (BINDCAP.on === id ? ' wait' : '') + ((b[id] && b[id] !== def) ? ' changed' : '') + '" data-bind="' + id + '">' + (BINDCAP.on === id ? 'aperte uma tecla…' : keyName(b[id] || def)) + '</button></div>';
  const grp = (t, ids) => '<div class="bind-grp"><p class="section-label">' + t + '</p>' + BIND_ACTIONS.filter(a => ids.includes(a[0])).map(row).join('') + '</div>';
  boxes.forEach(box => {
    box.innerHTML = grp('Movimento e mira', ['up', 'down', 'left', 'right']) + grp('Golpes', ['smash', 'lob', 'curta', 'defesa']) + grp('Outros', ['cam', 'pause', 'sound', 'aim']);
    box.querySelectorAll('[data-bind]').forEach(x => x.addEventListener('click', () => { BINDCAP.on = x.dataset.bind; renderBinds(); }));
    // controle (Xbox/PS): clique e aperte o botão no controle
    const pb = S.settings.padBinds || {};
    box.insertAdjacentHTML('beforeend', '<div class="bind-grp"><p class="section-label">🎮 Controle (Xbox / PS)</p>' + PAD_ACTIONS.map(([id, nm, def]) => '<div class="bind-row"><span>' + nm + '</span><button type="button" class="kcap' + (PADCAP.on === id ? ' wait' : '') + (pb[id] !== undefined && +pb[id] !== def ? ' changed' : '') + '" data-padbind="' + id + '">' + (PADCAP.on === id ? 'aperte no controle…' : PAD_NAMES[padBtn(id)] || 'botão ' + padBtn(id)) + '</button></div>').join('') + '<div class="cta-row"><button type="button" class="ghost sm" data-padreset>Botões padrão do controle</button></div></div>');
    box.querySelectorAll('[data-padbind]').forEach(x => x.addEventListener('click', () => { PADCAP.on = PADCAP.on === x.dataset.padbind ? null : x.dataset.padbind; renderBinds(); }));
    box.querySelectorAll('[data-padreset]').forEach(x => x.addEventListener('click', () => { S.settings.padBinds = {}; PADCAP.on = null; saveSettings(); renderBinds(); }));
  });
}
addEventListener('keydown', e => {
  if (!BINDCAP.on) return;
  e.preventDefault(); e.stopImmediatePropagation();
  const k = e.key.toLowerCase(), id = BINDCAP.on; BINDCAP.on = null;
  if (k !== 'escape' && !FIXED_KEYS.has(k)) {
    const b = S.settings.binds = Object.assign({}, S.settings.binds), cur = id2 => b[id2] || BIND_ACTIONS.find(a => a[0] === id2)[2];
    const other = BIND_ACTIONS.find(([id2]) => id2 !== id && cur(id2) === k);
    if (other) b[other[0]] = cur(id);
    b[id] = k; saveSettings();
  }
  renderBinds();
}, true);
{ const rb = document.getElementById('bindReset'); if (rb) rb.addEventListener('click', () => { S.settings.binds = null; BINDCAP.on = null; saveSettings(); renderBinds(); }); }
document.querySelectorAll('[data-bindreset]').forEach(rb => rb.addEventListener('click', () => { S.settings.binds = null; BINDCAP.on = null; saveSettings(); renderBinds(); }));
renderBinds();
Object.entries(shotBtns).forEach(([type, b]) => {
  b.addEventListener('pointerdown', e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (er) {} pressShot(type); });
  ['pointerup', 'pointercancel'].forEach(ev => b.addEventListener(ev, e => { e.preventDefault(); releaseShot(type); }));
});
function stickMove(e) {
  const r = el.stick.getBoundingClientRect(); const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let dx = e.clientX - cx, dy = e.clientY - cy; const R = r.width / 2 - 10; const d = Math.hypot(dx, dy);
  if (d > R) { dx *= R / d; dy *= R / d; }
  el.knob.style.transform = `translate(${dx}px, ${dy}px)`;
  touch.x = dx / R; touch.z = dy / R;
}
el.stick.addEventListener('pointerdown', e => { e.preventDefault(); touch.id = e.pointerId; el.stick.setPointerCapture(e.pointerId); stickMove(e); });
el.stick.addEventListener('pointermove', e => { if (e.pointerId === touch.id) stickMove(e); });
const stickEnd = e => { if (e.pointerId !== touch.id) return; touch.id = null; touch.x = touch.z = 0; el.knob.style.transform = ''; };
el.stick.addEventListener('pointerup', stickEnd); el.stick.addEventListener('pointercancel', stickEnd);
function enableTouch() { document.body.classList.add('touch'); el.stick.hidden = false; }
if (isMobile) enableTouch();
addEventListener('touchstart', () => { if (!isTouch()) enableTouch(); }, { passive: true, once: true });
function applyCam() {
  // valores salvos (aparelho/nuvem) dentro das faixas dos controles: um número fora delas (ou inválido) estragava a câmera
  { const c = (k, a, b, d) => { const v = +S.settings[k]; S.settings[k] = Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d; }; c('camDist', 60, 170, 120); c('camHeight', 40, 250, 75); c('fovFp', 55, 110, 72); }
  const fp = S.settings.cam === '1p';
  el.btnCam.firstChild.textContent = fp ? '1ª pessoa' : '3ª · ' + (CAM3[S.settings.cam3] || CAM3.padrao).nome;
  camera.fov = fp ? (S.settings.fovFp || 72) : (dupla() ? 58 : 55); camera.updateProjectionMatrix();
  const r = $('fovFp'); if (r) { r.value = S.settings.fovFp || 72; $('fovFpV').textContent = r.value + '°'; }
  // os controles de distância/altura existem no menu e na pausa; todos mostram o mesmo valor
  [['camDist', 'camDist'], ['pCamDist', 'camDist'], ['camHeight', 'camHeight'], ['pCamHeight', 'camHeight']].forEach(([id, k]) => { const e = $(id); if (e) { e.value = S.settings[k] || 100; $(id + 'V').textContent = e.value + '%'; } });
}
// C (e o botão) passa por: 3ª padrão → 3ª alta → 3ª perto → 1ª pessoa → ...
const CAM_ORDER = ['padrao', 'alta', 'perto', '1p'];
function toggleCam() {
  const cur = S.settings.cam === '1p' ? '1p' : (CAM3[S.settings.cam3] ? S.settings.cam3 : 'padrao');
  const nx = CAM_ORDER[(CAM_ORDER.indexOf(cur) + 1) % CAM_ORDER.length];
  if (nx === '1p') S.settings.cam = '1p'; else { S.settings.cam = '3p'; S.settings.cam3 = nx; }
  applyCam(); saveSettings(); syncCamMenu();
  feedback('CÂMERA', nx === '1p' ? '1ª PESSOA' : '3ª PESSOA · ' + CAM3[nx].nome.toUpperCase(), null);
}
function adjustCamDist(d) {
  S.settings.camDist = clamp((S.settings.camDist || 100) + d, 60, 170); saveSettings(); applyCam();
  feedback('DISTÂNCIA ' + S.settings.camDist + '%', '3ª PESSOA', null);
}
function adjustCamHeight(d) {
  S.settings.camHeight = clamp((S.settings.camHeight || 100) + d, 40, 250); saveSettings(); applyCam();
  feedback('ALTURA ' + S.settings.camHeight + '%', '3ª PESSOA', null);
}
// sliders de distância e altura (menu e pausa)
[['camDist', 'camDist'], ['pCamDist', 'camDist'], ['camHeight', 'camHeight'], ['pCamHeight', 'camHeight']].forEach(([id, k]) => {
  const e = $(id); if (e) e.addEventListener('input', () => { S.settings[k] = +e.value; saveSettings(); applyCam(); });
});
function syncCamMenu() {
  const a = document.querySelector('input[name=cam][value="' + S.settings.cam + '"]'); if (a) a.checked = true;
  const b = document.querySelector('input[name=cam3][value="' + (S.settings.cam3 || 'padrao') + '"]'); if (b) b.checked = true;
}
function toggleSound() {
  S.muted = !S.muted; el.btnSnd.firstChild.textContent = S.muted ? 'Som desligado' : 'Som ligado';
  if (surf) surf.g.gain.value = 0;
  applyVol();
}
// mixer de som (configurações e pausa): um controle por canal; vale na hora e fica salvo
function bindMixer() {
  document.querySelectorAll('input[data-vol]').forEach(e => { const k = e.dataset.vol, cur = () => { const v = (S.settings.vol || {})[k]; return v == null ? VOL_DEF[k] : v; };
    const show = () => { e.value = String(Math.round(cur() * 100)); const o = e.parentElement.querySelector('b, small'); if (o) o.textContent = Math.round(cur() * 100) + '%'; };
    show(); e.addEventListener('input', () => { (S.settings.vol = S.settings.vol || {})[k] = +e.value / 100; applyVol(); document.querySelectorAll('input[data-vol="' + k + '"]').forEach(x => { x.value = e.value; const o = x.parentElement.querySelector('b, small'); if (o) o.textContent = e.value + '%'; }); });
    e.addEventListener('change', () => saveSettings()); });
  document.querySelectorAll('input[data-music-on]').forEach(e => { e.checked = !S.settings.musicOff; e.addEventListener('change', () => { S.settings.musicOff = !e.checked; saveSettings(); document.querySelectorAll('input[data-music-on]').forEach(x => { x.checked = e.checked; }); }); });
}
bindMixer();
// mostrador da música no menu: pular faixa e ligar/desligar a música
{ const box = document.getElementById('musBox'); if (box) box.addEventListener('click', e => { const b = e.target.closest('[data-mus]'); if (!b) return;
    if (b.dataset.mus === 'next') musicNext(); else { if (S.muted) toggleSound(); else { S.settings.musicOff = !S.settings.musicOff; saveSettings(); } document.querySelectorAll('input[data-music-on]').forEach(x => { x.checked = !S.settings.musicOff; }); } }); }
// online: a partida não para (o outro jogador continua); a pausa só abre o menu por cima
function setPaused(v) { if (!inPlay() && v) return; { const sr = document.getElementById('btnSimRest'); if (sr) sr.hidden = !(S.careerActive && !NET.role); } if (NET.role) { S.paused = false; el.pause.hidden = !v; if (v) { syncAssistButtons(); $('btnResume').focus(); } return; } S.paused = v; el.pause.hidden = !v; if (v) { syncAssistButtons(); $('btnResume').focus(); } }
function togglePause() { if (!inPlay()) return; setPaused(NET.role ? el.pause.hidden : !S.paused); }
// gráficos e resolução valem na hora (não só na próxima partida)
document.querySelectorAll('input[name=res], input[name=gfx]').forEach(i => i.addEventListener('change', () => { readMenu(); applyGfx(); saveSettings(); }));
function saveSettings() { if (NET.role) return; // online: as escolhas da sala não sobrescrevem as suas
  // só marca como alterado (e sobe para a conta) quando algo mudou de verdade
  let changed = false, real = false;
  try { const js = JSON.stringify(S.settings), old = localStorage.getItem('pdo-settings'); changed = js !== old;
    if (changed) { localStorage.setItem('pdo-settings', js); if (old !== null) { localStorage.setItem('pdo-prefs-at', String(Date.now()));
      // gravação vinda da leitura do menu (readMenu, ao abrir carreira/jogo/online): só conta como "mexeu" se mudou algo que já
      // existia (opção nova do jogo ganhando o valor padrão não conta); qualquer mudança feita por você conta
      const o = JSON.parse(old) || {}; real = !S.quietSave || Object.keys(S.settings).some(k => o[k] !== undefined && JSON.stringify(o[k]) !== JSON.stringify(S.settings[k])); } else changed = false; } } catch (e) {} // a 1ª gravação (aparelho novo) não conta como mudança
  if (changed && real && S.onPrefsSaved) S.onPrefsSaved(); } // conta na nuvem: as configurações sobem junto
function readMenu() {
  const v = n => { const i = document.querySelector(`input[name=${n}]:checked`); return i ? i.value : ''; }; // (nenhuma marcada: vale o padrão de cada um)
  // IA Treinada/Planejadora: só no jogo rápido (por baixo, nível difícil)
  S.settings.gm = v('gm') === 'caos' ? 'caos' : ''; // modo de jogo: normal ou Caos (poderes)
  S.settings.mode = v('mode'); S.settings.cam = v('cam'); S.settings.cam3 = v('cam3') || 'padrao'; { const d = v('diff') || 'medio'; S.settings.aiMode = /^ia_/.test(d) ? d.slice(3) : ''; S.settings.diff = S.settings.aiMode ? 'dificil' : d; } S.settings.games = +v('len'); S.settings.gfx = v('gfx'); S.settings.res = v('res') || 'auto'; S.settings.racket = $('rkSel').value || 'proteo'; S.settings.players = v('players'); S.settings.side = v('side') || 'direita'; S.settings.local2 = v('local2') || ''; { const sp = $('split2'); if (sp) S.settings.split2 = sp.checked; } S.settings.uniforms = 'simples';
  S.settings.assistMove = $('assistMove').checked; S.settings.assistMark = $('assistMark').checked; S.settings.aimArrow = $('aimArrow').checked; S.settings.shotText = $('shotTextSel').value || 'completo'; S.settings.tactic = $('tacticSel').value || 'normal'; S.settings.formation = ($('formSel') && $('formSel').value) || 'normal';
  S.quietSave = true; saveSettings(); S.quietSave = false;
}
function syncMenu() {
  const set = (name, v) => { const i = document.querySelector(`input[name=${name}][value="${v}"]`); if (i) i.checked = true; };
  set('gm', S.settings.gm || ''); set('mode', S.settings.mode); set('local2', S.settings.local2 || ''); { const sp = $('split2'); if (sp) sp.checked = S.settings.split2 !== false; } set('cam', S.settings.cam); set('cam3', S.settings.cam3 || 'padrao'); set('diff', S.settings.aiMode ? 'ia_' + S.settings.aiMode : S.settings.diff); set('len', S.settings.games); set('gfx', S.settings.gfx); set('res', S.settings.res || 'auto'); $('rkSel').value = RACKET_STATS[S.settings.racket] ? S.settings.racket : 'proteo'; rkInfo(); set('players', S.settings.players); set('side', S.settings.side || 'direita'); set('gender', S.settings.gender);
  $('assistMove').checked = !!S.settings.assistMove; $('assistMark').checked = !!S.settings.assistMark; $('aimArrow').checked = S.settings.aimArrow !== false; $('shotTextSel').value = S.settings.shotText || 'discreto'; fillLooks(); $('tacticSel').value = S.settings.tactic || 'normal'; if ($('formSel')) $('formSel').value = S.settings.formation || 'normal';
  renderRoster();
}
const SLOT_LABEL = { me: 'Você', mate: 'Sua dupla', o1: 'Adversário', o2: 'Adversário 2' };
const activeSlots = () => dupla() ? ['me', 'mate', 'o1', 'o2'] : ['me', 'o1'];
// personagens disponíveis no filtro, do maior overall para o menor
function pool() {
  const g = S.settings.gender;
  return ROSTER.filter(c => g === 'mista' || (g === 'fem' ? c.fem : !c.fem)).sort((x, y) => overall(y.a) - overall(x.a));
}
function fixPicks() {
  const pl = pool(), used = new Set();
  activeSlots().forEach(k => {
    const id = S.settings.pick[k];
    if (pl.some(c => c.id === id) && !used.has(id)) { used.add(id); return; }
    const free = pl.find(c => !used.has(c.id)); if (free) { S.settings.pick[k] = free.id; used.add(free.id); }
  });
}
function renderPick(slot) {
  const box = document.querySelector('.pick[data-slot="' + slot + '"]'); if (!box) return;
  const c = charById(S.settings.pick[slot]);
  box.hidden = !activeSlots().includes(slot);
  const others = new Set(activeSlots().filter(k => k !== slot).map(k => S.settings.pick[k]));
  const opts = pool().map(o => '<option value="' + o.id + '"' + (o.id === c.id ? ' selected' : '') + (others.has(o.id) ? ' disabled' : '') + '>' + overall(o.a) + ' · ' + (o.canhoto ? 'L' : 'R') + ' · ' + nameOf(o).replace(/</g, '') + ' (' + o.pais + ')' + (others.has(o.id) ? ' · em uso' : '') + '</option>').join('');
  const bars = ATTRS.map(([k, lbl]) => { const v = attrOf(c.a, k); return '<span>' + lbl + '</span><span class="bar"><i class="' + (v >= 85 ? 'hi' : v <= 65 ? 'lo' : '') + '" style="width:' + v + '%"></i></span><b>' + v + '</b>'; }).join('');
  box.innerHTML = '<div class="pick-h"><span class="who">' + SLOT_LABEL[slot] + '</span><button type="button" class="arw" data-d="-1" aria-label="Anterior">‹</button><button type="button" class="arw" data-d="1" aria-label="Próximo">›</button></div>'
    + '<select class="psel" id="sel-' + slot + '" aria-label="Escolher jogador da lista">' + opts + '</select>'
    + '<div class="pick-top"><div style="min-width:0"><input class="pnm" type="text" id="nm-' + slot + '" maxlength="28" aria-label="Nome do jogador"><div class="meta"><span>' + c.pais + ' · ' + c.estilo + ' · joga ' + PLAY_STYLES[playStyleOf(c)].nome.toLowerCase() + ' · ' + ({ compacto: 'compacto', forte: 'forte', esguio: 'esguio', atletico: 'atlético' }[c.build] || 'atlético') + (c.canhoto ? ' · canhoto' : ' · destro') + (c.fem ? ' · feminino' : ' · masculino') + '</span><span class="palt-box">Altura <button type="button" class="palt-d" data-d="-1" aria-label="Diminuir altura" tabindex="-1">−</button><input class="palt" type="text" inputmode="numeric" maxlength="3" autocomplete="off" aria-label="Altura em centímetros (150 a 215)" id="alt-' + slot + '" value="' + Math.round(heightOf(c) * 100) + '"><button type="button" class="palt-d" data-d="1" aria-label="Aumentar altura" tabindex="-1">+</button> cm</span></div></div>'
    + '<div class="ovr">' + overall(c.a) + '<small>OVR</small></div></div><div class="bars">' + bars + '</div>';
  const inp = box.querySelector('.pnm'); inp.value = nameOf(c);
  inp.addEventListener('input', () => { NAMES[c.id] = cleanName(inp.value); try { localStorage.setItem('pdo-names', JSON.stringify(NAMES)); localStorage.setItem('pdo-prefs-at', String(Date.now())); if (S.onPrefsSaved) S.onPrefsSaved(); } catch (e) {} });
  inp.addEventListener('change', renderRoster);
  const ai = box.querySelector('.palt');
  // altura: só números (150–215 cm), − / + e as setas do teclado mudam de 1 em 1; apagou e saiu do campo: volta ao valor anterior
  const setAlt = v => { v = clamp(Math.round(v), 150, 215); ai.value = v; if (HEIGHTS[c.id] === v) return; HEIGHTS[c.id] = v; try { localStorage.setItem('pdo-prefs-at', String(Date.now())); if (S.onPrefsSaved) S.onPrefsSaved(); } catch (e) {} try { localStorage.setItem('pdo-heights', JSON.stringify(HEIGHTS)); } catch (e) {} };
  const curAlt = () => Math.round(heightOf(c) * 100);
  ai.addEventListener('input', () => { const d = ai.value.replace(/\D/g, '').slice(0, 3); if (d !== ai.value) ai.value = d; });
  ai.addEventListener('change', () => { const v = parseInt(ai.value, 10); if (Number.isFinite(v)) setAlt(v); else ai.value = curAlt(); });
  ai.addEventListener('keydown', e => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); setAlt((parseInt(ai.value, 10) || curAlt()) + (e.key === 'ArrowUp' ? 1 : -1)); } else if (e.key === 'Enter') ai.blur(); });
  box.querySelectorAll('.palt-d').forEach(b => b.addEventListener('click', () => setAlt((parseInt(ai.value, 10) || curAlt()) + +b.dataset.d)));
  box.querySelector('.psel').addEventListener('change', e => { S.settings.pick[slot] = e.target.value; saveSettings(); renderRoster(); });
  box.querySelectorAll('.arw').forEach(b => b.addEventListener('click', () => cyclePick(slot, +b.dataset.d)));
}
function renderRoster() { fixPicks(); ['me', 'mate', 'o1', 'o2'].forEach(renderPick); }
function cyclePick(slot, d) {
  const pl = pool(); if (!pl.length) return;
  const used = new Set(activeSlots().filter(k => k !== slot).map(k => S.settings.pick[k]));
  let i = pl.findIndex(c => c.id === S.settings.pick[slot]);
  for (let n = 0; n < pl.length; n++) { i = (i + d + pl.length) % pl.length; if (!used.has(pl[i].id)) break; }
  S.settings.pick[slot] = pl[i].id; saveSettings(); renderRoster();
}
document.querySelectorAll('input[name=mode]').forEach(r => r.addEventListener('change', () => { S.settings.mode = r.value; renderRoster(); }));
document.querySelectorAll('input[name=gender]').forEach(r => r.addEventListener('change', () => { S.settings.gender = r.value; saveSettings(); renderRoster(); }));

export { p2Keyboard, setupLocal2, p2MeterFrame, P2, splitOn, startMeter, PAD, timingK, timingLv, applyMeterLook, renderCourtPickers, renderBallPickers, renderBinds, ctlFeedback, localCtl, makeRemoteCtl, meterDom, meterStep, pressShot, releaseShot, timeToReach, LOB_MAX, MTR, RES_WORD, applyCam, cancelMeter, inPlay, keys, readMenu, releaseMeter, saveSettings, setPaused, syncMenu, timeToSmash, toggleCam, togglePause, toggleSound, touch };

// pausa: tática e formação da dupla podem mudar no meio do jogo
{ const ts = $('pTacSel'), fs = $('pFormSel');
  const rs = $('pResSel'), gs = $('pGfxSel'); // resolução e gráficos também mudam no meio do jogo (valem na hora)
  const syncP = () => { const box = $('pTac'); if (box) box.hidden = S.settings.mode !== 'dupla'; if (ts) ts.value = S.settings.tactic || 'normal'; if (fs) fs.value = S.settings.formation || 'normal'; if (rs) rs.value = S.settings.res || 'auto'; if (gs) gs.value = S.settings.gfx === 'leve' ? 'leve' : 'alto'; };
  const radio = (n, v) => { const r = document.querySelector('input[name=' + n + '][value="' + v + '"]'); if (r) r.checked = true; };
  if (rs) rs.addEventListener('change', () => { S.settings.res = rs.value; radio('res', rs.value); applyGfx(); saveSettings(); });
  if (gs) gs.addEventListener('change', () => { S.settings.gfx = gs.value; radio('gfx', gs.value); applyGfx(); saveSettings(); });
  if (ts) ts.addEventListener('change', () => { S.settings.tactic = ts.value; saveSettings(); });
  if (fs) fs.addEventListener('change', () => { S.settings.formation = fs.value; saveSettings(); });
  const pz = $('pause'); if (pz && typeof MutationObserver !== 'undefined') new MutationObserver(() => { if (!pz.hidden) syncP(); }).observe(pz, { attributes: true, attributeFilter: ['hidden'] }); }

// tela limpa durante o jogo: esconde dicas, botões e números (fica o placar); tecla H ou no menu de pausa
function setClean(on, quiet) {
  S.settings.clean = !!on; document.body.classList.toggle('hud-clean', !!on);
  const c = document.getElementById('pClean'); if (c) c.checked = !!on;
  if (!quiet) { saveSettings(); feedback('TELA', on ? 'limpa · H mostra tudo de novo' : 'com todas as informações'); }
}
setClean(!!S.settings.clean, true);
{ const c = document.getElementById('pClean'); if (c) c.addEventListener('change', () => setClean(c.checked)); }
