import { sorteio as seededRandom } from '../city-block.js';
import {
  MODELOS as TOWER_MODELS,
  PALETAS as FACADE_PALETTES,
  NOMES as BUILDING_NAMES,
} from '../building-models.js';
import {
  DEGREES_TO_RADIANS,
  counterclockwise,
  transformPolygon,
  centeredRectangle,
  polygonBounds,
} from './coordinates.js';

export let mapData = null;
let towerList = [];

export async function loadNeighborhood() {
  if (mapData) return mapData;
  const response = await fetch('./data/neighborhood/neighborhood.json');
  if (!response.ok) throw Error('Failed to load data/neighborhood/neighborhood.json');
  mapData = await response.json();

  let nextTowerIndex = 0;
  for (const block of mapData.quadras) {
    block.caixa = polygonBounds(block.p);
    block.torres = block.torres.map((entry) => {
      const model = TOWER_MODELS[entry.m];
      const index = nextTowerIndex++;
      // Keep the legacy seed and draw order so tower appearance stays stable.
      const random = seededRandom('torre' + index);
      const tower = {
        id: 't' + index,
        nome: 'Edifício ' + BUILDING_NAMES[index % BUILDING_NAMES.length],
        modelo: model.id,
        p: model.p,
        planta: model.planta,
        varandas: model.varandas,
        entrada: model.entrada,
        andares: entry.n,
        salto: Math.floor(random.n() * 5),
        cores: random.um(FACADE_PALETTES),
        bordas: random.chance(0.35),
        faixas: random.chance(0.4),
        mundo: { x: entry.x, y: entry.y, a: entry.a * DEGREES_TO_RADIANS },
        am: entry.am,
        cam: entry.cam,
      };
      tower.pm = transformPolygon(entry.x, entry.y, tower.mundo.a, model.p);
      tower.caixa = polygonBounds(tower.pm);
      return tower;
    });

    block.casas.forEach((house, index) => {
      if (house.r) {
        const [x, y, width, depth, heading] = house.r;
        house.pm = transformPolygon(
          x,
          y,
          heading * DEGREES_TO_RADIANS,
          centeredRectangle(width, depth),
        );
      } else {
        house.pm = counterclockwise(house.p);
      }
      house.caixa = polygonBounds(house.pm);
      house.h = [3.3, 6.2, 9, 11.8][house.n - 1];
      house.k = index;
    });
  }
  towerList = mapData.quadras.flatMap((block) => block.torres);
  return mapData;
}

export const getTowers = () => towerList;
export const getMapData = () => mapData;
