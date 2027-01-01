// Instalação como app de telefone ou computador: registra o sw.js e oferece a instalação.
// Em localhost fica desligado, para quem desenvolve não receber arquivo guardado. Para testar: ?app
const CHAVE = 'editor-app-v1', local = /^(localhost|127\.|\[::1\])/.test(location.host) && !new URLSearchParams(location.search).has('app');
const instalado = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true, telefone = matchMedia('(pointer: coarse)').matches;
const iphone = /iphone|ipad|ipod/i.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
const el = (t, p = {}, ...f) => { const e = Object.assign(document.createElement(t), p); e.append(...f); return e; };
const recusou = () => { try { return Date.now() - localStorage.getItem(CHAVE) < 30 * 864e5; } catch { return false; } };      // "Agora não" vale por 30 dias

if ('serviceWorker' in navigator && !local) addEventListener('load', async () => {
  try {
    await navigator.serviceWorker.register('./sw.js'); const r = await navigator.serviceWorker.ready; await new Promise(f => setTimeout(f, 4000));
    r.active.postMessage({ guarda: [...new Set([location.origin + location.pathname, ...[...document.scripts].map(s => s.src).filter(Boolean), ...performance.getEntriesByType('resource').map(e => e.name)])] });
  } catch (x) { console.warn('app', x); }
});

// Com o editor já na tela e parado, baixa e prepara os módulos que o quarteirão vai pedir. Nenhum roda antes da hora: só o clique fica mais rápido
const PROXIMOS = ['quarteirao', 'quarteirao-dados', 'plantas-torre', ...['index', 'trabalho', 'tarefas', 'vegetacao-calculo', 'ceu', 'materiais', 'vegetacao', 'agua', 'cenario', 'particulas', 'vida', 'som', 'reflexos', 'visibilidade', 'cache', 'pos'].map(n => 'efeitos/' + n)];
if (!navigator.connection?.saveData) addEventListener('load', () => setTimeout(() => (window.requestIdleCallback || setTimeout)(() => document.head.append(...PROXIMOS.map(n => el('link', { rel: 'modulepreload', href: `./${n}.js` })))), 1500));

let convite = null; const botoes = ['#novo', '#qsorteia'].map(s => { const b = el('button', { type: 'button', textContent: 'Instalar app', hidden: true }); b.className = 'instala'; b.onclick = instala; document.querySelector(s).before(b); return b; });
const mostraBotoes = v => botoes.forEach(b => { b.hidden = !v; });
const faixa = el('section', { id: 'convite', hidden: true }); faixa.setAttribute('aria-label', 'Instalar como app'); document.body.append(faixa);
function oferece(ajuda) {
  const fecha = () => { faixa.hidden = true; try { localStorage.setItem(CHAVE, Date.now()); } catch { } }, nao = el('button', { type: 'button', textContent: ajuda ? 'Entendi' : 'Agora não', onclick: fecha });
  faixa.replaceChildren(el('img', { src: 'icones/icone-192.png', alt: '', width: 52, height: 52 }), el('div', {}, el('b', { textContent: 'Use como app' }), el('p', { textContent: ajuda ? 'Toque em Compartilhar e depois em Adicionar à Tela de Início.' : 'Abre em tela cheia pelo ícone e funciona sem internet no que você já usou.' })), el('div', { className: 'acao' }, nao, ...(ajuda ? [] : [el('button', { type: 'button', className: 'sim', textContent: 'Instalar', onclick: instala })]))); faixa.hidden = false;
}
async function instala() {
  if (!convite) return oferece(true); const c = convite; convite = null; faixa.hidden = true; c.prompt(); const { outcome } = await c.userChoice; mostraBotoes(false); if (outcome !== 'accepted') try { localStorage.setItem(CHAVE, Date.now()); } catch { }
}
addEventListener('beforeinstallprompt', e => { e.preventDefault(); convite = e; mostraBotoes(true); if (telefone && !recusou()) oferece(); });
addEventListener('appinstalled', () => { convite = null; faixa.hidden = true; mostraBotoes(false); });
// O iPhone não avisa que dá para instalar: a oferta é a instrução
if (iphone && !instalado() && !local && isSecureContext) { mostraBotoes(true); if (!recusou()) oferece(true); }
