// Tudo o que define a aparência fica aqui. Para mudar o visual do kit, edite ou acrescente um estilo.
// Cada material: nome, cor, rugosidade (r), metal (m), brilho próprio (luz) e veio de madeira.
export const ESTILOS = {
  atlas: {
    nome: 'Atlas', fundo: '#17424c', raio: 1.2, luz: 2.5, ambiente: 2.1,
    materiais: {
      petroleo: { nome: 'Azul petróleo', cor: '#2b5c6a', r: .5 },
      nogueira: { nome: 'Nogueira', cor: '#8a5a3c', r: .6, veio: '#6d432b' },
      grafite: { nome: 'Grafite', cor: '#3b4147', r: .55 },
      claro: { nome: 'Laca clara', cor: '#e6e0d3', r: .5 },
      bronze: { nome: 'Bronze', cor: '#b98d62', r: .38, m: .35 },
      fume: { nome: 'Vidro fumê', cor: '#23292d', r: .12, m: .2 },
      tecido: { nome: 'Tecido cinza', cor: '#8d8a86', r: .95 },
      marsala: { nome: 'Marsala', cor: '#7c3440', r: .7 },
      carvalho: { nome: 'Carvalho', cor: '#c69f77', r: .7, veio: '#a98059' },
      cimento: { nome: 'Cimento', cor: '#a9aaa6', r: .9 },
      areia: { nome: 'Areia', cor: '#d8cfbf', r: .95 },
      folha: { nome: 'Folha', cor: '#4e8a55', r: .75 },
      tela: { nome: 'Tela', cor: '#1a4a63', r: .3, luz: '#2d7fa3' },
      telaClara: { nome: 'Tela, detalhe', cor: '#9fe8ee', r: .3, luz: '#7fdfe8' },
      ledAzul: { nome: 'Azul polar', cor: '#a5f1ed', r: .4, luz: '#7feaf0' },
      ledQuente: { nome: 'Quente', cor: '#ffdcae', r: .4, luz: '#ffc37a' },
      ledRosa: { nome: 'Rosa', cor: '#ff9cc8', r: .4, luz: '#ff5fa8' },
      ledApagado: { nome: 'Apagado', cor: '#cfd3d2', r: .6 },
      mel: { nome: 'Madeira mel', cor: '#b07a45', r: .6, veio: '#8f5e31' },
      ebano: { nome: 'Ébano', cor: '#4a382f', r: .55, veio: '#35271f' },
      branco: { nome: 'Branco', cor: '#f1efea', r: .5 },
      preto: { nome: 'Preto', cor: '#24272b', r: .5 },
      aco: { nome: 'Aço', cor: '#c3c8ca', r: .32, m: .12 },
      latao: { nome: 'Latão', cor: '#cfa75e', r: .32, m: .15 },
      linho: { nome: 'Linho', cor: '#d9cfbd', r: .95 },
      azul: { nome: 'Azul', cor: '#4d7ea8', r: .85 },
      verde: { nome: 'Verde sálvia', cor: '#7d9576', r: .85 },
      mostarda: { nome: 'Mostarda', cor: '#d49f3a', r: .85 },
      terracota: { nome: 'Terracota', cor: '#c0694a', r: .85 },
      rosa: { nome: 'Rosa', cor: '#d9a3a0', r: .85 },
      laranja: { nome: 'Laranja', cor: '#e2832f', r: .6 },
      caramelo: { nome: 'Caramelo', cor: '#b98552', r: .95 },
      couro: { nome: 'Couro', cor: '#8c5636', r: .5 },
      marmore: { nome: 'Mármore', cor: '#ebe8e2', r: .25, pedra: '#b9b6b0' },
      granito: { nome: 'Granito', cor: '#4b4f53', r: .3, grao: '#6d7276' },
      palha: { nome: 'Palha', cor: '#cdb083', r: .95 },
      vidro: { nome: 'Vidro', cor: '#cfe6ea', r: .08, op: .28 },
      cristal: { nome: 'Vidro claro', cor: '#dff0f2', r: .08, op: .5 },
      agua: { nome: 'Água', cor: '#7cc4d0', r: .1, op: .55 },
      espelho: { nome: 'Espelho', cor: '#c9dfe4', r: .1 },
      sombra: { nome: 'Sombra', cor: '#8e8f8c', r: .8 },
      terra: { nome: 'Terra', cor: '#4b372b', r: 1 },
      fuligem: { nome: 'Fuligem', cor: '#2a2523', r: 1 },
      telaTv: { nome: 'Tela de TV', cor: '#12222c', r: .2, luz: '#0e1c26' },
      lampada: { nome: 'Lâmpada', cor: '#ffe9c4', r: .5, luz: '#ffd694' },
      cupula: { nome: 'Cúpula clara', cor: '#f3e4c6', r: .9, luz: '#8a6a3c' },
      fogo: { nome: 'Fogo', cor: '#ff9a3c', r: .6, luz: '#ff7a1c' },
      fogo2: { nome: 'Chama', cor: '#ffd35c', r: .6, luz: '#ffb52e' }
    }
  }
};
// Segundo estilo: mesmas peças, cores mais vivas e cantos mais redondos.
const a = ESTILOS.atlas;
const troca = { petroleo: '#2f8fa8', nogueira: '#c47a45', grafite: '#565f73', claro: '#fff6e6', bronze: '#f0b25c', tecido: '#9c94c4', marsala: '#d3566a', carvalho: '#e9b981', cimento: '#bcc4cc', areia: '#ffe5c4', folha: '#54b265' };
const veio = { mel: '#8f5e31', ebano: '#35271f', nogueira: '#a96335', carvalho: '#d7a067' };
ESTILOS.brinquedo = {
  ...a, nome: 'Brinquedo', fundo: '#2a6f7f', raio: 2.6, luz: 2.7, ambiente: 2.3,
  materiais: Object.fromEntries(Object.entries(a.materiais).map(([k, m]) => [k, { ...m, cor: troca[k] || m.cor, ...(veio[k] && { veio: veio[k] }), m: 0 }]))
};
export const ACABAMENTOS = ['petroleo', 'nogueira', 'grafite', 'claro', 'bronze', 'fume', 'tecido', 'marsala'];
export const LEDS = ['ledAzul', 'ledQuente', 'ledRosa', 'ledApagado'];
export const PISOS = ['carvalho', 'mel', 'nogueira', 'cimento', 'claro', 'marmore', 'verde'];
export const PAREDES = ['areia', 'claro', 'cimento', 'petroleo', 'marsala', 'branco', 'verde', 'rosa', 'terracota'];
