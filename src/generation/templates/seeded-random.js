// The seed hash, arithmetic and draw order define the reproducible generation sequence.
export function createSeededRandom(seed) {
  let state = 1779033703;
  for (const character of String(seed)) {
    state = Math.imul(state ^ character.charCodeAt(0), 3432918353);
    state = (state << 13) | (state >>> 19);
  }
  state = Math.imul(state ^ (state >>> 16), 2246822507) ^ (state >>> 13);

  function random() {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  }

  random.i = (min, max) => min + Math.floor(random() * (max - min + 1));
  random.de = (options) => options[Math.floor(random() * options.length)];
  random.chance = (probability) => random() < probability;
  random.d = (min, max) => Math.round((min + random() * (max - min)) / 10) * 10;
  return random;
}
