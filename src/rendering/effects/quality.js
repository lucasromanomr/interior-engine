const storageKey = 'editor-visual-v1';
const byId = (id) => document.getElementById(id);

export const presets = {
  desligada: { sombra: 0, vegetacao: 0, pos: 0, vida: 0, reflexos: 0, resolucao: 1, auto: true },
  baixa: { sombra: 0, vegetacao: 0, pos: 0, vida: 0, reflexos: 0, resolucao: 0.75, auto: true },
  media: { sombra: 1, vegetacao: 1, pos: 1, vida: 1, reflexos: 1, resolucao: 1, auto: true },
  alta: { sombra: 1, vegetacao: 2, pos: 2, vida: 1, reflexos: 2, resolucao: 1, auto: true },
  maxima: { sombra: 2, vegetacao: 2, pos: 2, vida: 2, reflexos: 2, resolucao: 1, auto: true },
};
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

export const hasPreset = (name) => typeof name === 'string' && Object.hasOwn(presets, name);

export function readNumber(value, min, max, fallback) {
  return value !== null && value !== undefined && value !== '' && Number.isFinite(+value)
    ? Math.min(max, Math.max(min, +value))
    : fallback;
}

export function validateQuality(value, base) {
  const result = { ...base };
  if (!value || typeof value !== 'object') return result;
  for (const key of qualityOptions) {
    if ([0, 1, 2].includes(value[key])) result[key] = value[key];
  }
  if (Number.isFinite(value.resolucao))
    result.resolucao = Math.min(1, Math.max(0.5, value.resolucao));
  if (typeof value.auto === 'boolean') result.auto = value.auto;
  return result;
}

export function readVisualPreferences(url, softwareRenderer) {
  let stored;
  try {
    stored = JSON.parse(localStorage.getItem(storageKey));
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
  let initialPreset = preferences.predef || (softwareRenderer ? 'desligada' : 'maxima');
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
  button.append(createElement('span', { textContent: label }), createElement('i'));
  return button;
}

export function mountVisualPanel(F, preferences, metrics, refreshMobileQuality) {
  const { S } = F;
  const fps = metrics.element;
  const options = [];
  const threeLevels = ['Baixa', 'Média', 'Alta'].map((label, index) => [label, index]);

  function save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(preferences));
    } catch {}
  }

  function changeQuality(value) {
    F.poeQualidade(value);
    preferences.predef = F.predef;
    if (F.predef === 'personalizada') preferences.q = { ...F.q };
    else delete preferences.q;
    save();
  }

  function createOptionRow(label, key, choices) {
    const buttons = choices.map(([text, value]) => {
      const button = createButton(text, () => changeQuality({ [key]: value }));
      options.push([button, key, value]);
      return button;
    });
    return createElement(
      'div',
      { className: 'fxo' },
      createElement('span', { textContent: label }),
      createGroup(label, ...buttons),
    );
  }

  const hour = createElement('input', { type: 'range', id: 'fxhora', min: 0, max: 24, step: 0.1 });
  const clock = createElement('output', { id: 'fxrelogio' });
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
  auto.title = 'Baixa a resolução sozinha quando o desenho fica lento';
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

  const settings = createElement(
    'fieldset',
    { id: 'fxopcoes' },
    createOptionRow('Resolução', 'resolucao', [
      ['50%', 0.5],
      ['75%', 0.75],
      ['100%', 1],
    ]),
    auto,
    mobile,
    createOptionRow('Sombras', 'sombra', threeLevels),
    createOptionRow('Vegetação', 'vegetacao', threeLevels),
    createOptionRow('Pós-processamento', 'pos', [
      ['Desligado', 0],
      ['Simples', 1],
      ['Completo', 2],
    ]),
    createOptionRow('Partículas e vida', 'vida', threeLevels),
    createOptionRow('Reflexos', 'reflexos', [
      ['Desligado', 0],
      ['Simples', 1],
      ['Completo', 2],
    ]),
  );
  settings.ariaLabel = 'Opções de qualidade';

  const open = createElement('button', { type: 'button', id: 'fxabre', textContent: 'Visual' });
  const panel = createElement(
    'section',
    { id: 'fxpainel', hidden: true },
    createElement(
      'div',
      { className: 'cab' },
      createElement('h2', { textContent: 'Visual' }),
      createButton('Fechar', () => setPanelOpen(false), { id: 'fxfecha' }),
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

  function updateWeather() {
    if (document.activeElement !== hour) hour.value = F.hora;
    const hours = String(Math.floor(F.hora)).padStart(2, '0');
    const minutes = String(Math.floor((F.hora % 1) * 60)).padStart(2, '0');
    clock.textContent = `${hours}:${minutes}`;
    cycle.ariaPressed = String(F.ciclo);
    rain.ariaPressed = String(F.chuva > 0);
    const night = byId('jnoite');
    if (night) night.textContent = S.noite ? 'Dia' : 'Noite';
  }

  function updateQuality() {
    quality.textContent = presetLabels[F.predef];
    for (const button of presetButtons) button.ariaPressed = String(button.value === F.predef);
    for (const [button, key, value] of options) button.ariaPressed = String(F.q[key] === value);
    auto.ariaChecked = String(F.q.auto);
    mobile.ariaChecked = String(F.movel);
    showFps.ariaChecked = String(preferences.fps);
    settings.disabled = !F.nivel;
    settings.title = F.nivel ? '' : 'Escolha outra predefinição para ajustar';
    fps.hidden = !preferences.fps;
  }

  function setPanelOpen(visible, keyboard) {
    const hadFocus = panel.contains(document.activeElement);
    panel.hidden = !visible;
    open.ariaExpanded = String(visible);
    if (visible && keyboard) hour.focus();
    else if (!visible && hadFocus) (S.jogo ? S.canvas : open).focus({ preventScroll: true });
  }

  open.onclick = (event) => {
    setPanelOpen(panel.hidden, !event.detail);
    if (event.detail) open.blur();
  };
  let draggingHour = false;
  hour.onpointerdown = () => {
    draggingHour = true;
  };
  hour.oninput = () => {
    F.hora = +hour.value % 24;
    updateWeather();
  };
  hour.onchange = () => {
    if (draggingHour) hour.blur();
    draggingHour = false;
  };

  // Keep Space and Enter for the panel. Forward letter keys from the hour slider to the game.
  panel.onkeydown = open.onkeydown = (event) => {
    if (event.code === 'Space' || event.code === 'Enter') event.stopPropagation();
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
        setPanelOpen(false);
      }
    },
    true,
  );
  document.querySelector('#quarteirao .qcam').append(open);
  byId('qarea').append(panel, fps);
  return { updateWeather, updateQuality };
}
