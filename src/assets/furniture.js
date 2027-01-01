// Furniture dimensions are in centimeters, measured from the center of the base with +z forward.
import { createFurnitureKit } from './furniture/geometry.js';
import { registerLivingRoom } from './furniture/living-room.js';
import { registerDiningRoom } from './furniture/dining-room.js';
import { registerKitchen } from './furniture/kitchen.js';
import { registerBedroom } from './furniture/bedroom.js';
import { registerKidsRoom } from './furniture/kids-room.js';
import { registerBathroom } from './furniture/bathroom.js';
import { registerLaundryRoom } from './furniture/laundry-room.js';
import { registerOffice } from './furniture/office.js';
import { registerOutdoor } from './furniture/outdoor.js';
import { registerRecreation } from './furniture/recreation.js';
import { registerLighting } from './furniture/lighting.js';
import { registerDecor } from './furniture/decor.js';
import { registerDoorsAndWindows } from './furniture/doors-and-windows.js';
import { registerBuilding } from './furniture/building.js';

export { withLowDetail as comLeve } from './furniture/geometry.js';
export const AMBIENTES = [
  'Sala de estar',
  'Sala de jantar',
  'Cozinha',
  'Quarto',
  'Infantil',
  'Banheiro',
  'Lavanderia',
  'Escritório',
  'Varanda e jardim',
  'Lazer',
  'Iluminação',
  'Decoração',
  'Portas e janelas',
  'Prédio',
];

export function moveis({ caixa: addBox, malha: addMesh, folha: addLeaf, RoundedBoxGeometry }) {
  const catalog = {};
  const createKit = createFurnitureKit({ addBox, addMesh, addLeaf, RoundedBoxGeometry });
  const registerIn =
    (group) =>
    (id, label, support, [width, depth, height], finishes, build, extra = {}) => {
      catalog[id] = {
        nome: label,
        grupo: group,
        apoio: support,
        medidas: { largura: width, profundidade: depth, altura: height },
        materiais: finishes,
        criar: (mesh, dimensions, materials) =>
          build(
            createKit(mesh),
            dimensions.largura,
            dimensions.profundidade,
            dimensions.altura,
            materials,
          ),
        ...extra,
      };
    };

  const helpers = {
    createKit,
    addLeaf,
    addMesh,
    hasSurface: { superficie: true },
    withWidthRange: (min, max, extra = {}) => ({ limites: { largura: [min, max] }, ...extra }),
  };

  // Catalog order also determines the order in which generation sees these entries.
  registerLivingRoom(registerIn(AMBIENTES[0]), helpers);
  registerDiningRoom(registerIn(AMBIENTES[1]), helpers);
  registerKitchen(registerIn(AMBIENTES[2]), helpers);
  registerBedroom(registerIn(AMBIENTES[3]), helpers);
  registerKidsRoom(registerIn(AMBIENTES[4]), helpers);
  registerBathroom(registerIn(AMBIENTES[5]), helpers);
  registerLaundryRoom(registerIn(AMBIENTES[6]), helpers);
  registerOffice(registerIn(AMBIENTES[7]), helpers);
  registerOutdoor(registerIn(AMBIENTES[8]), helpers);
  registerRecreation(registerIn(AMBIENTES[9]), helpers);
  registerLighting(registerIn(AMBIENTES[10]), helpers);
  registerDecor(registerIn(AMBIENTES[11]), helpers);
  registerDoorsAndWindows(registerIn(AMBIENTES[12]), helpers);
  registerBuilding(registerIn('Prédio'), helpers);
  return catalog;
}
