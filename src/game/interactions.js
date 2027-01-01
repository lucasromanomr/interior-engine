import { loopNoise, playMelody, playNoise, playTone } from './character/interaction-audio.js';

export {
  getObjectRole as tipoDe,
  getObjectAction as acaoDe,
} from './character/interaction-rules.js';
export {
  sound as som,
  warmAudio as esquenta,
  playTone as nota,
  playNoise as chiado,
  loopNoise as continuo,
  setMuted as mudo,
  playMelody as melodia,
} from './character/interaction-audio.js';
export {
  getFurnitureColor as corDoMovel,
  INTERACTION_EFFECTS as EFEITOS,
  HELD_PROPS as ITENS,
} from './character/interaction-visuals.js';

const pickRandom = (list) => list[Math.floor(Math.random() * list.length)];
// The legacy interaction keys describe hover text, persistent toggles, and cancellable action sequences.
const useTimedAction =
  (pose, seconds, item, effect, startSound, speech) => async (session, target) => {
    session.pose(pose);
    if (item) session.segura(item);
    const stopEffect = effect && session.efeito(target, effect);
    const stopSound = startSound?.();
    session.aoSair(() => {
      stopEffect?.();
      stopSound?.();
    });
    if (speech) session.diz(typeof speech === 'function' ? speech() : speech);
    await session.espera(seconds);
  };
const toggleAfterReach = (onOpen, onClose) => async (session, target) => {
  session.pose('alcanca');
  await session.espera(0.35);
  const v = session.alterna(target);
  (v ? onOpen : onClose)?.();
  await session.espera(0.25);
};
const playClick = () => {
    playTone(1400, 0, 0.04, 0.08, 'square');
  },
  playDoor = () => {
    playNoise(0.16, 320, 0.16);
  },
  LOOK_LINES = ['Bonito.', 'Combina com a sala.', 'Boa escolha.', 'Gostei disso.'];
const ACTIONS = {
  interruptor: { rot: (v) => (v ? 'Apagar luz do cômodo' : 'Acender luz do cômodo') },
  quadroLuz: { rot: () => 'Ajustar iluminação' },
  luz: {
    rot: (v) => (v ? 'Apagar' : 'Acender'),
    liga: 'luz',
    faz: toggleAfterReach(playClick, playClick),
  },
  tv: {
    rot: (v) => (v ? 'Desligar' : 'Ligar'),
    liga: 'tv',
    faz: toggleAfterReach(playClick, playClick),
  },
  geladeira: {
    rot: (v) => (v ? 'Fechar' : 'Abrir e pegar um lanche'),
    liga: 'geladeira',
    faz: async (session, target) => {
      const v = !target.ligado;
      await toggleAfterReach(playDoor, playDoor)(session, target);
      if (!v) return;
      await session.espera(0.5);
      session.segura('maca');
      session.pose('bebe');
      session.diz('Uma maçã, bem gelada.');
      for (let i = 0; i < 3; i++) {
        await session.espera(0.7);
        playNoise(0.07, 2400, 0.12);
      }
      session.segura(null);
      if (target.ligado) {
        session.pose('alcanca');
        await session.espera(0.3);
        session.alterna(target);
        playDoor();
        await session.espera(0.3);
      }
    },
  },
  abre: {
    rot: (v) => (v ? 'Fechar' : 'Abrir'),
    liga: 'abre',
    faz: toggleAfterReach(playDoor, playDoor),
  },
  roupa: {
    rot: () => 'Trocar de roupa',
    liga: 'roupa',
    faz: async (session, target) => {
      if (!target.ligado) {
        await toggleAfterReach(playDoor)(session, target);
        await session.espera(0.4);
      }
      const f = session.efeito({ ...target, eu: true }, 'estrelas');
      session.aoSair(f);
      session.pose('aceno');
      await session.espera(0.45);
      const n = session.troca();
      playTone(784, 0, 0.2);
      playTone(1175, 0.1, 0.3);
      session.diz('Roupa nova: ' + n + '.');
      await session.espera(0.9);
      if (target.ligado) {
        session.alterna(target);
        playDoor();
      }
    },
  },
  cozinha: {
    rot: () => 'Cozinhar',
    faz: useTimedAction(
      'segura',
      7,
      'colher',
      'cozinha',
      () => loopNoise(5200, 0.025),
      'Preparando o almoço…',
    ),
  },
  fogo: {
    rot: (v) => (v ? 'Apagar o fogo' : 'Acender o fogo'),
    liga: 'fogo',
    faz: toggleAfterReach(
      () => playNoise(0.5, 700, 0.14),
      () => playNoise(0.4, 3000, 0.1),
    ),
  },
  pia: {
    rot: () => 'Lavar as mãos',
    faz: useTimedAction('lava', 4, null, 'pia', () => loopNoise(2600, 0.05)),
  },
  banho: {
    rot: () => 'Tomar banho',
    dentro: true,
    faz: useTimedAction('banho', 9, null, 'banho', () => loopNoise(3000, 0.07), 'Banho quentinho.'),
  },
  banheira: {
    rot: () => 'Tomar banho de banheira',
    deita: 0.16,
    faz: async (session, target) => {
      const f = session.efeito(target, 'banheira');
      session.aoSair(f);
      session.diz('Que delícia. Ande para sair.');
      await session.fica();
    },
  },
  vaso: {
    rot: () => 'Usar',
    senta: true,
    faz: async (session) => {
      session.diz('…');
      session.aoSair(() => {
        playNoise(1.6, 700, 0.16);
        playNoise(1.1, 1600, 0.1, 0.3);
      });
      await session.espera(4);
    },
  },
  senta: {
    rot: () => 'Sentar',
    senta: true,
    faz: async (session) => {
      await session.fica();
    },
  },
  mesa: {
    rot: () => 'Sentar à mesa',
    cadeira: true,
    senta: true,
    faz: async (session) => {
      await session.fica();
    },
  },
  pc: {
    rot: (v) => (v ? 'Desligar' : 'Usar o computador'),
    liga: 'pc',
    cadeira: true,
    senta: true,
    faz: async (session, target) => {
      const t = session.perto(target, /^(computador|notebook)$/);
      if (!t) {
        session.diz('Uma mesa boa para trabalhar.');
        return session.fica();
      }
      if (!t.ligado) session.alterna(t);
      session.pose(session.sentado ? 'digitaSentado' : 'digita');
      session.aoSair(() => {
        if (t.ligado) session.alterna(t);
      });
      session.diz('Trabalhando…');
      while (true) {
        playNoise(0.02, 3200, 0.05);
        await session.espera(0.12 + Math.random() * 0.16);
      }
    },
  },
  deita: {
    rot: () => 'Deitar',
    deita: 0.1,
    faz: async (session) => {
      await session.espera(1.4);
      session.diz('Zzz…');
      await session.fica();
    },
  },
  berco: {
    rot: () => 'Ninar',
    faz: async (session, target) => {
      session.pose('alcanca');
      session.aoSair(session.efeito(target, 'musica'));
      [392, 330, 392, 330, 294, 330, 349, 330].forEach((f, i) =>
        playTone(f * 2, i * 0.42, 0.7, 0.09, 'sine'),
      );
      await session.espera(4);
    },
  },
  piano: {
    rot: () => 'Tocar piano',
    cadeira: /^banco-piano/,
    senta: true,
    faz: async (session, target) => {
      session.pose(session.sentado ? 'digitaSentado' : 'digita');
      session.aoSair(session.efeito(target, 'musica'));
      while (true) {
        playMelody('triangle', 9, 0.24);
        await session.espera(2.3);
      }
    },
  },
  violao: {
    rot: () => 'Tocar violão',
    faz: async (session, target) => {
      session.pose('violao');
      session.segura('violao');
      session.aoSair(session.efeito(target, 'musica'));
      for (let i = 0; i < 4; i++) {
        playMelody('sawtooth', 8, 0.22, 0.06);
        await session.espera(1.9);
      }
    },
  },
  disco: {
    rot: (v) => (v ? 'Parar a música' : 'Tocar música'),
    liga: 'disco',
    som: () => {
      const playRecord = () => playMelody('sine', 12, 0.28, 0.08);
      playRecord();
      const i = setInterval(playRecord, 3500);
      return () => clearInterval(i);
    },
    faz: toggleAfterReach(playClick, playClick),
  },
  livro: {
    rot: () => 'Pegar um livro',
    faz: useTimedAction(
      'le',
      7,
      'livro',
      null,
      () => playNoise(0.12, 2200, 0.08),
      () =>
        pickRandom([
          'Um romance antigo.',
          'Um livro de receitas.',
          'Poemas.',
          'Um guia de São Paulo.',
          'Uma aventura no mar.',
        ]),
    ),
  },
  regar: {
    rot: () => 'Regar',
    faz: useTimedAction('segura', 3, 'regador', 'regar', () => loopNoise(3600, 0.025)),
  },
  espelho: {
    rot: () => 'Olhar no espelho',
    faz: useTimedAction('aceno', 2.4, null, null, null, () =>
      pickRandom(['Bom dia!', 'Tudo certo por aqui.', 'Cabelo aprovado.']),
    ),
  },
  esteira: {
    rot: () => 'Correr',
    sobe: 0.16,
    costas: true,
    faz: async (session) => {
      session.corre(3.4);
      session.diz('Ande para descer.');
      while (true) await session.espera(1);
    },
  },
  bicicleta: {
    rot: () => 'Pedalar',
    sobe: 0.1,
    faz: async (session) => {
      session.pose('pedala');
      while (true) {
        playNoise(0.03, 1800, 0.04);
        await session.espera(0.3);
      }
    },
  },
  peso: {
    rot: () => 'Levantar halteres',
    faz: useTimedAction('peso', 7, 'halter', null, null, 'Um, dois, três…'),
  },
  cavalinho: {
    rot: () => 'Balançar',
    sobe: -0.42,
    faz: async (session) => {
      session.pose('monta');
      session.balanca(0.16);
      await session.fica();
    },
  },
  sinuca: {
    rot: () => 'Jogar sinuca',
    faz: async (session) => {
      session.segura('taco');
      session.pose('taco');
      for (let i = 0; i < 3; i++) {
        await session.espera(1.1);
        playTone(1900, 0, 0.05, 0.16, 'square');
        playTone(1500, 0.14, 0.05, 0.1, 'square');
      }
      session.diz(pickRandom(['Bola na caçapa!', 'Quase…', 'Tacada perfeita.']));
      await session.espera(0.8);
    },
  },
  jogo: {
    rot: () => 'Brincar',
    faz: useTimedAction('digita', 4, null, 'musica', () => playMelody('square', 8, 0.16, 0.04)),
  },
  vento: {
    rot: (v) => (v ? 'Desligar' : 'Ligar'),
    liga: 'vento',
    faz: toggleAfterReach(playClick, playClick),
  },
  cafe: {
    rot: () => 'Fazer café',
    faz: async (session, target) => {
      session.pose('alcanca');
      session.aoSair(session.efeito(target, 'cafe'));
      playNoise(1.8, 1300, 0.07);
      await session.espera(2);
      session.segura('caneca');
      for (let i = 0; i < 2; i++) {
        session.pose('segura');
        await session.espera(0.9);
        session.pose('bebe');
        await session.espera(1);
      }
      session.diz('Café fresquinho.');
    },
  },
  eletro: {
    rot: () => 'Usar',
    faz: async (session, target) => {
      session.pose('alcanca');
      session.aoSair(session.efeito(target, 'eletro'));
      playClick();
      await session.espera(2.4);
      playTone(1319, 0, 0.16, 0.12);
      playTone(1319, 0.22, 0.3, 0.12);
    },
  },
  lavadora: {
    rot: (v) => (v ? 'Parar' : 'Ligar'),
    liga: 'lavadora',
    faz: toggleAfterReach(() => {
      playTone(880, 0, 0.1);
      playTone(1175, 0.12, 0.2);
    }, playClick),
  },
  peixe: { rot: () => 'Dar comida aos peixes', faz: useTimedAction('alcanca', 2.6, null, 'peixe') },
  horas: {
    rot: () => 'Ver as horas',
    faz: async (session) => {
      session.pose('parado');
      session.diz(
        'São ' +
          new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) +
          '.',
      );
      playTone(1000, 0, 0.04, 0.1, 'square');
      playTone(800, 0.5, 0.04, 0.1, 'square');
      await session.espera(1.2);
    },
  },
  urso: { rot: () => 'Abraçar', faz: useTimedAction('abraca', 3, 'urso', null, null, 'Fofinho.') },
  agua: {
    rot: () => 'Beber água',
    faz: async (session, target) => {
      const f = session.efeito(target, 'agua');
      session.aoSair(f);
      session.pose('alcanca');
      playNoise(1, 2400, 0.06);
      await session.espera(1.1);
      session.segura('caneca');
      session.pose('bebe');
      await session.espera(1.4);
    },
  },
  comida: {
    rot: () => 'Beliscar',
    faz: useTimedAction('bebe', 2.2, 'maca', null, () => playNoise(0.07, 2400, 0.1)),
  },
  passar: {
    rot: () => 'Arrumar as roupas',
    faz: useTimedAction('lava', 3.2, null, null, () => playNoise(0.3, 1500, 0.05)),
  },
  escreve: {
    rot: () => 'Escrever',
    faz: useTimedAction('alcanca', 3, null, null, null, 'Uma ideia nova no quadro.'),
  },
  correio: {
    rot: () => 'Ver a correspondência',
    faz: useTimedAction('alcanca', 1.8, null, null, playDoor, () =>
      pickRandom(['Nenhuma carta hoje.', 'Só propaganda.', 'Chegou uma encomenda!']),
    ),
  },
  portaria: {
    rot: () => 'Falar na portaria',
    faz: useTimedAction('aceno', 1.8, null, null, null, 'Bom dia! Pode subir.'),
  },
  olha: {
    rot: () => 'Olhar',
    faz: useTimedAction('parado', 1.3, null, null, null, () => pickRandom(LOOK_LINES)),
  },
};
export { ACTIONS as ACOES };
