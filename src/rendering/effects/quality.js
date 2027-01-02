import { PARTICLES, SHADOWS } from '../feature-flags.js';
import { advancedDefaults, advancedGroups } from './advanced-quality.js';

const shadowOptions = new Set(['sombra', 'shadowDistance', 'contact', 'corners']);
const storageKey = (standalone) => (standalone ? 'bairro-visual-v1' : 'editor-visual-v1');
const byId = (id) => document.getElementById(id);

const basicPresets = {
  desligada: { sombra: 0, vegetacao: 0, pos: 0, vida: 0, reflexos: 0, resolucao: 1, auto: true },
  baixa: { sombra: 0, vegetacao: 0, pos: 0, vida: 0, reflexos: 0, resolucao: 0.75, auto: true },
  media: { sombra: 1, vegetacao: 1, pos: 1, vida: 1, reflexos: 1, resolucao: 1, auto: true },
  alta: { sombra: 1, vegetacao: 2, pos: 2, vida: 1, reflexos: 2, resolucao: 1, auto: true },
  maxima: { sombra: 2, vegetacao: 2, pos: 2, vida: 2, reflexos: 2, resolucao: 1, auto: true },
};
// Keep existing effects at their calibrated levels within each preset's master settings.
export const presets = Object.fromEntries(
  Object.entries(basicPresets).map(([name, quality]) => [
    name,
    { ...advancedDefaults, ...quality },
  ]),
);
const presetLabels = {
  desligada: 'Desligada',
  baixa: 'Baixa',
  media: 'Média',
  alta: 'Alta',
  maxima: 'Máxima',
  personalizada: 'Personalizada',
};
export const qualityOptions = ['sombra', 'vegetacao', 'pos', 'vida', 'reflexos'];
export const legacyPresets = ['desligada', 'baixa', 'maxima'];
const levelOptions = [...qualityOptions, ...Object.keys(advancedDefaults)];

export const hasPreset = (name) => typeof name === 'string' && Object.hasOwn(presets, name);

export function readNumber(value, min, max, fallback) {
  return value !== null && value !== undefined && value !== '' && Number.isFinite(+value)
    ? Math.min(max, Math.max(min, +value))
    : fallback;
}

export function validateQuality(value, base) {
  const result = { ...advancedDefaults, ...base };
  if (!value || typeof value !== 'object') return result;
  for (const key of levelOptions) {
    if ([0, 1, 2].includes(value[key])) result[key] = value[key];
  }
  if (Number.isFinite(value.resolucao))
    result.resolucao = Math.min(1, Math.max(0.5, value.resolucao));
  if (typeof value.auto === 'boolean') result.auto = value.auto;
  return result;
}

export function readVisualPreferences(url, softwareRenderer, standalone = false) {
  let stored;
  try {
    stored = JSON.parse(localStorage.getItem(storageKey(standalone)));
  } catch {}
  if (!stored || typeof stored !== 'object') stored = {};

  // Persist explicit choices so future defaults can still take effect.
  const preferences = { ciclo: stored.ciclo !== false, fps: stored.fps === true };
  if (typeof stored.movel === 'boolean') preferences.movel = stored.movel;
  if (hasPreset(stored.predef)) {
    preferences.predef = stored.predef;
  } else if (stored.predef === 'personalizada') {
    const quality = { ...stored.q };
    // Custom settings written before reflection controls inherit the post-processing level.
    if (!('reflexos' in quality)) quality.reflexos = quality.pos;
    preferences.predef = stored.predef;
    preferences.q = validateQuality(quality, presets.maxima);
  } else if ([0, 1, 2].includes(stored.nivel)) {
    preferences.predef = legacyPresets[stored.nivel];
  }

  const requested = url.get('qualidade')?.toLowerCase();
  const legacy = readNumber(url.get('visual'), 0, 2, null);
  let initialPreset =
    preferences.predef || (standalone || softwareRenderer ? 'desligada' : 'maxima');
  if (hasPreset(requested)) initialPreset = requested;
  else if (legacy !== null) initialPreset = legacyPresets[legacy | 0];
  return { preferences, initialPreset };
}

function createElement(tag, props = {}, ...children) {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children);
  return element;
}

function createButton(textContent, action, props = {}) {
  // Pointer activation returns control to the game. Keyboard activation preserves tab navigation.
  return createElement('button', {
    type: 'button',
    textContent,
    onclick: (event) => {
      action();
      if (event.detail) event.currentTarget.blur();
    },
    ...props,
  });
}

function createGroup(label, ...children) {
  const group = createElement('div', { className: 'seg', role: 'group' }, ...children);
  group.ariaLabel = label;
  return group;
}

function createSwitch(id, label, action) {
  const button = createButton('', action, { id, className: 'fxc', role: 'switch' });
  button.append(
    createElement('span', { textContent: label }),
    createElement('i', { ariaHidden: 'true' }),
  );
  return button;
}

function displayTime(hour) {
  const hours = String(Math.floor(hour)).padStart(2, '0');
  const minutes = String(Math.floor((hour % 1) * 60)).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export function mountVisualPanel(F, preferences, metrics, refreshMobileQuality) {
  const { S, mobileUi } = F;
  const fps = metrics.element;
  const options = [];
  const threeLevels = ['Baixa', 'Média', 'Alta'].map((label, index) => [label, index]);

  function save() {
    try {
      localStorage.setItem(storageKey(Boolean(mobileUi)), JSON.stringify(preferences));
    } catch {}
  }

  function changeQuality(value) {
    F.poeQualidade(value);
    preferences.predef = F.predef;
    if (F.predef === 'personalizada') preferences.q = { ...F.q };
    else delete preferences.q;
    save();
  }

  function createOptionRow(label, key, choices, requirements) {
    const buttons = choices.map(([text, value]) => {
      const button = createButton(text, () => changeQuality({ [key]: value }));
      options.push([button, key, value, requirements]);
      return button;
    });
    const row = createElement(
      'div',
      { className: 'fxo' },
      createElement('span', { textContent: label }),
      createGroup(label, ...buttons),
    );
    row.dataset.quality = key;
    if (!SHADOWS && shadowOptions.has(key)) row.title = 'Desativado temporariamente';
    return row;
  }

  const hour = createElement('input', { type: 'range', id: 'fxhora', min: 0, max: 24, step: 0.1 });
  const clock = createElement('output', { id: 'fxrelogio', ariaHidden: 'true', ariaLive: 'off' });
  const cycle = createButton(
    'Tempo passa',
    () => {
      preferences.ciclo = F.ciclo = !F.ciclo;
      save();
      updateWeather();
    },
    { id: 'fxciclo' },
  );
  const rain = createButton(
    'Chuva',
    () => {
      F.chuva = F.chuva ? 0 : 1;
      updateWeather();
    },
    { id: 'fxchuva' },
  );
  const presetButtons = Object.keys(presets).map((key) =>
    createButton(presetLabels[key], () => changeQuality(key), { value: key }),
  );
  const quality = createElement('output', { id: 'fxqual' });
  quality.setAttribute('aria-live', 'polite');
  const auto = createSwitch('fxauto', 'Resolução automática', () =>
    changeQuality({ auto: !F.q.auto }),
  );
  auto.title = 'Ajusta a resolução e reduz alguns efeitos quando o jogo fica lento';
  const automaticStatus = createElement('p', { role: 'status', hidden: true });
  const showFps = createSwitch('fxmede', 'Mostrar FPS', () => {
    preferences.fps = !preferences.fps;
    metrics.clearSamples();
    save();
    updateQuality();
  });
  const mobile = createSwitch('fxmovel', 'Otimizar para celular', () => {
    preferences.movel = F.movel = !F.movel;
    refreshMobileQuality();
    save();
    updateQuality();
  });
  mobile.title = 'Usa FXAA sem MSAA extra, mapas de sombra menores e reaproveita o reflexo do piso';

  const advanced = createElement(
    'details',
    { id: 'fxadvanced' },
    createElement('summary', { textContent: 'Opções avançadas' }),
    ...advancedGroups.map(({ label, hint, rows }, index) => {
      const headingId = `fxadvanced-heading-${index}`;
      const section = createElement(
        'section',
        {},
        createElement('h4', { id: headingId, textContent: label }),
        createElement('p', { textContent: hint }),
        ...rows.map(([key, text, labels, requirements]) =>
          createOptionRow(
            text,
            key,
            labels.map((choice, value) => [choice, value]),
            requirements && Object.entries(requirements),
          ),
        ),
      );
      section.setAttribute('aria-labelledby', headingId);
      return section;
    }),
  );

  const settings = createElement(
    'fieldset',
    { id: 'fxopcoes' },
    createOptionRow('Resolução', 'resolucao', [
      ['50%', 0.5],
      ['75%', 0.75],
      ['100%', 1],
    ]),
    auto,
    automaticStatus,
    mobile,
    createOptionRow('Sombras', 'sombra', threeLevels),
    createOptionRow('Vegetação', 'vegetacao', threeLevels),
    createOptionRow('Pós-processamento', 'pos', [
      ['Desligado', 0],
      ['Simples', 1],
      ['Completo', 2],
    ]),
    createOptionRow(PARTICLES ? 'Partículas e vida' : 'Vida', 'vida', threeLevels),
    createOptionRow('Reflexos', 'reflexos', [
      ['Desligado', 0],
      ['Simples', 1],
      ['Completo', 2],
    ]),
    advanced,
  );
  settings.ariaLabel = 'Opções de qualidade';

  const open = mobileUi
    ? byId('fxabre')
    : createElement('button', { type: 'button', id: 'fxabre', textContent: 'Visual' });
  const close = createButton('Fechar', () => setOpen(false), { id: 'fxfecha' });
  const panel = createElement(
    'section',
    { id: 'fxpainel', hidden: true },
    createElement(
      'div',
      { className: 'cab' },
      createElement('h2', { textContent: 'Visual' }),
      close,
    ),
    createElement('label', { htmlFor: 'fxhora' }, 'Hora do dia ', clock),
    hour,
    createElement('div', { className: 'fxl' }, cycle, rain),
    createElement(
      'div',
      { className: 'cab fxq' },
      createElement('h3', { textContent: 'Qualidade gráfica' }),
      quality,
    ),
    createGroup('Predefinição de qualidade', ...presetButtons),
    settings,
    showFps,
  );
  panel.ariaLabel = 'Visual';
  open.setAttribute('aria-controls', 'fxpainel');
  open.ariaExpanded = 'false';

  let lastNight;
  function updateWeather() {
    const time = displayTime(F.hora);
    if (document.activeElement !== hour) {
      hour.value = F.hora;
      hour.setAttribute('aria-valuetext', time);
    }
    clock.textContent = time;
    cycle.ariaPressed = String(F.ciclo);
    rain.ariaPressed = String(F.chuva > 0);
    if (mobileUi) {
      if (lastNight !== S.noite) {
        lastNight = S.noite;
        mobileUi.estado?.();
      }
    } else {
      const night = byId('jnoite');
      if (night) night.textContent = S.noite ? 'Dia' : 'Noite';
    }
  }

  function updateQuality() {
    quality.textContent = presetLabels[F.predef];
    for (const button of presetButtons) button.ariaPressed = String(button.value === F.predef);
    for (const [button, key, value, requirements] of options) {
      button.ariaPressed = String(F.q[key] === value);
      button.disabled =
        (!SHADOWS && shadowOptions.has(key)) ||
        (requirements?.some(([master, min]) => F.q[master] < min) ?? false);
    }
    auto.ariaChecked = String(F.q.auto);
    mobile.ariaChecked = String(F.movel);
    showFps.ariaChecked = String(preferences.fps);
    settings.disabled = !F.nivel;
    advanced.hidden = !F.nivel;
    settings.title = F.nivel ? '' : 'Escolha outra predefinição para ajustar';
    fps.hidden = !preferences.fps;
  }

  function updateAutomaticStatus(effective) {
    const reductions = [];
    if (F.escala < F.q.resolucao) reductions.push('resolução reduzida');
    if (effective.reflexos < F.q.reflexos) reductions.push('reflexos reduzidos');
    if (effective.aa < F.q.aa) reductions.push('FXAA');
    if (effective.gtao < F.q.gtao)
      reductions.push(effective.gtao ? 'oclusão padrão' : 'oclusão desligada');
    automaticStatus.hidden = !reductions.length;
    automaticStatus.textContent = reductions.length ? `Automático: ${reductions.join(', ')}` : '';
  }

  function setOpen(visible, keyboard = false) {
    const restoreFocus = panel.contains(document.activeElement) || (mobileUi && !panel.hidden);
    panel.hidden = !visible;
    open.ariaExpanded = String(visible);
    if (visible) {
      if (mobileUi) close.focus({ preventScroll: true });
      else if (keyboard) hour.focus();
    } else if (restoreFocus) {
      const target = mobileUi ? byId('babre') : S.jogo ? S.canvas : open;
      target.focus({ preventScroll: true });
    }
  }

  open.onclick = (event) => {
    if (mobileUi) {
      mobileUi.fecha();
      setOpen(true);
    } else {
      setOpen(panel.hidden, !event.detail);
      if (event.detail) open.blur();
    }
  };
  let draggingHour = false;
  hour.onpointerdown = () => {
    draggingHour = true;
  };
  hour.oninput = () => {
    F.hora = +hour.value % 24;
    hour.setAttribute('aria-valuetext', displayTime(F.hora));
    updateWeather();
  };
  hour.onchange = () => {
    if (draggingHour) hour.blur();
    draggingHour = false;
  };

  // Keep mobile panel input local. Desktop forwards letters from the slider to the game.
  panel.onkeydown = open.onkeydown = (event) => {
    if (
      (mobileUi && event.currentTarget === panel) ||
      event.code === 'Space' ||
      event.code === 'Enter'
    )
      event.stopPropagation();
    else if (
      event.target === hour &&
      /^Key/.test(event.code) &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      event.stopPropagation();
      hour.blur();
      S.canvas.dispatchEvent(
        new KeyboardEvent('keydown', { code: event.code, key: event.key, bubbles: true }),
      );
    }
  };
  addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape' && !panel.hidden && !byId('quarteirao').hidden) {
        event.stopImmediatePropagation();
        setOpen(false);
      }
    },
    true,
  );
  if (!mobileUi) document.querySelector('#quarteirao .qcam').append(open);
  byId('qarea').append(panel, fps);
  return { updateWeather, updateQuality, updateAutomaticStatus, setOpen };
}
