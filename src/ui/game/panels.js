import { createElement, getElement, hideHelp } from './hud.js';

export function closePanel() {
  getElement('jpainel').hidden = true;
}

function openPanel(title, content, closeLabel) {
  const panel = getElement('jpainel');
  panel.replaceChildren(
    createElement('h2', { textContent: title }),
    content,
    createElement('button', {
      type: 'button',
      textContent: closeLabel,
      className: 'jcancela',
      onclick: closePanel,
    }),
  );
  panel.hidden = false;
}

export function showLightingPanel(circuits, changeLevel) {
  const list = createElement('div', { className: 'jcircuitos' });
  const indicators = [];
  function updatePressed() {
    for (const { button, circuit, level } of indicators) {
      button.ariaPressed = String(level === circuit.nivel);
    }
  }
  for (const circuit of circuits) {
    const buttons = createElement('div', { role: 'group', ariaLabel: circuit.sala.nome });
    for (const level of [0, 0.5, 1]) {
      const button = createElement('button', {
        type: 'button',
        textContent: level ? level * 100 + '%' : 'Apagar',
        onclick() {
          changeLevel(circuit, level);
          updatePressed();
        },
      });
      indicators.push({ button, circuit, level });
      buttons.append(button);
    }
    list.append(
      createElement(
        'section',
        {},
        createElement('strong', { textContent: circuit.sala.nome }),
        buttons,
      ),
    );
  }
  updatePressed();
  hideHelp();
  getElement('jfala').hidden = true;
  openPanel('Quadro de luz', list, 'Fechar');
}

export function resetLightingControls() {
  const panel = getElement('jpainel');
  if (panel?.querySelector('.jcircuitos')) {
    closePanel();
    panel.replaceChildren();
  }
  const lightButton = getElement('jluz');
  const panelButton = getElement('jquadro');
  if (lightButton) lightButton.hidden = true;
  if (panelButton) panelButton.hidden = true;
}

export function showElevatorPanel(count, currentFloor, floorName, selectFloor) {
  const buttons = Array.from({ length: count }, (_, floor) =>
    createElement('button', {
      type: 'button',
      textContent: floor || 'T',
      title: floorName(floor),
      ariaPressed: String(floor === currentFloor),
      onclick: () => selectFloor(floor),
    }),
  ).reverse();
  openPanel('Elevador', createElement('div', { className: 'jandares' }, ...buttons), 'Cancelar');
}

export function showStairPanel(canGoUp, canGoDown, selectDirection) {
  const button = (textContent, up, enabled) =>
    createElement('button', {
      type: 'button',
      textContent,
      disabled: !enabled,
      onclick: () => selectDirection(up),
    });
  openPanel(
    'Escada',
    createElement(
      'div',
      { className: 'jescada' },
      button('▲ Subir', true, canGoUp),
      button('▼ Descer', false, canGoDown),
    ),
    'Cancelar',
  );
}

export function showFloorIndicator(floor, up, floorName) {
  const indicator = getElement('jvisor');
  if (!indicator) return;
  indicator.hidden = floor === null;
  if (floor === null) return;
  const label = floor ? String(floor) : 'T';
  if (indicator.dataset.k === label) return;
  indicator.dataset.k = label;
  indicator.replaceChildren(
    createElement('i', { textContent: up ? '▲' : '▼' }),
    createElement('b', { textContent: label }),
    createElement('span', { textContent: floorName(floor) }),
  );
}
