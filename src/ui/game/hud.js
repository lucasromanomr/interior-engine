export const getElement = (id) => document.getElementById(id);

export function createElement(tag, properties = {}, ...children) {
  const element = Object.assign(document.createElement(tag), properties);
  element.append(...children);
  return element;
}

export function setHudVisible(visible, labelPreference, controls) {
  document.body.classList.toggle('jogando', visible);
  getElement('qjoga').textContent = visible ? 'Sair do jogo' : 'Jogar';
  getElement('qrotulos').ariaPressed = labelPreference;
  if (!visible) {
    getElement('jtela').remove();
    return;
  }

  const button = (id, textContent, action) =>
    createElement('button', {
      type: 'button',
      id,
      textContent,
      onclick(event) {
        action();
        event.currentTarget.blur();
      },
    });
  const shortcuts = [
    ['W A S D', 'andar (Shift corre)'],
    ['Clique', 'usar um móvel ou objeto, ou andar até o ponto'],
    ['Espaço', 'usar o que está mais perto, ou levantar'],
    ['C', 'alternar câmera (arraste em terceira pessoa)'],
    ['Q e E', 'girar a câmera'],
    ['Roda do mouse', 'aproximar e afastar'],
    ['N, L e M', 'noite, luz do cômodo e som'],
    ['P', 'paredes: inteiras, automático, cortadas ou baixas'],
  ];
  if (controls.hasNeighborhood) shortcuts.push(['B', 'mapa do bairro, para ir direto a um lugar']);
  const help = createElement(
    'div',
    { id: 'jajuda' },
    createElement('h2', { textContent: 'Como jogar' }),
    createElement(
      'dl',
      {},
      ...shortcuts.flatMap(([key, description]) => [
        createElement('dt', { textContent: key }),
        createElement('dd', { textContent: description }),
      ]),
    ),
    createElement('p', {
      textContent:
        'As placas mostram a entrada de cada prédio. Dentro, use o elevador ou a escada para mudar de andar.',
    }),
  );
  const toolbar = createElement(
    'div',
    { id: 'jtopo' },
    createElement('span', { id: 'jlugar', textContent: 'Rua' }),
    button('jcamera', 'Câmera', controls.toggleCamera),
    button('jnoite', 'Noite', controls.toggleNight),
    button('jluz', 'Luz', controls.toggleLight),
    button('jquadro', 'Quadro', controls.openLighting),
    button('jsom', controls.soundEnabled ? 'Som ligado' : 'Som desligado', controls.toggleAudio),
    button('jcomo', 'Ajuda', () => {
      help.hidden = !help.hidden;
    }),
  );
  getElement('qarea').append(
    createElement(
      'div',
      { id: 'jtela' },
      createElement('div', { id: 'jnomes' }),
      toolbar,
      help,
      createElement('div', { id: 'jdica', hidden: true }),
      createElement('div', { id: 'jvisor', hidden: true, role: 'status' }),
      createElement('div', { id: 'jfala', hidden: true, role: 'status' }),
      createElement('div', { id: 'jpainel', hidden: true }),
    ),
  );
}

let messageTimeout;
export function showMessage(text) {
  const message = getElement('jfala');
  message.textContent = text;
  message.hidden = false;
  clearTimeout(messageTimeout);
  messageTimeout = setTimeout(() => {
    message.hidden = true;
  }, 2600);
}

export function showLocation(building, floorName, room, lightLevel) {
  const location = getElement('jlugar');
  const lightButton = getElement('jluz');
  const hideControls = !room || lightLevel === undefined;
  if (lightButton.hidden !== hideControls) {
    lightButton.hidden = getElement('jquadro').hidden = hideControls;
  }
  if (!hideControls) {
    const pressed = String(!!lightLevel);
    if (lightButton.ariaPressed !== pressed) lightButton.ariaPressed = pressed;
  }

  let label = 'Rua';
  if (building) {
    const apartment = room?.ap
      ? 'Apto ' + building.k + String(room.ap).padStart(2, '0') + ', '
      : '';
    label = [building.B.nome, floorName(building.k), room ? apartment + room.nome : 0]
      .filter(Boolean)
      .join(' · ');
  }
  if (location.textContent !== label) location.textContent = label;
}

export function hideHelp() {
  getElement('jajuda').hidden = true;
}
