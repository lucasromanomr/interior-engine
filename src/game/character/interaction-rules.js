import { MODULOS } from '../../assets/catalog.js';

export const getObjectRole = (o) => MODULOS[o.modulo].papel?.[0] || o.modulo;
const ACTION_RULES = [
  ['interruptor', /^modelo-il-interruptor$/],
  ['quadroLuz', /^modelo-il-quadro-de-luz$/],
  ['luz', /^modelo-il-abajur-de-linho$/],
  ['elevador', /^elevador$/],
  ['escada', /^escada-predio$/],
  ['nada', /^(tapete|passagem|porta|janela|cortina|painel|biombo|box-|prateleira-banho)/],
  ['deita', /^(cama|beliche|chaise|espreguicadeira|leito-externo|rede$|poltrona-cinema)/],
  ['berco', /^(berco|trocador)/],
  ['piano', /^piano$/],
  ['pc', /^(computador|notebook|secretaria|escrivaninha)/],
  [
    'mesa',
    /^(mesa-jantar|mesa-industrial|mesa-externa|mesa-alta|mesa-bistro|mesa-reuniao|mesinha|mesa-infantil|guarda-sol|balcao-gourmet)/,
  ],
  ['senta', /^(sofa|poltrona|cadeira|banqueta|banco|recamier|puff|balanco)/],
  ['luz', /^(abajur|luminaria|arandela|pendente|lustre|plafon|velas)/],
  ['tv', /^televisao/],
  ['geladeira', /^(geladeira|frigobar|adega)/],
  ['roupa', /^(guarda-roupa|closet|arara|ilha-closet|chapeleira|cabideiro|sapateira)/],
  ['cozinha', /^(fogao|cooktop|torre-forno|churrasqueira)/],
  ['pia', /^(balcao-pia|gabinete-pia|pia-coluna|tanque|toucador-banho|bancada-lavanderia)/],
  ['banho', /^(box|coluna-banho)/],
  ['banheira', /^banheira/],
  ['vaso', /^vaso-sanitario/],
  ['lavadora', /^(lava-|secadora)/],
  ['violao', /^violao/],
  ['disco', /^(toca-discos|movel-audio)/],
  ['livro', /^(estante|livros|armario-hobby)/],
  [
    'regar',
    /^(monstera|palmeira|cacto|planta|flores|suculentas|jardim-vertical|floreira|terrario)/,
  ],
  ['espelho', /^(espelho|penteadeira)/],
  ['esteira', /^esteira/],
  ['bicicleta', /^bicicleta/],
  ['peso', /^halteres/],
  ['cavalinho', /^cavalinho/],
  ['sinuca', /^sinuca/],
  ['jogo', /^(mesa-jogos|blocos|cabana)/],
  ['fogo', /^lareira/],
  ['vento', /^(ventilador|climatizacao|ar-condicionado|coifa|eletro-mesa|umidificador)/],
  ['cafe', /^cafeteira/],
  ['eletro', /^(microondas|torradeira|batedeira|eletro-bancada|impressora|aspirador)/],
  ['peixe', /^aquario/],
  ['horas', /^(relogio|despertador)/],
  ['urso', /^urso/],
  ['agua', /^(filtro-barro|fonte)/],
  ['comida', /^(fruteira|mesa-posta|carrinho-bar|armario-bar)/],
  ['passar', /^(tabua-passar|varal|toalheiro|cesto)/],
  ['escreve', /^quadro-branco/],
  ['correio', /^caixas-correio/],
  ['portaria', /^balcao-portaria/],
  [
    'abre',
    /^(comoda|criado-mudo|buffet|cristaleira|balcao|aereo|armario|despensa|rack|aparador|arquivo-aco|ilha|bau|carrinho|lixeira|mesa-lateral)/,
  ],
];
const actionsByRole = new Map();
export function getObjectAction(object) {
  const role = getObjectRole(object);
  if (!actionsByRole.has(role)) {
    const action = ACTION_RULES.find(([, pattern]) => pattern.test(role))?.[0];
    actionsByRole.set(
      role,
      action ||
        (MODULOS[object.modulo].apoio === 'teto' || MODULOS[object.modulo].livre ? 'nada' : 'olha'),
    );
  }
  return actionsByRole.get(role);
}
