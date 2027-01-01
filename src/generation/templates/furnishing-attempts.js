import { MODULOS as FURNITURE } from '../../assets/catalog.js';
import { createSeededRandom } from './seeded-random.js';

export function removeUnsupportedMaterials(project) {
  for (const object of project.objetos) {
    for (const [slot, material] of Object.entries(object.materiais)) {
      if (!FURNITURE[object.modulo].materiais[slot]?.[2].includes(material))
        delete object.materiais[slot];
    }
  }
  return project;
}

// Retry with derived seeds when a layout is missing required items or an entrance.
export function bestFurnishingAttempt(generate, seed, attempts = 10) {
  let best = null;
  for (let index = 0; index < attempts; index++) {
    const result = generate(createSeededRandom(seed + '/' + index));
    const issueCount = result.rel.length;
    if (!best || issueCount < best.rel.length) best = result;
    if (!issueCount) break;
  }
  removeUnsupportedMaterials(best.casa);
  return best;
}
