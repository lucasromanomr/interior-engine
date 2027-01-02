import './bootstrap.js';
import { installCopy as copy } from '../i18n/pt-BR.js';

// Keep the service worker disabled on localhost unless explicitly requested with ?app.
const storageKey = 'editor-app-v1',
  isLocal =
    /^(localhost|127\.|\[::1\])/.test(location.host) &&
    !new URLSearchParams(location.search).has('app');
const isInstalled = () =>
    matchMedia('(display-mode: standalone)').matches || navigator.standalone === true,
  isPhone = matchMedia('(pointer: coarse)').matches;
const isIphone =
  /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const element = (tag, properties = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), properties);
  node.append(...children);
  return node;
};
const declined = () => {
  try {
    return Date.now() - localStorage.getItem(storageKey) < 30 * 864e5;
  } catch {
    return false;
  }
};

if ('serviceWorker' in navigator && !isLocal)
  addEventListener('load', async () => {
    try {
      await navigator.serviceWorker.register('./sw.js');
      const registration = await navigator.serviceWorker.ready;
      await new Promise((resolve) => setTimeout(resolve, 4000));
      registration.active.postMessage({
        guarda: [
          ...new Set([
            location.origin + location.pathname,
            ...[...document.scripts].map((script) => script.src).filter(Boolean),
            ...performance
              .getEntriesByType('resource')
              .filter((entry) => !(entry.responseStatus >= 400))
              .map((entry) => entry.name),
          ]),
        ],
      });
    } catch (error) {
      console.warn('app', error);
    }
  });

let promptEvent = null;
const buttons = ['#novo', '#qsorteia'].map((selector) => {
  const button = element('button', { type: 'button', textContent: copy.button, hidden: true });
  button.className = 'instala';
  button.onclick = install;
  document.querySelector(selector).before(button);
  return button;
});
const showButtons = (visible) =>
  buttons.forEach((button) => {
    button.hidden = !visible;
  });
const banner = element('section', { id: 'convite', hidden: true });
banner.setAttribute('aria-label', copy.label);
document.body.append(banner);
function offer(help) {
  const close = () => {
      banner.hidden = true;
      try {
        localStorage.setItem(storageKey, Date.now());
      } catch {}
    },
    dismiss = element('button', {
      type: 'button',
      textContent: help ? copy.understood : copy.later,
      onclick: close,
    });
  banner.replaceChildren(
    element('img', { src: 'icons/icon-192.png', alt: '', width: 52, height: 52 }),
    element(
      'div',
      {},
      element('b', { textContent: copy.title }),
      element('p', { textContent: help ? copy.iosHelp : copy.description }),
    ),
    element(
      'div',
      { className: 'acao' },
      dismiss,
      ...(help
        ? []
        : [
            element('button', {
              type: 'button',
              className: 'sim',
              textContent: copy.install,
              onclick: install,
            }),
          ]),
    ),
  );
  banner.hidden = false;
}
async function install() {
  if (!promptEvent) return offer(true);
  const event = promptEvent;
  promptEvent = null;
  banner.hidden = true;
  event.prompt();
  const { outcome } = await event.userChoice;
  showButtons(false);
  if (outcome !== 'accepted')
    try {
      localStorage.setItem(storageKey, Date.now());
    } catch {}
}
addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  promptEvent = event;
  showButtons(true);
  if (isPhone && !declined()) offer();
});
addEventListener('appinstalled', () => {
  promptEvent = null;
  banner.hidden = true;
  showButtons(false);
});
// iOS does not dispatch the install prompt event, so show instructions instead.
if (isIphone && !isInstalled() && !isLocal && isSecureContext) {
  showButtons(true);
  if (!declined()) offer(true);
}
