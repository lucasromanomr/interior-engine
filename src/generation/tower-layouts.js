// Tower floor plans follow the footprint and align openings with the facade.
// Coordinates are in centimeters from the rear left, with x increasing rightward and y toward the street.
import { gera as furnish } from './index.js';
import {
  FALTA as FURNISHING_OMISSION,
  TEMAS as THEMES,
  ajustes as selectRoomOptions,
  gira as transposeLayout,
  melhor as bestFurnishingAttempt,
  paredeDe as selectWall,
  pisoDe as selectFlooring,
  sala as createRoom,
  sorteio as createSeededRandom,
  troca as mapOpenings,
} from './procedural.js';

// Each recipe row contains an ID, name, bounds, room type, openings and options.
// A trailing "!" marks a door that connects an apartment to the shared hall.
const OPPOSITE_WALL = { n: 's', s: 'n', o: 'l', l: 'o' };

function mirrorOptions(options, axisWalls) {
  if (!options.w) return options;
  if (axisWalls.includes(options.w)) return { ...options, w: OPPOSITE_WALL[options.w] };
  return options.em ? { ...options, em: options.max - options.em } : options;
}

const mirrorX = (rooms, width) =>
  rooms.map((room) => ({
    ...room,
    x: width - room.x - room.w,
    t: mirrorOptions(room.t, 'ol'),
    ab: mapOpenings(room.ab, (wall, position) =>
      wall === 'o' || wall === 'l' ? [OPPOSITE_WALL[wall], position] : [wall, room.w - position],
    ),
  }));
const mirrorY = (rooms, depth) =>
  rooms.map((room) => ({
    ...room,
    y: depth - room.y - room.d,
    t: mirrorOptions(room.t, 'ns'),
    ab: mapOpenings(room.ab, (wall, position) =>
      wall === 'n' || wall === 's' ? [OPPOSITE_WALL[wall], position] : [wall, room.d - position],
    ),
  }));
const transposeRooms = (rooms) =>
  transposeLayout(rooms).map((room) => ({
    ...room,
    t: room.t.w ? { ...room.t, w: { n: 'o', o: 'n', s: 'l', l: 's' }[room.t.w] } : room.t,
  }));
const roomsFromBounds = (recipes) =>
  recipes.map(([id, name, x0, y0, x1, y1, type, openings = [], options = {}]) =>
    createRoom(id, name, x0, y0, x1 - x0, y1 - y0, type, '', '', openings, options),
  );
const offsetRooms = (rooms, dx, dy) =>
  rooms.map((room) => ({ ...room, x: room.x + dx, y: room.y + dy }));

const BEDROOM_TYPES = ['casal', 'solteiro', 'infantil', 'irmaos', 'bebe', 'escritorio'],
  BEDROOM_NAMES = {
    casal: 'Quarto de casal',
    solteiro: 'Quarto',
    infantil: 'Quarto infantil',
    irmaos: 'Quarto dos irmãos',
    bebe: 'Quarto de bebê',
    escritorio: 'Escritório',
  };

// Limit each apartment to one home office.
function createBedroomPicker(random, defaults = BEDROOM_TYPES) {
  let hasOffice = false;
  return (options = defaults) => {
    const type = random.de(
      hasOffice ? options.filter((option) => option !== 'escritorio') : options,
    );
    hasOffice ||= type === 'escritorio';
    return type;
  };
}

// H-shaped towers have four apartments, one at each corner.
// The corner starts at (0, 0) and the tower center is at (X, Y). c is the corner width and r the facade setback.
function cornerApartment(X, Y, c, r, random) {
  const E = Y - 330,
    h = Y - 85,
    pickBedroom = createBedroomPicker(random),
    q = pickBedroom();
  if (c < 650)
    return roomsFromBounds([
      ['sala', 'Sala', 5, 5, c - 5, 385, 'sala', [`s:${c - 70}:v:100`], { jantar: 4, sofa: 210 }],
      ['q1', BEDROOM_NAMES[q], 5, 395, 445, 740, q, ['l:205:p:80']],
      ['cor', 'Corredor', 455, 395, c - 5, E, 'corredor'],
      ['suite', 'Suíte', c + 5, r + 5, X - 5, 470, 'casal', [`o:${432 - r - 5}:p:70`]],
      ['bs', 'Banheiro', c + 5, 480, c + 200, E, 'banheiro', ['o:45:p:76'], { pia: 78 }],
      [
        'bsu',
        'Banheiro da suíte',
        c + 210,
        480,
        X - 5,
        E,
        'banheiro',
        [`n:${X - c - 265}:p:76`],
        { pia: 78 },
      ],
      ['ent', 'Entrada', 455, E + 10, 590, h, 'corredor', ['n:60:v:96', 's:67:p:88!']],
      ['lav', 'Área de serviço', 600, E + 10, X - 225, h, 'lavanderia', ['o:60:p:76']],
      ['coz', 'Cozinha', 5, 750, 445, Y - 5, 'cozinha', [`l:${h - 750 - 60}:p:80`]],
    ]);
  const hasThirdBedroom = random.chance(0.6),
    q3 = pickBedroom(['solteiro', 'escritorio', 'bebe']);
  return roomsFromBounds([
    ...(hasThirdBedroom
      ? [
          ['sala', 'Sala', 370, 5, c - 5, 385, 'sala', [`s:${655 - 370}:v:100`], { sofa: 180 }],
          ['q3', BEDROOM_NAMES[q3], 5, 5, 360, 385, q3, ['l:330:p:80']],
        ]
      : [['sala', 'Sala', 5, 5, c - 5, 385, 'sala', ['s:650:v:100'], { jantar: 6, sofa: 210 }]]),
    ['suite', 'Suíte', 5, 395, 385, 740, 'casal', ['l:285:p:80']],
    ['bsu', 'Banheiro da suíte', 395, 395, 585, 600, 'banheiro', ['o:55:p:76']],
    ['pas', 'Passagem', 395, 610, 585, 740, 'corredor'],
    ['cor', 'Corredor', 595, 395, c - 5, h, 'corredor', ['o:285:v:96', 's:60:p:88!']],
    [
      'q1',
      BEDROOM_NAMES[q],
      c + 5,
      r + 5,
      X - 5,
      480,
      q === 'casal' || q === 'irmaos' ? 'solteiro' : q,
      [`o:${437 - r - 5}:p:76`],
    ],
    ['bs', 'Banheiro', c + 5, 490, X - 5, E, 'banheiro', ['o:45:p:76']],
    ['lav', 'Área de serviço', 5, 750, 195, Y - 5, 'lavanderia'],
    ['coz', 'Cozinha', 205, 750, 585, Y - 5, 'cozinha', ['o:60:p:76', `l:${h - 750 - 45}:p:80`]],
  ]);
}
function planHShapedTower(W, D, c, r, random, isGroundFloor) {
  const X = W / 2,
    Y = D / 2,
    hx = c < 650 ? 455 : 595,
    core = [
      [
        'elev',
        'Elevadores',
        X - 215,
        Y - 320,
        X + 215,
        Y - 85,
        'elevs',
        ['s:215:v:300'],
        { w: 'n' },
      ],
      [
        'escada',
        'Escada',
        X - 215,
        Y + 85,
        X + 215,
        Y + 320,
        'escadaria',
        ['n:42:p:70'],
        { w: 'l' },
      ],
    ];
  if (!isGroundFloor)
    return {
      comum: roomsFromBounds([
        ['hall', 'Hall do andar', hx, Y - 75, W - hx, Y + 75, 'circula'],
        ...core,
      ]),
      aptos: [0, 1, 2, 3].map((i) => {
        let l = cornerApartment(X, Y, c, r, random);
        if (i & 1) l = mirrorX(l, W);
        if (i & 2) l = mirrorY(l, D);
        return l;
      }),
    };
  const a = X - X * 0.74 + 10,
    b = Y - (Y - r) * 0.74 + 10,
    d = X - 225;
  return {
    aptos: [],
    comum: roomsFromBounds([
      ['hall', 'Hall de entrada', a, Y - 75, W - a, Y + 75, 'circula'],
      ...core,
      ['port', 'Portaria', a, Y + 85, d, D - b, 'portaria', ['n:200:v:160', 's:240:b:200']],
      [
        'festas',
        'Salão de festas',
        W - d,
        Y + 85,
        W - a,
        D - b,
        'festas',
        ['n:250:p:90', 'l:250:b:200'],
      ],
      ['copa', 'Copa do salão', X - 215, Y + 330, X + 215, D - b, 'copa', ['l:130:p:80']],
      ['acad', 'Academia', a, b, d, Y - 85, 'academia', ['s:200:p:90', 'o:250:b:200']],
      ['vest', 'Vestiário', X - 215, b, X + 215, Y - 330, 'banheiro', ['o:130:p:80']],
      ['brinca', 'Brinquedoteca', W - d, b, W - a, Y - 85, 'brinca', ['s:250:p:90', 'l:250:b:200']],
    ]),
  };
}

// The blue tower has a front and back apartment, with the core along one side.
function planBlueTower(W, D, random, isGroundFloor) {
  const core = [
    ['elev', 'Elevadores', 5, 1125, 485, 1360, 'elevs', ['s:240:v:300'], { w: 'n', em: 295 }],
    ['escada', 'Escada', 5, 1760, 485, 1995, 'escadaria', ['n:42:p:70'], { w: 'l' }],
  ];
  if (isGroundFloor)
    return {
      aptos: [],
      comum: roomsFromBounds([
        ['hall', 'Hall de entrada', 5, 1370, 485, 1750, 'convivio'],
        ...core,
        ['port', 'Portaria', 495, 1280, 1190, 1830, 'portaria', ['o:280:v:200', 's:135:v:200']],
        ['ent', 'Entrada', 495, 1840, 760, 2350, 'corredor', ['s:135:b:180']],
        ['brinca', 'Brinquedoteca', 770, 1840, 1265, 2350, 'brinca', ['o:120:p:90', 'l:250:b:200']],
        [
          'festas',
          'Salão de festas',
          515,
          760,
          1255,
          1270,
          'festas',
          ['s:370:p:90', 'n:370:b:240'],
        ],
        ['acad', 'Academia', 1200, 1280, 1550, 1830, 'academia', ['o:80:p:90', 'l:275:b:200']],
      ]),
    };
  const V = ['casal', 'infantil', 'bebe', 'escritorio'],
    q1 = createBedroomPicker(random),
    q2 = createBedroomPicker(random),
    [a, b, c, d, e] = [q1(), q1(), q1(V), q2(), q2(V)],
    front = roomsFromBounds([
      ['sala', 'Sala', 5, 5, 785, 400, 'sala', ['s:392:v:98'], { jantar: 6, sofa: 230 }],
      ['lav', 'Área de serviço', 5, 410, 335, 570, 'lavanderia', ['l:80:p:76']],
      ['q1', BEDROOM_NAMES[a], 5, 580, 335, 910, a, ['l:60:p:80']],
      ['q2', BEDROOM_NAMES[b], 5, 920, 335, 1250, b, ['l:270:p:80']],
      ['bs', 'Banheiro', 5, 1260, 335, 1430, 'banheiro', ['l:110:p:76']],
      ['cor', 'Corredor', 345, 410, 450, 1430, 'corredor'],
      ['ent', 'Entrada', 5, 1440, 450, 1635, 'corredor', ['n:392:v:98', 'o:100:p:88!']],
      ['coz', 'Cozinha', 460, 410, 785, 650, 'cozinha', ['o:120:p:80']],
      ['q3', BEDROOM_NAMES[c], 460, 660, 785, 1030, c, ['o:60:p:80', 'l:260:b:180']],
      ['bsu', 'Banheiro da suíte', 460, 1040, 785, 1250, 'banheiro', ['s:260:p:76']],
      ['suite', 'Suíte', 460, 1260, 1065, 1635, 'casal', ['o:270:p:80']],
    ]),
    back = roomsFromBounds([
      ['sala', 'Sala', 5, 5, 755, 325, 'sala', ['s:370:v:84'], { jantar: 4, sofa: 210 }],
      ['coz', 'Cozinha', 430, 335, 755, 600, 'cozinha', ['o:130:p:80']],
      ['q1', BEDROOM_NAMES[d], 5, 335, 320, 680, d, ['l:290:p:80']],
      ['lav', 'Área de serviço', 5, 690, 320, 880, 'lavanderia', ['l:95:p:76']],
      ['bs', 'Banheiro', 5, 890, 320, 1120, 'banheiro', ['l:170:p:76']],
      ['cor', 'Corredor', 330, 335, 420, 1120, 'corredor'],
      ['q3', BEDROOM_NAMES[e], 430, 610, 755, 960, e, ['o:60:p:80', 'l:200:b:180']],
      ['bsu', 'Banheiro da suíte', 430, 970, 755, 1225, 'banheiro', ['s:260:p:76']],
      ['suite', 'Suíte', 430, 1235, 1045, 1565, 'casal', ['o:270:p:80']],
      ['intima', 'Sala íntima', -15, 1130, 420, 1565, 'convivio', ['n:390:v:84', 'o:320:p:88!']],
    ]);
  return {
    comum: roomsFromBounds([['hall', 'Hall do andar', 5, 1370, 485, 1750, 'convivio'], ...core]),
    aptos: [offsetRooms(mirrorY(front, D), 490, 0), offsetRooms(back, 510, 0)],
  };
}

// Three apartments surround the stairs in the low-rise layout.
function planLowRise(W, D, random, isGroundFloor) {
  const q = () => random.de(BEDROOM_TYPES.slice(1)),
    [a, b, c, d] = [q(), q(), q(), q()],
    core = [
      ['hall', 'Hall do andar', 480, 630, 1020, 800, 'circula'],
      ['escada', 'Escada', 480, 810, 1020, 1045, 'escadaria', ['n:80:p:80'], { w: 'l' }],
    ];
  const front = roomsFromBounds([
    [
      'sala',
      'Sala',
      375,
      5,
      1125,
      365,
      'sala',
      ['s:380:v:84', 's:165:v:140'],
      { jantar: 4, sofa: 210 },
    ],
    ['q1', BEDROOM_NAMES[a], 5, 5, 365, 365, a, ['l:310:p:80']],
    ['suite', 'Quarto de casal', 1135, 5, 1495, 365, 'casal', ['o:310:p:80']],
    ['coz', 'Cozinha', 380, 375, 700, 620, 'cozinha'],
    ['ent', 'Entrada', 710, 375, 800, 620, 'corredor', ['s:45:p:84!']],
    ['bs', 'Banheiro', 810, 375, 1120, 620, 'banheiro', ['o:60:p:76']],
  ]);
  const planSide = (q, s) =>
    roomsFromBounds([
      ['sala', 'Sala', 5, 1485, 745, 1845, 'sala', ['n:417:v:84'], { jantar: 4, sofa: 210 }],
      ['q1', BEDROOM_NAMES[q], 5, 375, 365, 735, q, ['l:307:p:76']],
      ['suite', 'Quarto de casal', 5, 745, 365, 1105, 'casal', ['l:60:p:80']],
      ['coz', 'Cozinha', 5, 1115, 365, 1475, 'cozinha', ['l:180:p:80']],
      ['cor', 'Corredor', 375, 630, 470, 1475, 'corredor', ['l:85:p:84!']],
      ['bs', 'Banheiro', 480, 1055, 745, 1215, 'banheiro', ['o:80:p:76']],
      ['lav', 'Área de serviço', 480, 1225, 745, 1475, 'lavanderia', ['o:125:p:76']],
    ]);
  const A = isGroundFloor
    ? roomsFromBounds([
        ['port', 'Portaria', 375, 5, 1125, 620, 'portaria', ['n:375:p:100', 's:375:v:160']],
        ['brinca', 'Brinquedoteca', 5, 5, 365, 365, 'brinca', ['l:310:p:80']],
        ['cowork', 'Coworking', 1135, 5, 1495, 365, 'cowork', ['o:310:p:80']],
      ])
    : [];
  return {
    comum: mirrorY([...roomsFromBounds(core), ...A], D),
    aptos: [...(isGroundFloor ? [] : [front]), planSide(c), mirrorX(planSide(d), W)].map((l) =>
      mirrorY(l, D),
    ),
  };
}

// Slab towers have two apartments, one on either side of the core.
// Wider layouts add a hallway and have three or four bedrooms.
function planSlabTower(W, D, random, isGroundFloor, isWide) {
  if (isGroundFloor) {
    const t = planHShapedTower(W, D, 640, 0, random, true);
    if (D < 1500) t.comum = t.comum.filter((s) => s.id !== 'copa');
    return t;
  }
  const X = W / 2,
    Y = D / 2,
    E = Y - 330,
    C0 = X - 330,
    C1 = X - 225,
    a = E + 10,
    F = D - 5,
    core = planHShapedTower(W, D, 580, 0, random, false).comum.slice(1);
  const planSide = () => {
    const pickBedroom = createBedroomPicker(random),
      front = [
        ['sala', 'Sala', 5, 5, X - 5, E, 'sala', [`s:${X - 283}:v:92`], { jantar: 6, sofa: 210 }],
        ['cor', 'Corredor', C0, a, C1, F, 'corredor', ['l:320:p:88!']],
        ['desp', 'Despensa', C1 + 10, Y + 330, X - 5, F, 'despensa', ['o:55:p:76']],
      ];
    if (!isWide) {
      const h = Math.round((F - a - 420) * 0.49),
        y = a + 410,
        q = pickBedroom(['solteiro', 'infantil', 'bebe', 'escritorio']);
      return roomsFromBounds([
        ...front,
        ['coz', 'Cozinha', 5, a, C0 - 10, a + 225, 'cozinha', [`l:110:p:80`]],
        [
          'lav',
          'Área de serviço',
          5,
          a + 235,
          C0 - 240,
          a + 400,
          'lavanderia',
          [`n:${Math.round((C0 - 245) / 2)}:p:76`],
        ],
        ['bs', 'Banheiro', C0 - 230, a + 235, C0 - 10, a + 400, 'banheiro', ['l:50:p:76']],
        ['q1', BEDROOM_NAMES[q], 5, y, C0 - 10, y + h, q, ['l:52:p:80']],
        ['suite', 'Suíte', 205, y + h + 10, C0 - 10, F, 'casal', ['l:52:p:80']],
        ['bsu', 'Banheiro da suíte', 5, y + h + 10, 195, F, 'banheiro', ['l:52:p:76']],
      ]);
    }
    const b = a + 260,
      y = b + 110,
      n = C0 > 1400 ? 4 : 3,
      w = (C0 - 5) / n,
      end = F - 210,
      columns = Array.from({ length: n }, (_, i) => [
        Math.round(5 + i * w),
        Math.round(5 + (i + 1) * w - 10),
      ]),
      names = ['Suíte', 'Segunda suíte'];
    return roomsFromBounds([
      ...front,
      ['cor2', 'Corredor dos quartos', 5, b, C0 - 10, b + 100, 'corredor', ['l:50:v:86']],
      ['coz', 'Cozinha', C0 - 560, a, C0 - 10, a + 250, 'cozinha', ['l:125:p:80']],
      ['lav', 'Área de serviço', C0 - 830, a, C0 - 570, a + 250, 'lavanderia', ['s:200:p:76']],
      ...(C0 > 1400
        ? [
            ['bs', 'Banheiro', C0 - 1050, a, C0 - 840, a + 250, 'banheiro', ['s:105:p:76']],
            ['esc', 'Escritório', 5, a, C0 - 1060, a + 250, 'escritorio', ['s:60:p:80']],
          ]
        : [['bs', 'Banheiro', 5, a, C0 - 840, a + 250, 'banheiro', ['s:105:p:76']]]),
      ...columns.flatMap(([p, q], i) => {
        const t = i < 2 ? 'casal' : pickBedroom(['solteiro', 'infantil', 'irmaos', 'bebe']);
        return [
          ['q' + (i + 1), i < 2 ? names[i] : BEDROOM_NAMES[t], p, y, q, end, t, ['n:60:p:80']],
          i < 2
            ? [
                'bq' + (i + 1),
                i ? 'Banheiro da segunda suíte' : 'Banheiro da suíte',
                p,
                end + 10,
                q,
                F,
                'banheiro',
                ['n:60:p:76'],
              ]
            : ['cl' + (i + 1), 'Closet', p, end + 10, q, F, 'closet', ['n:60:p:76']],
        ];
      }),
    ]);
  };
  return {
    comum: [
      ...roomsFromBounds([['hall', 'Hall do andar', X - 215, Y - 75, X + 215, Y + 75, 'circula']]),
      ...core,
    ],
    aptos: [planSide(), mirrorX(planSide(), W)],
  };
}

const WALL_ROTATION = { n: 0, o: 90, s: 180, l: 270 };

// Match facade openings to exterior walls, allowing for the interior wall inset.
function addFacadeWindows(rooms, facadeOpenings) {
  for (const room of rooms) {
    for (const opening of facadeOpenings) {
      const side = opening.lado;
      const spansWidth = side === 'n' || side === 's';
      const wallLine =
        side === 'n'
          ? room.y
          : side === 's'
            ? room.y + room.d
            : side === 'o'
              ? room.x
              : room.x + room.w;
      if (Math.abs(wallLine - opening.linha) > 22) continue;

      const position = Math.round(opening.pos - (spansWidth ? room.x : room.y));
      const span = spansWidth ? room.w : room.d;
      const width = Math.round(
        Math.min(opening.w, 240, 2 * Math.min(position, span - position) - 8),
      );
      if (position < 0 || position > span || width < 56) continue;

      const overlapsOpening = room.ab.some((existing) => {
        const [wall, offset, , size] = existing.split(':');
        return wall === side && Math.abs(offset - position) < (parseInt(size) + width) / 2 + 6;
      });
      if (overlapsOpening) continue;

      const sizeCode =
        opening.h > 200 ? `b:${width}` : width < 100 ? `a:${width}:150` : `j:${width}`;
      room.ab = [...room.ab, `${side}:${position}:${sizeCode}`];
    }
  }
}

function planTower(recipe, width, depth, random, isGroundFloor) {
  if (recipe.tipo === 'azul') return planBlueTower(width, depth, random, isGroundFloor);
  if (recipe.tipo === 'baixo') return planLowRise(width, depth, random, isGroundFloor);
  if (recipe.tipo === 'duo' || recipe.tipo === 'largo') {
    return planSlabTower(width, depth, random, isGroundFloor, recipe.tipo === 'largo');
  }
  if (recipe.deitada) {
    const layout = planHShapedTower(depth, width, recipe.c, recipe.r, random, isGroundFloor);
    const orient = (rooms) => mirrorX(transposeRooms(rooms), width);
    return { comum: orient(layout.comum), aptos: layout.aptos.map(orient) };
  }
  const layout = planHShapedTower(width, depth, recipe.c, recipe.r, random, isGroundFloor);
  if (!recipe.virada) return layout;
  const orient = (rooms) => mirrorY(rooms, depth);
  return { comum: orient(layout.comum), aptos: layout.aptos.map(orient) };
}

function collectHallDoors(layout, issues) {
  const doors = [];
  for (const apartment of layout.aptos) {
    for (const room of apartment) {
      for (const opening of room.ab) {
        if (!opening.endsWith('!')) continue;
        const [wall, position] = opening.split(':');
        const x =
          wall === 'o' ? room.x - 10 : wall === 'l' ? room.x + room.w + 10 : room.x + +position;
        const y =
          wall === 'n' ? room.y - 10 : wall === 's' ? room.y + room.d + 10 : room.y + +position;
        const hall = layout.comum.find(
          (shared) =>
            x >= shared.x && x <= shared.x + shared.w && y >= shared.y && y <= shared.y + shared.d,
        );
        if (hall)
          doors.push([
            hall.id,
            (WALL_ROTATION[wall] + 180) % 360,
            wall === 'n' || wall === 's' ? x - hall.x : y - hall.y,
            90,
          ]);
        else issues.push(`${room.nome}: porta sem hall`);
      }
    }
  }
  return doors;
}

function pointInFootprint([x, y], polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [a, b] = polygon[i],
      [c, e] = polygon[j];
    if (b > y !== e > y && x < ((c - a) * (y - b)) / (e - b) + a) inside = !inside;
  }
  return inside;
}

// Floor 0 is the ground floor. The same building, floor index and seed reproduce the same layout.
export function geraPiso(building, facadeOpenings, floorIndex, seed) {
  const xs = building.p.map((point) => point[0]),
    ys = building.p.map((point) => point[1]);
  const width = Math.round((Math.max(...xs) - Math.min(...xs)) * 100);
  const depth = Math.round((Math.max(...ys) - Math.min(...ys)) * 100);
  const floorSeed = `${seed}/${building.id}/${floorIndex}`;
  const random = createSeededRandom(floorSeed);
  const layout = planTower(building.planta, width, depth, random, !floorIndex);

  const rooms = [],
    objects = [],
    issues = [];
  const buildingTheme = THEMES[random.de(Object.keys(THEMES))];

  function furnishSection(section, apartment, style, externalOpenings) {
    addFacadeWindows(section, facadeOpenings);
    const plan = section.map((room) => ({
      ...room,
      ab: room.ab.map((opening) => opening.replace('!', '')),
    }));
    const prefix = apartment ? 'a' + apartment : 'n';

    const result = bestFurnishingAttempt(
      (attemptRandom) =>
        furnish({
          nome: 'Andar',
          H: 270,
          tema: style.tema,
          rnd: attemptRandom,
          falta: FURNISHING_OMISSION.media,
          externos: externalOpenings,
          salas: plan.map((room) => ({
            ...room,
            piso: ['elevs', 'circula', 'portaria'].includes(room.tipo)
              ? 'marmore'
              : /escadaria|academia/.test(room.tipo)
                ? 'cimento'
                : selectFlooring(room.tipo, style, attemptRandom),
            parede:
              room.tipo === 'escadaria'
                ? 'cimento'
                : apartment
                  ? selectWall(room.tipo, style, attemptRandom)
                  : style.paredes[1],
            t: { ...selectRoomOptions(room.tipo, room.w, room.d, style, attemptRandom), ...room.t },
          })),
        }),
      `${floorSeed}/${apartment}`,
      14,
    );

    issues.push(
      ...result.rel
        .filter((issue) => apartment || issue !== 'sem porta de entrada')
        .map((issue) => (apartment ? `apto ${apartment}: ` : 'comum: ') + issue),
    );
    for (const room of result.casa.salas)
      rooms.push({ ...room, id: prefix + room.id, ap: apartment });
    for (const object of result.casa.objetos) {
      objects.push({
        ...object,
        id: prefix + object.id,
        ...(object.sobre ? { sobre: prefix + object.sobre } : { sala: prefix + object.sala }),
      });
    }
  }

  const hallDoors = collectHallDoors(layout, issues);
  furnishSection(layout.comum, 0, buildingTheme, hallDoors);
  layout.aptos.forEach((section, index) =>
    furnishSection(section, index + 1, THEMES[random.de(Object.keys(THEMES))], []),
  );

  const outside = rooms.filter((room) => {
    const w = room.largura - 1,
      d = room.profundidade - 1;
    return [
      [1, 1],
      [w, 1],
      [1, d],
      [w, d],
    ].some(
      ([x, y]) =>
        !pointInFootprint(
          [Math.min(...xs) + (room.x + x) / 100, Math.max(...ys) - (room.y + y) / 100],
          building.p,
        ),
    );
  });
  for (const room of outside) issues.push(`${room.nome} passa do contorno`);

  return {
    rel: issues,
    aptos: layout.aptos.length,
    estado: {
      versao: 3,
      estilo: 'atlas',
      nome: building.nome,
      comodo: { largura: 1000, profundidade: 1000, altura: 270, piso: 'carvalho', parede: 'claro' },
      salas: rooms,
      objetos: objects,
      predio: { tipos: [{ nome: building.nome, terreo: !floorIndex }], pilha: [0], andar: 0 },
    },
  };
}
