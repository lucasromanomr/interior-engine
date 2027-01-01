import { COMODOS } from './comodos.js';
// Cômodos de exemplo. Cada linha: id, módulo, x, y, giro e, se precisar, medidas, materiais, elevação ou apoio.
const monta = (comodo, linhas) => () => ({ versao: 3, estilo: 'atlas', comodo, objetos: linhas.map(([id, modulo, x, y, giro = 0, extra = {}]) => ({ id, modulo, x, y, giro, medidas: {}, materiais: {}, ...(extra.sobre && { nivel: 0 }), ...extra })) });
const L = largura => ({ medidas: { largura } });
const BASE = {
  'Sala de estar': monta({ largura: 440, profundidade: 380, altura: 260, piso: 'carvalho', parede: 'claro' }, [
    ['jan', 'janela', 300, 6.5, 0, L(170)], ['cort', 'cortina', 300, 13, 0, L(230)], ['pain', 'painel-ripado', 2.5, 180, 90, L(200)], ['rack', 'rack', 21, 180, 90, L(180)], ['tv', 'televisao', 0, -4, 0, { sobre: 'rack' }],
    ['tap', 'tapete', 215, 180, 90, { medidas: { largura: 280, profundidade: 190 } }], ['sofa', 'sofa', 330, 180, 270, L(230)], ['mesa', 'mesa-centro-redonda', 185, 180, 90], ['polt', 'poltrona', 215, 335, 180], ['est', 'estante-livros', 60, 16, 0], ['mon', 'monstera', 158, 50, 0],
    ['lat', 'mesa-lateral', 402, 36, 0], ['aba', 'abajur', 0, 0, 0, { sobre: 'lat' }], ['lum', 'luminaria-tripe', 405, 345, 0], ['porta', 'porta', 6, 332, 90], ['pend', 'plafon', 215, 180, 0], ['vel', 'velas', -20, 0, 0, { sobre: 'mesa' }]
  ]),
  'Cozinha com jantar': monta({ largura: 470, profundidade: 440, altura: 260, piso: 'cimento', parede: 'claro' }, [
    ['gel', 'geladeira-duplex', 46, 37, 0], ['b1', 'balcao-gavetas', 137, 30, 0, L(90)], ['fog', 'fogao', 220, 31, 0], ['pia', 'balcao-pia', 333, 30, 0, L(150)], ['lav', 'lava-loucas', 438, 30, 0], ['a1', 'aereo-cozinha', 136, 17.5, 0, { ...L(88), elevacao: 150 }], ['coi', 'coifa', 220, 23, 0], ['jan', 'janela', 333, 6.5, 0, { medidas: { largura: 130, altura: 85 }, elevacao: 130 }], ['a2', 'aereo-vidro', 438, 17.5, 0, { ...L(60), elevacao: 150 }],
    ['caf', 'cafeteira', -25, -8, 0, { sobre: 'b1' }], ['tor', 'torradeira', 15, -12, 0, { sobre: 'b1' }], ['tab', 'tabua', 48, -16, 0, { sobre: 'pia' }], ['ilha', 'ilha', 250, 150, 180], ['fru', 'fruteira', 45, 0, 0, { sobre: 'ilha' }], ['q1', 'banqueta', 195, 218, 0], ['q2', 'banqueta', 250, 218, 0], ['q3', 'banqueta', 305, 218, 0], ['trio', 'pendente-trio', 250, 150, 0, L(130)],
    ['mesa', 'mesa-jantar', 260, 340, 0], ['c1', 'cadeira-estofada', 210, 292, 0], ['c2', 'cadeira-estofada', 310, 292, 0], ['c3', 'cadeira-estofada', 210, 390, 180], ['c4', 'cadeira-estofada', 310, 390, 180], ['posta', 'mesa-posta', 0, 0, 0, { sobre: 'mesa' }], ['buf', 'buffet', 22.5, 330, 90, L(160)], ['qua', 'quadros-trio', 2, 330, 90], ['flo', 'flores', -45, 0, 0, { sobre: 'buf' }], ['pend', 'pendente', 260, 340, 0], ['fil', 'filtro-barro', 50, 0, 0, { sobre: 'buf' }], ['mon', 'monstera', 50, 180, 0]
  ]),
  'Quarto de casal': monta({ largura: 400, profundidade: 360, altura: 260, piso: 'mel', parede: 'areia' }, [
    ['cama', 'cama-casal', 230, 106, 0, L(180)], ['cr1', 'criado-mudo', 110, 20, 0], ['cr2', 'criado-mudo', 350, 20, 0], ['ab1', 'abajur', 0, 0, 0, { sobre: 'cr1' }], ['ab2', 'abajur', -8, -4, 0, { sobre: 'cr2' }], ['desp', 'despertador', 14, 8, 0, { sobre: 'cr2' }], ['qua', 'quadros-trio', 230, 2, 0, { elevacao: 150 }], ['jan', 'janela', 6.5, 100, 90, L(130)], ['cort', 'cortina', 13, 100, 90, L(190)], ['gr', 'guarda-roupa', 30, 275, 90, L(165)],
    ['tap', 'tapete', 230, 210, 0, { medidas: { largura: 280, profundidade: 170 } }], ['ban', 'banco-cama', 230, 240, 0], ['polt', 'poltrona-concha', 350, 310, 180], ['esp', 'espelho-chao', 368, 220, 270], ['vent', 'ventilador-teto', 230, 180, 0], ['cac', 'cacto', 50, 30, 0]
  ]),
  'Quarto infantil': monta({ largura: 370, profundidade: 330, altura: 260, piso: 'carvalho', parede: 'verde' }, [
    ['cama', 'cama-casinha', 96, 52, 90], ['est', 'estante-brinquedos', 262, 18, 0], ['glo', 'globo', -30, 0, 0, { sobre: 'est' }], ['blo', 'blocos', 20, 0, 0, { sobre: 'est' }], ['qua', 'quadro', 262, 2, 0, { medidas: { largura: 70, altura: 80 }, elevacao: 145 }], ['jan', 'janela-classica', 6.5, 190, 90, { medidas: { largura: 120, altura: 110 } }], ['tap', 'tapete-redondo', 235, 185, 0], ['mes', 'mesinha', 240, 185, 90], ['cab', 'cabana', 75, 262, 90], ['urso', 'urso', 168, 290, 180], ['cav', 'cavalinho', 320, 280, 180], ['luz', 'pendente', 235, 185, 0, { materiais: { cor: 'mostarda' }, medidas: { altura: 60 } }]
  ]),
  'Banheiro': monta({ largura: 300, profundidade: 285, altura: 250, piso: 'marmore', parede: 'verde' }, [
    ['box', 'box', 55, 50, 0, { medidas: { largura: 110, profundidade: 100 } }], ['gab', 'gabinete-pia', 170, 23, 0, L(100)], ['esp', 'espelho-banheiro', 170, 2, 0, { medidas: { largura: 90, altura: 80 }, elevacao: 118 }], ['vaso', 'vaso-sanitario', 260, 33, 0], ['jan', 'janela-alta', 260, 6.5, 0, L(60)], ['ban', 'banheira', 39, 195, 90], ['toa', 'toalheiro', 6, 190, 90, { elevacao: 125 }], ['tap', 'tapete-banho', 170, 90, 0], ['ces', 'cesto-roupa', 272, 255, 0], ['pal', 'palmeira', 200, 225, 0], ['pla', 'plafon', 160, 150, 0]
  ]),
  'Varanda': monta({ largura: 460, profundidade: 380, altura: 260, piso: 'mel', parede: 'branco' }, [
    ['pv', 'porta-vidro', 330, 6, 0, L(200)], ['jv', 'jardim-vertical', 16, 175, 90, L(150)], ['so', 'sofa-externo', 90, 48, 0], ['tap', 'tapete', 125, 150, 0, { medidas: { largura: 210, profundidade: 150 }, materiais: { cor: 'verde' } }], ['me', 'mesa-centro', 100, 140, 0], ['su', 'suculentas', 0, 0, 0, { sobre: 'me' }], ['c1', 'cadeira-corda', 75, 220, 180], ['c2', 'cadeira-corda', 160, 220, 180], ['gs', 'guarda-sol', 330, 170, 0], ['es', 'espreguicadeira', 330, 325, 90], ['ch', 'churrasqueira', 62, 340, 180], ['pal', 'monstera', 212, 62, 0], ['fl', 'floreira', 180, 355, 180]
  ])
};

// Ordem e grupos da galeria
const GALERIA = {
  'Salas': ['Sala de estar', 'Sala de TV', 'Sala com lareira', 'Cantinho de leitura'],
  'Cozinha e jantar': ['Cozinha com jantar', 'Cozinha industrial', 'Cozinha compacta', 'Jantar com piano'],
  'Quartos': ['Quarto de casal', 'Suíte moderna', 'Quarto romântico', 'Quarto de solteiro'],
  'Infantil': ['Quarto infantil', 'Quarto dos irmãos', 'Quarto de bebê'],
  'Banheiro e lavanderia': ['Banheiro', 'Banheiro compacto', 'Lavanderia'],
  'Trabalho': ['Escritório em casa', 'Escritório de equipe', 'Cafeteria'],
  'Lazer e área externa': ['Salão de jogos', 'Academia em casa', 'Varanda', 'Jardim com fonte'],
  'Tudo em um ambiente': ['Quitinete', 'Loft aberto']
};
export const GRUPOS_PRONTOS = GALERIA, PRONTOS = { ...BASE, ...COMODOS };
