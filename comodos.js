// Mais cômodos de exemplo, só com os móveis de moveis.js.
// n, o, s, l encostam o móvel numa parede (fundo, esquerda, frente, direita); c deixa solto; t põe em cima do móvel que o contém.
// Opções: L, P, A = medidas; e = elevação; v = prateleira; o resto são materiais.
import { MODULOS } from './modulos.js';
const item = tipo => (modulo, ...r) => { const nums = []; while (typeof r[0] === 'number') nums.push(r.shift()); const op = r[0] && !Array.isArray(r[0]) ? r.shift() : {}; return { tipo, modulo, nums, op, dentro: r[0] || [] }; };
const n = item('n'), o = item('o'), s = item('s'), l = item('l'), c = item('c'), t = item('t');
function monta(largura, profundidade, altura, piso, parede, itens) {
  return () => {
    const objetos = []; let i = 0;
    const poe = ({ tipo, modulo, nums: [a, b = 0, g = 0], op, dentro }, pai) => {
      const { L, P, A, e, v, ...materiais } = op, medidas = {}, M = MODULOS[modulo], id = 'p' + ++i;
      if (L) medidas.largura = L; if (P) medidas.profundidade = P; if (A) medidas.altura = A;
      const f = (P || M.medidas.profundidade) / 2, q = { id, modulo, giro: 0, medidas, materiais };
      if (e !== undefined) q.elevacao = e;
      if (tipo === 'n') Object.assign(q, { x: a, y: f }); else if (tipo === 'o') Object.assign(q, { x: f, y: a, giro: 90 });
      else if (tipo === 's') Object.assign(q, { x: a, y: profundidade - f, giro: 180 }); else if (tipo === 'l') Object.assign(q, { x: largura - f, y: a, giro: 270 });
      else Object.assign(q, { x: a, y: b, giro: g });
      if (pai) { q.sobre = pai; q.nivel = v || 0; }
      objetos.push(q); for (const d of dentro) poe(d, id);
    };
    for (const x of itens) poe(x); return { versao: 3, estilo: 'atlas', comodo: { largura, profundidade, altura, piso, parede }, objetos };
  };
}
export const COMODOS = {
  'Sala com lareira': monta(480, 420, 270, 'nogueira', 'petroleo', [
    n('lareira', 240, [t('velas', -45, 0), t('escultura', 45, 0)]), n('quadro', 240, { e: 150, L: 100, A: 80 }),
    n('estante-aberta', 80, [t('livros', -35, 0, { v: 1 }), t('planta-vaso', 30, 0, { v: 1 }), t('globo', -30, 0, { v: 2 }), t('livros', 30, 0, { v: 2 }), t('suculentas', 0, 0, { v: 4 }), t('livros', 25, 0, { v: 3 })]),
    n('aparador', 395, [t('globo', -30, 0), t('flores', 35, 0)]), n('espelho-redondo', 395, { e: 135 }),
    o('janela-classica', 150, { L: 130 }), o('cortina', 150, { L: 200, tecido: 'mostarda' }), o('porta-celeiro', 350),
    c('tapete-persa', 240, 225, 0, { L: 330, P: 230 }), c('sofa-canto', 240, 320, 180), c('mesa-centro', 250, 185, 0, [t('livros', -25, 0), t('fruteira', 25, 0)]),
    c('poltrona-concha', 62, 180, 90), c('puff', 400, 150), c('luminaria-arco', 440, 280, 180), c('lustre', 240, 215)
  ]),
  'Sala de TV': monta(450, 380, 260, 'carvalho', 'terracota', [
    n('televisao-parede', 230, { L: 170, e: 90 }), n('rack', 230, { L: 220 }, [t('velas', -85, 0), t('escultura', 90, 0)]), n('estante-nichos', 58, [t('planta-vaso', -30, 0), t('livros', 25, 0)]),
    n('monstera', 395), o('quadros-trio', 72, { e: 145 }), o('janela', 250, { L: 150 }), o('cortina', 252, { L: 200 }),
    c('tapete', 225, 190, 0, { L: 300, P: 200, cor: 'marsala' }), c('sofa', 225, 300, 180, { L: 260, tecido: 'petroleo', almofada: 'mostarda' }), c('mesa-centro', 225, 165, 0, { L: 130 }, [t('livros', -35, 0), t('suculentas', 25, 0)]),
    c('poltrona', 70, 160, 90), c('puff', 375, 180), l('mesa-lateral', 300, [t('abajur', 0, 0)]), c('luminaria-piso', 60, 330), c('ventilador-teto', 225, 190)
  ]),
  'Cantinho de leitura': monta(400, 340, 260, 'mel', 'verde', [
    n('estante-livros', 52, { L: 100 }), n('estante-livros', 153, { L: 100 }), n('estante-livros', 348, { L: 100 }), n('janela-classica', 250, { L: 90 }), n('banco-cama', 250, { L: 90, tecido: 'mostarda' }),
    c('chaise', 80, 200, 0), c('luminaria-arco', 25, 200, 180), c('tapete-redondo', 210, 190, 0), c('poltrona-concha', 280, 220, 270, { tecido: 'rosa' }), c('mesa-lateral', 200, 215, [t('livros', 0, 0)]),
    c('planta-pendente', 365, 300), l('cacto', 120), o('relogio', 170), s('aparador', 200, [t('globo', -45, 0), t('velas', 40, 0)])
  ]),
  'Jantar com piano': monta(460, 400, 270, 'nogueira', 'marsala', [
    n('cristaleira', 60), n('buffet', 230, { L: 180, frente: 'claro' }, [t('flores', -60, 0), t('velas', 0, 0), t('livros', 55, 0)]), n('quadros-trio', 230, { e: 150 }), n('porta', 400),
    o('piano', 190, [t('planta-vaso', -50, 0), t('toca-discos', 35, 0)]), c('banco-piano', 95, 190, 90), o('relogio', 190, { e: 175 }), c('violao', 40, 320, 90), o('janela-alta', 320),
    c('tapete-persa', 285, 235, 0, { L: 310, P: 260 }), c('mesa-jantar-redonda', 285, 235, 0, [t('fruteira', 0, 0)]), c('cadeira-jantar', 285, 148, 0), c('cadeira-jantar', 285, 322, 180), c('cadeira-jantar', 198, 235, 90), c('cadeira-jantar', 372, 235, 270),
    c('lustre', 285, 235), l('carrinho-bar', 340), s('biombo', 120)
  ]),
  'Cozinha industrial': monta(520, 480, 270, 'cimento', 'terracota', [
    n('geladeira', 40), n('torre-forno', 108, { frente: 'grafite' }), n('balcao-portas', 186, { L: 90 }, [t('microondas', -18, -8), t('batedeira', 26, 0)]), n('cooktop', 276, { L: 90 }, [t('panelas', 0, 0)]), n('balcao-pia', 391, { L: 140 }, [t('tabua', 45, -14)]), n('lixeira', 480),
    n('aereo-cozinha', 186, { L: 88 }), n('coifa', 276), n('aereo-vidro', 420), o('janela-classica', 160, { L: 120 }), o('estante-aberta', 300, [t('panelas', 0, 0, { v: 1 }), t('livros', -30, 0, { v: 2 }), t('planta-vaso', 25, 0, { v: 2 }), t('fruteira', 0, 0, { v: 3 })]), o('porta', 420),
    c('mesa-industrial', 280, 310, 0, { L: 200 }, [t('mesa-posta', -15, 0), t('flores', 75, 0)]), c('banco-jantar', 280, 388, 180, { L: 160 }), c('cadeira-estofada', 220, 232, 0, { tecido: 'mostarda' }), c('cadeira-estofada', 340, 232, 0, { tecido: 'mostarda' }),
    c('pendente-trio', 280, 310, 0, { L: 160 }), l('carrinho-bar', 220), c('palmeira', 455, 400)
  ]),
  'Cozinha compacta': monta(340, 300, 260, 'claro', 'verde', [
    n('geladeira', 40), n('balcao-gavetas', 111, { L: 70, frente: 'branco' }, [t('torradeira', -12, -10), t('cafeteira', 20, -5)]), n('fogao', 185), n('balcao-pia', 280, { L: 112, frente: 'branco' }), n('aereo-cozinha', 111, { L: 70, frente: 'branco' }), n('coifa', 187), n('janela-alta', 280, { L: 100, e: 160 }), n('prateleira-temperos', 280, { e: 132 }),
    o('porta', 125), o('relogio', 210), c('mesa-jantar-redonda', 120, 205, 0, [t('filtro-barro', 0, 0)]), c('cadeira-jantar', 207, 205, 270), c('cadeira-jantar', 120, 118, 0), l('lixeira', 120), c('tapete', 230, 95, 0, { L: 160, P: 60, cor: 'terracota' }), c('planta-pendente', 295, 255), c('pendente', 120, 205, 0, { cor: 'mostarda' })
  ]),
  'Cafeteria': monta(640, 480, 280, 'cimento', 'areia', [
    n('geladeira', 40), n('balcao-portas', 160, { L: 160 }, [t('cafeteira', -60, 0), t('microondas', -20, 0), t('batedeira', 25, 0), t('torradeira', 58, 0)]), n('prateleira-decor', 160, { L: 160, e: 150 }, [t('livros', -60, 0), t('suculentas', -15, 0), t('escultura', 45, 0)]), n('relogio', 264, { e: 170 }),
    c('ilha', 160, 180, 0, { L: 260 }, [t('fruteira', -90, 0), t('notebook', 0, 0), t('flores', 85, 0)]), c('banqueta', 90, 255), c('banqueta', 160, 255), c('banqueta', 230, 255),
    n('janela', 450, { L: 240, moldura: 'preto', A: 130 }), n('planta-pendente', 306), o('porta-vidro', 380, { L: 160 }),
    c('mesa-jantar-redonda', 450, 160, 0, [t('velas', 0, 0)]), c('cadeira-estofada', 450, 70, 0, { tecido: 'terracota' }), c('cadeira-estofada', 540, 160, 270, { tecido: 'terracota' }), c('cadeira-estofada', 360, 160, 90, { tecido: 'terracota' }),
    c('mesa-jantar-redonda', 240, 375, 0, [t('flores', 0, 0)]), c('cadeira-jantar', 153, 375, 90), c('cadeira-jantar', 327, 375, 270), c('mesa-jantar-redonda', 490, 370, 0, [t('suculentas', 0, 0)]), c('cadeira-jantar', 403, 370, 90), c('cadeira-jantar', 577, 370, 270), c('cadeira-jantar', 490, 283, 0),
    c('pendente', 90, 180), c('pendente', 230, 180), c('pendente', 450, 160, 0, { cor: 'mostarda' }), c('pendente', 490, 370, 0, { cor: 'mostarda' }), c('cacto', 610, 60)
  ]),
  'Quarto romântico': monta(440, 430, 270, 'mel', 'rosa', [
    n('cama-dossel', 230), n('criado-mudo', 112, [t('abajur', 0, 0)]), n('penteadeira', 380, [t('velas', 34, 8)]), c('puff', 380, 80, 0, { tecido: 'rosa' }), o('comoda', 125, [t('despertador', -40, 0), t('planta-vaso', 35, 0)]), o('espelho-redondo', 125, { e: 130 }),
    o('janela', 245, { L: 80 }), o('cortina', 245, { L: 130 }), o('arara', 365), c('tapete-persa', 230, 270, 0, { L: 260, P: 160 }), c('chaise', 385, 320, 180, { tecido: 'verde' }), s('biombo', 210), c('lustre', 230, 330)
  ]),
  'Suíte moderna': monta(480, 420, 270, 'nogueira', 'areia', [
    n('painel-ripado', 230, { L: 300, A: 270 }), n('cama-estofada', 230, { L: 185 }), n('criado-mudo', 108, [t('abajur', 0, 0)]), n('criado-mudo', 352, [t('livros', 0, 0)]), n('arandela', 352), n('arandela', 108),
    o('janela', 90, { L: 110 }), o('cortina', 90, { L: 160, tecido: 'petroleo' }), o('guarda-roupa-espelho', 280), c('tapete', 230, 230, 0, { L: 300, P: 190 }), c('banco-cama', 230, 240, 0, { tecido: 'petroleo' }),
    l('escrivaninha', 270, [t('notebook', 0, 0), t('flores', 45, -10)]), c('cadeira-escritorio', 385, 270, 90), c('poltrona', 200, 355, 180), c('mesa-lateral', 275, 370, [t('velas', 0, 0)]), l('cacto', 160), c('plafon', 230, 250)
  ]),
  'Quarto de solteiro': monta(360, 350, 260, 'carvalho', 'petroleo', [
    n('cama-solteiro', 55), n('criado-mudo', 132, [t('despertador', 0, 0)]), n('escrivaninha', 260, { L: 180, tampo: 'mel' }, [t('computador', -35, 6), t('luminaria-mesa', 60, 0)]), n('prateleira-decor', 260, { L: 150, e: 150 }, [t('livros', -50, 0), t('suculentas', 45, 0)]), c('cadeira-escritorio', 255, 110, 180, { tecido: 'mostarda' }),
    n('quadro', 60, { L: 70, A: 70, e: 135 }), o('janela', 160, { L: 120 }), o('comoda', 270, { L: 110 }, [t('aquario', 0, 0)]), c('bicicleta', 325, 235), c('tapete-redondo', 200, 235), c('violao', 110, 320, 180), n('arandela', 132, { e: 150 }), s('halteres', 220), c('pendente', 200, 235, 0, { cor: 'terracota', A: 60 })
  ]),
  'Quarto de bebê': monta(360, 330, 260, 'carvalho', 'rosa', [
    n('berco', 90), n('quadros-trio', 90, { e: 140 }), n('trocador', 215), n('comoda', 312, { L: 80 }, [t('blocos', -20, 0), t('abajur', 22, 0)]), n('prateleira-decor', 215, { e: 150 }, [t('suculentas', 20, 0), t('livros', -20, 0)]),
    o('janela', 170, { L: 100 }), o('cortina', 170, { L: 160 }), c('poltrona', 65, 265, 90, { tecido: 'verde' }), c('mesa-lateral', 135, 295, [t('velas', 0, 0)]), c('luminaria-piso', 40, 185), c('tapete-redondo', 200, 195, 0, { cor: 'verde' }), c('cavalinho', 215, 195, 90), c('urso', 315, 170, 270), l('cesto-roupa', 270), c('planta-pendente', 325, 295), c('plafon', 190, 190)
  ]),
  'Quarto dos irmãos': monta(450, 390, 270, 'mel', 'claro', [
    n('beliche', 55), n('escrivaninha', 185, { L: 130 }, [t('notebook', -30, 0), t('luminaria-mesa', 35, 0)]), c('cadeira-escritorio', 185, 105, 180, { tecido: 'azul' }), n('quadro', 185, { L: 90, A: 70, e: 140 }), n('estante-brinquedos', 330, [t('blocos', -30, 0), t('globo', 25, 0)]), n('quadro-branco', 330, { L: 120, e: 135 }),
    o('janela', 300, { L: 130 }), c('tapete-redondo', 250, 255, 0, { cor: 'azul' }), c('mesinha', 250, 255), c('cabana', 380, 300, 0, { tecido: 'mostarda' }), c('cavalinho', 110, 340, 90), c('urso', 145, 260, 90), l('puff', 170, { tecido: 'azul' }), c('ventilador-teto', 250, 230)
  ]),
  'Banheiro compacto': monta(250, 260, 250, 'marmore', 'petroleo', [
    c('box', 42, 40, 0, { L: 80, P: 76 }), n('pia-coluna', 115), n('espelho-redondo', 119, { e: 125 }), n('vaso-sanitario', 185), n('armario-banheiro', 185, { e: 135 }), n('papel-higienico', 222), o('toalheiro', 118, { toalha: 'mostarda' }), o('porta', 205, { L: 80 }), c('tapete-banho', 115, 95, 0, { cor: 'mostarda' }), l('cesto-roupa', 200), c('planta-pendente', 229, 62), c('plafon', 125, 130)
  ]),
  'Lavanderia': monta(360, 260, 260, 'cimento', 'branco', [
    n('lava-roupas', 35), n('secadora', 97), n('aereo-cozinha', 66, { L: 120, frente: 'verde' }), n('tanque', 160), n('prateleira-decor', 162, { L: 60, e: 150 }, [t('suculentas', 0, 0)]), n('armario-lavanderia', 230), n('lixeira', 300),
    o('janela', 150, { L: 100 }), c('varal', 105, 190), c('tabua-passar', 290, 150), c('cesto-lavanderia', 210, 195, 0, { cor: 'azul' }), l('cesto-roupa', 225), n('cabideiro', 310), c('pendente', 160, 130, 0, { cor: 'verde', A: 60 })
  ]),
  'Escritório em casa': monta(430, 370, 260, 'nogueira', 'verde', [
    n('estante-nichos', 65, [t('planta-vaso', -30, 0), t('globo', 25, 0)]), n('arquivo-aco', 150, [t('livros', 0, 0)]), n('quadro-branco', 290, { L: 180, e: 128 }), n('escrivaninha', 290, { L: 190 }, [t('computador', -35, 6), t('luminaria-mesa', 24, 0), t('impressora', 65, 4)]), c('cadeira-escritorio', 270, 110, 180), n('relogio', 150),
    o('janela', 130, { L: 100 }), o('sofa', 270, { L: 160, tecido: 'mostarda', almofada: 'verde' }), c('tapete', 200, 250, 90, { L: 210, P: 220 }), c('mesa-centro-redonda', 170, 270, 90, [t('livros', -10, -5)]), c('poltrona-concha', 270, 270, 270, { tecido: 'terracota' }), l('comoda', 250, { L: 110, corpo: 'nogueira' }, [t('escultura', 25, 0), t('suculentas', -20, 0)]), s('cacto', 380), c('pendente-trio', 200, 250, 0, { L: 100 })
  ]),
  'Escritório de equipe': monta(620, 460, 280, 'cimento', 'claro', [
    n('escrivaninha', 100, { L: 160 }, [t('computador', 0, 6)]), n('escrivaninha', 265, { L: 160 }, [t('computador', -30, 6), t('impressora', 50, 4)]), c('cadeira-escritorio', 100, 115, 180, { tecido: 'petroleo' }), c('cadeira-escritorio', 265, 115, 180, { tecido: 'petroleo' }), n('arquivo-aco', 370, { cor: 'petroleo' }, [t('planta-vaso', 0, 0)]), n('janela', 185, { L: 240, e: 130, A: 100 }),
    n('balcao-portas', 450, { L: 100 }, [t('cafeteira', -30, 0), t('microondas', 15, 0)]), n('prateleira-decor', 450, { L: 90, e: 150 }, [t('livros', -20, 0), t('suculentas', 22, 0)]), n('geladeira', 540), o('quadro-branco', 310, { L: 200 }), l('estante-nichos', 160, [t('planta-vaso', -25, 0), t('escultura', 35, 0)]),
    c('mesa-industrial', 220, 310, 0, { L: 240 }, [t('notebook', -60, -15), t('notebook', 50, -15), t('suculentas', 0, 20)]), c('cadeira-estofada', 150, 232, 0), c('cadeira-estofada', 220, 232, 0), c('cadeira-estofada', 290, 232, 0), c('cadeira-estofada', 150, 388, 180), c('cadeira-estofada', 220, 388, 180), c('cadeira-estofada', 290, 388, 180),
    c('pendente-trio', 220, 310, 0, { L: 180 }), c('sofa', 520, 400, 180, { L: 180, tecido: 'verde' }), c('mesa-centro', 510, 300, 0, [t('livros', 0, 0)]), c('palmeira', 400, 200)
  ]),
  'Academia em casa': monta(460, 380, 270, 'cimento', 'marsala', [
    c('esteira', 60, 95), c('esteira', 150, 95, 0, { cor: 'petroleo' }), n('televisao-parede', 105, { L: 150, e: 150 }), n('halteres', 270), n('espelho-banheiro', 320, { L: 180, A: 120, e: 90 }), n('halteres', 385, { cor: 'marsala' }), o('porta-vidro', 280, { L: 160 }),
    c('tapete', 320, 160, 0, { L: 180, P: 65, cor: 'verde' }), c('tapete', 320, 240, 0, { L: 180, P: 65, cor: 'azul' }), l('banco-jantar', 300, { L: 120 }), c('bicicleta', 190, 280, 90), n('relogio', 205, { e: 190 }), s('mesa-lateral', 340, [t('filtro-barro', 0, 0)]), s('cacto', 280), c('ventilador-teto', 230, 200)
  ]),
  'Salão de jogos': monta(620, 480, 270, 'nogueira', 'petroleo', [
    n('buffet', 120, { L: 180, frente: 'marsala' }, [t('aquario', -45, 0), t('toca-discos', 45, 0)]), n('quadros-trio', 120, { e: 150 }), n('televisao-parede', 300, { L: 140 }), n('cristaleira', 440), n('carrinho-bar', 540), n('espelho-redondo', 540, { e: 130 }), o('janela-classica', 130, { L: 120 }), o('lareira', 270, [t('velas', 0, 0)]), o('porta-celeiro', 410),
    c('sinuca', 230, 270), c('pendente-trio', 230, 270, 0, { L: 190 }), c('ilha', 480, 145, 0, { L: 180, frente: 'marsala', lateral: 'ebano' }, [t('fruteira', 40, 0)]), c('banqueta', 430, 225), c('banqueta', 480, 225), c('banqueta', 530, 225),
    c('tapete-persa', 490, 350, 90, { L: 220, P: 200 }), l('sofa', 356, { L: 190, tecido: 'couro' }), c('mesa-centro', 470, 350, 90, [t('livros', 20, 0)]), c('puff', 400, 420), c('luminaria-tripe', 580, 221)
  ]),
  'Jardim com fonte': monta(640, 520, 260, 'verde', 'branco', [
    c('fonte', 320, 260), n('porta-vidro', 440, { L: 200 }), n('floreira', 105, { L: 170 }), n('banco-jardim', 265), o('jardim-vertical', 150, { L: 200 }), c('rede', 180, 455), c('cadeira-corda', 80, 205, 90), c('cadeira-corda', 80, 325, 90), c('mesa-lateral', 80, 265, [t('suculentas', 0, 0)]),
    c('guarda-sol', 515, 390, 0, { tecido: 'mostarda' }), c('cadeira-corda', 515, 312, 0), c('cadeira-corda', 515, 468, 180), l('churrasqueira', 160), c('monstera', 590, 50), c('cacto', 180, 340), s('floreira', 385, { L: 90 }), n('arandela', 330), n('arandela', 190)
  ]),
  'Quitinete': monta(580, 500, 260, 'carvalho', 'areia', [
    n('geladeira', 40), n('balcao-pia', 140, { L: 124, frente: 'verde' }), n('cooktop', 250, { L: 90, frente: 'verde' }, [t('panelas', 0, 0)]), n('aereo-cozinha', 140, { L: 124, frente: 'verde' }), n('coifa', 250), n('criado-mudo', 355, [t('abajur', 0, 0)]), n('cama-casal', 465, { L: 160, colcha: 'verde' }), n('quadro', 465, { L: 120, A: 70, e: 140 }), l('comoda', 330, { L: 140, corpo: 'nogueira' }, [t('planta-vaso', 40, 0), t('livros', -30, 0)]),
    c('mesa-jantar-redonda', 200, 185, 0, [t('flores', 0, 0)]), c('cadeira-jantar', 113, 185, 90), c('cadeira-jantar', 287, 185, 270), o('porta', 145), o('janela', 370, { L: 160 }), o('sofa', 370, { L: 200 }), c('tapete', 190, 370, 90, { L: 220, P: 170, cor: 'verde' }), c('mesa-centro', 170, 370, 90, [t('livros', 0, 0)]), c('rack', 300, 370, 270, { L: 150 }, [t('televisao', 0, -4)]), c('puff', 170, 460), c('pendente', 200, 185), c('plafon', 440, 280), c('biombo', 395, 270, 0), s('escrivaninha', 420, { L: 120 }, [t('notebook', 0, 0)]), c('cadeira-escritorio', 420, 392, 0, { tecido: 'verde' })
  ]),
  'Loft aberto': monta(790, 560, 300, 'mel', 'cimento', [
    n('geladeira-duplex', 50), n('torre-forno', 130), n('cooktop', 220, { L: 110 }, [t('panelas', 0, 0)]), n('coifa', 220), n('lava-loucas', 307), n('balcao-pia', 400, { L: 124 }, [t('tabua', 40, -14)]), n('prateleira-decor', 330, { L: 130, e: 150 }, [t('livros', -45, 0), t('suculentas', 0, 0), t('escultura', 45, 0)]),
    c('ilha', 240, 180, 180, { L: 220 }, [t('fruteira', 60, 0), t('cafeteira', -80, 0)]), c('banqueta', 180, 255), c('banqueta', 240, 255), c('banqueta', 300, 255), c('pendente-trio', 240, 180, 0, { L: 180 }),
    o('porta-vidro', 390, { L: 220 }), c('mesa-industrial', 220, 400, 0, { L: 220 }, [t('mesa-posta', 0, 0)]), c('cadeira-estofada', 160, 322, 0), c('cadeira-estofada', 280, 322, 0), c('cadeira-estofada', 160, 478, 180), c('cadeira-estofada', 280, 478, 180), c('lustre', 220, 400),
    n('janela-classica', 610, { L: 200, A: 160 }), n('estante-livros', 755, { L: 65 }), l('rack', 330, { L: 220 }, [t('televisao', 0, -4), t('escultura', 90, 0)]), c('tapete-persa', 620, 330, 90, { L: 330, P: 260 }), c('sofa-canto', 540, 330, 90, { tecido: 'verde' }), c('mesa-centro-redonda', 675, 310, 90, [t('velas', -10, 0)]), c('poltrona', 640, 110, 0), c('luminaria-tripe', 520, 110), c('palmeira', 720, 500), s('aparador', 540, [t('globo', -30, 0), t('flores', 40, 0)])
  ])
};
