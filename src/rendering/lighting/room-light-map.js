// Each 20 cm texel stores daylight from openings and electric light from fixtures.
// Time of day changes shader weights. Circuit changes update the electric channel.
import * as T from 'three';
import { MODULOS } from '../../assets/catalog.js';
import { createLightingCircuits } from '../../game/lighting-circuits.js';

export function iluminaAndar(floor, floorKey, levels) {
  const { rooms, setLevel } = createLightingCircuits(floor, floorKey, levels, MODULOS);
  const x0 = floor.ox - 1,
    z0 = floor.oz - 1;
  const width = Math.ceil((Math.max(...floor.salas.map((room) => room.r[2])) - x0 + 1) * 5);
  const height = Math.ceil((Math.max(...floor.salas.map((room) => room.r[3])) - z0 + 1) * 5);
  const data = new Uint8Array(width * height * 4);
  const texture = new T.DataTexture(data, width, height);
  texture.magFilter = texture.minFilter = T.LinearFilter;
  const uv = new T.Vector4(x0, z0, 5 / width, 5 / height);

  function updateElectricChannel(circuit) {
    const samples = circuit.amostras;
    for (let i = 0; i < samples.length; i += 2) {
      data[samples[i]] = Math.round(circuit.nivel * samples[i + 1]);
    }
    texture.needsUpdate = true;
  }

  for (const circuit of rooms.values()) {
    const [left, near, right, far] = circuit.sala.r;
    circuit.cor = /cozinha|banheiro|serviço|escritório/i.test(circuit.sala.nome)
      ? '#fff1d9'
      : '#ffd599';
    circuit.potencia = Math.min(
      26,
      Math.max(9, ((right - left) * (far - near) * 1.45) / circuit.teto.length),
    );
    const samples = (circuit.amostras = []);
    for (let row = Math.ceil((near - z0) * 5 - 0.5); row < (far - z0) * 5 - 0.5; row++) {
      for (
        let column = Math.ceil((left - x0) * 5 - 0.5);
        column < (right - x0) * 5 - 0.5;
        column++
      ) {
        const x = x0 + (column + 0.5) / 5,
          z = z0 + (row + 0.5) / 5;
        const offset = 4 * (column + row * width);
        let daylight = 0,
          electric = 0;
        for (const opening of circuit.janelas) {
          const dx = Math.abs(x - opening.X),
            dz = Math.abs(z - opening.Z);
          const distance = opening.o.giro % 180 ? dx : dz;
          const lateral = Math.max(0, (opening.o.giro % 180 ? dz : dx) - opening.L / 2);
          daylight = Math.max(
            daylight,
            Math.min(1, (opening.L * opening.H) / 1.8) /
              (1 + 0.32 * distance * distance + 1.6 * lateral * lateral),
          );
        }
        for (const fixture of circuit.teto) {
          electric = Math.max(
            electric,
            1 / (1 + 0.28 * ((x - fixture.X) ** 2 + (z - fixture.Z) ** 2)),
          );
        }
        data[offset] = Math.round(255 * daylight);
        samples.push(offset + 1, 255 * electric);
      }
    }
    updateElectricChannel(circuit);
  }

  function changeLevel(circuit, level) {
    setLevel(circuit, level);
    updateElectricChannel(circuit);
  }

  return { salas: rooms, textura: texture, uv, muda: changeLevel };
}
