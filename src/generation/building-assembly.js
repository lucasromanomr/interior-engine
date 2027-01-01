import { BLOCOS as BLOCKS, ANDARES as FLOOR_TEMPLATES } from './templates/blocks.js';
import { CASAS as HOUSE_TEMPLATES } from './templates/houses.js';
import { BUILDING_PRESETS } from './templates/building-presets.js';

export { FLOOR_TEMPLATES as ANDARES, BUILDING_PRESETS as PREDIOS };
export const PE = 290; // Floor-to-floor height in centimeters.

// These house windows would face the shared corridor.
const CORRIDOR_WINDOW_ROOMS = { 'a1-cobertura': 'a1coz', 'a3-tres': 'a2sala' };

function expandFurniture(rows, prefix) {
  let count = 0;
  const objects = [];
  for (const [
    moduleId,
    roomId,
    x,
    y,
    rotation,
    dimensions = {},
    materials = {},
    elevation,
    children = [],
  ] of rows) {
    const id = prefix + ++count;
    objects.push({
      id,
      modulo: moduleId,
      sala: prefix + roomId,
      x,
      y,
      giro: rotation,
      medidas: { ...dimensions },
      materiais: { ...materials },
      elevacao: elevation,
    });
    for (const [childId, offsetX, offsetY, childRotation, shelf] of children) {
      objects.push({
        id: prefix + ++count,
        modulo: childId,
        sobre: id,
        nivel: shelf,
        x: offsetX,
        y: offsetY,
        giro: childRotation,
        medidas: {},
        materiais: {},
      });
    }
  }
  return objects;
}

// Assemble shared spaces and place each apartment at its offset and orientation.
function assembleFloor(type) {
  const template = FLOOR_TEMPLATES[type];
  const rooms = template.salas.map((room) => ({ ...room, id: 'n' + room.id, ap: 0 }));
  const objects = expandFurniture(template.o, 'n');

  template.aptos.forEach(([blockId, x, y, rotation], index) => {
    const prefix = 'a' + (index + 1);
    const block = BLOCKS[blockId];
    let apartmentRooms, apartmentObjects;
    if (block) {
      apartmentRooms = block.salas.map((room) => ({ ...room, id: prefix + room.id }));
      apartmentObjects = expandFurniture(block.o, prefix);
    } else {
      const house = HOUSE_TEMPLATES[blockId]();
      apartmentRooms = house.salas.map((room) => ({ ...room, id: prefix + room.id }));
      apartmentObjects = house.objetos.map((object) => ({
        ...object,
        id: prefix + object.id,
        ...(object.sobre ? { sobre: prefix + object.sobre } : { sala: prefix + object.sala }),
      }));
    }

    const width = Math.max(...apartmentRooms.map((room) => room.x + room.largura));
    const depth = Math.max(...apartmentRooms.map((room) => room.y + room.profundidade));
    const roomsById = Object.fromEntries(apartmentRooms.map((room) => [room.id, room]));

    if (rotation) {
      for (const object of apartmentObjects) {
        if (object.sobre) continue;
        const room = roomsById[object.sala];
        object.x = room.largura - object.x;
        object.y = room.profundidade - object.y;
        object.giro = (object.giro + 180) % 360;
      }
    }
    for (const room of apartmentRooms) {
      if (rotation) {
        room.x = width - room.x - room.largura;
        room.y = depth - room.y - room.profundidade;
      }
      room.x += x;
      room.y += y;
      room.ap = index + 1;
    }

    const windowRoom = CORRIDOR_WINDOW_ROOMS[type];
    rooms.push(...apartmentRooms);
    objects.push(
      ...(windowRoom
        ? apartmentObjects.filter(
            (object) =>
              !(
                object.sala === windowRoom &&
                /^janela|^cortina/.test(object.modulo) &&
                object.giro === (type === 'a3-tres' ? 180 : 270)
              ),
          )
        : apartmentObjects),
    );
  });

  return { nome: template.nome, terreo: !!template.terreo, salas: rooms, objetos: objects };
}

function assembleBuilding(name) {
  const floorIds = [...new Set(BUILDING_PRESETS[name])];
  const floorTypes = floorIds.map(assembleFloor);
  const stack = BUILDING_PRESETS[name].map((type) => floorIds.indexOf(type));
  const activeIndex = stack.length - 1;
  const activeFloor = floorTypes[stack[activeIndex]];
  const { salas, objetos } = activeFloor;
  floorTypes[stack[activeIndex]] = { nome: activeFloor.nome, terreo: activeFloor.terreo };

  return {
    versao: 3,
    estilo: 'atlas',
    nome: name,
    comodo: { largura: 1000, profundidade: 1000, altura: 270, piso: 'carvalho', parede: 'claro' },
    salas,
    objetos,
    predio: { tipos: floorTypes, pilha: stack, andar: activeIndex },
  };
}

export { assembleFloor as montaAndar, assembleBuilding as montaPredio };
