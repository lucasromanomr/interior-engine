// Interior dos prédios do quarteirão: plantas que seguem o contorno de cada torre, com as janelas nos lugares da fachada, mobiliadas pelo gerador.
// Medidas em cm. x cresce para a direita e y para a frente (lado da rua de baixo), a partir do canto de trás à esquerda do prédio.
import { gera } from './gerador.js';
import { sorteio, TEMAS, FALTA, sala, ajustes, melhor, troca, gira, pisoDe, paredeDe } from './procedural.js';

// Cada ambiente: [id, nome, x0, y0, x1, y1, tipo, aberturas, ajustes]. Portas para o hall levam "!" no fim.
const VIRA = { n: 's', s: 'n', o: 'l', l: 'o' };
const espX = (l, W) => l.map(s => ({ ...s, x: W - s.x - s.w, t: vira(s.t, 'ol'), ab: troca(s.ab, (w, p) => w === 'o' || w === 'l' ? [VIRA[w], p] : [w, s.w - p]) }));
const espY = (l, D) => l.map(s => ({ ...s, y: D - s.y - s.d, t: vira(s.t, 'ns'), ab: troca(s.ab, (w, p) => w === 'n' || w === 's' ? [VIRA[w], p] : [w, s.d - p]) }));
// Sorteia os quartos de um apartamento, com no máximo um escritório
const sorteiaQ = (R, l = QUARTOS) => { let ja = false; return (m = l) => { const q = R.de(ja ? m.filter(x => x !== 'escritorio') : m); ja ||= q === 'escritorio'; return q; }; };
const vira = (t, eixo) => !t.w ? t : eixo.includes(t.w) ? { ...t, w: VIRA[t.w] } : t.em ? { ...t, em: t.max - t.em } : t;
const deita = l => gira(l).map(s => ({ ...s, t: s.t.w ? { ...s.t, w: { n: 'o', o: 'n', s: 'l', l: 's' }[s.t.w] } : s.t }));
const R4 = l => l.map(([id, nome, x0, y0, x1, y1, tipo, ab = [], t = {}]) => sala(id, nome, x0, y0, x1 - x0, y1 - y0, tipo, '', '', ab, t));
const desce = (l, dx, dy) => l.map(s => ({ ...s, x: s.x + dx, y: s.y + dy }));

const QUARTOS = ['casal', 'solteiro', 'infantil', 'irmaos', 'bebe', 'escritorio'], NOMES = { casal: 'Quarto de casal', solteiro: 'Quarto', infantil: 'Quarto infantil', irmaos: 'Quarto dos irmãos', bebe: 'Quarto de bebê', escritorio: 'Escritório' };

/* ---------- Torres em H: quatro apartamentos, um em cada canto ---------- */
// Um canto do prédio, com o vértice em 0,0 e o centro da torre em X,Y. c: largura da quina; r: recuo do meio da fachada.
function quina(X, Y, c, r, R) {
  const E = Y - 330, h = Y - 85, sq = sorteiaQ(R), q = sq();
  if (c < 650) return R4([
    ['sala', 'Sala', 5, 5, c - 5, 385, 'sala', [`s:${c - 70}:v:100`], { jantar: 4, sofa: 210 }],
    ['q1', NOMES[q], 5, 395, 445, 740, q, ['l:205:p:80']],
    ['cor', 'Corredor', 455, 395, c - 5, E, 'corredor'],
    ['suite', 'Suíte', c + 5, r + 5, X - 5, 470, 'casal', [`o:${432 - r - 5}:p:70`]],
    ['bs', 'Banheiro', c + 5, 480, c + 200, E, 'banheiro', ['o:45:p:76'], { pia: 78 }],
    ['bsu', 'Banheiro da suíte', c + 210, 480, X - 5, E, 'banheiro', [`n:${X - c - 265}:p:76`], { pia: 78 }],
    ['ent', 'Entrada', 455, E + 10, 590, h, 'corredor', ['n:60:v:96', 's:67:p:88!']],
    ['lav', 'Área de serviço', 600, E + 10, X - 225, h, 'lavanderia', ['o:60:p:76']],
    ['coz', 'Cozinha', 5, 750, 445, Y - 5, 'cozinha', [`l:${h - 750 - 60}:p:80`]]]);
  const tres = R.chance(.6), q3 = sq(['solteiro', 'escritorio', 'bebe']);
  return R4([
    ...(tres ? [['sala', 'Sala', 370, 5, c - 5, 385, 'sala', [`s:${655 - 370}:v:100`], { sofa: 180 }], ['q3', NOMES[q3], 5, 5, 360, 385, q3, ['l:330:p:80']]] : [['sala', 'Sala', 5, 5, c - 5, 385, 'sala', ['s:650:v:100'], { jantar: 6, sofa: 210 }]]),
    ['suite', 'Suíte', 5, 395, 385, 740, 'casal', ['l:285:p:80']], ['bsu', 'Banheiro da suíte', 395, 395, 585, 600, 'banheiro', ['o:55:p:76']], ['pas', 'Passagem', 395, 610, 585, 740, 'corredor'],
    ['cor', 'Corredor', 595, 395, c - 5, h, 'corredor', ['o:285:v:96', 's:60:p:88!']],
    ['q1', NOMES[q], c + 5, r + 5, X - 5, 480, q === 'casal' || q === 'irmaos' ? 'solteiro' : q, [`o:${437 - r - 5}:p:76`]],
    ['bs', 'Banheiro', c + 5, 490, X - 5, E, 'banheiro', ['o:45:p:76']],
    ['lav', 'Área de serviço', 5, 750, 195, Y - 5, 'lavanderia'], ['coz', 'Cozinha', 205, 750, 585, Y - 5, 'cozinha', ['o:60:p:76', `l:${h - 750 - 45}:p:80`]]]);
}
function emH(W, D, c, r, R, terreo) {
  const X = W / 2, Y = D / 2, hx = c < 650 ? 455 : 595, nucleo = [
    ['elev', 'Elevadores', X - 215, Y - 320, X + 215, Y - 85, 'elevs', ['s:215:v:300'], { w: 'n' }], ['escada', 'Escada', X - 215, Y + 85, X + 215, Y + 320, 'escadaria', ['n:42:p:70'], { w: 'l' }]];
  if (!terreo) return { comum: R4([['hall', 'Hall do andar', hx, Y - 75, W - hx, Y + 75, 'circula'], ...nucleo]), aptos: [0, 1, 2, 3].map(i => { let l = quina(X, Y, c, r, R); if (i & 1) l = espX(l, W); if (i & 2) l = espY(l, D); return l; }) };
  const a = X - X * .74 + 10, b = Y - (Y - r) * .74 + 10, d = X - 225;
  return { aptos: [], comum: R4([['hall', 'Hall de entrada', a, Y - 75, W - a, Y + 75, 'circula'], ...nucleo,
    ['port', 'Portaria', a, Y + 85, d, D - b, 'portaria', ['n:200:v:160', 's:240:b:200']], ['festas', 'Salão de festas', W - d, Y + 85, W - a, D - b, 'festas', ['n:250:p:90', 'l:250:b:200']], ['copa', 'Copa do salão', X - 215, Y + 330, X + 215, D - b, 'copa', ['l:130:p:80']],
    ['acad', 'Academia', a, b, d, Y - 85, 'academia', ['s:200:p:90', 'o:250:b:200']], ['vest', 'Vestiário', X - 215, b, X + 215, Y - 330, 'banheiro', ['o:130:p:80']], ['brinca', 'Brinquedoteca', W - d, b, W - a, Y - 85, 'brinca', ['s:250:p:90', 'l:250:b:200']]]) };
}

/* ---------- Torre azul: um apartamento na frente e um atrás, com o núcleo na lateral ---------- */
function azul(W, D, R, terreo) {
  const nucleo = [['elev', 'Elevadores', 5, 1125, 485, 1360, 'elevs', ['s:240:v:300'], { w: 'n', em: 295 }], ['escada', 'Escada', 5, 1760, 485, 1995, 'escadaria', ['n:42:p:70'], { w: 'l' }]];
  if (terreo) return { aptos: [], comum: R4([['hall', 'Hall de entrada', 5, 1370, 485, 1750, 'convivio'], ...nucleo, ['port', 'Portaria', 495, 1280, 1190, 1830, 'portaria', ['o:280:v:200', 's:135:v:200']], ['ent', 'Entrada', 495, 1840, 760, 2350, 'corredor', ['s:135:b:180']], ['brinca', 'Brinquedoteca', 770, 1840, 1265, 2350, 'brinca', ['o:120:p:90', 'l:250:b:200']], ['festas', 'Salão de festas', 515, 760, 1255, 1270, 'festas', ['s:370:p:90', 'n:370:b:240']], ['acad', 'Academia', 1200, 1280, 1550, 1830, 'academia', ['o:80:p:90', 'l:275:b:200']]]) };
  const V = ['casal', 'infantil', 'bebe', 'escritorio'], q1 = sorteiaQ(R), q2 = sorteiaQ(R), [a, b, c, d, e] = [q1(), q1(), q1(V), q2(), q2(V)], frente = R4([
    ['sala', 'Sala', 5, 5, 785, 400, 'sala', ['s:392:v:98'], { jantar: 6, sofa: 230 }], ['lav', 'Área de serviço', 5, 410, 335, 570, 'lavanderia', ['l:80:p:76']],
    ['q1', NOMES[a], 5, 580, 335, 910, a, ['l:60:p:80']], ['q2', NOMES[b], 5, 920, 335, 1250, b, ['l:270:p:80']], ['bs', 'Banheiro', 5, 1260, 335, 1430, 'banheiro', ['l:110:p:76']],
    ['cor', 'Corredor', 345, 410, 450, 1430, 'corredor'], ['ent', 'Entrada', 5, 1440, 450, 1635, 'corredor', ['n:392:v:98', 'o:100:p:88!']],
    ['coz', 'Cozinha', 460, 410, 785, 650, 'cozinha', ['o:120:p:80']], ['q3', NOMES[c], 460, 660, 785, 1030, c, ['o:60:p:80', 'l:260:b:180']],
    ['bsu', 'Banheiro da suíte', 460, 1040, 785, 1250, 'banheiro', ['s:260:p:76']], ['suite', 'Suíte', 460, 1260, 1065, 1635, 'casal', ['o:270:p:80']]]), tras = R4([
    ['sala', 'Sala', 5, 5, 755, 325, 'sala', ['s:370:v:84'], { jantar: 4, sofa: 210 }], ['coz', 'Cozinha', 430, 335, 755, 600, 'cozinha', ['o:130:p:80']], ['q1', NOMES[d], 5, 335, 320, 680, d, ['l:290:p:80']],
    ['lav', 'Área de serviço', 5, 690, 320, 880, 'lavanderia', ['l:95:p:76']], ['bs', 'Banheiro', 5, 890, 320, 1120, 'banheiro', ['l:170:p:76']], ['cor', 'Corredor', 330, 335, 420, 1120, 'corredor'],
    ['q3', NOMES[e], 430, 610, 755, 960, e, ['o:60:p:80', 'l:200:b:180']], ['bsu', 'Banheiro da suíte', 430, 970, 755, 1225, 'banheiro', ['s:260:p:76']], ['suite', 'Suíte', 430, 1235, 1045, 1565, 'casal', ['o:270:p:80']],
    ['intima', 'Sala íntima', -15, 1130, 420, 1565, 'convivio', ['n:390:v:84', 'o:320:p:88!']]]);
  return { comum: R4([['hall', 'Hall do andar', 5, 1370, 485, 1750, 'convivio'], ...nucleo]), aptos: [desce(espY(frente, D), 490, 0), desce(tras, 510, 0)] };
}

/* ---------- Prédio baixo: três apartamentos em volta da escada ---------- */
function baixo3(W, D, R, terreo) {
  const q = () => R.de(QUARTOS.slice(1)), [a, b, c, d] = [q(), q(), q(), q()], nucleo = [['hall', 'Hall do andar', 480, 630, 1020, 800, 'circula'], ['escada', 'Escada', 480, 810, 1020, 1045, 'escadaria', ['n:80:p:80'], { w: 'l' }]];
  const frente = R4([['sala', 'Sala', 375, 5, 1125, 365, 'sala', ['s:380:v:84', 's:165:v:140'], { jantar: 4, sofa: 210 }], ['q1', NOMES[a], 5, 5, 365, 365, a, ['l:310:p:80']], ['suite', 'Quarto de casal', 1135, 5, 1495, 365, 'casal', ['o:310:p:80']], ['coz', 'Cozinha', 380, 375, 700, 620, 'cozinha'], ['ent', 'Entrada', 710, 375, 800, 620, 'corredor', ['s:45:p:84!']], ['bs', 'Banheiro', 810, 375, 1120, 620, 'banheiro', ['o:60:p:76']]]);
  const lado = (q, s) => R4([['sala', 'Sala', 5, 1485, 745, 1845, 'sala', ['n:417:v:84'], { jantar: 4, sofa: 210 }], ['q1', NOMES[q], 5, 375, 365, 735, q, ['l:307:p:76']], ['suite', 'Quarto de casal', 5, 745, 365, 1105, 'casal', ['l:60:p:80']], ['coz', 'Cozinha', 5, 1115, 365, 1475, 'cozinha', ['l:180:p:80']], ['cor', 'Corredor', 375, 630, 470, 1475, 'corredor', ['l:85:p:84!']], ['bs', 'Banheiro', 480, 1055, 745, 1215, 'banheiro', ['o:80:p:76']], ['lav', 'Área de serviço', 480, 1225, 745, 1475, 'lavanderia', ['o:125:p:76']]]);
  const A = terreo ? R4([['port', 'Portaria', 375, 5, 1125, 620, 'portaria', ['n:375:p:100', 's:375:v:160']], ['brinca', 'Brinquedoteca', 5, 5, 365, 365, 'brinca', ['l:310:p:80']], ['cowork', 'Coworking', 1135, 5, 1495, 365, 'cowork', ['o:310:p:80']]]) : [];
  return { comum: espY([...R4(nucleo), ...A], D), aptos: [...(terreo ? [] : [frente]), lado(c), espX(lado(d), W)].map(l => espY(l, D)) };
}

/* ---------- Lâmina: dois apartamentos, um de cada lado do núcleo ---------- */
// As mesmas contas servem para qualquer largura. "largo" tem um corredor a mais e três ou quatro quartos.
function lamina(W, D, R, terreo, largo) {
  if (terreo) { const t = emH(W, D, 640, 0, R, true); if (D < 1500) t.comum = t.comum.filter(s => s.id !== 'copa'); return t; }
  const X = W / 2, Y = D / 2, E = Y - 330, C0 = X - 330, C1 = X - 225, a = E + 10, F = D - 5, nucleo = emH(W, D, 580, 0, R, false).comum.slice(1);
  const lado = () => {
    const sq = sorteiaQ(R), frente = [
      ['sala', 'Sala', 5, 5, X - 5, E, 'sala', [`s:${X - 283}:v:92`], { jantar: 6, sofa: 210 }], ['cor', 'Corredor', C0, a, C1, F, 'corredor', ['l:320:p:88!']],
      ['desp', 'Despensa', C1 + 10, Y + 330, X - 5, F, 'despensa', ['o:55:p:76']]];
    if (!largo) { const h = Math.round((F - a - 420) * .49), y = a + 410, q = sq(['solteiro', 'infantil', 'bebe', 'escritorio']); return R4([...frente,
      ['coz', 'Cozinha', 5, a, C0 - 10, a + 225, 'cozinha', [`l:110:p:80`]], ['lav', 'Área de serviço', 5, a + 235, C0 - 240, a + 400, 'lavanderia', [`n:${Math.round((C0 - 245) / 2)}:p:76`]], ['bs', 'Banheiro', C0 - 230, a + 235, C0 - 10, a + 400, 'banheiro', ['l:50:p:76']],
      ['q1', NOMES[q], 5, y, C0 - 10, y + h, q, ['l:52:p:80']], ['suite', 'Suíte', 205, y + h + 10, C0 - 10, F, 'casal', ['l:52:p:80']], ['bsu', 'Banheiro da suíte', 5, y + h + 10, 195, F, 'banheiro', ['l:52:p:76']]]); }
    const b = a + 260, y = b + 110, n = C0 > 1400 ? 4 : 3, w = (C0 - 5) / n, fim = F - 210, col = Array.from({ length: n }, (_, i) => [Math.round(5 + i * w), Math.round(5 + (i + 1) * w - 10)]), nomes = ['Suíte', 'Segunda suíte'];
    return R4([...frente, ['cor2', 'Corredor dos quartos', 5, b, C0 - 10, b + 100, 'corredor', ['l:50:v:86']],
      ['coz', 'Cozinha', C0 - 560, a, C0 - 10, a + 250, 'cozinha', ['l:125:p:80']], ['lav', 'Área de serviço', C0 - 830, a, C0 - 570, a + 250, 'lavanderia', ['s:200:p:76']],
      ...(C0 > 1400 ? [['bs', 'Banheiro', C0 - 1050, a, C0 - 840, a + 250, 'banheiro', ['s:105:p:76']], ['esc', 'Escritório', 5, a, C0 - 1060, a + 250, 'escritorio', ['s:60:p:80']]] : [['bs', 'Banheiro', 5, a, C0 - 840, a + 250, 'banheiro', ['s:105:p:76']]]),
      ...col.flatMap(([p, q], i) => { const t = i < 2 ? 'casal' : sq(['solteiro', 'infantil', 'irmaos', 'bebe']); return [['q' + (i + 1), i < 2 ? nomes[i] : NOMES[t], p, y, q, fim, t, ['n:60:p:80']], i < 2 ? ['bq' + (i + 1), i ? 'Banheiro da segunda suíte' : 'Banheiro da suíte', p, fim + 10, q, F, 'banheiro', ['n:60:p:76']] : ['cl' + (i + 1), 'Closet', p, fim + 10, q, F, 'closet', ['n:60:p:76']]]; })]);
  };
  return { comum: [...R4([['hall', 'Hall do andar', X - 215, Y - 75, X + 215, Y + 75, 'circula']]), ...nucleo], aptos: [lado(), espX(lado(), W)] };
}

/* ---------- Do contorno ao andar mobiliado ---------- */
const LADO = { n: 0, o: 90, s: 180, l: 270 };
// Põe nas paredes de fora as janelas que a fachada tem naquele ponto
function janelas(l, vaos) {
  for (const s of l) for (const v of vaos) {
    const vert = v.lado === 'n' || v.lado === 's', linha = v.lado === 'n' ? s.y : v.lado === 's' ? s.y + s.d : v.lado === 'o' ? s.x : s.x + s.w; if (Math.abs(linha - v.linha) > 22) continue;
    const a = Math.round(v.pos - (vert ? s.x : s.y)), m = vert ? s.w : s.d, w = Math.round(Math.min(v.w, 240, 2 * Math.min(a, m - a) - 8)); if (a < 0 || a > m || w < 56) continue;
    if (s.ab.some(t => { const [q, p, , g] = t.split(':'); return q === v.lado && Math.abs(p - a) < (parseInt(g) + w) / 2 + 6; })) continue;
    s.ab = [...s.ab, `${v.lado}:${a}:${v.h > 200 ? `b:${w}` : w < 100 ? `a:${w}:150` : `j:${w}`}`];
  } return l;
}
// B: prédio de quarteirao-dados.js; vaos: janelas da fachada; k: andar, 0 é o térreo. O mesmo código dá sempre o mesmo andar.
export function geraPiso(B, vaos, k, codigo) {
  const xs = B.p.map(q => q[0]), ys = B.p.map(q => q[1]), W = Math.round((Math.max(...xs) - Math.min(...xs)) * 100), D = Math.round((Math.max(...ys) - Math.min(...ys)) * 100), cod = `${codigo}/${B.id}/${k}`, R = sorteio(cod), f = B.planta; let P;
  if (f.tipo === 'azul') P = azul(W, D, R, !k); else if (f.tipo === 'baixo') P = baixo3(W, D, R, !k); else if (f.tipo === 'duo' || f.tipo === 'largo') P = lamina(W, D, R, !k, f.tipo === 'largo'); else if (f.deitada) { P = emH(D, W, f.c, f.r, R, !k); const m = l => espX(deita(l), W); P = { comum: m(P.comum), aptos: P.aptos.map(m) }; } else { P = emH(W, D, f.c, f.r, R, !k); if (f.virada) { const m = l => espY(l, D); P = { comum: m(P.comum), aptos: P.aptos.map(m) }; } }
  const salas = [], objetos = [], rel = [], portas = [], predioE = TEMAS[R.de(Object.keys(TEMAS))];
  const junta = (l, ap, est, externos) => {
    janelas(l, vaos); l = l.map(s => ({ ...s, ab: s.ab.map(t => t.replace('!', '')) })); const pre = ap ? 'a' + ap : 'n';
    const r = melhor(R => gera({ nome: 'Andar', H: 270, tema: est.tema, rnd: R, falta: FALTA.media, externos, salas: l.map(s => ({ ...s, piso: ['elevs', 'circula', 'portaria'].includes(s.tipo) ? 'marmore' : /escadaria|academia/.test(s.tipo) ? 'cimento' : pisoDe(s.tipo, est, R), parede: s.tipo === 'escadaria' ? 'cimento' : ap ? paredeDe(s.tipo, est, R) : est.paredes[1], t: { ...ajustes(s.tipo, s.w, s.d, est, R), ...s.t } })) }), `${cod}/${ap}`, 14);
    rel.push(...r.rel.filter(t => ap || t !== 'sem porta de entrada').map(t => (ap ? `apto ${ap}: ` : 'comum: ') + t));
    for (const s of r.casa.salas) salas.push({ ...s, id: pre + s.id, ap }); for (const o of r.casa.objetos) objetos.push({ ...o, id: pre + o.id, ...(o.sobre ? { sobre: pre + o.sobre } : { sala: pre + o.sala }) });
  };
  P.aptos.forEach(l => { for (const s of l) for (const t of s.ab) if (t.endsWith('!')) { const [w, p] = t.split(':'), x = w === 'o' ? s.x - 10 : w === 'l' ? s.x + s.w + 10 : s.x + +p, y = w === 'n' ? s.y - 10 : w === 's' ? s.y + s.d + 10 : s.y + +p, h = P.comum.find(c => x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.d); if (h) portas.push([h.id, (LADO[w] + 180) % 360, w === 'n' || w === 's' ? x - h.x : y - h.y, 90]); else rel.push(`${s.nome}: porta sem hall`); } });
  junta(P.comum, 0, predioE, portas); P.aptos.forEach((l, i) => junta(l, i + 1, TEMAS[R.de(Object.keys(TEMAS))], []));
  const fora = salas.filter(s => [[1, 1], [s.largura - 1, 1], [1, s.profundidade - 1], [s.largura - 1, s.profundidade - 1]].some(([a, b]) => !dentro([Math.min(...xs) + (s.x + a) / 100, Math.max(...ys) - (s.y + b) / 100], B.p))); for (const s of fora) rel.push(`${s.nome} passa do contorno`);
  return { rel, aptos: P.aptos.length, estado: { versao: 3, estilo: 'atlas', nome: B.nome, comodo: { largura: 1000, profundidade: 1000, altura: 270, piso: 'carvalho', parede: 'claro' }, salas, objetos, predio: { tipos: [{ nome: B.nome, terreo: !k }], pilha: [0], andar: 0 } } };
}
function dentro([x, y], p) { let d = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [a, b] = p[i], [c, e] = p[j]; if ((b > y) !== (e > y) && x < (c - a) * (y - b) / (e - b) + a) d = !d; } return d; }
