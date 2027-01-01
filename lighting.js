// A planta em metros já vem no referencial do andar. Um texel a cada
// 20 cm guarda a entrada de luz pelas janelas e o alcance das luminárias.
// A passagem do dia muda só os pesos no shader. Um clique só altera o
// canal de luz elétrica daquele cômodo. Nenhum ponto cria mapa de sombra.
import * as T from 'three';
import { MODULOS } from './modulos.js';

export function iluminaAndar(A, chave, memoria) {
  const salas = new Map(A.salas.map(s => [s.id, {
    sala: s, teto: [], janelas: [], chave: chave + '/' + s.id, amostras: []
  }]));
  for (const i of A.infos) {
    const c = salas.get(i.o.sala);
    if (!c) continue;
    if (MODULOS[i.o.modulo].apoio === 'teto' && i.acao === 'luz') c.teto.push(i);
    if (/^(janela|porta-vidro)/.test(i.o.modulo)) c.janelas.push(i);
  }
  const x0 = A.ox - 1, z0 = A.oz - 1;
  const w = Math.ceil((Math.max(...A.salas.map(s => s.r[2])) - x0 + 1) * 5);
  const h = Math.ceil((Math.max(...A.salas.map(s => s.r[3])) - z0 + 1) * 5);
  const dados = new Uint8Array(w * h * 4);
  const textura = new T.DataTexture(dados, w, h);
  textura.magFilter = textura.minFilter = T.LinearFilter;
  const uv = new T.Vector4(x0, z0, 5 / w, 5 / h);
  function ajusta(c, valor) {
    c.nivel = valor;
    for (let i = 0; i < c.amostras.length; i += 2) dados[c.amostras[i]] = Math.round(valor * c.amostras[i + 1]);
    textura.needsUpdate = true;
  }
  function muda(c, valor) { memoria.set(c.chave, valor); ajusta(c, valor); }
  for (const c of salas.values()) {
    const [x, z, a, b] = c.sala.r;
    // Andares antigos e espaços sem teto livre usam um ponto embutido.
    if (!c.teto.length) c.teto.push({ X: (x + a) / 2, Z: (z + b) / 2, Y: A.y + 2.5, H: .1 });
    const tipo = c.sala.nome;
    c.cor = /cozinha|banheiro|serviço|escritório/i.test(tipo) ? '#fff1d9' : '#ffd599';
    c.potencia = Math.min(26, Math.max(9, (a - x) * (b - z) * 1.45 / c.teto.length));
    for (let j = Math.ceil((z - z0) * 5 - .5); j < (b - z0) * 5 - .5; j++) {
      for (let i = Math.ceil((x - x0) * 5 - .5); i < (a - x0) * 5 - .5; i++) {
        const X = x0 + (i + .5) / 5, Z = z0 + (j + .5) / 5, k = 4 * (i + j * w);
        let dia = 0, luz = 0;
        for (const f of c.janelas) {
          const dx = Math.abs(X - f.X), dz = Math.abs(Z - f.Z);
          const d = f.o.giro % 180 ? dx : dz, lateral = Math.max(0, (f.o.giro % 180 ? dz : dx) - f.L / 2);
          dia = Math.max(dia, Math.min(1, f.L * f.H / 1.8) / (1 + .32 * d * d + 1.6 * lateral * lateral));
        }
        for (const f of c.teto) luz = Math.max(luz, 1 / (1 + .28 * ((X - f.X) ** 2 + (Z - f.Z) ** 2)));
        dados[k] = Math.round(255 * dia);
        c.amostras.push(k + 1, 255 * luz);
      }
    }
    ajusta(c, memoria.get(c.chave) ?? (c.sala.ap === 0 ? .5 : 0));
  }
  return { salas, textura, uv, muda };
}
