// Deterministic procedural entry points for rooms, houses and buildings.
import { gera as furnish, completaIluminacao as completeLightingLayout } from './index.js';
import { montaAndar as assemblePresetFloor } from './building-assembly.js';
import { createSeededRandom } from './templates/seeded-random.js';
import {
  THEMES,
  FURNISHING_OMISSION,
  selectTheme,
  selectFlooring,
  selectWall,
  selectRoomOptions,
} from './templates/room-style.js';
import {
  createRoom,
  mapOpenings,
  mirrorX,
  mirrorY,
  moveToOrigin,
  transposeLayout,
} from './templates/room-layout.js';
import {
  bestFurnishingAttempt,
  removeUnsupportedMaterials,
} from './templates/furnishing-attempts.js';

const ROOM_TYPES = {
  sala: ['Sala de estar', 480, 400],
  jantar: ['Sala de jantar', 400, 360],
  cozinha: ['Cozinha', 400, 340],
  casal: ['Quarto de casal', 400, 360],
  solteiro: ['Quarto de solteiro', 340, 340],
  infantil: ['Quarto infantil', 360, 360],
  irmaos: ['Quarto dos irmãos', 380, 360],
  bebe: ['Quarto de bebê', 360, 340],
  banheiro: ['Banheiro', 280, 240],
  lavanderia: ['Lavanderia', 320, 240],
  closet: ['Closet', 300, 260],
  escritorio: ['Escritório', 340, 300],
  estudio: ['Estúdio', 500, 480],
  varanda: ['Varanda', 460, 280],
  academia: ['Academia', 560, 460],
  jogos: ['Salão de jogos', 560, 480],
  festas: ['Salão de festas', 640, 540],
  cowork: ['Coworking', 600, 460],
  brinca: ['Brinquedoteca', 420, 380],
};

// Standalone room
export function geraComodo(parameters) {
  const type = ROOM_TYPES[parameters.tipo] ? parameters.tipo : 'sala';
  const width = Math.round(parameters.largura);
  const depth = Math.round(parameters.profundidade);
  const result = bestFurnishingAttempt(
    (random) => {
      const style = selectTheme(parameters, createSeededRandom(parameters.codigo + 'e'));
      const doorWall = random.de(['s', 'o', 'l']);
      const doorSpan = doorWall === 's' ? width : depth;
      const doorPosition = random.chance(0.5) ? 60 : doorSpan - 60;
      const openings = [`${doorWall}:${doorPosition}:p:${type === 'banheiro' ? 76 : 90}`];

      const windowType = random.chance(0.35) ? 'c' : 'j';
      const windowWidth = Math.min(
        type === 'banheiro' ? 70 : random.de([120, 150, 180]),
        width - 80,
      );
      openings.push(
        type === 'varanda'
          ? `n:${width / 2}:b:${Math.min(180, width - 60)}`
          : `n:${Math.round((width * random.de([0.35, 0.5, 0.65])) / 5) * 5}:${type === 'banheiro' ? 'a' : windowType}:${windowWidth}`,
      );
      const window = openings[1].split(':');
      window[1] = Math.min(
        width - windowWidth / 2 - 10,
        Math.max(windowWidth / 2 + 10, +window[1]),
      );
      openings[1] = window.join(':');

      return furnish({
        nome: ROOM_TYPES[type][0],
        H: 260,
        tema: style.tema,
        salas: [
          createRoom(
            's',
            ROOM_TYPES[type][0],
            0,
            0,
            width,
            depth,
            type,
            selectFlooring(type, style, random),
            selectWall(type, style, random),
            openings,
            selectRoomOptions(type, width, depth, style, random),
          ),
        ],
        rnd: random,
        falta: FURNISHING_OMISSION[parameters.mobilia] ?? 0.2,
      });
    },
    parameters.codigo,
    8,
  );

  const project = result.casa;
  const room = project.salas[0];
  return {
    rel: result.rel,
    estado: {
      versao: 3,
      estilo: 'atlas',
      comodo: {
        largura: width,
        profundidade: depth,
        altura: 260,
        piso: room.piso,
        parede: room.parede,
      },
      objetos: project.objetos.map(({ sala: _, ...object }) => object),
    },
  };
}

// Houses place two rows of bedrooms and bathrooms along a hall, with living areas at one end.
const BEDROOM_NAMES = {
  casal: 'Quarto de casal',
  solteiro: 'Quarto',
  infantil: 'Quarto infantil',
  irmaos: 'Quarto dos irmãos',
  bebe: 'Quarto de bebê',
};
function selectBedrooms(count, suites, random, parameters) {
  const rooms = [];
  for (let i = 0; i < count; i++) {
    const isSuite = i < suites;
    const type =
      i === 0 || (isSuite && random.chance(0.75))
        ? 'casal'
        : random.de(
            parameters.criancas
              ? ['infantil', 'irmaos', 'bebe', 'solteiro']
              : ['solteiro', 'solteiro', 'casal'],
          );
    rooms.push({ tipo: type, su: isSuite });
  }

  const nameCounts = {};
  for (const room of rooms) {
    const name = room.su ? 'Suíte' : BEDROOM_NAMES[room.tipo];
    nameCounts[name] = (nameCounts[name] || 0) + 1;
    room.nome = nameCounts[name] > 1 ? `${name} ${nameCounts[name]}` : name;
  }
  return rooms;
}
function planHouse(parameters, random, style) {
  const M = { compacta: 0, media: 1, ampla: 2 }[parameters.tamanho] ?? 1,
    D = () => random.d([330, 350, 390][M], [350, 390, 430][M]),
    D1 = D(),
    D2 = D(),
    C = 110,
    l = [];
  const bedroomWidth = (t) =>
      t === 'casal'
        ? random.d([330, 350, 400][M], [350, 400, 450][M])
        : random.d([310, 330, 360][M], [330, 360, 400][M]),
    bathroomWidth = () => random.d([190, 200, 220][M], [200, 230, 250][M]);
  // Keep each group of adjoining rooms together in the same row.
  const un = [];
  let nb = 0;
  const qs = selectBedrooms(
    parameters.quartos,
    Math.min(parameters.suites, parameters.quartos),
    random,
    parameters,
  );
  for (const q of qs) {
    const g = [{ ...q, w: bedroomWidth(q.tipo), porta: 1 }];
    if (q.su) {
      const b = {
        tipo: 'banheiro',
        nome: 'Banheiro da ' + q.nome.toLowerCase(),
        w: bathroomWidth(),
        liga: 1,
      };
      random.chance(0.5) ? g.push(b) : g.unshift(b);
      if (parameters.closet && q === qs[0]) {
        const c = { tipo: 'closet', nome: 'Closet', w: random.d(180, 220), liga: 1 };
        g[0] === b ? g.push(c) : g.unshift(c);
      }
    }
    un.push(g);
  }
  for (let i = 0; i < parameters.banheiros; i++)
    un.push([
      {
        tipo: 'banheiro',
        nome: parameters.banheiros > 1 ? `Banheiro ${++nb}` : 'Banheiro',
        w: bathroomWidth(),
        porta: 1,
      },
    ]);
  if (parameters.lavabo) un.push([{ tipo: 'lavabo', nome: 'Lavabo', w: 150, porta: 1 }]);
  if (parameters.escritorio)
    un.push([{ tipo: 'escritorio', nome: 'Escritório', w: random.d(280, 340), porta: 1 }]);
  if (parameters.despensa)
    un.push([{ tipo: 'despensa', nome: 'Despensa', w: random.d(170, 210), porta: 1 }]);
  let Ws = random.d([420, 480, 560][M], [470, 550, 640][M]);
  if (parameters.quartos > 3) Ws += 40;
  const laundryInRow = parameters.lavanderia && Ws < 500;
  if (laundryInRow)
    un.push([{ tipo: 'lavanderia', nome: 'Lavanderia', w: random.d(220, 270), porta: 1 }]);
  // Choose among row assignments with similar total widths.
  const groupWidth = (group) => group.reduce((width, room) => width + room.w + 10, 0);
  const assignments = [];
  const rowIndex = (mask, index) => (mask >> index) & 1;
  for (let mask = 0; mask < 1 << Math.min(un.length, 14); mask++) {
    let first = 0,
      second = 0;
    un.forEach((group, index) => {
      if (rowIndex(mask, index)) first += groupWidth(group);
      else second += groupWidth(group);
    });
    assignments.push([Math.abs(first - second), mask]);
  }
  assignments.sort((a, b) => a[0] - b[0]);
  const candidates = assignments
    .filter((option) => option[0] <= Math.max(60, assignments[0][0] + 10))
    .slice(0, 12);
  const mask = random.de(candidates)[1];
  const rows = [[], []];
  un.forEach((group, index) => rows[rowIndex(mask, index)].push(group));

  const rowWidths = rows.map((row) => {
    for (let i = row.length - 1; i > 0; i--) {
      const j = random.i(0, i);
      [row[i], row[j]] = [row[j], row[i]];
    }
    return row.reduce((width, group) => width + groupWidth(group), 0);
  });
  const X = Math.max(...rowWidths, 200);

  // Extend the shorter row by up to 18% to align the ends.
  rows.forEach((row, index) => {
    const rooms = row.flat();
    const difference = X - rowWidths[index];
    if (!rooms.length || difference <= 0) return;

    const usableWidth = rooms.reduce((width, room) => width + room.w, 0);
    const growth = Math.min(difference, usableWidth * 0.18);
    let remaining = difference <= usableWidth * 0.18 ? difference : Math.floor(growth / 10) * 10;
    rooms.forEach((room, i) => {
      const extra =
        i === rooms.length - 1
          ? remaining
          : Math.round(((room.w / usableWidth) * growth) / 10) * 10;
      room.w += extra;
      remaining -= extra;
    });
    rowWidths[index] = rooms.reduce((width, room) => width + room.w + 10, 0);
  });
  const doors = [];
  let id = 0;
  rows.forEach((f, k) => {
    let x = X - rowWidths[k];
    const y = k ? D1 + C + 20 : 0,
      d = k ? D2 : D1,
      innerWall = k ? 'n' : 's',
      outerWall = k ? 's' : 'n';
    for (const g of f) {
      const iq = g.findIndex((c) => c.porta);
      g.forEach((c, i) => {
        const s = createRoom(
          'r' + ++id,
          c.nome,
          x,
          y,
          c.w,
          d,
          c.tipo,
          selectFlooring(c.tipo, style, random),
          selectWall(c.tipo, style, random),
          [],
          selectRoomOptions(c.tipo, c.w, d, style, random),
        );
        if (c.porta) {
          const narrowDoor = ['banheiro', 'lavabo', 'despensa', 'lavanderia'].includes(c.tipo),
            p = ['banheiro', 'lavabo'].includes(c.tipo)
              ? c.w / 2
              : random.chance(0.5)
                ? 55
                : c.w - 55;
          s.ab.push(`${innerWall}:${Math.round(p)}:p:${narrowDoor ? 76 : 84}`);
          doors.push(x + p);
        } else {
          const p = k ? 50 : d - 50;
          s.ab.push(`${i < iq ? 'l' : 'o'}:${p}:p:76`);
        }
        if (!['closet', 'despensa'].includes(c.tipo)) {
          const jl = ['banheiro', 'lavabo', 'lavanderia'].includes(c.tipo)
            ? random.de([60, 70, 80])
            : Math.min(c.w - 140, random.de([110, 130, 150, 170]));
          s.ab.push(
            `${outerWall}:${Math.round(c.w * random.de([0.42, 0.5, 0.58]))}:${jl < 90 ? 'a' : random.chance(0.25) ? 'c' : 'j'}:${jl}`,
          );
        }
        l.push(s);
        x += c.w + 10;
      });
    }
  });
  const flooring = style.piso[0],
    cx = Math.max(0, Math.min(...doors) - 75),
    cw = Math.max(120, X - 10 - cx);
  if (doors.length)
    l.push(
      createRoom(
        'cor',
        cw > 260 ? 'Corredor' : 'Hall',
        X - 10 - cw,
        D1 + 10,
        cw,
        C,
        'corredor',
        flooring,
        selectWall('corredor', style, random),
      ),
    );
  // Shared living areas
  const h = D1 + C + 10,
    ks = D2,
    livingOpenings = [],
    livingWall = selectWall('sala', style, random),
    balconyDepth = parameters.varanda ? random.d(200, 280) : 0,
    side = balconyDepth && random.chance(0.6) ? 'l' : 'n';
  if (doors.length) livingOpenings.push(`o:${D1 + 10 + C / 2}:v:${C - 14}`);
  let kw = Ws,
    lw = 0;
  if (parameters.lavanderia && !laundryInRow) {
    lw = random.d(160, Math.max(160, Math.min(230, Ws - 330)));
    kw = Ws - lw - 10;
  }
  const openKitchen =
      parameters.cozinha === 'aberta' || (parameters.cozinha !== 'fechada' && random.chance(0.6)),
    pc = openKitchen ? Math.min(200, kw - 160) : 84,
    posc = openKitchen
      ? Math.round(kw * random.de([0.4, 0.5, 0.6]))
      : random.chance(0.5)
        ? 60
        : kw - 60,
    lim = Math.min(kw - pc / 2 - 8, Math.max(pc / 2 + 8, posc));
  const kitchen = createRoom(
    'coz',
    kw * ks > 150000 ? 'Cozinha e jantar' : 'Cozinha',
    X,
    h + 10,
    kw,
    ks,
    'cozinha',
    selectFlooring('cozinha', style, random),
    selectWall('cozinha', style, random),
    [`n:${lim}:${openKitchen ? 'v' : 'p'}:${pc}`],
    selectRoomOptions('cozinha', kw, ks, style, random),
  );
  kitchen.ab.push(`s:${Math.round(kw / 2)}:j:${random.de([110, 130, 150])}`);
  const livingOptions = selectRoomOptions('sala', Ws, h, style, random);
  if (kitchen.t.mesa > 2) {
    if (random.chance(0.6) && Ws * h < 260000) delete livingOptions.jantar;
  } else livingOptions.jantar ||= 4;
  // Living room entrance and windows
  const entrance = random.chance(0.5) ? 65 : Ws - 65,
    jl = Math.min(220, Ws - 260),
    jp = entrance < Ws / 2 ? Ws - jl / 2 - 40 : jl / 2 + 40;
  if (side === 'l') {
    livingOpenings.push(
      `n:${entrance}:p:90`,
      `n:${jp}:${random.de(['j', 'c'])}:${jl}`,
      `l:${Math.round(h * random.de([0.35, 0.5]))}:b:200`,
    );
  } else if (balconyDepth) {
    livingOpenings.push(
      `l:${random.chance(0.5) ? 65 : h - 65}:p:90`,
      `n:${Math.round(Ws / 2)}:b:220`,
    );
  } else
    livingOpenings.push(
      `n:${entrance}:p:90`,
      `n:${jp}:${random.de(['j', 'c'])}:${jl}`,
      ...(random.chance(0.5) ? [`l:${Math.round(h / 2)}:j:140`] : []),
    );
  l.unshift(
    createRoom(
      'sala',
      'Sala',
      X,
      0,
      Ws,
      h,
      'sala',
      flooring,
      livingWall,
      livingOpenings,
      livingOptions,
    ),
  );
  l.push(kitchen);
  if (lw)
    l.push(
      createRoom(
        'lav',
        'Lavanderia',
        X + kw + 10,
        h + 10,
        lw,
        ks,
        'lavanderia',
        'cimento',
        'branco',
        [`o:${random.chance(0.5) ? 60 : ks - 60}:p:76`, `s:${Math.round(lw / 2)}:a:70`],
      ),
    );
  if (balconyDepth)
    l.push(
      side === 'l'
        ? createRoom(
            'var',
            'Varanda',
            X + Ws + 10,
            0,
            balconyDepth,
            h,
            'varanda',
            random.de(['mel', 'nogueira']),
            'branco',
          )
        : createRoom(
            'var',
            'Varanda',
            X,
            -balconyDepth - 10,
            Ws,
            balconyDepth,
            'varanda',
            random.de(['mel', 'nogueira']),
            'branco',
          ),
    );
  let r = l;
  if (random.chance(0.5)) r = mirrorX(r);
  if (random.chance(0.5)) r = mirrorY(r);
  if (random.chance(0.35)) r = transposeLayout(r);
  return moveToOrigin(r);
}
export function geraCasa(parameters) {
  const style = selectTheme(parameters, createSeededRandom(parameters.codigo + 'e')),
    r = bestFurnishingAttempt(
      (random) =>
        furnish({
          nome: 'Casa',
          H: 260,
          tema: style.tema,
          salas: planHouse(parameters, random, style),
          rnd: random,
          falta: FURNISHING_OMISSION[parameters.mobilia] ?? 0.2,
        }),
      parameters.codigo,
    );
  const q = parameters.quartos,
    s = Math.min(parameters.suites, q);
  r.casa.nome = `Casa gerada: ${q} ${q === 1 ? 'quarto' : 'quartos'}${s ? ` (${s} ${s === 1 ? 'suíte' : 'suítes'})` : ''}`;
  return { rel: r.rel, estado: r.casa };
}

// Apartments are 760 cm deep, with windows at the back and an entrance at the front.
const APARTMENT_DEPTH_CM = 760;
function planApartment(q, suites, M, style, random, parameters) {
  const flooring = style.piso[0],
    wallFinish = (t) => selectWall(t, style, random),
    S = (id, nome, x, y, w, d, tipo, ab, t = {}) =>
      createRoom(
        id,
        nome,
        x,
        y,
        w,
        d,
        tipo,
        selectFlooring(tipo, style, random),
        wallFinish(tipo),
        ab,
        { ...selectRoomOptions(tipo, w, d, style, random), ...t },
      ),
    windowOpening = (w, l = [110, 130, 150]) =>
      `n:${Math.round(w / 2)}:${random.chance(0.25) ? 'c' : 'j'}:${Math.min(w - 120, random.de(l))}`,
    a = [0, 20, 60][M];
  if (!q) {
    const w = 500 + random.d(0, a + 20),
      b = random.d(190, 210);
    let l = [
      S('main', 'Estúdio', 0, 0, w, 490, 'estudio', [`n:${random.d(270, 320)}:j:140`]),
      S('banho', 'Banheiro', 0, 500, b, 260, 'banheiro', ['n:' + (b - 50) + ':p:76']),
      S('coz', 'Copa', b + 10, 500, w - b - 10, 260, 'copa', ['n:90:v:140', 's:55:p:90']),
    ];
    return { l, w, porta: b + 65 };
  }
  const ws = random.d(330, 350 + a),
    qs = selectBedrooms(q, suites, random, parameters),
    l = [],
    bedroomWidth = () => random.d(330, 340 + a);
  // Each side of the living room gets up to two bedrooms. Mirror the left side.
  const nE = q >= 3 ? 2 : 1,
    nD = q - nE;
  const side = (n, qd, kitchen, pre) => {
    // x = 0 borders the living room on the left.
    const r = [],
      ps = 'o';
    let sharedBathroom = false;
    if (!n) return { r, w: 0 };
    if (n === 1) {
      const w = Math.max(bedroomWidth(), 330),
        Q = qd[0],
        h1 = 330;
      r.push(S(pre + 'q', Q.nome, 0, 0, w, h1, Q.tipo, [`${ps}:285:p:84`, windowOpening(w)]));
      r.push(
        Q.su
          ? S(pre + 'b', 'Banheiro da ' + Q.nome.toLowerCase(), 0, 340, w, 170, 'banheiro', [
              `n:${w - 50}:p:76`,
            ])
          : ((sharedBathroom = true),
            S(pre + 'b', 'Banheiro', 0, 340, w, 170, 'banheiro', ['o:55:p:76'])),
      );
      r.push(
        kitchen
          ? S(pre + 'c', 'Cozinha', 0, 520, w, 240, 'cozinha', ['o:80:v:130'], { coz: 's' })
          : S(pre + 'l', 'Lavanderia', 0, 520, w, 240, 'lavanderia', ['o:80:p:76']),
      );
      return { r, w, sharedBathroom };
    }
    const [A, B] = qd[1].su ? qd : [qd[1], qd[0]],
      w1 = random.d(310, 330 + a),
      w2 = Math.max(bedroomWidth(), 340),
      su = B.su; // B is the bedroom farthest from the living room.
    r.push(
      S(pre + 'a', A.nome, 0, 0, w1, 380, A.tipo, [`s:${random.d(60, 110)}`, windowOpening(w1)]),
    );
    r.push(S(pre + 'cor', 'Corredor', 0, 390, su ? w1 : w1 + 110, 110, 'corredor', ['o:55:v:96']));
    if (su) {
      r.push(
        S(pre + 'q', B.nome, w1 + 10, 0, w2, 500, B.tipo, [
          'o:445',
          windowOpening(w2, [130, 150, 170]),
        ]),
      );
      r.push(
        S(pre + 'b2', 'Banheiro da ' + B.nome.toLowerCase(), w1 + 10, 510, w2, 250, 'banheiro', [
          `n:${random.chance(0.5) ? 60 : w2 - 60}:p:76`,
        ]),
      );
    } else {
      r.push(
        S(pre + 'q', B.nome, w1 + 10, 0, w2, 380, B.tipo, [
          's:50:p:84',
          windowOpening(w2, [130, 150]),
        ]),
      );
      r.push(S(pre + 'b2', 'Banheiro 2', w1 + 10, 510, w2, 250, 'banheiro', ['n:50:p:76']));
    }
    r.push(
      kitchen
        ? S(pre + 'c', 'Cozinha', 0, 510, w1, 250, 'cozinha', ['o:85:v:130'], { coz: 's' })
        : ((sharedBathroom = true),
          S(pre + 'b', 'Banheiro', 0, 510, w1, 250, 'banheiro', [`n:${Math.round(w1 / 2)}:p:76`])),
    );
    return { r, w: w1 + 10 + w2, sharedBathroom };
  };
  const kitchenOnLeft = q < 2,
    E1 = side(nE, qs.slice(nD), kitchenOnLeft, 'e'),
    D1 = side(nD, qs.slice(0, nD), !kitchenOnLeft, 'd'),
    x0 = E1.w + 10;
  for (const s of mirrorX(E1.r))
    l.push({ ...s, x: s.x + E1.w - Math.max(...E1.r.map((k) => k.x + k.w)) });
  for (const s of D1.r) l.push({ ...s, x: x0 + ws + 10 + s.x });
  const porta = random.chance(0.5) ? 60 : ws - 60;
  l.unshift(
    S(
      'sala',
      'Sala',
      x0,
      0,
      ws,
      APARTMENT_DEPTH_CM,
      'sala',
      [
        `n:${Math.round(ws / 2)}:${random.de(['j', 'c'])}:${random.de([160, 180, 200])}`,
        `s:${porta}:p:90`,
      ],
      { sofa: 180, jantar: 4, jx: 0.5, jy: 0.7, extra: 0 },
    ),
  );
  return { l, w: x0 + ws + (nD ? 10 + D1.w : 0), porta: x0 + porta };
}
function generateApartment(q, suites, parameters, seed) {
  const style = selectTheme(
      parameters.tema ? parameters : { ...parameters, tema: '' },
      createSeededRandom(seed + 'e'),
    ),
    M = { compacta: 0, media: 1, ampla: 2 }[parameters.tamanho] ?? 1;
  const r = bestFurnishingAttempt((random) => {
    const p = planApartment(q, suites, M, style, random, parameters),
      W = p.w;
    if (random.chance(0.5)) {
      p.l = mirrorX(p.l);
      p.porta = W - p.porta;
    }
    const x = furnish({
      nome: 'Apartamento',
      H: 270,
      tema: style.tema,
      salas: p.l,
      rnd: random,
      falta: FURNISHING_OMISSION[parameters.mobilia] ?? 0.2,
    });
    x.w = W;
    x.porta = p.porta;
    return x;
  }, seed);
  return { w: r.w, porta: r.porta, casa: r.casa, rel: r.rel };
}

// Apartments line both sides of the hall around the stairs and elevators.
const COMMON_AREAS = [
  ['Sala de convivência', 'convivio'],
  ['Brinquedoteca', 'brinca'],
  ['Coworking', 'cowork'],
  ['Academia do andar', 'academia'],
];
function generateFloor(apartments, parameters, seed) {
  const random = createSeededRandom(seed),
    style = selectTheme(parameters, createSeededRandom(parameters.codigo + 'e')),
    n = apartments.length,
    totalWidth = (l) => l.reduce((t, i) => t + apartments[i].w + 10, 0);
  let m = null;
  if (n <= 2) m = [0, [...apartments.keys()], [], []];
  else
    for (let k = 0; k < 3 ** n; k++) {
      const g = [[], [], []];
      for (let i = 0, v = k; i < n; i++, v = Math.floor(v / 3)) g[v % 3].push(i);
      const [a, b, c] = g.map(totalWidth),
        score = Math.abs(a - b - c - 640) + Math.abs(b - c) * 0.6 + (a ? 0 : 5000);
      if (!m || score < m[0]) m = [score, ...g];
    }
  const [, N, W1, W2] = m,
    placements = [],
    doors = [],
    northWidth = totalWidth(N) - 10;
  let x = Math.round((310 - northWidth / 2) / 10) * 10;
  for (const i of N) {
    placements.push([i, x, -APARTMENT_DEPTH_CM - 10, 0]);
    doors.push([0, x + apartments[i].porta]);
    x += apartments[i].w + 10;
  }
  x = -10;
  for (const i of W1) {
    x -= apartments[i].w;
    placements.push([i, x, 160, 180]);
    doors.push([180, x + apartments[i].w - apartments[i].porta]);
    x -= 10;
  }
  x = 630;
  for (const i of W2) {
    placements.push([i, x, 160, 180]);
    doors.push([180, x + apartments[i].w - apartments[i].porta]);
    x += apartments[i].w + 10;
  }
  const xa = Math.min(-60, ...doors.map((p) => p[1] - 80)),
    xb = Math.max(680, ...doors.map((p) => p[1] + 80)),
    cv = random.de(COMMON_AREAS),
    pi = style.piso[0],
    pa = () => random.de(style.paredes);
  const c = furnish({
    nome: 'Andar',
    H: 270,
    tema: style.tema,
    rnd: random,
    falta: FURNISHING_OMISSION[parameters.mobilia] ?? 0.2,
    externos: doors.map(([g, a]) => ['cor', g, a - xa, 90]),
    salas: [
      createRoom(
        'cor',
        'Corredor do andar',
        xa,
        0,
        xb - xa,
        150,
        'circula',
        'claro',
        style.paredes[1],
        ['o:75:j:80', 'l:75:j:80'],
      ),
      createRoom(
        'hall',
        'Hall dos elevadores',
        0,
        160,
        370,
        362,
        'hall',
        'marmore',
        style.paredes[1],
        ['n:264:v:190'],
      ),
      createRoom('escada', 'Escada', 380, 160, 240, 480, 'escada', 'cimento', 'cimento', [
        'n:120:p:90',
      ]),
      createRoom(
        'conv',
        cv[0],
        0,
        532,
        370,
        388,
        cv[1],
        cv[1] === 'academia' ? 'cimento' : pi,
        pa(),
        ['n:290:p:90', 's:185:j:200'],
      ),
      createRoom(
        'serv',
        'Lavanderia coletiva',
        380,
        650,
        240,
        270,
        'lavacol',
        'cimento',
        'branco',
        ['o:135:p:80', 's:120:a:80'],
      ),
    ],
  });
  const salas = removeUnsupportedMaterials(c.casa).salas.map((s) => ({
      ...s,
      id: 'n' + s.id,
      ap: 0,
    })),
    objetos = c.casa.objetos.map((o) => ({
      ...o,
      id: 'n' + o.id,
      ...(o.sobre ? { sobre: 'n' + o.sobre } : { sala: 'n' + o.sala }),
    }));
  placements.forEach(([i, X, Y, rotation], k) => {
    const pre = 'a' + (k + 1),
      A = apartments[i],
      roomsById = {};
    for (const s of A.casa.salas) {
      roomsById[s.id] = s;
      salas.push({
        ...s,
        id: pre + s.id,
        ap: k + 1,
        x: X + (rotation ? A.w - s.x - s.largura : s.x),
        y: Y + (rotation ? APARTMENT_DEPTH_CM - s.y - s.profundidade : s.y),
      });
    }
    for (const o of A.casa.objetos) {
      const q = { ...o, id: pre + o.id, medidas: { ...o.medidas }, materiais: { ...o.materiais } };
      if (o.sobre) q.sobre = pre + o.sobre;
      else {
        q.sala = pre + o.sala;
        if (rotation) {
          const s = roomsById[o.sala];
          q.x = s.largura - o.x;
          q.y = s.profundidade - o.y;
          q.giro = (o.giro + 180) % 360;
        }
      }
      objetos.push(q);
    }
  });
  return {
    nome: `Gerado com ${n} ${n === 1 ? 'apartamento' : 'apartamentos'}`,
    terreo: false,
    salas,
    objetos,
    largura: Math.max(...salas.map((s) => s.x + s.largura)) - Math.min(...salas.map((s) => s.x)),
    rel: c.rel.filter((t) => t !== 'sem porta de entrada'),
  };
}
export async function geraPredio(parameters, reportProgress = async () => {}) {
  const random = createSeededRandom(parameters.codigo);
  const minApartments = Math.min(parameters.aptosDe, parameters.aptosAte);
  const maxApartments = Math.max(parameters.aptosDe, parameters.aptosAte);
  const minBedrooms = Math.min(parameters.quartosDe, parameters.quartosAte);
  const maxBedrooms = Math.max(parameters.quartosDe, parameters.quartosAte);
  const floorTypeCount = Math.min(
    parameters.andares,
    { iguais: 1, alguns: 3, todos: 8 }[parameters.variacao] ?? 3,
  );
  const issues = [],
    pool = [];

  // Reuse one pool of apartment plans across the floors.
  const poolSize = Math.min(8, Math.max(3, floorTypeCount + 2, maxBedrooms - minBedrooms + 2));
  for (let i = 0; i < poolSize; i++) {
    await reportProgress(`Desenhando apartamento ${i + 1} de ${poolSize}…`);
    const bedrooms =
      i <= maxBedrooms - minBedrooms ? minBedrooms + i : random.i(minBedrooms, maxBedrooms);
    const suites = bedrooms
      ? Math.min(bedrooms, random.i(0, Math.min(bedrooms, parameters.suitesApto)))
      : 0;
    const apartment = generateApartment(bedrooms, suites, parameters, `${parameters.codigo}/a${i}`);
    pool.push(apartment);
    issues.push(...apartment.rel);
  }

  const apartmentCounts = [];
  for (let i = 0; i < floorTypeCount; i++) {
    apartmentCounts.push(
      i === 0
        ? maxApartments
        : i === floorTypeCount - 1
          ? minApartments
          : random.i(minApartments, maxApartments),
    );
  }
  apartmentCounts.sort((a, b) => b - a);

  const floorTypes = [];
  for (let i = 0; i < floorTypeCount; i++) {
    await reportProgress(`Montando andar ${i + 1} de ${floorTypeCount}…`);
    const start = random.i(0, poolSize - 1);
    const apartments = Array.from(
      { length: apartmentCounts[i] },
      (_, index) =>
        pool[(start + (random.chance(0.7) ? index : random.i(0, poolSize - 1))) % poolSize],
    );
    const floor = generateFloor(apartments, parameters, `${parameters.codigo}/t${i}`);
    issues.push(...floor.rel);
    floorTypes.push(floor);
  }

  floorTypes.sort((a, b) => b.largura - a.largura);
  const groundFloor = assemblePresetFloor(parameters.lazer ? 'terreo-g' : 'terreo-p');
  const stack = [0];
  for (let i = 0; i < parameters.andares; i++)
    stack.push(1 + Math.floor((i * floorTypeCount) / parameters.andares));
  await reportProgress('Empilhando os andares…');

  const room = {
    largura: 1000,
    profundidade: 1000,
    altura: 270,
    piso: 'carvalho',
    parede: 'claro',
  };
  const floors = [groundFloor, ...floorTypes.map(({ largura, rel, ...floor }) => floor)];
  for (const floor of floors) completeLightingLayout({ ...floor, comodo: room });
  const activeIndex = stack.length - 1;
  const activeFloor = floors[stack[activeIndex]];
  const { salas, objetos } = activeFloor;
  floors[stack[activeIndex]] = { nome: activeFloor.nome, terreo: false };
  return {
    rel: issues,
    estado: {
      versao: 3,
      estilo: 'atlas',
      nome: `Prédio gerado: ${parameters.andares} ${parameters.andares === 1 ? 'andar' : 'andares'}`,
      comodo: room,
      salas,
      objetos,
      predio: { tipos: floors, pilha: stack, andar: activeIndex },
    },
  };
}

// Legacy names are shared with the editor and tower templates.
export {
  createSeededRandom as sorteio,
  THEMES as TEMAS,
  ROOM_TYPES as TIPOS,
  FURNISHING_OMISSION as FALTA,
  createRoom as sala,
  selectRoomOptions as ajustes,
  bestFurnishingAttempt as melhor,
  mapOpenings as troca,
  transposeLayout as gira,
  selectFlooring as pisoDe,
  selectWall as paredeDe,
};
