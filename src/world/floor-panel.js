import * as THREE from 'three';

const byId = (id) => document.getElementById(id);
const element = (tag, props, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const apartmentName = (floor, apartment) => `Apto ${floor}${String(apartment).padStart(2, '0')}`;
const apartmentsIn = (layout) => [...new Set(layout.salas.map((room) => room.ap))].filter(Boolean);
const bedroomCount = (layout, apartment) =>
  layout.salas.filter(
    (room) =>
      room.ap === apartment && /^a\d+(q\d|suite)$/.test(room.id) && room.nome !== 'Escritório',
  ).length;

export const floorName = (floor) => (floor ? `${floor}º andar` : 'Térreo');

export function renderFloorPanel(interior, { goToFloor, focusApartment, editFloor, leave }) {
  const panel = byId('qficha');
  const focusedId = document.activeElement?.id;
  const button = (label, action, props = {}) => {
    const node = element('button', { type: 'button', textContent: label, ...props });
    node.onclick = action;
    return node;
  };
  const floor = interior.k;
  const layout = interior.pisos.get(floor);
  const apartments = layout ? apartmentsIn(layout) : [];
  panel.hidden = false;
  const output = element('output', { textContent: floorName(floor) });
  const slider = element('input', {
    type: 'range',
    id: 'qpiso',
    min: 0,
    max: interior.n - 1,
    value: floor,
  });
  slider.oninput = () => {
    output.textContent = floorName(+slider.value);
  };
  slider.onchange = () => goToFloor(+slider.value);
  const list = element(
    'div',
    { className: 'aptos' },
    ...apartments.map((apartment) => {
      const count = bedroomCount(layout, apartment);
      const selected = () => interior.foco === apartment;
      const node = button(
        apartmentName(floor, apartment),
        () => focusApartment(selected() ? 0 : apartment),
        {
          id: 'qap' + apartment,
          ariaPressed: String(selected()),
        },
      );
      node.append(
        element('small', { textContent: `${count} ${count === 1 ? 'quarto' : 'quartos'}` }),
      );
      return node;
    }),
  );
  panel.replaceChildren(
    element('h2', { textContent: interior.B.nome }),
    element('div', {
      className: 'med',
      textContent: layout
        ? apartments.length
          ? `${floorName(floor)}, ${apartments.length} apartamentos`
          : 'Térreo, áreas comuns'
        : 'Montando…',
    }),
    element(
      'div',
      { className: 'sobedesce' },
      button('▼ Descer', () => goToFloor(interior.k - 1), { id: 'qdesce', disabled: floor === 0 }),
      button('▲ Subir', () => goToFloor(interior.k + 1), {
        id: 'qsobe',
        disabled: floor === interior.n - 1,
      }),
    ),
    element('label', { htmlFor: 'qpiso' }, 'Andar', output),
    slider,
    ...(apartments.length ? [list] : []),
    element(
      'div',
      { className: 'acoes' },
      button(
        'Editar este andar',
        () =>
          editFloor(interior.aberto, `${interior.B.nome}, ${floorName(interior.k).toLowerCase()}`),
        { id: 'qedita', className: 'largo', disabled: !layout },
      ),
      button('Sair do prédio', leave, { id: 'qsai', className: 'largo forte' }),
    ),
  );
  if (focusedId && panel.querySelector('#' + CSS.escape(focusedId))) {
    const previous = byId(focusedId);
    const target = previous.disabled ? byId(focusedId === 'qsobe' ? 'qdesce' : 'qsobe') : previous;
    target.focus({ preventScroll: true });
  }
}

export function renderFloorLabels(interior, focusApartment) {
  const layout = interior.aberto;
  const container = byId('qnomes');
  if (!layout) return container.replaceChildren();
  const anchor = (rooms) => {
    const left = Math.min(...rooms.map((room) => room.x));
    const right = Math.max(...rooms.map((room) => room.x + room.largura));
    const top = Math.min(...rooms.map((room) => room.y));
    const bottom = Math.max(...rooms.map((room) => room.y + room.profundidade));
    return new THREE.Vector3(
      interior.caixa[0] + (left + right) / 200,
      interior.h + 0.2,
      -interior.caixa[3] + (top + bottom) / 200,
    );
  };
  const apartments = apartmentsIn(layout);
  const labels = [];
  if (byId('qrotulos').ariaPressed === 'true') {
    if (interior.foco || !apartments.length) {
      for (const room of layout.salas) {
        if (room.ap !== interior.foco || /^(Corredor|Passagem|Elevadores|Escada)$/.test(room.nome))
          continue;
        labels.push(
          Object.assign(element('b', { textContent: room.nome }), { anchor: anchor([room]) }),
        );
      }
    } else {
      for (const apartment of apartments) {
        const button = element('button', {
          type: 'button',
          textContent: apartmentName(interior.k, apartment),
        });
        button.anchor = anchor(layout.salas.filter((room) => room.ap === apartment));
        button.onclick = () => focusApartment(apartment);
        labels.push(button);
      }
    }
  }
  container.replaceChildren(...labels);
  return true;
}
