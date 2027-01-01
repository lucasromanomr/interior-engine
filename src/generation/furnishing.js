import { MODULOS as catalog, medidasDe as getDimensions } from '../assets/catalog.js';
import {
  WALL_ROTATION,
  isCatalogModel,
  moduleDepth,
  moduleWidth,
  rotateOffset,
} from './placement-geometry.js';
import { matchesRole, modelIdsForRole, topSurface } from './room-placement.js';

const selectPlant = (placement, offset = 0) =>
  ['cacto', 'monstera', 0][
    (placement.room.id.length * 7 + placement.room.x + placement.room.nome.length + offset) % 3
  ];
const moduleHeight = (moduleId) => catalog[moduleId].medidas.altura;
const fitsTelevision = (moduleId) => {
  const [left, right, front, back] = topSurface(moduleId);
  return right - left >= 124 && back - front >= 24;
};

function tableWithChairs(
  table,
  chairCount,
  chair,
  tableOptions = {},
  chairOptions = {},
  decorations = [],
  round = table.includes('redonda'),
) {
  const width = moduleWidth(table, tableOptions);
  const depth = moduleDepth(table, tableOptions);
  const members = [[table, 0, 0, 0, tableOptions, decorations]];
  const chairDepth = moduleDepth(chair);
  const chairWidth = moduleWidth(chair);
  const offset = depth / 2 + chairDepth / 2 + 1;
  if (round) {
    const seats = [
      [0, -offset, 0],
      [0, offset, 180],
      [-offset, 0, 90],
      [offset, 0, 270],
    ];
    for (const [x, y, rotation] of seats.slice(0, chairCount))
      members.push([chair, x, y, rotation, chairOptions]);
  } else {
    const pairs =
      isCatalogModel(table) || isCatalogModel(chair)
        ? Math.max(
            1,
            Math.min(Math.ceil(chairCount / 2), Math.floor((width - 8) / (chairWidth + 4))),
          )
        : Math.ceil(chairCount / 2);
    const spacing = width / pairs;
    for (let index = 0; index < pairs; index++) {
      for (const side of [-1, 1]) {
        members.push([
          chair,
          -width / 2 + spacing * (index + 0.5),
          side * offset,
          side < 0 ? 0 : 180,
          chairOptions,
        ]);
      }
    }
  }
  return members;
}

function placeDiningTable(
  placement,
  table,
  chairCount,
  chair,
  tableOptions,
  chairOptions,
  decorations,
  x,
  y,
  rotations,
  report = 0,
  roles = {},
) {
  const round = table.includes('redonda');
  const maxWidth = round ? (chairCount > 2 ? 160 : 118) : (tableOptions.L || 160) * 1.16;
  const selection = {
    table: [
      roles.m || table,
      (id) => moduleWidth(id) <= maxWidth && (round || moduleWidth(id) >= chairCount * 26),
    ],
    chair: [roles.c || chair],
  };
  return placement.withModels(selection, (models) => {
    let items = placement.fitDecorations(models.table, decorations);
    if (!items.length && decorations.length)
      items = placement.fitDecorations(models.table, [['fruteira', 0, 0]]);
    const group = tableWithChairs(
      models.table,
      chairCount,
      models.chair,
      tableOptions,
      chairOptions,
      items,
      round,
    );
    return placement.placeInRoom(group, x, y, rotations, report);
  });
}

function placeWorkstation(
  placement,
  walls,
  options,
  decorations,
  chairX,
  preference,
  report,
  fabric,
  role = 'escrivaninha',
) {
  return placement.withModels(
    { desk: [role, (id) => moduleWidth(id) <= options.L * 1.2], chair: ['cadeira-escritorio'] },
    (models) => {
      const usesModels = isCatalogModel(models.desk) || isCatalogModel(models.chair);
      const desk = catalog[models.desk] ? models.desk : 'escrivaninha';
      let items = placement.fitDecorations(desk, decorations);
      if (placement.random && !items.some((item) => /computador|notebook/.test(item[0]))) {
        items = placement.fitDecorations(desk, [['notebook', 0, 0]]);
      }
      const chairY = usesModels
        ? moduleDepth(desk, options) + moduleDepth(models.chair) / 2 + 2
        : chairX
          ? 97
          : 95;
      return placement.placeAgainstWall(
        walls,
        [
          [desk, 0, undefined, 0, options, items],
          [models.chair, chairX, chairY, 180, { tecido: fabric }],
        ],
        preference,
        report,
      );
    },
  );
}

function placeModelKitchen(placement, walls, preference) {
  if (!placement.random || !modelIdsForRole('balcao-pia').length) return false;
  const layouts = [
    ['oven', 'fridge', 'drawers', 'stove', 'sink', 'dishwasher'],
    ['fridge', 'drawers', 'stove', 'sink', 'dishwasher'],
    ['fridge', 'drawers', 'stove', 'sink'],
    ['fridge', 'stove', 'sink'],
  ];
  const roles = {
    oven: ['torre-forno'],
    fridge: ['geladeira'],
    drawers: ['balcao-gavetas'],
    stove: ['fogao'],
    sink: ['balcao-pia'],
    dishwasher: ['lava-loucas'],
  };
  const firstLayout =
    placement.width * placement.depth > 120000 && placement.random() < 0.5 ? 0 : 1;
  for (const layout of layouts.slice(firstLayout)) {
    for (const wall of walls) {
      const selection = Object.fromEntries(layout.map((part) => [part, roles[part]]));
      const placed = placement.withModels(selection, (models) => {
        if (!isCatalogModel(models.sink)) return false;
        let x = 0;
        const members = layout.map((part) => {
          const width = moduleWidth(models[part]);
          const decorations =
            part === 'drawers'
              ? placement.fitDecorations(
                  models.drawers,
                  [
                    ['cafeteira', -width / 2 + 20, -8],
                    ['torradeira', width / 2 - 20, -8],
                    ['eletro-bancada', 0, -8],
                  ].filter(([id]) => catalog[id] || modelIdsForRole(id).length),
                )
              : [];
          const member = [models[part], x + width / 2, undefined, 0, {}, decorations];
          x += width + 0.5;
          return member;
        });
        for (const member of members) member[1] -= x / 2;
        return placement.placeAgainstWall(wall, members, preference, 0);
      });
      if (placed) return true;
    }
  }
  return false;
}

const RECIPES_BY_ROOM_TYPE = {
  sala(placement, theme) {
    const L = placement.width,
      D = placement.depth,
      sofaL = theme.sofa || 210,
      tv = (rk, sf, dist) =>
        placement.random ? modelTvGroup(rk, sf, dist) : originalTvGroup(rk, sf, dist),
      originalTvGroup = (rk, sf, dist) => (w, preference, report) =>
        placement.placeAgainstWall(
          w,
          [
            [
              'rack',
              0,
              undefined,
              0,
              { L: rk, corpo: theme.mad },
              [['televisao', 0, -4], ...(rk > 190 ? [['escultura', rk / 2 - 18, 0]] : [])],
            ],
            ['tapete', 0, dist / 2 + 25, 0, { L: Math.min(300, sf + 60), P: 180, cor: theme.tap }],
            [
              'mesa-centro',
              0,
              dist / 2 + 20,
              0,
              { L: 100, tampo: theme.mad },
              [
                ['livros', -20, 0],
                ['suculentas', 22, 0],
              ],
            ],
            ['sofa', 0, dist, 180, { L: sf, tecido: theme.tec, almofada: theme.alm }],
          ],
          preference,
          report,
        ),
      modelTvGroup = (rk, sf, dist) => (w, preference, report) =>
        placement.withModels(
          {
            r: [
              'rack',
              (m) => moduleWidth(m) <= rk + 28 && fitsTelevision(m) && moduleHeight(m) < 64,
            ],
            f: ['sofa', (m) => moduleWidth(m) <= sf + 32],
            c: ['mesa-centro', (m) => moduleWidth(m) <= sf * 0.62],
          },
          (m) => {
            if (!isCatalogModel(m.f) && !isCatalogModel(m.r) && !isCatalogModel(m.c))
              return originalTvGroup(rk, sf, dist)(w, preference, report);
            const oR = { L: rk, corpo: theme.mad },
              oS = { L: sf, tecido: theme.tec, almofada: theme.alm },
              oC = { L: 100, tampo: theme.mad },
              pr = moduleDepth(m.r, oR),
              ps = moduleDepth(m.f, oS),
              pc = moduleDepth(m.c, oC),
              d = pr + dist - 85 + ps / 2,
              f = d - ps / 2,
              tableOffset = f - 34 - pc / 2;
            return placement.placeAgainstWall(
              w,
              [
                [
                  m.r,
                  0,
                  undefined,
                  0,
                  oR,
                  placement.fitDecorations(m.r, [
                    ['televisao', 0, -4],
                    ['escultura', moduleWidth(m.r, oR) / 2 - 18, 0],
                  ]),
                ],
                [
                  'tapete',
                  0,
                  f - 40,
                  0,
                  { L: Math.min(300, moduleWidth(m.f, oS) + 50), P: 180, cor: theme.tap },
                ],
                ...(tableOffset - pc / 2 - pr > 45
                  ? [
                      [
                        m.c,
                        0,
                        tableOffset,
                        0,
                        oC,
                        placement.fitDecorations(m.c, [
                          ['livros', -20, 0],
                          ['suculentas', 22, 0],
                        ]),
                      ],
                    ]
                  : []),
                [m.f, 0, d, 180, oS],
              ],
              preference,
              report,
            );
          },
        );
    placement.firstFit(
      () => tv(200, sofaL, 270)(theme.tv || 'no', theme.tvp ?? 'm', 0),
      () => tv(180, 180, 250)('nosl', theme.tvp ?? 'm', 0),
      () => tv(150, 160, 230)('nosl', 'm', 'conjunto TV'),
    );
    if (theme.jantar)
      placement.firstFit(
        () =>
          placeDiningTable(
            placement,
            'mesa-jantar',
            theme.jantar,
            'cadeira-estofada',
            { L: theme.jantar > 4 ? 210 : 160, tampo: theme.mad2, pe: theme.mad2 },
            { tecido: theme.dest },
            [['mesa-posta', 0, 0]],
            theme.jx ?? 0.5,
            theme.jy ?? 0.8,
            [0, 90],
          ),
        () =>
          placeDiningTable(
            placement,
            'mesa-jantar-redonda',
            4,
            'cadeira-jantar',
            {},
            {},
            [['fruteira', 0, 0]],
            theme.jx ?? 0.5,
            theme.jy ?? 0.8,
            [0],
          ),
        () =>
          placeDiningTable(
            placement,
            'mesa-jantar-redonda',
            2,
            'cadeira-jantar',
            {},
            {},
            [['flores', 0, 0]],
            theme.jx ?? 0.5,
            theme.jy ?? 0.8,
            [0, 90],
            'jantar',
          ),
      );
    if (theme.extra === 'sinuca')
      placement.placeInRoom(['sinuca', { corpo: theme.mad }], 0.6, 0.8, [0, 90]);
    if (theme.extra === 'piano')
      placement.placeAgainstWall(
        'osl',
        [
          ['piano', 0, undefined, 0, {}, [['velas', -45, 0]]],
          ['banco-piano', 0, 92],
        ],
        'f',
      ) &&
        placement.withModels(
          {
            m: ['mesa-lateral'],
            p: ['poltrona-concha', (m) => moduleWidth(m) < 90 && moduleDepth(m) < 98],
          },
          (m) => {
            const d = isCatalogModel(m.p) ? moduleWidth(m.m) / 2 + moduleDepth(m.p) / 2 + 8 : 75;
            return placement.placeInRoom(
              [
                ['tapete-redondo', 0, 0, 0, { cor: theme.dest }],
                [m.m, 0, 0, 0, {}, placement.fitDecorations(m.m, [['livros', 0, 0]])],
                [m.p, -d, 0, 90, { tecido: theme.dest }],
                [m.p, d, 0, 270, { tecido: theme.dest }],
              ],
              0.55,
              0.82,
              [0, 90],
              0,
            );
          },
        );
    if (theme.extra === 'lareira')
      placement.placeAgainstWall(
        'nol',
        [
          'lareira',
          {},
          [
            ['velas', -40, 0],
            ['escultura', 40, 0],
          ],
        ],
        'f',
      ) &&
        placement.withModels(
          { p: ['poltrona', (m) => moduleWidth(m) < 95 && moduleDepth(m) < 100] },
          (m) =>
            placement.placeInRoom(
              [
                ['tapete-persa', 0, 0, 0, { L: 240, P: 160 }],
                ['mesa-centro-redonda', 0, 0, 0, {}, [['velas', -20, 0]]],
                [m.p, -110, 0, 90, { tecido: theme.dest }],
                [m.p, 110, 0, 270, { tecido: theme.dest }],
              ],
              0.5,
              0.8,
              [0, 90],
              0,
            ),
        );
    if (L * D > 150000) {
      placement.placeAgainstWall(
        'no',
        ['estante-livros', { L: placement.random && L * D > 200000 ? 150 : 90, corpo: theme.mad2 }],
        'f',
        0,
      );
      placement.placeInRoom(['poltrona', { tecido: theme.dest }], 0.15, 0.55, [90, 0, 270, 180], 0);
    }
    if (L * D > 170000)
      placement.placeExtras(L * D > 240000 ? 3 : 1, [
        ['chaise', 'losn'],
        ['armario-bar', 'nols', [['velas', 0, 0]]],
        ['movel-audio', 'nols', [['toca-discos', 0, 0]]],
        ['chapeleira', 'slon', 0, 0, 'i'],
        ['banco-entrada', 'slon', 0, 0, 'i'],
        ['sapateira', 'slon', [['flores', 0, 0]], 0, 'i'],
        [
          'buffet',
          'nols',
          [
            ['flores', -40, 0],
            ['escultura', 40, 0],
          ],
        ],
        ['painel-parede', 'nols'],
        ['ar-condicionado', 'nols'],
      ]);
    placement.placeAgainstWall(
      'nols',
      [
        'aparador',
        { tampo: theme.mad2 },
        [
          ['globo', -30, 0],
          ['flores', 30, 0],
        ],
      ],
      'f',
      0,
    );
    placement.placeAgainstWall('nosl', ['monstera'], 'i', 0);
    placement.placeAgainstWall('losn', ['luminaria-tripe'], 'i', 0);
    if (L * D > 250000) {
      placement.placeAgainstWall('lsno', ['palmeira'], 'f', 0);
      placement.placeAgainstWall('no', ['carrinho-bar'], 'f', 0);
    }
    placement.placeAgainstWall('no', ['quadros-trio'], 'm', 0);
    placement.placeAgainstWall('no', ['quadro', { L: 90, A: 70, e: 145 }], 'i', 0);
    placement.placeInRoom(['ventilador-teto'], 0.5, 0.4, [0], 0);
  },
  jantar(placement, theme) {
    placement.firstFit(
      ...[210, 160]
        .slice(0, placement.random ? 2 : 1)
        .map(
          (L, i) => () =>
            placeDiningTable(
              placement,
              'mesa-jantar',
              i ? 4 : 6,
              'cadeira-estofada',
              { L, tampo: theme.mad2, pe: theme.mad2 },
              { tecido: theme.dest },
              [['mesa-posta', 0, 0]],
              0.5,
              0.5,
              [0, 90],
              i || !placement.random ? undefined : 0,
            ),
        ),
    );
    placement.placeAgainstWall(
      'no',
      [
        'buffet',
        { corpo: theme.mad, frente: theme.fr },
        [
          ['flores', -50, 0],
          ['velas', 40, 0],
        ],
      ],
      'm',
      0,
    );
    placement.placeAgainstWall('no', ['cristaleira', { corpo: theme.mad }], 'f', 0);
    placement.placeAgainstWall('no', ['espelho-redondo'], 'm', 0);
    placement.placeAgainstWall('nosl', ['cacto'], 'i', 0);
    placement.placeAgainstWall('no', ['quadros-trio'], 'm', 0);
    placement.placeExtras(2, [
      ['carrinho-bar', 'losn', [['velas', 0, 0]]],
      ['armario-bar', 'olsn', [['escultura', 0, 0]]],
      ['banco-jantar', 'ols'],
      ['painel-parede', 'ols'],
    ]);
    placement.placeInRoom(['lustre'], 0.5, 0.5);
  },
  cozinha(placement, theme) {
    const f = { frente: theme.fr },
      cabinetLine = (a, useStove, b, extra) => {
        let x = 0;
        const l = [],
          append = (m, w, op = {}, k = []) => {
            l.push([m, x + w / 2, undefined, 0, op, k]);
            x += w;
          };
        if (extra) append('torre-forno', 65, f);
        append(theme.gel || 'geladeira', moduleWidth(theme.gel || 'geladeira'));
        append('balcao-gavetas', a, { L: a, ...f }, [
          ['cafeteira', -a / 2 + 14, -5],
          ...(a >= 65 ? [['torradeira', a / 2 - 18, -10]] : []),
        ]);
        if (useStove) append('fogao', 76);
        else append('cooktop', 80, { L: 80, ...f }, [['panelas', 0, 0]]);
        append('balcao-pia', b, { L: b, ...f }, b >= 124 ? [['tabua', b / 2 - 23, -14]] : []);
        if (extra) append('lava-loucas', 60);
        return l.map((m) => ((m[1] -= x / 2), m));
      };
    const par = theme.coz || 'no';
    placeModelKitchen(placement, par, theme.cozp ?? 'm') ||
      placement.firstFit(
        ...[
          [90, 0, 140, 1],
          [70, 0, 125, 1],
          [100, 0, 150],
          [80, 0, 124],
          [70, 1, 110],
          [50, 1, 100],
          [40, 1, 100],
        ].flatMap((a) =>
          [...par].map(
            (w) => () =>
              placement.placeAgainstWall(
                w,
                cabinetLine(...a),
                theme.cozp ?? 'm',
                a[0] === 40 && w === par.at(-1) ? 'bancada' : 0,
              ),
          ),
        ),
      );
    const cooktop = placement.objects.find(([q]) => matchesRole(q, 'cooktop', 'fogao')),
      drawers = placement.objects.find(([q]) => matchesRole(q, 'balcao-gavetas')),
      sink = placement.objects.find(([q]) => matchesRole(q, 'balcao-pia'));
    if (cooktop) {
      const w = 'nosl'[[0, 90, 180, 270].indexOf(cooktop[0].giro)],
        v = (q) => (q.giro % 180 ? q.y : q.x);
      placement.placeAgainstWall(w, ['coifa', { L: 0 }], v(cooktop[0]), 0);
      if (drawers) {
        const gl = getDimensions(drawers[0]).largura - 2;
        placement.placeAgainstWall(w, ['aereo-cozinha', { L: gl, ...f }], v(drawers[0]), 0);
      }
      const pl = getDimensions(sink[0]).largura;
      placement.placeAgainstWall(
        w,
        [
          'aereo-vidro',
          { L: isCatalogModel(sink[0].modulo) ? Math.min(140, pl - 8) : 80, corpo: theme.mad },
        ],
        v(sink[0]),
        0,
      ) || placement.placeAgainstWall(w, ['prateleira-temperos', { e: 132 }], v(sink[0]), 0);
    }
    const placeModelIsland = (L, report) =>
      placement.withModels(
        {
          i: ['ilha', (m) => moduleWidth(m) <= L * 1.15 && moduleWidth(m) >= L * 0.7],
          b: ['banqueta', (m) => moduleHeight(m) < 100],
        },
        (m) => {
          if (!isCatalogModel(m.i)) return false;
          const lb = moduleWidth(m.b),
            n = Math.max(1, Math.min(3, Math.floor((moduleWidth(m.i) - 14) / (lb + 14)))),
            y = moduleDepth(m.i) / 2 + moduleDepth(m.b) / 2 + 2,
            v = moduleWidth(m.i) / n;
          return placement.placeInRoom(
            [
              [
                m.i,
                0,
                0,
                180,
                {},
                placement.fitDecorations(m.i, [
                  ['fruteira', 45, 0],
                  ['notebook', -30, 0],
                ]),
              ],
              ...Array.from({ length: n }, (_, k) => [
                m.b,
                -moduleWidth(m.i) / 2 + v * (k + 0.5),
                y,
                180,
              ]),
            ],
            0.5,
            0.55,
            [0, 270, 90],
            0,
          );
        },
      );
    if (theme.ilha && !(placement.random && (placeModelIsland(210) || placeModelIsland(170))))
      placement.firstFit(
        () =>
          placement.placeInRoom(
            [
              [
                'ilha',
                0,
                0,
                180,
                { L: 200, ...f, lateral: theme.mad },
                [
                  ['fruteira', 60, 0],
                  ['notebook', -30, 0],
                ],
              ],
              ...[-60, 0, 60].map((x) => ['banqueta', x, 72, 180]),
            ],
            0.5,
            0.55,
            [0, 270, 90],
            0,
          ),
        () =>
          placement.placeInRoom(
            [
              ['ilha', 0, 0, 180, { L: 150, ...f, lateral: theme.mad }, [['fruteira', 40, 0]]],
              ...[-40, 40].map((x) => ['banqueta', x, 72, 180]),
            ],
            0.5,
            0.55,
            [0, 270, 90],
            'ilha',
          ),
      );
    if (theme.mesa)
      placement.firstFit(
        () =>
          placeDiningTable(
            placement,
            'mesa-jantar',
            theme.mesa,
            'cadeira-jantar',
            { L: theme.mesa > 4 ? 200 : 150, tampo: theme.mad2, pe: theme.mad2 },
            { corpo: theme.mad2 },
            [['mesa-posta', 0, 0]],
            theme.mx ?? 0.5,
            theme.my ?? 0.7,
            [0, 90],
          ),
        () =>
          placeDiningTable(
            placement,
            'mesa-jantar-redonda',
            4,
            'cadeira-jantar',
            {},
            {},
            [['fruteira', 0, 0]],
            theme.mx ?? 0.5,
            theme.my ?? 0.7,
            [0],
          ),
        () =>
          placeDiningTable(
            placement,
            'mesa-jantar-redonda',
            2,
            'cadeira-jantar',
            {},
            {},
            [['fruteira', 0, 0]],
            theme.mx ?? 0.5,
            theme.my ?? 0.7,
            [0, 90],
          ),
      );
    placement.placeAgainstWall('nosl', ['lixeira'], 'f', 0);
    placement.placeAgainstWall('no', ['relogio'], 'f', 0);
    placement.placeExtras(placement.width * placement.depth > 130000 ? 2 : 1, [
      ['despensa', 'olsn'],
      ['carrinho-cozinha', 'olsn', [['fruteira', 0, 0]]],
      ['adega', 'olsn'],
      ['prateleira-cozinha', 'ols'],
    ]);
    if (placement.width * placement.depth > 130000) {
      placement.placeAgainstWall(
        'ols',
        [
          'buffet',
          { L: 120, corpo: theme.mad, frente: theme.fr },
          [
            ['filtro-barro', -35, 0],
            ['batedeira', 10, 0],
          ],
        ],
        'm',
        0,
      );
      selectPlant(placement, 2) &&
        placement.placeAgainstWall('ols', [selectPlant(placement, 2)], 'f', 0);
    }
    placement.placeInRoom(['pendente', { cor: theme.dest }], 0.5, 0.6, [0], 0);
  },
  casal(placement, theme) {
    const b = theme.cama || 'cama-casal',
      bw = moduleWidth(b, { L: theme.camaL }),
      manta = { colcha: theme.col, manta: theme.man };
    if (!theme.closet)
      placement.firstFit(
        ...[200, 180, 150, 120, 100].map(
          (L) => () =>
            placement.placeAgainstWall(
              'no',
              [
                L > 170 && theme.esp ? 'guarda-roupa-espelho' : 'guarda-roupa',
                { L, corpo: theme.mad },
              ],
              theme.gp || 'f',
              0,
            ),
        ),
        () =>
          placement.placeAgainstWall(
            'ls',
            ['guarda-roupa', { L: 120, corpo: theme.mad }],
            'f',
            'guarda-roupa',
          ),
      );
    const cr = (x) => ['criado-mudo', x, undefined, 0, { corpo: theme.mad }, [['abajur', 0, 0]]],
      tap = ['tapete', 0, 175, 0, { L: Math.round(bw + 80), P: 140, cor: theme.tap }],
      cama = [b, 0, undefined, 0, { L: theme.camaL, ...manta }];
    const area = placement.width * placement.depth,
      maxB =
        area < 125000 || Math.min(placement.width, placement.depth) < 345
          ? 176
          : area < 165000
            ? 200
            : 230;
    const placeModelBedGroup = (withBench) =>
      placement.withModels(
        {
          b: [
            'cama-casal',
            (m) =>
              moduleWidth(m) <= maxB &&
              moduleDepth(m) <= Math.min(placement.width, placement.depth) - 90,
          ],
          c: ['criado-mudo', (m) => moduleWidth(m) < 59],
          r: ['recamier'],
        },
        (m) => {
          if (!isCatalogModel(m.b)) return false;
          const L = moduleWidth(m.b),
            P = moduleDepth(m.b),
            c1 = (l) => [
              m.c,
              l * (L / 2 + moduleWidth(m.c) / 2 + 4),
              undefined,
              0,
              { corpo: theme.mad },
              placement.fitDecorations(m.c, [['abajur', 0, 0]]),
            ],
            tp = ['tapete', 0, P - 30, 0, { L: Math.round(L + 80), P: 150, cor: theme.tap }],
            pe =
              withBench && moduleWidth(m.r) <= L + 5
                ? [[m.r, 0, P + moduleDepth(m.r) / 2 + 3, 0]]
                : [],
            cm = [m.b, 0, undefined, 0];
          for (const w of ['no', 'sl'])
            for (const l of [
              [cm, c1(-1), c1(1), tp, ...pe],
              [cm, c1(-1), c1(1), ...pe],
              ...(withBench
                ? []
                : [
                    [cm, c1(-1)],
                    [cm, c1(1)],
                  ]),
            ])
              if (placement.placeAgainstWall(w, l, 'm', 0)) return true;
          return false;
        },
      );
    (placement.random &&
      ((area > 150000 && placement.random() < 0.5 && placeModelBedGroup(1)) ||
        placeModelBedGroup(0))) ||
      placement.firstFit(
        ...['no', 'no', 'sl'].flatMap((w, i) => [
          () =>
            placement.placeAgainstWall(
              w,
              i
                ? [cama, cr(-bw / 2 - 25), cr(bw / 2 + 25)]
                : [cama, cr(-bw / 2 - 25), cr(bw / 2 + 25), tap],
              'm',
              0,
            ),
          ...(i
            ? [
                () => placement.placeAgainstWall(w, [cama, cr(-bw / 2 - 25)], 'm', 0),
                () => placement.placeAgainstWall(w, [cama, cr(bw / 2 + 25)], 'm', 0),
                () => placement.placeAgainstWall(w, [cama], 'm', i === 2 ? 'cama' : 0),
              ]
            : []),
        ]),
      );
    const cm = placement.objects.find(([q]) => q.modulo === b || matchesRole(q, 'cama-casal'));
    if (cm) {
      const q = cm[0],
        w = { 0: 'n', 90: 'o', 180: 's', 270: 'l' }[q.giro],
        v = q.giro % 180 ? q.y : q.x;
      placement.placeAgainstWall(w, ['quadro', { L: 110, A: 60, e: 150, a: theme.dest }], v, 0);
    }
    if (placement.width * placement.depth > 125000)
      placement.firstFit(
        ...((fs) => (placement.random && placement.random() < 0.5 ? fs.reverse() : fs))([
          () =>
            placeWorkstation(
              placement,
              'nosl',
              { L: 110, tampo: theme.mad2 },
              [['notebook', 0, 0]],
              0,
              'f',
              0,
              theme.dest,
            ),
          () =>
            placement.withModels(
              { p: ['penteadeira'], b: ['puff', (m) => moduleWidth(m) < 66] },
              (m) =>
                placement.placeAgainstWall(
                  'nosl',
                  [
                    [m.p],
                    [
                      m.b,
                      0,
                      isCatalogModel(m.p) || isCatalogModel(m.b)
                        ? moduleDepth(m.p) + moduleDepth(m.b) / 2 + 3
                        : 78,
                      0,
                      { tecido: theme.dest },
                    ],
                  ],
                  'f',
                  0,
                ),
            ),
        ]),
      );
    if (area > 130000)
      placement.placeExtras(area > 170000 ? 3 : 2, [
        ['comoda-alta', 'losn', [['escultura', 0, 0]]],
        ['chapeleira', 'losn'],
        ['climatizacao', 'losn'],
        ['bau', 'losn'],
        ['ar-condicionado', 'nols', 0, 0, 'm'],
        ['painel-parede', 'olsn'],
        ['sapateira', 'slo', [['velas', 0, 0]]],
      ]);
    placement.placeAgainstWall('nosl', ['poltrona-concha', { tecido: theme.dest }], 'f', 0);
    placement.placeAgainstWall(
      'losn',
      [
        'comoda',
        { L: 100, corpo: theme.mad2 },
        [
          ['planta-vaso', -25, 0],
          ['livros', 25, 0],
        ],
      ],
      'f',
      0,
    );
    selectPlant(placement) && placement.placeAgainstWall('losn', [selectPlant(placement)], 'i', 0);
    placement.placeAgainstWall('no', ['espelho-redondo'], 'i', 0);
    placement.placeInRoom(['plafon']);
  },
  solteiro(placement, theme) {
    placement.firstFit(
      ...[150, 120, 100].map(
        (L) => () =>
          placement.placeAgainstWall(
            'no',
            ['guarda-roupa', { L, corpo: theme.mad2, papel: 'guarda-roupa-solteiro' }],
            'f',
            0,
          ),
      ),
      () =>
        placement.placeAgainstWall(
          'sl',
          ['guarda-roupa', { L: 100, corpo: theme.mad2 }],
          'f',
          'guarda-roupa',
        ),
    );
    placement.firstFit(
      () =>
        placement.withModels(
          { b: ['cama-solteiro'], c: ['criado-mudo', (m) => moduleWidth(m) < 54] },
          (m) =>
            placement.placeAgainstWall(
              'no',
              [
                [m.b, 0, undefined, 0, { corpo: theme.mad2, colcha: theme.col, manta: theme.man }],
                [
                  m.c,
                  isCatalogModel(m.b) || isCatalogModel(m.c)
                    ? moduleWidth(m.b) / 2 + moduleWidth(m.c) / 2 + 4
                    : 73,
                  undefined,
                  0,
                  { corpo: theme.mad2 },
                  placement.fitDecorations(m.c, [['despertador', 0, 0]]),
                ],
              ],
              'i',
              0,
            ),
        ),
      () =>
        placement.placeAgainstWall(
          'nosl',
          ['cama-solteiro', { corpo: theme.mad2, colcha: theme.col, manta: theme.man }],
          'i',
          'cama',
        ),
    );
    placement.firstFit(
      () =>
        placement.random &&
        placement.random() < 0.5 &&
        placeWorkstation(
          placement,
          'nols',
          { L: 140 },
          [['notebook', 0, 0]],
          0,
          'm',
          0,
          theme.dest,
          'escrivaninha-juvenil',
        ),
      () =>
        placeWorkstation(
          placement,
          'nols',
          { L: 150, tampo: theme.mad2 },
          [
            ['computador', -28, 6],
            ['luminaria-mesa', 55, 0],
          ],
          -20,
          'm',
          0,
          theme.dest,
        ),
      () =>
        placeWorkstation(
          placement,
          'nols',
          { L: 100, tampo: theme.mad2 },
          [['notebook', 0, 0]],
          0,
          'm',
          'mesa',
          theme.dest,
        ),
    );
    placement.placeExtras(2, [
      ['chapeleira', 'losn'],
      ['comoda', 'losn', [['livros', 0, 0]]],
      ['climatizacao', 'losn'],
      ['ar-condicionado', 'nols', 0, 0, 'm'],
      ['estante-livros', 'losn', 0, { L: 120 }],
      ['puff', 'losn'],
      ['poltrona', 'losn'],
    ]);
    placement.placeInRoom(['tapete-redondo', { cor: theme.dest }], 0.5, 0.6, [0], 0);
    placement.placeAgainstWall('no', ['quadro', { L: 70, A: 70, e: 140 }], 'i', 0);
    placement.placeAgainstWall('sl', ['violao'], 'f', 0);
    placement.placeAgainstWall(
      'no',
      [
        'prateleira-decor',
        { e: 150 },
        [
          ['livros', -20, 0],
          ['suculentas', 20, 0],
        ],
      ],
      'm',
      0,
    );
    selectPlant(placement, 1) &&
      placement.placeAgainstWall('losn', [selectPlant(placement, 1)], 'f', 0);
    placement.placeInRoom(['pendente', { cor: theme.dest, A: 60 }], 0.5, 0.6, [0], 0);
  },
  infantil(placement, theme) {
    placement.firstFit(
      ...[120, 100].map(
        (L) => () =>
          placement.placeAgainstWall(
            'no',
            [
              'guarda-roupa',
              {
                L: L + (placement.random ? 25 : 0),
                corpo: 'branco',
                papel: 'guarda-roupa-infantil',
              },
            ],
            'f',
            0,
          ),
      ),
      () => placement.placeAgainstWall('sl', ['comoda'], 'f', 0),
    );
    placement.placeAgainstWall(
      'no',
      ['cama-casinha', { colcha: theme.col, manta: theme.man }],
      'i',
      'cama',
    );
    placement.placeAgainstWall(
      'nols',
      [
        'estante-brinquedos',
        {},
        [
          ['blocos', -30, 0],
          ['globo', 25, 0],
        ],
      ],
      'm',
    );
    placement.withModels({ m: ['mesa-infantil'], c: ['cadeira-infantil'] }, (m) =>
      placement.placeInRoom(
        [
          ['tapete-redondo', 0, 0, 0, { cor: theme.dest }],
          ...tableWithChairs(
            m.m,
            2,
            m.c,
            {},
            {},
            placement.fitDecorations(m.m, [['blocos', 0, 0]]),
            true,
          ),
        ],
        0.6,
        0.6,
        [0, 90],
        0,
      ),
    ) ||
      placement.placeInRoom(
        [
          ['tapete-redondo', 0, 0, 0, { cor: theme.dest }],
          ['mesinha', 0, 0],
        ],
        0.6,
        0.65,
        [0, 90],
        0,
      ) ||
      placement.placeInRoom(['tapete-redondo', { cor: theme.dest }], 0.6, 0.65, [0], 0);
    placement.placeInRoom(['cabana', { tecido: theme.dest }], 0.85, 0.85, [0, 270], 0);
    placement.placeInRoom(['urso'], 0.3, 0.85, [90, 180, 0], 0);
    placement.placeInRoom(['cavalinho'], 0.7, 0.5, [90, 0], 0);
    placement.placeExtras(1, [
      ['banco-infantil', 'olsn'],
      ['comoda-crianca', 'olsn', [['blocos', 0, 0]]],
      ['escrivaninha-juvenil', 'olsn', 0, { L: 130 }],
    ]);
    placement.placeAgainstWall('no', ['quadros-trio'], 'm', 0);
    placement.placeInRoom(['pendente', { cor: theme.dest, A: 60 }], 0.5, 0.5, [0], 0);
  },
  irmaos(placement, theme) {
    placement.placeAgainstWall(
      'no',
      ['beliche', { colcha: theme.col, manta: theme.man }],
      'i',
      'cama',
    );
    placement.placeAgainstWall(
      'no',
      ['guarda-roupa', { L: 120, corpo: 'branco', papel: 'guarda-roupa-infantil' }],
      'f',
      0,
    );
    placement.firstFit(() =>
      placeWorkstation(
        placement,
        'nols',
        { L: 120 },
        [
          ['notebook', -20, 0],
          ['luminaria-mesa', 40, 0],
        ],
        0,
        'm',
        undefined,
        theme.dest,
        placement.random && modelIdsForRole('escrivaninha-juvenil').length
          ? 'escrivaninha-juvenil'
          : 'escrivaninha',
      ),
    );
    placement.placeAgainstWall('nols', ['estante-brinquedos', {}, [['blocos', 0, 0]]], 'm', 0);
    placement.placeInRoom(['tapete-redondo', { cor: theme.dest }], 0.55, 0.65, [0], 0);
    placement.placeAgainstWall('ls', ['puff', { tecido: theme.dest }], 'm', 0);
    placement.placeInRoom(['cavalinho'], 0.5, 0.75, [90, 0], 0);
    placement.placeAgainstWall('no', ['quadro-branco', { L: 100, e: 135 }], 'm', 0);
    placement.placeInRoom(['ventilador-teto']);
  },
  bebe(placement, theme) {
    placement.placeAgainstWall('no', ['berco', { roupa: theme.col }], 'i');
    placement.placeAgainstWall('no', ['trocador', { roupa: theme.man }], 'f');
    placement.placeAgainstWall(
      'nols',
      [
        'comoda',
        { L: 90, papel: 'comoda-crianca' },
        [
          ['abajur', -20, 0],
          ['blocos', 22, 0],
        ],
      ],
      'm',
      0,
    );
    placement.placeInRoom(['tapete-redondo', { cor: theme.dest }], 0.55, 0.6, [0], 0);
    placement.placeAgainstWall(
      'osl',
      ['poltrona', { tecido: theme.dest, papel: 'poltrona-bebe' }],
      'f',
      0,
    );
    placement.placeInRoom(['cavalinho'], 0.55, 0.6, [90, 0], 0);
    placement.placeAgainstWall('ls', ['urso'], 'm', 0);
    placement.placeAgainstWall('osl', ['luminaria-piso'], 'm', 0);
    placement.placeAgainstWall('ls', ['cesto-roupa', { papel: '' }], 'f', 0);
    placement.placeAgainstWall('no', ['quadros-trio', { e: 145 }], 'm', 0);
    placement.placeInRoom(['plafon']);
  },
  banheiro(placement, theme) {
    const g = [100, 80, 70, 60];
    placement.firstFit(
      ...[
        [100, 90],
        [90, 80],
        [80, 75],
      ].flatMap(([L, P]) => [
        () => placement.placeAgainstWall('n', ['box', { L, P }], theme.bx || 'i', 0),
        () => placement.placeAgainstWall('n', ['box', { L, P }], 'f', 0),
        () => placement.placeAgainstWall('o', ['box', { L, P }], 'f', 0),
        () => placement.placeAgainstWall('o', ['box', { L, P }], 'i', 0),
      ]),
      () => placement.placeAgainstWall('sl', ['box', { L: 80, P: 75 }], 'f', 'box'),
    );
    const placeModelVanity = (max, walls = 'nols') =>
      placement.random &&
      placement.withModels({ g: ['gabinete-pia', (m) => moduleWidth(m) <= max] }, (m) => {
        if (!isCatalogModel(m.g)) return false;
        const topo = moduleHeight(m.g) + (catalog[m.g].elevacao || 0),
          [e] = placement.modelOptions(
            'espelho-banheiro',
            (q) => moduleWidth(q) <= moduleWidth(m.g) + 6 && catalog[q].elevacao >= topo,
            1,
          );
        return placement.placeAgainstWall(
          walls,
          [
            [m.g],
            e
              ? [e]
              : [
                  'espelho-banheiro',
                  0,
                  2,
                  0,
                  { L: Math.max(50, moduleWidth(m.g) - 10), A: 80, e: 118 },
                ],
          ],
          'm',
          0,
        );
      });
    (placement.random &&
      (placeModelVanity(theme.duplo ? 185 : theme.pia || 126) || placeModelVanity(88))) ||
      placement.firstFit(
        ...(theme.duplo ? [140, 120] : []).concat(g).flatMap((L) =>
          ['n', 'o', 'l', 's'].map(
            (w) => () =>
              placement.placeAgainstWall(
                w,
                [
                  ['gabinete-pia', 0, undefined, 0, { L, corpo: theme.mad }],
                  ['espelho-banheiro', 0, 2, 0, { L: Math.max(50, L - 10), A: 80, e: 118 }],
                ],
                'm',
                0,
              ),
          ),
        ),
        () =>
          placement.placeAgainstWall(
            'nols',
            [['pia-coluna'], ['espelho-redondo', 0, 2]],
            'm',
            'pia',
          ),
      );
    placement.firstFit(
      () =>
        placement.placeAgainstWall(
          'nols',
          [['vaso-sanitario'], ['papel-higienico', 36, undefined]],
          'f',
          0,
        ),
      () => placement.placeAgainstWall('nols', ['vaso-sanitario'], 'f'),
    );
    if (placement.width * placement.depth > 65000)
      placement.placeAgainstWall('osln', ['banheira'], 'm', 0);
    placement.placeAgainstWall('nols', ['toalheiro', { toalha: theme.dest }], 'm', 0);
    placement.placeAgainstWall('losn', ['cesto-roupa', { papel: '' }], 'f', 0);
    if (placement.width * placement.depth > 50000)
      placement.placeExtras(placement.width * placement.depth > 75000 ? 3 : 1, [
        ['coluna-banho', 'losn'],
        ['prateleira-banho', 'losn'],
        ['toalheiro-piso', 'losn'],
        ['banco-banho', 'losn'],
        ['toucador-banho', 'losn', [['velas', 0, 0]]],
      ]);
    const sink = placement.objects.find(
      ([q]) => /pia/.test(q.modulo) || matchesRole(q, 'gabinete-pia', 'pia-coluna'),
    );
    placement.placeInRoom(
      ['tapete-banho', { cor: theme.dest }],
      sink ? (sink[0].x + rotateOffset(0, 60, sink[0].giro)[0]) / placement.width : 0.5,
      sink ? (sink[0].y + rotateOffset(0, 60, sink[0].giro)[1]) / placement.depth : 0.5,
      [sink?.[0].giro || 0],
      0,
    );
    placement.placeInRoom(['plafon']);
  },
  lavabo(placement, theme) {
    placement.withModels({ g: ['pia-coluna', (m) => moduleWidth(m) < 90] }, (m) => {
      const e =
        isCatalogModel(m.g) &&
        placement.modelOptions(
          'espelho-banheiro',
          (q) =>
            moduleWidth(q) <= moduleWidth(m.g) + 10 &&
            catalog[q].elevacao >= moduleHeight(m.g) + (catalog[m.g].elevacao || 0),
          1,
        )[0];
      return placement.placeAgainstWall(
        'nlos',
        [[m.g], e ? [e] : ['espelho-redondo', 0, 2]],
        'm',
        'pia',
      );
    });
    placement.placeAgainstWall('nols', ['vaso-sanitario'], 'f');
    placement.placeAgainstWall('onls', ['papel-higienico'], 'm', 0);
    placement.placeAgainstWall('nols', ['toalheiro', { toalha: theme.dest }], 'm', 0);
    placement.placeInRoom(['plafon']);
  },
  lavanderia(placement, theme) {
    const l = (...m) => {
      let x = 0;
      const r = m.map(([n, op]) => {
        const w = moduleWidth(n, op),
          q = [n, x + w / 2, undefined, 0, op];
        x += w + 1;
        return q;
      });
      return r.map((q) => ((q[1] -= (x - 1) / 2), q));
    };
    const P = { m: ['lava-roupas'], s: ['secadora'], t: ['tanque'], a: ['armario-lavanderia'] },
      placeAppliances = (k, w, report) => () =>
        placement.withModels(Object.fromEntries([...k].map((i) => [i, P[i]])), (m) =>
          placement.placeAgainstWall(
            w,
            l(...[...k].map((i) => (i === 't' ? [m.t, { corpo: theme.fr }] : [m[i]]))),
            'm',
            report,
          ),
        );
    placement.firstFit(
      placeAppliances('msta', 'no', 0),
      placeAppliances('mst', 'no', 0),
      placeAppliances('mt', 'nols', 'máquinas'),
    );
    if (!placement.objects.some(([q]) => matchesRole(q, 'armario-lavanderia')))
      placement.placeAgainstWall('no', ['armario-lavanderia'], 'f', 0);
    placement.placeInRoom(['varal'], 0.5, 0.7, [0, 90], 0);
    placement.placeInRoom(['tabua-passar'], 0.8, 0.7, [0, 90], 0);
    placement.placeInRoom(['cesto-lavanderia', { cor: theme.dest }], 0.5, 0.8, [0, 90], 0);
    placement.placeAgainstWall(
      'no',
      [
        'aereo-cozinha',
        { L: placement.random ? 130 : 100, frente: theme.fr, papel: 'aereo-lavanderia' },
      ],
      'm',
      0,
    );
    placement.placeAgainstWall('losn', ['cesto-roupa'], 'f', 0);
    placement.placeExtras(2, [
      ['aspirador', 'losn'],
      ['bancada-lavanderia', 'losn', [['fruteira', 0, 0]]],
      ['prateleira-banho', 'losn'],
    ]);
    placement.placeInRoom(['plafon']);
  },
  closet(placement, theme) {
    const gr = [300, 260, 220, 200, 180, 160, 140, 120, 100, 90];
    placement.firstFit(
      ...gr.map(
        (L) => () =>
          placement.placeAgainstWall(
            'n',
            ['guarda-roupa', { L, corpo: theme.mad, papel: 'closet' }],
            'm',
            0,
          ),
      ),
      () => 0,
    );
    placement.firstFit(
      ...gr.map(
        (L) => () =>
          placement.placeAgainstWall(
            'o',
            ['guarda-roupa', { L, corpo: theme.mad, papel: 'closet' }],
            'm',
            0,
          ),
      ),
      () => 0,
    );
    placement.placeAgainstWall('ols', ['arara'], 'm', 0);
    if (placement.width > 270 && placement.depth > 270 && placement.random)
      placement.placeInRoom(['ilha-closet', {}, [['velas', 0, 0]]], 0.6, 0.6, [0, 90], 0);
    placement.placeExtras(2, [
      ['sapateira', 'lso', [['velas', 0, 0]]],
      ['toucador-banho', 'lso'],
      ['comoda', 'lso', [['escultura', 0, 0]]],
      ['bau', 'lso'],
    ]);
    placement.placeAgainstWall('losn', ['espelho-chao'], 'f', 0);
    placement.placeInRoom(['puff', { tecido: theme.dest }], 0.6, 0.6, [0], 0);
    placement.placeInRoom(['plafon']);
  },
  escritorio(placement, theme) {
    placement.firstFit(() =>
      placeWorkstation(
        placement,
        'no',
        { L: 160, tampo: theme.mad2 },
        [
          ['computador', -30, 6],
          ['impressora', 52, 4],
        ],
        -20,
        'm',
        'mesa',
        theme.dest,
      ),
    );
    placement.placeAgainstWall(
      'no',
      ['estante-livros', { L: placement.random ? 140 : 90, corpo: theme.mad2 }],
      'f',
      0,
    );
    placement.placeExtras(2, [
      ['armario-escritorio', 'olsn', [['impressora', 0, 0]]],
      ['aereo-escritorio', 'nols'],
      ['secretaria', 'olsn'],
      ['climatizacao', 'olsn'],
      ['ar-condicionado', 'nols', 0, 0, 'm'],
      ['chapeleira', 'olsn'],
      ['luminaria-piso', 'olsn'],
    ]);
    placement.placeAgainstWall('ols', ['arquivo-aco', {}, [['planta-vaso', 0, 0]]], 'f', 0);
    placement.placeAgainstWall('lso', ['poltrona', { tecido: theme.dest }], 'f', 0);
    placement.placeInRoom(['tapete', { L: 180, P: 120, cor: theme.tap }], 0.5, 0.6, [0, 90], 0);
    placement.placeAgainstWall('no', ['quadro-branco', { L: 110, e: 130 }], 'm', 0);
    placement.placeAgainstWall('losn', ['cacto'], 'i', 0);
    placement.placeAgainstWall('no', ['relogio'], 'f', 0);
    placement.placeInRoom(['plafon']);
  },
  corredor(placement, theme) {
    const h = placement.width > placement.depth;
    placement.placeInRoom(
      [
        'tapete',
        {
          L: Math.min(400, Math.round(Math.max(placement.width, placement.depth) * 0.6)),
          P: 60,
          cor: theme.tap,
        },
      ],
      0.5,
      0.5,
      [h ? 0 : 90],
      0,
    );
    placement.placeAgainstWall(
      h ? 'ns' : 'ol',
      [
        'aparador',
        { L: 90, tampo: theme.mad2 },
        [
          ['flores', -20, 0],
          ['livros', 20, 0],
        ],
      ],
      'm',
      0,
    );
    for (const k of ['i', 'm', 'f'])
      placement.placeAgainstWall(h ? 'n' : 'o', ['quadro', { L: 60, A: 70, e: 130 }], k, 0);
    placement.placeInRoom(['plafon']);
  },
  varanda(placement, theme) {
    const g = placement.depth > 260 && placement.width > 260;
    const cj =
      placement.random &&
      placement.random() < 0.65 &&
      (placeDiningTable(
        placement,
        'mesa-externa',
        4,
        'cadeira-externa',
        { L: g ? 200 : 125 },
        {},
        [['fruteira', 0, 0]],
        0.6,
        0.55,
        [0, 90],
      ) ||
        placement.withModels(
          { m: ['mesa-bistro', (m) => moduleWidth(m) < 80], c: ['cadeira-externa'] },
          (m) =>
            placement.placeInRoom(
              tableWithChairs(
                m.m,
                2,
                m.c,
                {},
                {},
                placement.fitDecorations(m.m, [['suculentas', 0, 0]]),
                true,
              ),
              0.6,
              0.55,
              [0, 90],
              0,
            ),
        ));
    placement.placeExtras(g ? 3 : 1, [
      ['balcao-gourmet', 'nols', [['fruteira', 0, 0]]],
      ['balanco', 'olsn'],
      ['leito-externo', 'olsn'],
      ['armario-externo', 'olsn'],
      ['banco-externo', 'olsn'],
    ]);
    if (cj) placement.placeAgainstWall('nols', ['sofa-externo'], 'm', 0);
    else if (g)
      placement.placeInRoom(
        [
          ['guarda-sol', 0, 0, 0, { tecido: theme.dest }],
          ['cadeira-corda', 0, -80, 0],
          ['cadeira-corda', 0, 80, 180],
        ],
        0.6,
        0.6,
        [0, 90],
        0,
      );
    else
      placement.firstFit(
        () =>
          placement.placeAgainstWall(
            'nols',
            [
              ['sofa-externo', 0, undefined],
              ['mesa-centro', 0, 115, 0, { L: 80, tampo: theme.mad }, [['suculentas', 0, 0]]],
            ],
            'm',
            0,
          ),
        () => placement.placeAgainstWall('nols', ['sofa-externo'], 'm', 0),
        () => 0,
      );
    placement.placeAgainstWall('nols', ['churrasqueira'], 'f', 0);
    placement.withModels(
      {
        c: ['cadeira-corda', (m) => moduleWidth(m) < 95 && moduleHeight(m) < 110],
        m: [
          placement.random && modelIdsForRole('mesa-lateral-externa').length
            ? 'mesa-lateral-externa'
            : 'mesa-lateral',
        ],
      },
      (m) => {
        const d =
          isCatalogModel(m.c) || isCatalogModel(m.m)
            ? moduleWidth(m.m) / 2 + moduleDepth(m.c) / 2 + 4
            : 55;
        return placement.placeInRoom(
          [
            [m.c, -d, 0, 90],
            [m.m, 0, 0, 0, {}, placement.fitDecorations(m.m, [['suculentas', 0, 0]])],
            [m.c, d, 0, 270],
          ],
          0.3,
          0.5,
          [0, 90],
          0,
        );
      },
    );
    placement.placeAgainstWall('nols', ['espreguicadeira'], 'm', 0);
    placement.placeAgainstWall('nols', ['palmeira'], 'i', 0);
    placement.placeAgainstWall('slno', ['floreira', { L: 120 }], 'm', 0);
    placement.placeAgainstWall('no', ['jardim-vertical', { L: 100 }], 'm', 0);
    placement.placeAgainstWall('losn', ['monstera'], 'f', 0);
    placement.placeAgainstWall('no', ['arandela'], 'f', 0);
  },
  estudio(placement, theme) {
    placement.withModels(
      {
        b: ['cama-casal', (m) => moduleWidth(m) < 176 && moduleHeight(m) < 130],
        c: ['criado-mudo', (m) => moduleWidth(m) < 54],
      },
      (m) =>
        placement.placeAgainstWall(
          'no',
          [
            [m.b, 0, undefined, 0, { L: 150, colcha: theme.col, manta: theme.man }],
            [
              m.c,
              isCatalogModel(m.b) || isCatalogModel(m.c)
                ? moduleWidth(m.b, { L: 150 }) / 2 + moduleWidth(m.c) / 2 + 4
                : 100,
              undefined,
              0,
              { corpo: theme.mad },
              placement.fitDecorations(m.c, [['abajur', 0, 0]]),
            ],
          ],
          'i',
          'cama',
        ),
    );
    placement.firstFit(
      ...[150, 120, 100].map(
        (L) => () =>
          placement.placeAgainstWall('no', ['guarda-roupa', { L, corpo: theme.mad }], 'f', 0),
      ),
    );
    placement.firstFit(
      ...[
        [150, 180, 230],
        [120, 180, 215],
        [120, 160, 200],
      ].map(
        ([r, f, d]) =>
          () =>
            placement.withModels(
              {
                r: [
                  'rack',
                  (m) => moduleWidth(m) <= r + 40 && fitsTelevision(m) && moduleHeight(m) < 64,
                ],
                f: ['sofa', (m) => moduleWidth(m) <= f + 40],
              },
              (m) => {
                const oR = { L: r, corpo: theme.mad },
                  oS = { L: f, tecido: theme.tec, almofada: theme.alm },
                  y =
                    isCatalogModel(m.r) || isCatalogModel(m.f)
                      ? moduleDepth(m.r, oR) + d - 85 + moduleDepth(m.f, oS) / 2
                      : d;
                return placement.placeAgainstWall(
                  'lso',
                  [
                    [
                      m.r,
                      0,
                      undefined,
                      0,
                      oR,
                      placement.fitDecorations(m.r, [['televisao', 0, -4]]),
                    ],
                    ['tapete', 0, d / 2 + 25, 0, { L: 220, P: 140, cor: theme.tap }],
                    [m.f, 0, y, 180, oS],
                  ],
                  'f',
                  0,
                );
              },
            ),
      ),
      () =>
        placement.placeAgainstWall(
          'ols',
          ['sofa', { L: 180, tecido: theme.tec, almofada: theme.alm }],
          'f',
          'sofá',
        ),
    );
    placement.firstFit(
      () =>
        placeDiningTable(
          placement,
          'mesa-jantar-redonda',
          2,
          'cadeira-jantar',
          {},
          {},
          [['flores', 0, 0]],
          0.5,
          0.6,
          [0, 90],
        ),
      () =>
        placeWorkstation(
          placement,
          'nosl',
          { L: 100, tampo: theme.mad2 },
          [['notebook', 0, 0]],
          0,
          'f',
          0,
          theme.dest,
        ),
    );
    placement.placeAgainstWall('losn', ['monstera'], 'i', 0);
    placement.placeAgainstWall('no', ['quadro', { L: 90, A: 60, e: 150 }], 'i', 0);
    placement.placeAgainstWall('ol', ['quadros-trio'], 'm', 0);
    placement.placeInRoom(['ventilador-teto'], 0.5, 0.5, [0], 0);
  },
  copa(placement, theme) {
    const f = { frente: theme.fr },
      m = (b) => {
        let x = 0;
        const l = [];
        for (const [n, op, k] of [
          ['geladeira', {}],
          ['fogao', {}],
          ['balcao-pia', { L: b, ...f }],
        ]) {
          const w = moduleWidth(n, op);
          l.push([n, x + w / 2, undefined, 0, op]);
          x += w;
        }
        return l.map((q) => ((q[1] -= x / 2), q));
      };
    placeModelKitchen(placement, 'los', 'm') ||
      placement.firstFit(
        () => placement.placeAgainstWall('los', m(110), 'm', 0),
        () => placement.placeAgainstWall('los', m(100), 'm', 'copa'),
      );
    placement.placeAgainstWall('nol', ['aereo-cozinha', { L: 100, ...f }], 'f', 0);
    placement.placeAgainstWall('ons', ['lixeira'], 'f', 0);
    placement.placeAgainstWall('no', ['quadro', { L: 50, A: 60, e: 140 }], 'm', 0);
    placement.placeInRoom(['plafon']);
  },
  hall(placement, theme) {
    placement.placeAgainstWall('o', ['elevador'], 95, 'elevador 1');
    placement.placeAgainstWall('o', ['elevador'], 267, 'elevador 2');
    placement.placeAgainstWall(
      'l',
      [
        'aparador',
        { L: 90, tampo: theme.mad2 },
        [
          ['flores', -20, 0],
          ['livros', 20, 0],
        ],
      ],
      'm',
      0,
    );
    placement.placeAgainstWall('l', ['espelho-redondo'], 'm', 0);
    placement.placeAgainstWall('ls', ['monstera'], 'f', 0);
    placement.placeAgainstWall('l', ['extintor'], 'i', 0);
    placement.placeInRoom(['plafon'], 0.72, 0.5);
  },
  // The theme selects the wall for the elevators or stairs.
  elevs(placement, theme) {
    const m = WALL_ROTATION[theme.w] % 180 ? placement.depth : placement.width,
      c = theme.em ?? m / 2;
    placement.placeAgainstWall(theme.w, ['elevador'], c - 88, 'elevador 1');
    placement.placeAgainstWall(theme.w, ['elevador'], c + 88, 'elevador 2');
    placement.placeInRoom(['plafon']);
  },
  escadaria(placement, theme) {
    placement.placeAgainstWall(theme.w, ['escada-predio'], 'm', 'escada');
  },
  escada(placement, theme) {
    placement.placeAgainstWall('s', ['escada-predio'], 'm', 'escada');
    placement.placeAgainstWall('ol', ['extintor'], 'i', 0);
  },
  circula(placement, theme) {
    const k = Math.max(1, Math.round(placement.width / 420));
    for (let i = 0; i < k; i++) {
      const a = (placement.width * (i + 0.5)) / k;
      placement.placeAgainstWall(
        'ns',
        i % 3 === 1
          ? ['cacto']
          : i % 3
            ? ['banco-cama', { L: 100, tecido: theme.dest }]
            : ['aparador', { L: 90, tampo: theme.mad2 }, [['flores', 0, 0]]],
        a,
        0,
      );
      placement.placeAgainstWall('ns', ['quadro', { L: 80, A: 60, e: 140 }], a, 0);
      placement.placeInRoom(['plafon'], (i + 0.5) / k, 0.5, [0], 0);
    }
    placement.placeAgainstWall('ns', ['extintor'], 'm', 0);
    placement.placeAgainstWall('ns', ['extintor'], 'f', 0);
    placement.placeInRoom(['tapete', { L: 300, P: 80, cor: theme.tap }], 0.5, 0.5, [0], 0);
  },
  convivio(placement, theme) {
    placement.placeAgainstWall(
      'sol',
      ['sofa', { L: 180, tecido: theme.tec, almofada: theme.alm }],
      'm',
      0,
    );
    placement.placeInRoom(['tapete-redondo', { cor: theme.dest }], 0.5, 0.55, [0], 0);
    placement.placeInRoom(['mesa-centro-redonda', {}, [['livros', 0, 0]]], 0.5, 0.55, [0], 0);
    placement.placeAgainstWall('olsn', ['poltrona', { tecido: theme.dest }], 'm', 0);
    placement.placeAgainstWall('nols', ['estante-livros', { L: 90, corpo: theme.mad2 }], 'f', 0);
    placement.placeAgainstWall('losn', ['monstera'], 'f', 0);
    placement.placeAgainstWall('on', ['quadros-trio'], 'm', 0);
    placement.placeInRoom(['plafon']);
  },
  portaria(placement, theme) {
    placement.placeAgainstWall(
      'olsn',
      [
        [
          'balcao-portaria',
          0,
          170,
          0,
          {},
          [
            ['computador', -50, -14],
            ['flores', 70, -14],
          ],
        ],
        ['cadeira-escritorio', -50, 75, 0],
      ],
      'm',
      'balcão',
    );
    placement.placeAgainstWall('sno', ['caixas-correio'], 'i', 0);
    placement.placeAgainstWall('sno', ['caixas-correio'], 'i', 0);
    placement.placeInRoom(
      [
        ['tapete', 0, 0, 0, { L: 300, P: 220, cor: theme.tap }],
        [
          'mesa-centro',
          0,
          0,
          0,
          { tampo: theme.mad },
          [
            ['livros', -20, 0],
            ['flores', 20, 0],
          ],
        ],
        ['sofa', 0, 115, 180, { L: 210, tecido: theme.tec, almofada: theme.alm }],
        ['poltrona', -50, -100, 0, { tecido: theme.dest }],
        ['poltrona', 50, -100, 0, { tecido: theme.dest }],
      ],
      0.75,
      0.5,
      [90, 270, 0, 180],
      'estar',
    );
    for (const k of ['i', 'f']) {
      placement.placeAgainstWall('nl', ['palmeira'], k, 0);
      placement.placeAgainstWall('sol', ['monstera'], k, 0);
    }
    placement.placeAgainstWall('ns', ['relogio'], 'm', 0);
    placement.placeAgainstWall('ls', ['quadro', { L: 120, A: 80, e: 140 }], 'm', 0);
    placement.placeAgainstWall('ns', ['extintor'], 'f', 0);
    placement.placeInRoom(['lustre'], 0.5, 0.5, [0], 0);
  },
  festas(placement, theme) {
    const [fm] = placement.modelOptions('mesa-jantar-redonda', (m) => moduleWidth(m) < 130, 1),
      [fc] = placement.modelOptions('cadeira-jantar', null, 1),
      placePartyTable = (x, y) =>
        placement.placeInRoom(
          tableWithChairs(
            fm || 'mesa-jantar-redonda',
            4,
            fc || 'cadeira-jantar',
            {},
            {},
            placement.fitDecorations(fm || 'mesa-jantar-redonda', [['flores', 0, 0]]),
            true,
          ),
          x,
          y,
          [0],
          0,
        );
    for (const [x, y] of [
      [0.25, 0.35],
      [0.7, 0.35],
      [0.25, 0.75],
      [0.7, 0.75],
    ])
      placePartyTable(x, y);
    placement.placeAgainstWall(
      'osl',
      [
        'buffet',
        { corpo: theme.mad, frente: theme.fr },
        [
          ['velas', -50, 0],
          ['fruteira', 40, 0],
        ],
      ],
      'm',
      0,
    );
    placement.placeAgainstWall('osnl', ['carrinho-bar'], 'f', 0);
    placement.placeAgainstWall('nosl', ['palmeira'], 'f', 0);
    placement.placeAgainstWall('sol', ['quadros-trio'], 'm', 0);
    placement.placeInRoom(['pendente-trio'], 0.5, 0.5, [0], 0);
  },
  academia(placement, theme) {
    placement.placeAgainstWall('sol', ['esteira'], 'i', 0);
    placement.placeAgainstWall('sol', ['esteira', { cor: 'petroleo' }], 'i', 0);
    placement.placeAgainstWall('sol', ['esteira'], 'i', 0);
    placement.placeAgainstWall('olsn', ['halteres'], 'm', 0);
    placement.placeAgainstWall('olsn', ['halteres', { cor: 'marsala' }], 'm', 0);
    placement.placeAgainstWall(
      'olsn',
      ['espelho-banheiro', { papel: '', L: 180, A: 120, e: 90 }],
      'm',
      0,
    );
    placement.placeInRoom(['tapete', { L: 180, P: 65, cor: 'verde' }], 0.6, 0.4, [0], 0);
    placement.placeInRoom(['tapete', { L: 180, P: 65, cor: 'azul' }], 0.6, 0.6, [0], 0);
    placement.placeInRoom(['bicicleta'], 0.8, 0.8, [90, 0], 0);
    placement.placeExtras(3, [
      ['banco-treino', 'lsn'],
      ['banco-treino', 'lsn'],
      ['climatizacao', 'lsn'],
      ['armario-hobby', 'lsn'],
    ]);
    placement.placeAgainstWall('ls', ['banco-jantar', { L: 120 }], 'f', 0);
    placement.placeAgainstWall('nosl', ['relogio'], 'm', 0);
    placement.placeInRoom(['ventilador-teto'], 0.5, 0.5, [0], 0);
  },
  brinca(placement, theme) {
    placement.placeInRoom(['tapete-redondo', { cor: theme.dest }], 0.4, 0.5, [0], 0);
    placement.withModels({ m: ['mesa-infantil'], c: ['cadeira-infantil'] }, (m) =>
      placement.placeInRoom(
        [
          ['tapete-redondo', 0, 0, 0, { cor: theme.dest }],
          ...tableWithChairs(
            m.m,
            2,
            m.c,
            {},
            {},
            placement.fitDecorations(m.m, [['blocos', 0, 0]]),
            true,
          ),
        ],
        0.4,
        0.6,
        [0, 90],
        0,
      ),
    ) || placement.placeInRoom(['mesinha'], 0.4, 0.5, [0], 0);
    placement.placeExtras(2, [
      ['banco-infantil', 'olsn'],
      ['estante-brinquedos', 'olsn', [['blocos', 0, 0]]],
      ['cama-casinha', 'olsn'],
    ]);
    placement.placeInRoom(['cabana', { tecido: theme.dest }], 0.85, 0.8, [0, 270], 0);
    placement.placeAgainstWall(
      'nols',
      [
        'estante-brinquedos',
        {},
        [
          ['blocos', -30, 0],
          ['globo', 25, 0],
        ],
      ],
      'm',
      0,
    );
    placement.placeAgainstWall('nols', ['estante-brinquedos', {}, [['blocos', 0, 0]]], 'f', 0);
    placement.placeInRoom(['cavalinho'], 0.7, 0.5, [90, 0], 0);
    placement.placeInRoom(['urso'], 0.2, 0.8, [180, 90], 0);
    placement.placeAgainstWall('olsn', ['puff', { tecido: theme.dest }], 'i', 0);
    placement.placeAgainstWall('nosl', ['quadro-branco', { L: 100, e: 120 }], 'm', 0);
    placement.placeInRoom(['plafon']);
  },
  cowork(placement, theme) {
    const [cm] = placement.modelOptions(
        'mesa-jantar',
        (m) => moduleWidth(m) > 145 && moduleWidth(m) < 200,
        1,
      ),
      [cc] = placement.modelOptions('cadeira-escritorio', (m) => moduleWidth(m) < 69, 1);
    for (const [x, y] of [
      [0.25, 0.4],
      [0.7, 0.4],
    ])
      if (cm && cc)
        placement.placeInRoom(
          tableWithChairs(
            cm,
            4,
            cc,
            {},
            {},
            placement.fitDecorations(cm, [
              ['notebook', -40, 0],
              ['notebook', 40, 0],
            ]),
            false,
          ),
          x,
          y,
          [0, 90],
          0,
        );
      else
        placement.placeInRoom(
          [
            [
              'mesa-jantar',
              0,
              0,
              0,
              { L: 160, tampo: theme.mad2, pe: theme.mad2 },
              [
                ['notebook', -40, 0],
                ['notebook', 40, 0],
              ],
            ],
            ...[-40, 40].flatMap((a) => [
              ['cadeira-escritorio', a, -82, 0, { tecido: theme.dest }],
              ['cadeira-escritorio', a, 82, 180, { tecido: theme.dest }],
            ]),
          ],
          x,
          y,
          [0, 90],
          0,
        );
    placement.placeAgainstWall('nosl', ['quadro-branco', { L: 120, e: 110 }], 'm', 0);
    placement.placeAgainstWall('nosl', ['estante-livros', { L: 90, corpo: theme.mad2 }], 'f', 0);
    placement.placeExtras(2, [
      ['armario-escritorio', 'olsn', [['impressora', 0, 0]]],
      ['aereo-escritorio', 'olsn'],
      ['biombo', 'olsn'],
      ['estante-livros', 'olsn', 0, { L: 160 }],
    ]);
    placement.placeAgainstWall(
      'losn',
      ['impressora-mesa' in catalog ? 'impressora-mesa' : 'arquivo-aco'],
      'f',
      0,
    );
    placement.placeAgainstWall('losn', ['cacto'], 'i', 0);
    placement.placeInRoom(['pendente-trio'], 0.5, 0.5, [0, 90], 0);
  },
  jogos(placement, theme) {
    placement.placeInRoom(['sinuca', { corpo: theme.mad }], 0.4, 0.55, [0, 90], 'sinuca');
    placement.placeAgainstWall('losn', ['carrinho-bar'], 'f', 0);
    placement.placeAgainstWall('losn', ['poltrona', { tecido: theme.dest }], 'm', 0);
    placement.withModels(
      {
        m: ['mesa-jogos', (m) => moduleWidth(m) < 140 && moduleDepth(m) < 100],
        c: ['cadeira-jantar'],
      },
      (m) =>
        placement.placeInRoom(tableWithChairs(m.m, 2, m.c, {}, {}, [], true), 0.8, 0.7, [0, 90], 0),
    ) ||
      placeDiningTable(
        placement,
        'mesa-jantar-redonda',
        4,
        'cadeira-jantar',
        {},
        {},
        [],
        0.8,
        0.7,
        [0],
      );
    placement.placeExtras(3, [
      ['poltrona-cinema', 'losn'],
      ['armario-hobby', 'losn'],
      ['movel-audio', 'losn', [['toca-discos', 0, 0]]],
      ['armario-bar', 'losn'],
      ['mesa-jogos', 'losn', 0, { L: 130 }],
    ]);
    placement.placeAgainstWall(
      'nosl',
      ['aparador', { tampo: theme.mad2 }, [['toca-discos', -20, 0]]],
      'm',
      0,
    );
    placement.placeAgainstWall('nosl', ['quadros-trio'], 'm', 0);
    placement.placeInRoom(['pendente-trio'], 0.4, 0.5, [0], 0);
  },
  lavacol(placement, theme) {
    placement.placeAgainstWall(
      'sonl',
      [['lava-roupas'], ['secadora', 62], ['lava-roupas', 124]],
      'm',
      0,
    ) || placement.placeAgainstWall('sonl', [['lava-roupas'], ['secadora', 62]], 'm', 0);
    placement.placeInRoom(['cesto-lavanderia', { cor: theme.dest }], 0.5, 0.6, [0, 90], 0);
    placement.placeAgainstWall('losn', ['cesto-roupa'], 'f', 0);
    placement.placeInRoom(['plafon']);
  },
  despensa(placement, theme) {
    placement.placeExtras(1, [['despensa', 'nol', 0, 0, 'm']]);
    placement.placeAgainstWall(
      'no',
      [
        'estante-aberta',
        { L: 100, tampo: theme.mad2 },
        [
          ['panelas', 0, 0, 0, 1],
          ['fruteira', -20, 0, 0, 2],
          ['livros', 25, 0, 0, 2],
        ],
      ],
      'm',
    );
    placement.placeAgainstWall('nol', ['armario-lavanderia'], 'f', 0);
    placement.placeAgainstWall('lso', ['lixeira'], 'f', 0);
    placement.placeInRoom(['plafon']);
  },
};

export function furnishRoom(placement, theme) {
  RECIPES_BY_ROOM_TYPE[placement.room.tipo]?.(placement, theme);
}
