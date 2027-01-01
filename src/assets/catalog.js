// Kit catalog. Dimensions are in centimeters, with the origin at the center of the base and +z forward.
import * as T from 'three';
import { RoundedBoxGeometry } from '../../vendor/RoundedBoxGeometry.js';
import { ACABAMENTOS, LEDS } from './styles.js';
import { moveis, AMBIENTES } from './furniture.js';
import { carregar, criarAtlas, acabamentos } from './atlas.js';
import { getStyle } from '../rendering/materials/style-materials.js';
import {
  addBox as caixa,
  addCylinder as cilindro,
  addLeaf as folha,
  addMesh as malha,
  toMeters as cm,
} from '../rendering/mesh-primitives.js';

export {
  getStyle as estiloAtual,
  setStyle as usarEstilo,
  material,
} from '../rendering/materials/style-materials.js';
export { batchMeshes as compacta } from '../rendering/mesh-batching.js';
export {
  buildRoom as criarComodo,
  setWallHeight as alturaParede,
  clippedSegmentLength as trecho,
  occludedFloorArea as sombraDe,
  WALL_EDGES as LADOS,
  findOccludingWalls as paredesNaFrente,
  isFacadeOccluding as fachadaNaFrente,
  Muros,
  wallAt as muroEm,
} from '../rendering/walls.js';

// Generic first-version modules are hidden from the catalog but remain available for saved rooms.
export const MODULOS = {
  bancada: {
    nome: 'Bancada',
    apoio: 'piso',
    superficie: true,
    medidas: { largura: 150, profundidade: 50, altura: 78 },
    limites: { largura: [50, 300], profundidade: [40, 80], altura: [60, 110] },
    materiais: { tampo: ['Tampo', 'grafite'], frente: ['Frentes', 'petroleo'] },
    criar(g, { largura: L, profundidade: P, altura: A }, m) {
      caixa(g, L - 4, 8, P - 8, 0, 0, -2, 'grafite', 0);
      caixa(g, L, A - 12, P - 3, 0, 8, -1.5, m.frente, 0.4);
      caixa(g, L, 4, P, 0, A - 4, 0, m.tampo);
      const n = Math.max(1, Math.round(L / 50)),
        w = L / n,
        h = A - 14;
      for (let i = 0; i < n; i++) {
        const x = -L / 2 + w * (i + 0.5),
          k = i % 2 ? 1 : 3;
        for (let j = 0; j < k; j++) {
          const y = 9 + (h * j) / k;
          caixa(g, w - 1.2, h / k - 1.2, 2, x, y, P / 2 - 2, m.frente, 0.7);
          caixa(g, Math.min(22, w * 0.5), 1.4, 1.6, x, y + h / k - 5.5, P / 2 - 0.8, 'bronze', 0);
        }
      }
    },
  },
  aereo: {
    nome: 'Aéreo',
    apoio: 'parede',
    elevacao: 150,
    medidas: { largura: 80, profundidade: 40, altura: 42 },
    limites: { largura: [40, 240], profundidade: [25, 50], altura: [25, 80] },
    materiais: { frente: ['Frentes', 'petroleo'], led: ['LED', 'ledAzul', LEDS] },
    criar(g, { largura: L, profundidade: P, altura: A }, m) {
      caixa(g, L, A - 1, P - 2, 0, 1, -1, m.frente, 0.4);
      const n = Math.max(1, Math.round(L / 45)),
        w = L / n;
      for (let i = 0; i < n; i++) {
        const x = -L / 2 + w * (i + 0.5);
        caixa(g, w - 1, A - 2, 2, x, 1.5, P / 2 - 1, m.frente, 0.7);
        caixa(g, Math.min(16, w * 0.4), 1.2, 1.2, x, 4, P / 2 + 0.1, 'bronze', 0);
      }
      caixa(g, L - 6, 1.2, 2.4, 0, 0, P / 2 - 6, m.led, 0);
      caixa(g, L - 6, 1.2, 2.4, 0, 0, -P / 2 + 4, m.led, 0);
    },
  },
  mesa: {
    nome: 'Mesa elétrica',
    apoio: 'piso',
    superficie: true,
    medidas: { largura: 140, profundidade: 70, altura: 74 },
    limites: { largura: [90, 200], profundidade: [55, 90], altura: [65, 96] },
    materiais: { tampo: ['Tampo', 'nogueira'], base: ['Estrutura', 'grafite'] },
    caixas: ({ largura: L, profundidade: P, altura: A }) => [
      [-L / 2, L / 2, A - 9, A, -P / 2, P / 2],
      [-L / 2 + 8, -L / 2 + 18, 0, A, -P / 2, P / 2],
      [L / 2 - 18, L / 2 - 8, 0, A, -P / 2, P / 2],
    ],
    criar(g, { largura: L, profundidade: P, altura: A }, m) {
      caixa(g, L, 3.5, P, 0, A - 3.5, 0, m.tampo);
      caixa(g, L - 30, 4, 6, 0, A - 7.5, -4, m.base, 0);
      for (const s of [-1, 1]) {
        const x = s * (L / 2 - 13);
        caixa(g, 8, 3, P - 6, x, 0, 0, m.base, 0.8);
        caixa(g, 7, 36, 9, x, 3, -4, m.base, 0.6);
        caixa(g, 5, A - 42, 6.5, x, 38, -4, 'bronze', 0.4);
        caixa(g, 6, 3, P - 14, x, A - 6.5, 0, m.base, 0);
      }
      caixa(g, 11, 2, 5, L / 2 - 28, A - 5.5, P / 2 - 3, 'fume', 0);
    },
  },
  cadeira: {
    nome: 'Cadeira',
    apoio: 'piso',
    medidas: { largura: 62, profundidade: 62, altura: 112 },
    materiais: { tecido: ['Tecido', 'marsala'] },
    caixas: () => [
      [-29, 29, 0, 54, -29, 30],
      [-25, 25, 48, 112, -31, -14],
    ],
    criar(g, d, m) {
      for (let i = 0; i < 5; i++) {
        const a = i * Math.PI * 0.4,
          o = caixa(g, 4.5, 3.5, 27, Math.sin(a) * 14, 6, Math.cos(a) * 14, 'grafite', 0.6);
        o.rotation.y = a;
        const r = cilindro(g, 3, 3, 4, Math.sin(a) * 26, 1, Math.cos(a) * 26, 'fume', 10);
        r.rotation.set(Math.PI / 2, 0, a);
      }
      cilindro(g, 2.6, 3.4, 33, 0, 9, 0, 'bronze', 12);
      caixa(g, 50, 9, 48, 0, 42, 2, m.tecido, 3.5);
      const e = caixa(g, 46, 54, 8, 0, 54, -24, m.tecido, 3.5);
      e.rotation.x = -0.1;
      const t = caixa(g, 26, 11, 7, 0, 100, -27, m.tecido, 3);
      t.rotation.x = -0.1;
      caixa(g, 8, 30, 4, 0, 40, -28, 'grafite', 0.6);
      for (const s of [-1, 1]) {
        caixa(g, 4, 17, 5, s * 27, 44, -2, 'grafite', 0.6);
        caixa(g, 7, 3, 27, s * 27, 60, 2, 'grafite', 1.2);
      }
    },
  },
  monitor: {
    nome: 'Monitor',
    apoio: 'superficie',
    medidas: { largura: 62, profundidade: 20, altura: 47 },
    materiais: { corpo: ['Corpo', 'grafite'] },
    criar(g, d, m) {
      caixa(g, 24, 1.5, 18, 0, 0, 0, m.corpo, 0.5);
      caixa(g, 5, 28, 3, 0, 1, -5, m.corpo, 0.5);
      caixa(g, 62, 36, 3.5, 0, 11, -1, m.corpo, 1);
      caixa(g, 59, 32.5, 0.5, 0, 12.8, 0.9, 'tela', 0);
      for (const [w, x, y] of [
        [24, -14, 38],
        [34, -9, 33],
        [18, -17, 28],
        [28, -12, 23],
      ])
        caixa(g, w, 1.6, 0.3, x, y, 1.2, 'telaClara', 0);
      caixa(g, 14, 18, 0.3, 18, 21, 1.2, 'telaClara', 0);
    },
  },
  planta: {
    nome: 'Planta',
    apoio: 'superficie',
    medidas: { largura: 26, profundidade: 26, altura: 42 },
    materiais: { vaso: ['Vaso', 'claro'] },
    criar(g, d, m) {
      cilindro(g, 8, 6, 13, 0, 0, 0, m.vaso, 20);
      cilindro(g, 7, 7, 0.6, 0, 12.6, 0, 'nogueira', 16);
      for (let i = 0; i < 15; i++) {
        const f = folha(g, 20 + ((i * 7) % 9), 7, i * 2.4, 0.25 + (i % 5) * 0.17);
        f.position.y = cm(12.5);
      }
    },
  },
};
for (const m of Object.values(MODULOS))
  for (const s of Object.values(m.materiais)) s[2] ||= ACABAMENTOS;

for (const x of Object.values(MODULOS)) x.oculto = true;
// Register room categories after the legacy modules.
Object.assign(MODULOS, moveis({ caixa, malha, folha, RoundedBoxGeometry }));

// Atlas entries come from data/atlas/atlas.json.
export let CENA_ATLAS = null;
export const GRUPOS = [...AMBIENTES, 'Atlas'],
  PARTES_ATLAS = [
    'Marcenaria',
    'Escritório',
    'Eletrônicos',
    'Oficina',
    'Decoração',
    'Portas e janela',
  ];
export async function carregarAtlas(aviso) {
  const d = await carregar(aviso),
    lista = Object.keys(d.acabamentos);
  for (const c of d.catalogo) {
    const mats = {},
      nomes = {};
    for (const g of c.grupos) {
      const m = d.materiais[g.k];
      if (m.alvo) {
        const n = (nomes[m.alvo] = (nomes[m.alvo] || 0) + 1);
        mats['a' + g.k] = [n > 1 ? `${m.alvo} ${n}` : m.alvo, m.padrao, lista];
      }
    }
    const [largura, profundidade, altura] = c.medidas;
    MODULOS['atlas-' + c.id] = {
      nome: c.nome,
      grupo: 'Atlas',
      parte: c.grupo,
      atlas: true,
      apoio: c.apoio,
      elevacao: c.apoio === 'teto' ? 0 : c.elevacao,
      medidas: { largura, profundidade, altura },
      materiais: mats,
      superficies: c.superficies,
      superficie: c.superficies.length > 0,
      caixas: () => c.caixas,
      criar: (g, _, m) => g.add(...criarAtlas(c, m).children),
    };
  }
  CENA_ATLAS = d.cena.map((o) => ({ ...o, modulo: 'atlas-' + o.modulo }));
}
export const corDe = (o, id) =>
  MODULOS[o.modulo].atlas ? acabamentos()[id] : getStyle().materiais[id];
// Surfaces that support other objects, as [x0, x1, y0, y1, height].
export const niveis = (o) => {
  const M = MODULOS[o.modulo],
    d = medidasDe(o);
  return (
    (typeof M.superficies === 'function' ? M.superficies(d) : M.superficies) ||
    (M.superficie
      ? [[-d.largura / 2, d.largura / 2, -d.profundidade / 2, d.profundidade / 2, d.altura]]
      : [])
  );
};

export const medidasDe = (o) => ({ ...MODULOS[o.modulo].medidas, ...o.medidas });
export function criarModulo(o) {
  const M = MODULOS[o.modulo],
    g = new T.Group(),
    mats = {};
  for (const [k, [, padrao]] of Object.entries(M.materiais)) mats[k] = o.materiais?.[k] || padrao;
  M.criar(g, medidasDe(o), mats);
  g.name = `${o.modulo}_${o.id}`;
  return g;
}

// The editor, city block, and game share one stored wall mode. A URL override sets it without writing storage.
export const MODOS_PAREDE = [
  ['inteiras', 'Inteiras', 'Todas até em cima'],
  ['automatico', 'Automático', 'Baixam só as que tapam o cômodo'],
  ['cortadas', 'Cortadas', 'As da frente somem ou ficam pela metade'],
  ['baixas', 'Baixas', 'Só o rodapé, para ver a planta'],
];
const CHAVE_PAREDE = 'editor-paredes-v1',
  ehModo = (m) => MODOS_PAREDE.some((x) => x[0] === m),
  ouvintes = new Set();
let modo = 'automatico';
try {
  modo =
    [new URLSearchParams(location.search).get('paredes'), localStorage.getItem(CHAVE_PAREDE)].find(
      ehModo,
    ) || modo;
} catch {}
export const modoParede = () => modo,
  aoMudarParede = (f) => {
    ouvintes.add(f);
  };
export function mudaParede(m) {
  if (!ehModo(m) || m === modo) return;
  modo = m;
  try {
    localStorage.setItem(CHAVE_PAREDE, m);
  } catch {}
  for (const f of ouvintes) f(m);
}
export const proximaParede = () => {
  const i = MODOS_PAREDE.findIndex((x) => x[0] === modo),
    n = MODOS_PAREDE[(i + 1) % MODOS_PAREDE.length];
  mudaParede(n[0]);
  return n[1];
};

// Preview the front and back wall heights for this mode.
const desenhoParede = (m) => {
  const sobe = (h, y0) => `M3 15V${15 - h}L12 ${y0 - h}L21 ${15 - h}V15L12 ${y0}Z`,
    t = m === 'baixas' ? 1.6 : 7.5,
    f = { inteiras: 7.5, automatico: 1.6, cortadas: 3.6, baixas: 1.6 }[m];
  return `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path d="${sobe(t, 10.5)}" fill="currentColor" fill-opacity=".16"/><path d="${sobe(f, 19.5)}" fill="currentColor" fill-opacity=".5"/></svg>`;
};
export function menuParedes(b) {
  const d = document,
    m = d.createElement('div'),
    ops = [];
  m.className = 'pmenu';
  m.id = b.id + '-menu';
  m.hidden = true;
  m.setAttribute('role', 'menu');
  m.ariaLabel = 'Altura das paredes';
  b.setAttribute('aria-haspopup', 'menu');
  b.setAttribute('aria-controls', m.id);
  const abre = (v, volta) => {
    m.hidden = !v;
    b.ariaExpanded = String(v);
    if (v) ops.find((o) => o.value === modo).focus({ preventScroll: true });
    else if (volta) b.focus({ preventScroll: true });
  };
  const mostra = () => {
    const n = MODOS_PAREDE.find((x) => x[0] === modo)[1];
    b.innerHTML = desenhoParede(modo) + '<span>Paredes</span>';
    b.ariaLabel = 'Paredes: ' + n;
    b.title = 'Paredes: ' + n;
    for (const o of ops) {
      o.ariaChecked = String(o.value === modo);
      o.tabIndex = o.value === modo ? 0 : -1;
    }
  };
  for (const [v, nome, dica] of MODOS_PAREDE) {
    const o = d.createElement('button'),
      t = d.createElement('span'),
      s = d.createElement('small');
    o.type = 'button';
    o.value = v;
    o.setAttribute('role', 'menuitemradio');
    o.innerHTML = desenhoParede(v);
    t.textContent = nome;
    s.textContent = dica;
    t.append(s);
    o.append(t);
    o.onclick = () => {
      mudaParede(v);
      abre(false, true);
      if (d.body.classList.contains('jogando')) b.blur();
    };
    ops.push(o);
    m.append(o);
  }
  b.onclick = () => abre(m.hidden);
  // Keep menu keystrokes from reaching the editor or game.
  m.onkeydown = (e) => {
    const i = ops.indexOf(d.activeElement),
      n = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: ops.length - 1 }[e.key];
    if (n !== undefined) {
      e.preventDefault();
      ops[(n + ops.length) % ops.length].focus();
    } else if (e.key === 'Escape') abre(false, true);
    else if (e.key === 'Tab') return abre(false);
    e.stopPropagation();
  };
  b.onkeydown = (e) => {
    if (e.code === 'Space' || e.code === 'Enter') e.stopPropagation();
    else if (e.key === 'Escape' && !m.hidden) {
      e.stopPropagation();
      abre(false);
    }
  };
  addEventListener(
    'pointerdown',
    (e) => {
      if (!m.hidden && !m.contains(e.target) && !b.contains(e.target)) abre(false);
    },
    true,
  );
  aoMudarParede(mostra);
  mostra();
  abre(false);
  b.after(m);
}
