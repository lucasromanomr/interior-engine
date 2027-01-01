const repeatFloor = (count, id) => Array(count).fill(id);

export const BUILDING_PRESETS = {
  'Prédio com 1 por andar': ['terreo-p', 'a1-cobertura', ...repeatFloor(4, 'a1-casa')],
  'Prédio com 2 por andar': ['terreo-p', 'a2-quatro', ...repeatFloor(5, 'a2-casas')],
  'Prédio com 3 por andar': ['terreo-p', 'a3-tres', ...repeatFloor(4, 'a3-casas')],
  'Prédio com 4 por andar': ['terreo-g', ...repeatFloor(2, 'a4-tres'), ...repeatFloor(4, 'a4')],
  'Prédio com 5 por andar': ['terreo-g', ...repeatFloor(5, 'a5')],
  'Prédio com 6 por andar': ['terreo-g', ...repeatFloor(6, 'a6')],
  'Prédio com 8 por andar': ['terreo-g', ...repeatFloor(7, 'a8')],
  'Torre de estúdios': ['terreo-g', ...repeatFloor(9, 'a9')],
  'Torre mista de 1 a 9 por andar': [
    'terreo-g',
    'a8',
    'a8',
    'a9',
    'a9',
    'a6',
    'a6',
    'a4',
    'a4',
    'a2',
    'a1',
  ],
};
