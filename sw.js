// Faz o app abrir sem internet. Com rede, a versão nova sempre vem primeiro; sem rede, vale a última cópia guardada.
// Só os modelos 3D e as texturas deles saem direto da cópia, porque são muitos e quase não mudam: a atualização chega na visita seguinte.
const COFRE = 'interiores-v1';
// Carregados só quando alguém abre o quarteirão ou o jogo. Guardados na instalação, para funcionarem sem internet desde o começo.
const DEPOIS = ['./', 'quarteirao.js', 'quarteirao-dados.js', 'plantas-torre.js', 'bairro.js', 'bairro-modelos.js', 'bairro.json', 'jogo.js', 'lighting.js', 'personagem.js', 'personagem.glb', 'acoes.js', 'lod-worker.js', 'vendor/meshopt_simplifier.js', 'efeitos/index.js', ...['ceu', 'sombras', 'materiais', 'vegetacao', 'agua', 'cenario', 'particulas', 'vida', 'som', 'reflexos', 'visibilidade', 'cache', 'trabalho', 'tarefas', 'operario', 'vegetacao-calculo', 'pos'].map(n => `efeitos/${n}.js`)];
const fonte = u => /^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname), guarda = async (q, r) => { if (r.ok || r.type === 'opaque') await (await caches.open(COFRE)).put(q, r).catch(() => { }); };      // sem espaço, segue sem guardar
// A página entra no cofre sem os parâmetros do endereço
const chave = q => q.mode === 'navigate' ? new URL('./', self.registration.scope).href : q;

self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(COFRE).then(c => Promise.all(DEPOIS.map(u => c.add(u).catch(() => { }))))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(n => n.startsWith('interiores-') && n !== COFRE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
// Na primeira visita, os arquivos chegam antes deste script: a página manda a lista do que carregou
self.addEventListener('message', e => { if (!Array.isArray(e.data?.guarda)) return; e.waitUntil(caches.open(COFRE).then(async c => { for (const u of e.data.guarda) { const x = new URL(u, self.location); if ((x.origin === self.location.origin || fonte(x)) && !await c.match(u)) await fetch(u, x.origin === self.location.origin ? {} : { mode: 'no-cors' }).then(r => guarda(u, r)).catch(() => { }); } e.ports[0]?.postMessage('pronto'); })); });
self.addEventListener('fetch', e => {
  const q = e.request, u = new URL(q.url); if (q.method !== 'GET' || q.headers.has('range') || u.origin !== self.location.origin && !fonte(u)) return; const k = chave(q);
  const rede = () => fetch(q).then(r => { const copia = r.clone(); e.waitUntil(guarda(k, copia)); return r; });
  const cofre = () => caches.match(k, { ignoreVary: true });
  if (fonte(u) || /\/modelos(-leves)?\/.+\.(glb|png|jpg)$/.test(u.pathname)) e.respondWith(cofre().then(r => { if (!r) return rede(); if (!fonte(u)) e.waitUntil(rede().catch(() => { })); return r; }));
  else e.respondWith(rede().catch(async x => { const r = await cofre(); if (r) return r; throw x; }));
});
