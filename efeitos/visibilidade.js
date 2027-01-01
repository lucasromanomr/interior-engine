// O que a câmera vê: descarta o que está fora do quadro, o que ficou menor que um ponto da tela e, na terceira pessoa, o que os prédios tapam.
// Quem só saiu da vista da câmera continua no mapa de sombra: a sombra tem a própria lista, a do quadro da luz.
//
// Vista é a conta, em coordenadas do quarteirão (as de S.mundo, com x, altura, z = -y). bairro.js usa a mesma classe, com ou sem os efeitos.
// Os outros módulos usam F.visivel, com os valores do último quadro desenhado:
//   F.visivel.olho              posição da câmera nas coordenadas do quarteirão (S.mundo gira e anda quando o jogador entra nos eixos de uma torre)
//   F.visivel.eu                posição do jogador nas mesmas coordenadas, ou null fora do jogo
//   F.visivel.local(v, para)    leva um ponto da cena (J.pos, por exemplo) para as coordenadas do quarteirão
//   F.visivel.cena(v, para)     o contrário
//   F.visivel.longe             metros do jogador, ou do que a câmera ortográfica mostra, até a borda do quarteirão; 0 dentro dele
//   F.visivel.ativo             o quarteirão está à vista e perto o bastante para os efeitos locais valerem a pena
//   F.visivel.chao              o mesmo, só para o que anda no chão: nenhum prédio tapa o quarteirão inteiro até 6 m de altura
//   F.visivel.ponto(x, y, z)    pontos da tela por metro naquele lugar: serve para escolher detalhe e ritmo de atualização
//   F.visivel.esfera(x, y, z, r)  a esfera toca o que a câmera enquadra?
//   F.visivel.projeta(x, y, z, r, luz)  a sombra da esfera pode cair à vista? luz: direção do sol, para cima, em coordenadas da cena.
//                               Só vale para mapas de sombra refeitos a cada quadro: um mapa guardado precisa de tudo o que o quadro da luz alcança.
import * as T from 'three';
import { recorta, PISO } from '../quarteirao.js';

const COL = 1024, VOLTA = Math.PI * 2, ALCANCE = 260, TRECHO = 8;
const dist2 = (x, z) => Math.sqrt(x * x + z * z);

// Um prédio visto de cima, usado para tapar o que está atrás. p: contorno em metros (x, z), em qualquer sentido. Vai do chão até topo.
export function tapume(p, topo, aceso = null) {
  let area = 0; p.forEach(([x, z], i) => { const [a, b] = p[(i + 1) % p.length]; area += x * b - a * z; }); if (area > 0) p = p.slice().reverse();
  const e = []; let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; p.forEach(([x, z], i) => {
    const [a, b] = p[(i + 1) % p.length], L = dist2(a - x, b - z), n = Math.max(1, Math.ceil(L / TRECHO)); x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); if (L < .01) return;
    for (let k = 0; k < n; k++) { const f = k / n, g = (k + 1) / n; e.push(x + (a - x) * f, z + (b - z) * f, x + (a - x) * g, z + (b - z) * g, -(b - z) / L, (a - x) / L); }      // as duas últimas: normal para fora
  });
  return { e: new Float32Array(e), n: e.length / 6, topo, y0: 0, y1: topo, x0, z0, x1, z1, aceso };
}

export class Vista {
  constructor() {
    this.pv = new T.Matrix4(); this.inv = new T.Matrix4(); this.olho = new T.Vector3(); this.pl = new Float64Array(24); this.hor = new Float32Array(COL); this.C = new Float32Array(COL + 1); this.N = new Float32Array(COL + 1); for (let i = 0; i <= COL; i++) { const a = (i / COL - .5) * VOLTA; this.C[i] = Math.cos(a); this.N[i] = Math.sin(a); }
    this.tapumes = []; this.cresce(2048); this.campo = false; this.escala = 1; this.ligada = true; this.ocultos = 0;
  }
  cresce(n) { this.chaves = new Float64Array(n); this.lados = new Float64Array(n); this.g = new Float32Array(n * 6); this.cap = n; }
  // Câmera nova. mundo: o grupo que dá os eixos. alto: altura da tela em pontos.
  poe(cam, mundo, alto) {
    const e = this.pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).multiply(mundo.matrixWorld).elements, p = this.pl; this.campo = !!cam.isPerspectiveCamera; this.escala = cam.projectionMatrix.elements[5] * alto / 2;
    this.olho.setFromMatrixPosition(cam.matrixWorld).applyMatrix4(this.inv.copy(mundo.matrixWorld).invert());
    for (let i = 0; i < 6; i++) { const s = i & 1 ? 1 : -1, c = i >> 1, a = e[3] + s * e[c], b = e[7] + s * e[4 + c], d = e[11] + s * e[8 + c], w = e[15] + s * e[12 + c], l = Math.sqrt(a * a + b * b + d * d); p[i * 4] = a / l; p[i * 4 + 1] = b / l; p[i * 4 + 2] = d / l; p[i * 4 + 3] = w / l; }
  }
  // Os blocos fixos do quarteirão também entram no Bairro. No interior
  // isométrico, selecione uma vizinhança e teste só ela a cada passo.
  estaticos(itens, dentro, dono = this) {
    if (this.campo || !dentro) { dono.recorte = null; return itens; }
    const c = dono.recorte, e = this.pv.elements;
    if (c && c.itens === itens && c.id === dentro.id && c.k === dentro.k &&
        this.olho.distanceToSquared(c.olho) <= 16 && c.base.every((x, i) => Math.abs(x - e[i]) < 1e-9)) return c.lista;
    const lista = [];
    for (const it of itens) { it.visto = false; if (this.caixa(it, 5)) lista.push(it); }
    dono.recorte = { itens, id: dentro.id, k: dentro.k, base: e.slice(0, 12), olho: this.olho.clone(), lista };
    return lista;
  }
  caixa(b, margem = 0) { const p = this.pl; for (let i = 0; i < 24; i += 4) { const x = p[i], y = p[i + 1], z = p[i + 2]; if (x * (x > 0 ? b.x1 : b.x0) + y * (y > 0 ? b.y1 : b.y0) + z * (z > 0 ? b.z1 : b.z0) + p[i + 3] < -margem) return false; } return true; }
  esfera(x, y, z, r) { const p = this.pl; for (let i = 0; i < 24; i += 4) if (p[i] * x + p[i + 1] * y + p[i + 2] * z + p[i + 3] < -r) return false; return true; }
  // A esfera arrastada de a até b: fora só se as duas pontas estão do lado de fora do mesmo plano
  rastro(x, y, z, X, Y, Z, r) { const p = this.pl; for (let i = 0; i < 24; i += 4) { const d = p[i + 3] + r; if (p[i] * x + p[i + 1] * y + p[i + 2] * z + d < 0 && p[i] * X + p[i + 1] * Y + p[i + 2] * Z + d < 0) return false; } return true; }
  // Pontos da tela por metro na parte mais perto da caixa
  ponto(b) { if (!this.campo) return this.escala; const o = this.olho, x = Math.max(b.x0 - o.x, 0, o.x - b.x1), y = Math.max(b.y0 - o.y, 0, o.y - b.y1), z = Math.max(b.z0 - o.z, 0, o.z - b.z1); return this.escala / Math.max(.1, Math.sqrt(x * x + y * y + z * z)); }

  /* Oclusão. Os prédios são prismas em pé no chão, e o chão é plano. Então basta uma linha do horizonte em volta da câmera: para cada uma de
     1024 direções, a inclinação até onde os prédios já tapam. Andando de perto para longe, um objeto some se em todas as direções dele o topo
     fica abaixo da linha dos prédios que estão inteiros na frente. É refeito do zero a cada quadro, só com a geometria: não pisca nem atrasa.
     l: objetos { x0, z0, x1, z1, y1, visto }, os n primeiros. Deixa visto = false em quem está tapado e a lista em ordem, de perto para longe. */
  tapa(l, n) {
    const { x: ox, y: oy, z: oz } = this.olho, h = this.hor, C = this.C, S = this.N, g = this.g, q = this.chaves, w = this.lados, RAD = COL / VOLTA; h.fill(-1e9); this.ocultos = 0;
    for (let i = 0; i < n; i++) { const b = l[i], x = Math.max(b.x0 - ox, 0, ox - b.x1), z = Math.max(b.z0 - oz, 0, oz - b.z1); b.d = dist2(x, z); q[i] = Math.round(b.d * 1000) * 16384 + i; } const ordem = q.subarray(0, n).sort();
    let m = 0; if (this.ligada && this.campo) for (const t of this.tapumes) {
      const x = Math.max(t.x0 - ox, 0, ox - t.x1), z = Math.max(t.z0 - oz, 0, oz - t.z1); if (x * x + z * z > ALCANCE * ALCANCE || t.aceso && !t.aceso.visible || t.oculto || !this.caixa(t)) continue; const e = t.e, k = t.n, frente = i => e[i * 6 + 4] * (ox - e[i * 6]) + e[i * 6 + 5] * (oz - e[i * 6 + 1]) > .05;
      for (let i = 0, f = frente(k - 1), a = frente(0); i < k; i++) {
        const s = i + 1 < k ? frente(i + 1) : frente(0); if (a && m < this.cap) {
          const o = i * 6, ax = e[o] - ox, az = e[o + 1] - oz, bx = e[o + 2] - ox, bz = e[o + 3] - oz, c0 = (Math.atan2(az, ax) / VOLTA + .5) * COL; let c1 = (Math.atan2(bz, bx) / VOLTA + .5) * COL; if (c1 - c0 > COL / 2) c1 -= COL; else if (c0 - c1 > COL / 2) c1 += COL;
          // o canto dividido com a parede vizinha conta inteiro; a ponta do prédio, não
          const sobe = c1 > c0, lo = sobe ? f ? Math.floor(c0) : Math.ceil(c0) : s ? Math.floor(c1) : Math.ceil(c1), hi = sobe ? s ? Math.ceil(c1) : Math.floor(c1) : f ? Math.ceil(c0) : Math.floor(c0), j = m * 6;
          if (hi > lo) { g[j] = lo; g[j + 1] = hi; g[j + 2] = e[o + 4]; g[j + 3] = e[o + 5]; g[j + 4] = ax * e[o + 4] + az * e[o + 5]; g[j + 5] = t.topo - oy; w[m] = Math.round(Math.max(dist2(ax, az), dist2(bx, bz)) * 1000) * 16384 + m; m++; }
        } f = a; a = s;
      }
    }
    const lados = w.subarray(0, m).sort(); let v = 0; for (let i = 0; i < n; i++) {
      const b = l[ordem[i] % 16384]; while (v < m && lados[v] < ordem[i]) {
        const j = lados[v++] % 16384 * 6, lo = g[j], hi = g[j + 1], nx = g[j + 2], nz = g[j + 3], c = g[j + 4], y = g[j + 5]; let a = (lo % COL + COL) % COL, d0 = c / Math.min(-1e-4, nx * C[a] + nz * S[a]);
        for (let k = lo; k < hi; k++) { const d1 = c / Math.min(-1e-4, nx * C[a + 1] + nz * S[a + 1]), r = y / (y > 0 ? Math.max(d0, d1) : Math.min(d0, d1)); if (r > h[a]) h[a] = r; d0 = d1; if (++a === COL) a = 0; }
      }
      b.visto = true; if (!v || b.d < 1) continue;
      // os dois cantos que fazem o contorno do objeto, vistos daqui
      const px = ox < b.x0 ? -1 : ox > b.x1 ? 1 : 0, pz = oz < b.z0 ? -1 : oz > b.z1 ? 1 : 0, nx = px < 0 ? b.x0 : b.x1, nz = pz < 0 ? b.z0 : b.z1, fx = px < 0 ? b.x1 : b.x0, fz = pz < 0 ? b.z1 : b.z0;
      let c0 = Math.atan2((px ? pz ? nz : b.z0 : nz) - oz, (px ? pz ? fx : nx : b.x0) - ox) * RAD + COL / 2, c1 = Math.atan2((px ? pz ? fz : b.z1 : nz) - oz, (px ? nx : b.x1) - ox) * RAD + COL / 2; if (c1 - c0 > COL / 2) c1 -= COL; else if (c0 - c1 > COL / 2) c1 += COL; if (c0 > c1) { const t = c0; c0 = c1; c1 = t; }
      const alto = b.y1 + .3 - oy, r = alto > 0 ? alto / b.d : alto / dist2(Math.max(ox - b.x0, b.x1 - ox), Math.max(oz - b.z0, b.z1 - oz)); let a = (Math.floor(c0) % COL + COL) % COL, livre = false; for (let k = Math.floor(c0); k <= c1; k++) { if (h[a] < r) { livre = true; break; } if (++a === COL) a = 0; } if (!livre) { b.visto = false; this.ocultos++; }
    } return ordem;
  }
}

export function cria(F) {
  const { S, Q } = F, BASE = T.Object3D.prototype, { mundo } = S, propria = new Vista(), v = new T.Vector3(), w = new T.Vector3(), m = new T.Matrix4(), rel = new T.Matrix4(), caixa = new T.Box3(), presos = new WeakSet();
  let itens = [], tapumes = [], dona = null, velho = true, postas = false;
  const vista = () => S.bairro?.vista || propria, lados = k => Q.guia.map(p => p[k]), baixa = { x0: Math.min(...lados(0)) - 12, y0: -1, z0: -Math.max(...lados(1)) - 12, x1: Math.max(...lados(0)) + 12, y1: 6, z1: -Math.min(...lados(1)) + 12, visto: true, d: 0 }, alta = { ...baixa, y1: 75 }, eu = new T.Vector3();
  const visivel = F.visivel = {
    get vista() { return vista(); },
    olho: new T.Vector3(), eu: null, longe: 0, ativo: true, chao: true,
    local: (p, para = new T.Vector3()) => para.copy(p).applyMatrix4(m.copy(mundo.matrixWorld).invert()), cena: (p, para = new T.Vector3()) => para.copy(p).applyMatrix4(mundo.matrixWorld),
    ponto(x, y, z) { const V = vista(), o = V.olho; return V.campo ? V.escala / Math.max(.1, Math.hypot(x - o.x, y - o.y, z - o.z)) : V.escala; }, esfera: (x, y, z, r) => vista().esfera(x, y, z, r),
    projeta(x, y, z, r, luz) { const d = v.copy(luz).transformDirection(m.copy(mundo.matrixWorld).invert()), t = Math.max(0, y + r) / Math.max(.05, d.y); return vista().rastro(x, y, z, x - d.x * t, y - d.y * t, z - d.z * t, r); }
  };

  /* ---------- Matrizes: nada do que é fixo é recalculado ---------- */
  // S.mundo só anda em poeQuadro, que pede a conta com force = true. Um grupo com matrixAutoUpdate obriga todos os filhos a refazer a conta a cada quadro.
  S.cena.matrixAutoUpdate = mundo.matrixAutoUpdate = F.grupo.matrixAutoUpdate = false; mundo.updateMatrixWorld = function (force) { if (force) this.updateMatrix(); BASE.updateMatrixWorld.call(this, force); };
  function prende(g) {
    let movel = false; g.traverse(o => { if (o.userData.portao) movel = true; else { o.updateMatrix(); o.matrixAutoUpdate = false; } }); g.updateMatrixWorld(true); if (movel || presos.has(g)) return;      // o jogo abre os portões
    presos.add(g); if (!Object.hasOwn(g, 'updateMatrixWorld')) g.updateMatrixWorld = function (force) { if (force) BASE.updateMatrixWorld.call(this, true); };
  }

  /* ---------- O que pode ser descartado ---------- */
  const FIXOS = ['fundidos', 'vegetacao', 'cenario'];
  function refaz() {
    velho = false; descobre(); mundo.updateMatrixWorld(true); const grupos = [...S.fixos, ...S.predios.values()].filter(g => !g.userData.id?.startsWith('t')), fixos = F.grupo.children.filter(g => FIXOS.includes(g.name)); grupos.push(...fixos); m.copy(mundo.matrixWorld).invert(); const volta = m.clone(); itens = [];
    for (const g of grupos) { prende(g); g.traverse(o => {
      if (!o.isMesh || o.userData.portao || !o.frustumCulled || !o.isInstancedMesh && Object.hasOwn(o, 'boundingSphere')) return;      // boundingSphere própria: peça que a fusão já aposentou
      if (o.userData.caixa) caixa.copy(o.userData.caixa).expandByScalar(2); else if (o.isInstancedMesh) { const n = o.count; o.count = o.instanceMatrix.count; o.computeBoundingBox(); o.count = n; caixa.copy(o.boundingBox).expandByScalar(.3); } else { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); caixa.copy(o.geometry.boundingBox).expandByScalar(.1); }
      caixa.applyMatrix4(rel.multiplyMatrices(volta, o.matrixWorld)); const { min: a, max: b } = caixa; if (a.x <= b.x) itens.push({ x0: a.x, y0: a.y, z0: a.z, x1: b.x, y1: b.y, z1: b.z, d: 0, visto: true, o, mascara: 1 });
    }); }
    if (dona) dona.tapumes = dona.tapumes.filter(t => !tapumes.includes(t)); dona = vista(); const c = p => p.map(([x, y]) => [x, -y]);
    tapumes = [...Q.predios.map(B => [B.id, B.baixo ? B.p : recorta(B.p, .74)]), ...Q.baixos.map(b => [b.id, [[b.c[0], b.c[1]], [b.c[2], b.c[1]], [b.c[2], b.c[3]], [b.c[0], b.c[3]]], PISO + b.h])].map(([id, p, h]) => { const g = S.predios.get(id), t = tapume(c(p), h || g.userData.topo - 6, g); t.id = id; return t; }); dona.tapumes.push(...tapumes);
    const l = [...itens, baixa, alta]; if (S.bairro) S.bairro.extras = l; else { propria.itens = l; propria.fila = new Array(l.length); if (l.length > propria.cap) propria.cresce(l.length); }
  }
  // Fora do bairro, a mesma conta que bairro.js faz antes de desenhar
  function confere(cam) {
    const V = propria, f = V.fila; V.poe(cam, mundo, S.canvas.clientHeight || 1); let n = 0; for (const e of V.estaticos(V.itens, S.dentro)) { e.visto = false; if (V.caixa(e)) f[n++] = e; } if (V.campo) V.tapa(f, n); else for (let i = 0; i < n; i++) f[i].visto = true;
  }
  // Quem está tapado sai só da vista da câmera: a camada volta antes de o mapa de sombra ser desenhado, e .visible continua com quem já o usa
  function cobre() { descobre(); for (const e of itens) if (!e.visto) { e.mascara = e.o.layers.mask; e.o.layers.mask = 0; } postas = true; }
  function descobre() { if (!postas) return; postas = false; for (const e of itens) if (!e.visto) e.o.layers.mask = e.mascara; }
  const fim = new T.Object3D(); fim.isLOD = fim.autoUpdate = true; fim.update = descobre; fim.name = 'fim-da-vista'; S.cena.add(fim);      // o three chama update() de um LOD enquanto monta a lista do que desenhar; este vem depois do mundo

  const antes = S.cena.onBeforeRender; S.cena.onBeforeRender = function (r, c, cam, ...alvo) {
    const nossa = cam === S.cam && !velho; if (nossa) {
      if (!S.bairro) confere(cam); const V = vista(), J = F.jogo(); visivel.olho.copy(V.olho); visivel.eu = J ? visivel.local(J.pos, eu) : null; visivel.ativo = alta.visto && V.ponto(alta) > 1.2; visivel.chao = baixa.visto && visivel.ativo;
      const o = visivel.eu || (V.campo ? V.olho : null); visivel.longe = o ? Math.hypot(Math.max(alta.x0 - o.x, 0, o.x - alta.x1), Math.max(alta.z0 - o.z, 0, o.z - alta.z1)) : visivel.ativo ? 0 : 1e3;
    } else S.bairro?.tudoLigado();
    antes.call(this, r, c, cam, ...alvo); if (nossa && alvo.length && F.nivel) cobre(); else descobre();      // sem alvo é só a compilação dos shaders
  };
  return {
    atualizaCaixas() { velho = true; },
    refez() { velho = true; S.bairro?.veste(); }, nivel() { velho = true; S.bairro?.veste(); },
    passo() { if (velho || dona !== vista()) refaz(); const id = S.dentro?.id; for (const t of tapumes) t.oculto = t.id !== undefined && t.id === id; }      // o prédio aberto está cortado: não tapa nada
  };
}
