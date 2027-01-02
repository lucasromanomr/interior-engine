import { MODULOS } from '../assets/catalog.js';
import { registerStandaloneLightSwitch } from '../assets/furniture/lighting.js';
import { createLightModeSelect, lightModeHelp, lightModeLabel } from '../ui/game/hud.js';
import { desenhaPiso, lePiso, adiantaPiso, preparaPiso } from './floor.js';

const byId = (id) => document.getElementById(id);
const delay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

function element(tag, properties = {}, ...children) {
  const node = Object.assign(document.createElement(tag), properties);
  node.append(...children);
  return node;
}

function iconButton(id, label, icon, onClick) {
  const button = element('button', { id, type: 'button', ariaLabel: label, onclick: onClick });
  button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>`;
  return button;
}

function menuSwitch(id, label, onChange) {
  return element(
    'button',
    { id, type: 'button', role: 'switch', ariaChecked: 'false', onclick: onChange },
    element('span', { textContent: label }),
    element('i', { ariaHidden: 'true' }),
  );
}

let controls;
let actionKey = '';
let placeKey = '';
let enableMobileVisuals;
let visualRequest = 0;

async function restoreVisuals() {
  let saved = false;
  try {
    const preferences = JSON.parse(localStorage.getItem('bairro-visual-v1'));
    saved = Boolean(
      preferences &&
      typeof preferences === 'object' &&
      ['predef', 'nivel', 'ciclo', 'movel', 'fps'].some((key) => Object.hasOwn(preferences, key)),
    );
  } catch {}
  if (!saved) {
    const url = new URLSearchParams(location.search);
    if (!['qualidade', 'visual', 'hora', 'chuva'].some((key) => url.has(key))) return;
    const { hasPreset, readNumber } = await import('../rendering/effects/quality.js');
    const override =
      hasPreset(url.get('qualidade')?.toLowerCase()) ||
      readNumber(url.get('visual'), 0, 2, null) !== null ||
      readNumber(url.get('hora'), 0, 24, null) !== null ||
      readNumber(url.get('chuva'), 0, 1, null) !== null;
    if (!override) return;
  }
  if (!loadFailed) await enableMobileVisuals();
}

// These names are shared with the game session and the original mobile entry point.
const celular = {
  resolucao: Math.min(2, window.devicePixelRatio || 1),
  monta(gameControls) {
    controls = gameControls;
    placeKey = actionKey = '';
    byId('jtela')?.remove();

    const menu = element('div', { id: 'jmenu', hidden: true, ariaLabel: 'Opções do jogo' });
    const visualStatus = element('p', { id: 'jvisual-status', role: 'status' });
    const visual = element('button', {
      id: 'fxabre',
      type: 'button',
      textContent: 'Visual',
      ariaExpanded: 'false',
      onclick: async () => {
        if (loadFailed || menu.hidden || visual.ariaBusy === 'true') return;
        const request = ++visualRequest;
        visual.ariaBusy = 'true';
        visualStatus.textContent = 'Carregando opções de visual…';
        try {
          const effects = await enableMobileVisuals();
          if (loadFailed || request !== visualRequest || menu.hidden) return;
          const panel = effects?.visualPanel;
          if (!panel) throw new Error('The mobile visual panel did not initialize.');
          celular.fecha();
          panel.setOpen(true, false);
        } catch (error) {
          console.error('Mobile visuals', error);
          if (request === visualRequest && !menu.hidden)
            visualStatus.textContent = 'O Visual não abriu. Toque em Visual para tentar de novo.';
        } finally {
          if (request === visualRequest) visual.ariaBusy = 'false';
        }
      },
    });
    visual.setAttribute('aria-controls', 'fxpainel');
    const night = menuSwitch('mnoite', 'Noite', () => {
      controls.noite();
      celular.estado();
    });
    const sound = menuSwitch('msom', 'Som', () => {
      controls.som();
      celular.estado();
    });
    const light = menuSwitch('mluz', 'Luz do cômodo', () => {
      controls.luz();
      celular.estado();
    });
    const lightModeSelect = createLightModeSelect((mode) => {
      controls.lightMode(mode);
      celular.estado();
    });
    const lightModeField = element(
      'div',
      { className: 'jlightmode-field' },
      element('label', { htmlFor: lightModeSelect.id, textContent: lightModeLabel }),
      lightModeSelect,
      element('p', { id: 'jlightmode-help', textContent: lightModeHelp }),
    );
    celular.estado = () => {
      const { noite, som, luz, sala, lightMode } = controls.estado();
      night.ariaChecked = String(Boolean(noite));
      sound.ariaChecked = String(Boolean(som));
      light.ariaChecked = String(Boolean(luz));
      light.hidden = !sala;
      if (lightModeSelect.value !== lightMode) lightModeSelect.value = lightMode;
    };

    const help = [
      ['Toque', 'anda até o lugar, usa o móvel ou entra no prédio'],
      ['Segure e arraste', 'o personagem segue o dedo'],
      ['Dois dedos', 'aproximam e giram a vista'],
    ];
    const attribution = byId('fonte').cloneNode(true);
    attribution.id = 'mfonte';
    menu.append(
      night,
      sound,
      light,
      lightModeField,
      visual,
      visualStatus,
      element(
        'ul',
        {},
        ...help.map(([gesture, description]) =>
          element('li', {}, element('b', { textContent: gesture }), ` ${description}`),
        ),
      ),
      attribution,
    );

    const menuButton = iconButton('babre', 'Opções', '<path d="M5 8h14M5 16h14"/>', () => {
      const open = menu.hidden;
      celular.fecha();
      menu.hidden = !open;
      menuButton.ariaExpanded = String(open);
      celular.estado();
    });
    menuButton.ariaExpanded = 'false';
    menuButton.setAttribute('aria-controls', menu.id);

    function closeMenuOnEscape(event) {
      if (event.key !== 'Escape' || menu.hidden || event.target === lightModeSelect) return;
      event.stopPropagation();
      celular.fecha();
      menuButton.focus({ preventScroll: true });
    }
    menu.onkeydown = menuButton.onkeydown = closeMenuOnEscape;

    const rotateButton = iconButton(
      'bgira',
      'Girar a vista',
      '<path d="M19.5 12a7.5 7.5 0 1 1-2.6-5.7"/><path d="M19.8 3.2v4.2h-4.2"/>',
      () => {
        celular.fecha();
        controls.gira();
      },
    );
    byId('qarea').append(
      element(
        'div',
        { id: 'jtela' },
        element('div', { id: 'jnomes' }),
        element('div', { id: 'jlugar' }),
        menuButton,
        rotateButton,
        element('button', { id: 'jacao', type: 'button', hidden: true }),
        menu,
        element('div', { id: 'jajuda', hidden: true }),
        element('div', { id: 'jdica', hidden: true }),
        element('div', { id: 'jfala', role: 'status', hidden: true }),
        element('div', { id: 'jpainel', hidden: true }),
      ),
    );
    celular.estado();
  },
  lugar(name, ...details) {
    const subtitle = details.filter(Boolean).join(' · ');
    const key = `${name}|${subtitle}`;
    if (key === placeKey) return;
    placeKey = key;
    byId('jlugar').replaceChildren(
      element('b', { textContent: name }),
      ...(subtitle ? [' ', element('small', { textContent: subtitle })] : []),
    );
  },
  acao(action) {
    const button = byId('jacao');
    const key = action ? `${action.texto}|${action.nome || ''}` : '';
    button.onclick = action
      ? () => {
          byId('qcena').focus({ preventScroll: true });
          button.hidden = true;
          actionKey = '';
          celular.fecha();
          action.faz();
        }
      : null;
    if (key === actionKey) return;
    actionKey = key;
    button.hidden = !action;
    if (action)
      button.replaceChildren(
        element('b', { textContent: action.texto }),
        ...(action.nome ? [' ', element('span', { textContent: action.nome })] : []),
      );
  },
  fecha() {
    const menu = byId('jmenu');
    if (!menu) return false;
    const wasOpen = !menu.hidden;
    const hadFocus = menu.contains(document.activeElement);
    if (wasOpen) {
      visualRequest++;
      byId('fxabre').ariaBusy = 'false';
      byId('jvisual-status').textContent = '';
    }
    menu.hidden = true;
    byId('babre').ariaExpanded = 'false';
    if (hadFocus) byId('qcena').focus({ preventScroll: true });
    const visualOpen = byId('fxpainel')?.hidden === false;
    if (visualOpen) window.fx?.visualPanel?.setOpen(false, false);
    return controls.fechaPainel() || wasOpen || visualOpen;
  },
  tocou(gesture) {
    completeStep(gesture);
  },
};

const tutorialKey = 'bairro-celular-tutorial';
const tutorialSteps = {
  toque: ['tap', 'Toque', 'num lugar e o personagem vai até lá'],
  segura: ['hold', 'Ou segure', 'e ele segue o seu dedo'],
};
let remainingSteps = [];
let tapCount = 0;
let changingStep = false;

function startTutorial() {
  try {
    if (localStorage.getItem(tutorialKey)) return;
  } catch {}
  remainingSteps = Object.keys(tutorialSteps);
  showStep();
}

function showStep() {
  const tip = byId('dica');
  const step = tutorialSteps[remainingSteps[0]];
  tapCount = 0;
  changingStep = false;
  tip.hidden = !step;
  if (!step) {
    try {
      localStorage.setItem(tutorialKey, '1');
    } catch {}
    return;
  }
  const [animation, title, description] = step;
  tip.className = animation;
  byId('dtexto').replaceChildren(element('b', { textContent: title }), ` ${description}`);
}

function completeStep(gesture) {
  if (!remainingSteps.length || changingStep) return;
  const activeStep = remainingSteps[0];
  // Players who prefer to tap can dismiss the hold tip by continuing to play.
  if (gesture === 'toque' && activeStep === 'segura' && ++tapCount >= 4) {
    remainingSteps = [];
    showStep();
    return;
  }
  remainingSteps = remainingSteps.filter((step) => step !== gesture);
  if (gesture !== activeStep) return;
  changingStep = true;
  byId('dica').classList.add('completed');
  setTimeout(showStep, 900);
}

function adaptResolution() {
  let lastFrame = 0;
  let total = 0;
  let frames = 0;
  let trial = null;
  let sampleAfter = 0;
  let retryDelay = 180000;

  function sample(now, rateLimited = false) {
    const fx = window.fx;
    if (fx && (fx.nivel || !fx.q.auto)) {
      if (trial) celular.resolucao = trial.resolution;
      trial = null;
      total = frames = lastFrame = 0;
      return;
    }
    if (document.hidden || rateLimited || fx?.S.ritmoLimitado || now < sampleAfter) {
      total = frames = lastFrame = 0;
      return;
    }
    const interval = lastFrame ? now - lastFrame : 0;
    lastFrame = now;
    if (interval >= 200) {
      total = frames = 0;
      return;
    }
    if (interval <= 0) return;
    total += interval;
    if (++frames < 90) return;

    const average = total / frames;
    total = frames = 0;
    if (trial) {
      if (average > trial.average * 0.9) {
        // Fixed display rates and CPU limits can make a lower DPR ineffective.
        celular.resolucao = trial.resolution;
        sampleAfter = now + retryDelay;
        retryDelay = Math.min(600000, retryDelay * 2);
        trial = null;
        return;
      }
      trial = null;
      retryDelay = 180000;
    }
    const current = Math.min(celular.resolucao, window.devicePixelRatio || 1);
    if (average > 20 && current > 0.75) {
      trial = { resolution: celular.resolucao, average };
      celular.resolucao = current > 1 ? Math.max(1, current - 0.5) : 0.75;
      lastFrame = 0;
      sampleAfter = now + 1500;
    }
  }
  celular.sampleResolution = sample;
}

async function readFloorFile(name) {
  const url = new URL(`../../data/mobile-floors/${name}.json`, import.meta.url);
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Floor file ${name}: HTTP ${response.status}`);
      return await response.json();
    } catch (error) {
      if (attempt === 2) throw error;
      await delay(500 * (attempt + 1));
    }
  }
}

function showStage(message) {
  byId('etapa').textContent = message;
}

let loadFailed = false;

function showError(message) {
  if (loadFailed) return;
  loadFailed = true;
  delete celular.sampleResolution;
  celular.fecha();
  byId('quarteirao').inert = true;
  const loading = byId('abre');
  loading.hidden = false;
  loading.classList.add('error');
  byId('etapa').textContent = message;
  byId('denovo').focus({ preventScroll: true });
}

async function start() {
  const [cityBlock, groundFloors] = await Promise.all([
    import('../world/city-block.js'),
    readFloorFile('terreos'),
  ]);
  const api = {
    celular,
    andar: async (id, floor) => (floor ? readFloorFile(`${id}-${floor}`) : groundFloors[id]),
    preparaPiso,
    desenhaPiso,
    lePiso,
    adiantaPiso,
  };
  if (loadFailed) return;
  enableMobileVisuals = cityBlock.enableMobileVisuals;
  showStage('Montando as ruas…');
  await cityBlock.mostra(true, api, true);
  if (loadFailed) return;
  showStage('Preparando o personagem…');
  await cityBlock.joga();
  if (!window.jogo) throw new Error('The mobile game session did not start.');
  if (loadFailed) return;
  showStage('Preparando os gráficos…');
  await window.jogo.aquece?.();
  if (loadFailed) return;
  try {
    await restoreVisuals();
  } catch (error) {
    console.warn('Could not restore optional mobile visuals.', error);
  }
  if (loadFailed) return;
  showStage('Aguardando a primeira imagem do jogo…');
  await cityBlock.waitForGameFrames();
  if (loadFailed) return;
  byId('abre').hidden = true;
  byId('quarteirao').inert = false;
  byId('qcena').focus({ preventScroll: true });
  startTutorial();
  adaptResolution();
}

byId('denovo').onclick = () => window.location.reload();
window.addEventListener(
  'keydown',
  (event) => {
    // The shared session listens on window, outside the inert game section.
    if (byId('quarteirao').inert) event.stopImmediatePropagation();
  },
  { capture: true },
);
window.addEventListener('keydown', (event) => {
  // The shared keyboard shortcut opens the map directly, bypassing the mobile map button.
  if (
    event.code === 'KeyB' &&
    !event.repeat &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey &&
    !event.target.matches?.('select') &&
    (byId('jmenu')?.hidden === false || byId('fxpainel')?.hidden === false)
  )
    celular.fecha();
});
byId('qcena').addEventListener('webglcontextlost', (event) => {
  event.preventDefault();
  showError('O celular fechou o jogo para liberar memória.');
});
registerStandaloneLightSwitch(MODULOS);
window.celular = Object.assign(celular, { MODULOS });

start().catch((error) => {
  console.error(error);
  showError('Não foi possível abrir o jogo. Tente de novo.');
});
