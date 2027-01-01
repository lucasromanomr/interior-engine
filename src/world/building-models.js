// Each mapped tower uses the closest footprint model with its own height, position, and heading.
// The tower is centered at (0, 0), with the entrance on the negative y side. Units are meters.
const recessedFootprint = (w, d, a, r) => {
  const x = w / 2,
    y = d / 2;
  return [
    [-x, -y],
    [-x + a, -y],
    [-x + a, -y + r],
    [x - a, -y + r],
    [x - a, -y],
    [x, -y],
    [x, y],
    [x - a, y],
    [x - a, y - r],
    [-x + a, y - r],
    [-x + a, y],
    [-x, y],
  ];
};
const rectangleFootprint = (w, d) => [
  [-w / 2, -d / 2],
  [w / 2, -d / 2],
  [w / 2, d / 2],
  [-w / 2, d / 2],
];
const createTowerModel = (name, footprint, layout, options) => ({
  nome: name,
  p: footprint,
  planta: layout,
  andares: 6,
  entrada: [0, footprint[0][1] + (layout.r || 0) / 100, 5, 3, 0],
  ...options,
});
const TOWER_MODELS = {
  h20: createTowerModel('Quatro por andar', recessedFootprint(19.6, 19.6, 5.8, 1.7), {
    c: 580,
    r: 170,
  }),
  h26: createTowerModel(
    'Quatro por andar, largo',
    recessedFootprint(26, 20, 6.4, 1.2),
    { c: 640, r: 120 },
    { varandas: [0, 4, 6, 10].map((i) => [i, 0.5, 4.6, 1.25]) },
  ),
  h28: createTowerModel(
    'Quatro por andar, grande',
    recessedFootprint(28, 24, 6.4, 1.6),
    { c: 640, r: 160 },
    { varandas: [0, 4, 6, 10].map((i) => [i, 0.5, 4.6, 1.25]) },
  ),
  duo18: createTowerModel('Dois por andar, compacto', rectangleFootprint(18, 14), { tipo: 'duo' }),
  duo21: createTowerModel(
    'Dois por andar',
    rectangleFootprint(21, 15),
    { tipo: 'duo' },
    {
      varandas: [
        [2, 0.25, 4.8, 1.4],
        [2, 0.75, 4.8, 1.4],
      ],
    },
  ),
  duo25: createTowerModel(
    'Dois por andar, amplo',
    rectangleFootprint(25, 15.5),
    { tipo: 'duo' },
    {
      varandas: [
        [2, 0.25, 5.6, 1.4],
        [2, 0.75, 5.6, 1.4],
      ],
    },
  ),
  largo30: createTowerModel(
    'Dois por andar, em lâmina',
    rectangleFootprint(30, 16),
    { tipo: 'largo' },
    {
      varandas: [
        [2, 0.25, 6, 1.4],
        [2, 0.75, 6, 1.4],
      ],
    },
  ),
  largo37: createTowerModel(
    'Dois por andar, em lâmina longa',
    rectangleFootprint(37, 15.6),
    { tipo: 'largo' },
    {
      varandas: [
        [2, 0.25, 6.6, 1.4],
        [2, 0.75, 6.6, 1.4],
      ],
    },
  ),
};
for (const [id, m] of Object.entries(TOWER_MODELS)) m.id = 'modelo-' + id;
// Facade paint colors for walls, recesses, and trim.
const FACADE_PALETTES = [
  { parede: '#efe3c4', fundo: '#e3d2a8', detalhe: '#d8c294' },
  { parede: '#efece6', fundo: '#99705c', detalhe: '#7d5747' },
  { parede: '#eeede8', fundo: '#d5d6d3', detalhe: '#b9bcba' },
  { parede: '#f0ede4', fundo: '#b9c4cc', detalhe: '#6f8796' },
  { parede: '#e6dccb', fundo: '#c98f74', detalhe: '#a86a50' },
  { parede: '#f1eee7', fundo: '#a9b79f', detalhe: '#748a6c' },
  { parede: '#e9e4da', fundo: '#8d99a8', detalhe: '#5f6d7e' },
  { parede: '#f3eadb', fundo: '#d9b99a', detalhe: '#b98d68' },
  { parede: '#e2dfd8', fundo: '#c4b8a6', detalhe: '#8c7f6d' },
  { parede: '#d9a184', fundo: '#efe6da', detalhe: '#a8644c' },
  { parede: '#b9c3b2', fundo: '#e9ebe2', detalhe: '#6d8463' },
  { parede: '#aebdc9', fundo: '#e8edf0', detalhe: '#4f6f8c' },
  { parede: '#8f8a84', fundo: '#e6dccb', detalhe: '#5c5752' },
  { parede: '#f2f0ea', fundo: '#4f6f8c', detalhe: '#3f62a8' },
  { parede: '#efe0b8', fundo: '#c0663f', detalhe: '#a65332' },
];
// Fictional building names for the player interface.
const BUILDING_NAMES =
  'Jacarandá,Sabiá,Ipê,Bem-te-vi,Aroeira,Colibri,Pitanga,Tucano,Cambuci,Sanhaço,Embaúba,Corrupião,Jabuticaba,Garça,Manacá,Juriti,Paineira,Andorinha,Cedro,Curió,Araucária,Quero-quero,Canela,Maritaca,Jatobá,Pintassilgo,Quaresmeira,Saíra,Figueira,Tangará,Peroba,Uirapuru,Copaíba,Gaivota,Sibipiruna,Coruja,Angico,Falcão,Guabiroba,Cardeal,Imbuia,Seriema,Cajueiro,Tico-tico,Alecrim,Periquito,Acácia,Beija-flor,Hortênsia,Arara,Magnólia,Canário,Camélia,Sabiaúna,Begônia,Tuiuiú,Violeta,Gavião,Orquídea,Rolinha,Azaleia,Jandaia,Bromélia,Cambacica,Girassol,Maçarico,Lavanda,Tesourinha,Gardênia,Anu,Dália,Pavão,Jasmim,Mutum,Íris,Biguá,Tulipa,Marreco,Lírio,Socó,Verbena,Jacu,Petúnia,Araponga,Gérbera,Noivinha,Açucena,Suiriri,Buriti,Inhambu,Cerejeira,Guará,Oliveira,Trinca-ferro,Nogueira,Martim,Pinheiro,Galo-da-serra,Carvalho,Graúna,Salgueiro,Bacurau,Cipreste,Azulão,Umbu,Pica-pau,Babaçu,Codorna,Macaúba,Irerê,Tamareira,Xexéu,Baobá,Ararajuba,Amoreira,Choca,Romãzeira,Patativa,Goiabeira,Papagaio'.split(
    ',',
  );
export { TOWER_MODELS as MODELOS, FACADE_PALETTES as PALETAS, BUILDING_NAMES as NOMES };
