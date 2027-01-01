import { MODULOS as FURNITURE } from '../../assets/catalog.js';

// Theme keys and fields are consumed by the editor and furnishing rules.
const createTheme = (name, palette, flooring, walls, wetWalls) => ({
  nome: name,
  tema: palette,
  piso: flooring,
  paredes: walls,
  molhado: wetWalls,
});
export const THEMES = {
  marinho: createTheme(
    'Azul e madeira escura',
    {
      estilos: ['Art déco', 'Clássico', 'Retrô', 'Contemporâneo'],
      mad: 'nogueira',
      mad2: 'carvalho',
      tec: 'linho',
      alm: 'petroleo',
      dest: 'mostarda',
      fr: 'petroleo',
      tap: 'linho',
      col: 'petroleo',
      man: 'mostarda',
    },
    ['nogueira', 'mel'],
    ['areia', 'petroleo', 'claro', 'areia'],
    ['petroleo', 'claro', 'cimento'],
  ),
  natural: createTheme(
    'Verde natural',
    {
      estilos: ['Orgânico', 'Boho', 'Moderno brasileiro', 'Rústico', 'Praiano'],
      mad: 'carvalho',
      mad2: 'carvalho',
      tec: 'verde',
      alm: 'mostarda',
      dest: 'terracota',
      fr: 'verde',
      tap: 'linho',
      col: 'verde',
      man: 'linho',
    },
    ['carvalho', 'mel'],
    ['verde', 'claro', 'areia', 'areia'],
    ['verde', 'claro', 'terracota'],
  ),
  urbano: createTheme(
    'Cinza urbano',
    {
      estilos: ['Industrial', 'Urbano compacto', 'Moderno', 'Contemporâneo'],
      mad: 'grafite',
      mad2: 'mel',
      tec: 'grafite',
      alm: 'terracota',
      dest: 'petroleo',
      fr: 'grafite',
      tap: 'linho',
      col: 'azul',
      man: 'linho',
    },
    ['cimento', 'mel'],
    ['cimento', 'claro', 'cimento', 'petroleo'],
    ['cimento', 'claro', 'branco'],
  ),
  quente: createTheme(
    'Quente e colorido',
    {
      estilos: ['Retrô', 'Moderno brasileiro', 'Boho', 'Moderno'],
      mad: 'mel',
      mad2: 'mel',
      tec: 'petroleo',
      alm: 'mostarda',
      dest: 'marsala',
      fr: 'marsala',
      tap: 'linho',
      col: 'marsala',
      man: 'mostarda',
    },
    ['mel', 'carvalho'],
    ['terracota', 'areia', 'marsala', 'rosa'],
    ['terracota', 'marsala', 'claro'],
  ),
  claro: createTheme(
    'Claro escandinavo',
    {
      estilos: ['Escandinavo', 'Japandi', 'Minimalista', 'Praiano'],
      mad: 'carvalho',
      mad2: 'claro',
      tec: 'claro',
      alm: 'azul',
      dest: 'azul',
      fr: 'branco',
      tap: 'linho',
      col: 'linho',
      man: 'azul',
    },
    ['carvalho', 'claro'],
    ['branco', 'claro', 'branco', 'areia'],
    ['branco', 'claro'],
  ),
  suave: createTheme(
    'Rosa suave',
    {
      estilos: ['Provençal', 'Escandinavo', 'Minimalista', 'Orgânico'],
      mad: 'branco',
      mad2: 'carvalho',
      tec: 'rosa',
      alm: 'claro',
      dest: 'verde',
      fr: 'rosa',
      tap: 'linho',
      col: 'rosa',
      man: 'linho',
    },
    ['carvalho', 'claro'],
    ['rosa', 'claro', 'areia', 'verde'],
    ['rosa', 'claro', 'branco'],
  ),
};

export const FURNISHING_OMISSION = { pouca: 0.6, media: 0.22, cheia: 0 };

export function selectTheme(parameters, random) {
  return THEMES[parameters.tema] || THEMES[random.de(Object.keys(THEMES))];
}

const WET_ROOM_TYPES = ['banheiro', 'lavanderia', 'lavabo', 'cozinha', 'academia', 'despensa'];

export function selectFlooring(type, style, random) {
  // The kitchen option consumes a draw even when another flooring is selected.
  return (
    {
      banheiro: 'marmore',
      lavabo: 'marmore',
      cozinha: random.de(['cimento', 'claro']),
      lavanderia: 'cimento',
      academia: 'cimento',
      despensa: 'cimento',
    }[type] || style.piso[0]
  );
}

export function selectWall(type, style, random) {
  return random.de(WET_ROOM_TYPES.includes(type) ? style.molhado : style.paredes);
}
// Pick furnishing options before handing the room to the placement generator.
export function selectRoomOptions(type, width, depth, style, random) {
  const options = {};
  const area = width * depth;
  const span = Math.min(width, depth);

  if (['casal', 'solteiro', 'infantil', 'irmaos', 'bebe'].includes(type)) {
    options.col = random.de([
      style.tema.col,
      'petroleo',
      'verde',
      'marsala',
      'azul',
      'terracota',
      style.tema.col,
    ]);
    options.dest = random.de([style.tema.dest, style.tema.dest, 'mostarda', 'terracota', 'verde']);
  }
  if (type === 'casal') {
    options.cama = random.de(['cama-casal', 'cama-estofada', 'cama-dossel']);
    options.camaL =
      area < 125000 || span < 345
        ? 150
        : area < 160000
          ? random.de([150, 160])
          : random.de([160, 180]);
    options.esp = random.chance(0.35);
    if (!FURNITURE[options.cama].limites?.largura && (area < 140000 || span < 360))
      options.cama = 'cama-casal';
  }
  if (type === 'sala') {
    options.sofa = span < 380 ? 180 : random.de([210, 230]);
    if (span >= 400 && area > 230000) options.jantar = random.de([4, 6]);
    else if (area > 190000) options.jantar = 4;
    options.jx = random.de([0.3, 0.5, 0.7]);
    options.jy = random.de([0.25, 0.75, 0.8]);
    if (area > 260000) options.extra = random.de([0, 'piano', 'lareira', 0]);
    if (area > 330000 && random.chance(0.4)) options.extra = 'sinuca';
  }
  if (type === 'cozinha') {
    if (area > 105000) options.mesa = area > 170000 ? 6 : area > 135000 ? 4 : 2;
    options.mx = random.de([0.4, 0.6]);
    options.my = random.de([0.65, 0.7]);
    if (area > 150000 && span > 330 && random.chance(0.4)) {
      options.ilha = 1;
      delete options.mesa;
    }
    if (random.chance(0.3)) options.gel = 'geladeira-duplex';
  }
  if (type === 'banheiro') {
    options.bx = random.de(['i', 'f']);
    if (area > 75000 && random.chance(0.4)) options.duplo = 1;
  }
  return options;
}
