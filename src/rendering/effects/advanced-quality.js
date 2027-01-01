export const advancedDefaults = Object.freeze({
  cityReflection: 1,
  waterMirror: 1,
  wetMirror: 1,
  shadowDistance: 1,
  contact: 1,
  gtao: 1,
  sunRays: 1,
  corners: 1,
  clouds: 1,
  daylight: 1,
  wind: 1,
  viewDistance: 1,
  relief: 1,
  sharpness: 1,
  aa: 2,
  colors: 1,
  enhancement: 1,
  localContrast: 0,
  outlines: 0,
  stainedGlass: 0,
  colorMatrix: 0,
});

const intensity = ['Desligado', 'Normal', 'Forte'];
const subtle = ['Desligado', 'Suave', 'Forte'];
const distance = ['Perto', 'Normal', 'Longe'];

export const advancedGroups = [
  {
    label: 'Reflexos',
    hint: 'Ative Reflexos e Pós-processamento. O piso molhado exige Reflexos completos.',
    rows: [
      ['cityReflection', 'Reflexo da cidade', intensity, { reflexos: 1, pos: 1 }],
      ['waterMirror', 'Espelho do rio e piscinas', intensity, { reflexos: 1, pos: 1 }],
      ['wetMirror', 'Reflexo da rua molhada', intensity, { reflexos: 2, pos: 1 }],
    ],
  },
  {
    label: 'Ambiente',
    hint: 'Ative Sombras para ajustar o alcance das sombras.',
    rows: [
      ['shadowDistance', 'Alcance das sombras', distance, { sombra: 1 }],
      ['corners', 'Sombras nos cantos', ['Desligadas', 'Normais', 'Fortes']],
      ['clouds', 'Nuvens', ['Desligadas', 'Normais', 'Densas']],
      ['daylight', 'Luz do dia', ['Suave', 'Natural', 'Forte']],
      ['wind', 'Vento', intensity],
      ['viewDistance', 'Distância de visão', distance],
      ['relief', 'Relevo das superfícies', intensity],
      ['stainedGlass', 'Vitrais', ['Desligados', 'Suaves', 'Fortes']],
    ],
  },
  {
    label: 'Pós-processamento',
    hint: 'Ative Pós-processamento. Raios solares exigem o modo Completo. Com a otimização para celular, MSAA + FXAA usa só FXAA.',
    rows: [
      ['contact', 'Sombras de contato', intensity, { pos: 1 }],
      ['gtao', 'Oclusão ambiente', ['Desligada', 'Padrão', 'GTAO'], { pos: 1 }],
      ['sunRays', 'Raios solares', intensity, { pos: 2 }],
      ['sharpness', 'Nitidez', ['Desligada', 'Normal', 'Forte'], { pos: 1 }],
      ['aa', 'Suavização de serrilhado', ['Desligada', 'FXAA', 'MSAA + FXAA'], { pos: 1 }],
      ['colors', 'Cores', ['Suaves', 'Normais', 'Vivas'], { pos: 1 }],
      ['enhancement', 'Realce', intensity, { pos: 1 }],
      ['localContrast', 'Contraste local', subtle, { pos: 1 }],
      ['outlines', 'Contornos', ['Desligados', 'Suaves', 'Fortes'], { pos: 1 }],
      ['colorMatrix', 'Matriz de cor', ['Neutra', 'Quente', 'Fria'], { pos: 1 }],
    ],
  },
];
