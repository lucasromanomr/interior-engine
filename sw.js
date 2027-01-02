// Keep the scope at the site root, including deployments below a Pages prefix.
const cacheName = 'interiores-0cebacb40f7e';
const shell = [
  './',
  'celular.html',
  'manifest.webmanifest',
  'data/character.glb',
  'data/mobile-floors/terreos.json',
  'data/neighborhood/neighborhood.json',
  'data/atlas/atlas.json',
  'models/catalog.json',
  'optimized-models/index.json',
  // Runtime modules, including lazy imports and worker entry points.
  'src/app/bootstrap.js',
  'src/app/install.js',
  'src/assets/atlas.js',
  'src/assets/catalog.js',
  'src/assets/furniture.js',
  'src/assets/furniture/bathroom.js',
  'src/assets/furniture/bedroom.js',
  'src/assets/furniture/building.js',
  'src/assets/furniture/decor.js',
  'src/assets/furniture/dining-room.js',
  'src/assets/furniture/doors-and-windows.js',
  'src/assets/furniture/finishes.js',
  'src/assets/furniture/geometry.js',
  'src/assets/furniture/kids-room.js',
  'src/assets/furniture/kitchen.js',
  'src/assets/furniture/laundry-room.js',
  'src/assets/furniture/lighting.js',
  'src/assets/furniture/living-room.js',
  'src/assets/furniture/office.js',
  'src/assets/furniture/outdoor.js',
  'src/assets/furniture/recreation.js',
  'src/assets/furniture/shared-shapes.js',
  'src/assets/loading/atlas-geometry.js',
  'src/assets/loading/glb-decoder.js',
  'src/assets/loading/lod-worker-client.js',
  'src/assets/loading/model-resource.js',
  'src/assets/model-loader.js',
  'src/assets/styles.js',
  'src/editor/editor.js',
  'src/editor/floor-mesh.js',
  'src/editor/history.js',
  'src/editor/placement.js',
  'src/game/character.js',
  'src/game/character/foot-placement.js',
  'src/game/character/interaction-audio.js',
  'src/game/character/interaction-rules.js',
  'src/game/character/interaction-visuals.js',
  'src/game/input.js',
  'src/game/interactions.js',
  'src/game/lighting-circuits.js',
  'src/game/navigation.js',
  'src/game/session.js',
  'src/game/touch.js',
  'src/generation/building-assembly.js',
  'src/generation/clearance.js',
  'src/generation/furnishing.js',
  'src/generation/index.js',
  'src/generation/layout.js',
  'src/generation/lighting-layout.js',
  'src/generation/placement-geometry.js',
  'src/generation/procedural.js',
  'src/generation/random.js',
  'src/generation/room-placement.js',
  'src/generation/templates/blocks.js',
  'src/generation/templates/building-presets.js',
  'src/generation/templates/furnishing-attempts.js',
  'src/generation/templates/houses.js',
  'src/generation/templates/presets.js',
  'src/generation/templates/room-layout.js',
  'src/generation/templates/room-style.js',
  'src/generation/templates/rooms.js',
  'src/generation/templates/seeded-random.js',
  'src/generation/tower-layouts.js',
  'src/i18n/pt-BR.js',
  'src/mobile/floor.js',
  'src/mobile/main.js',
  'src/mobile/mobile.css',
  'src/persistence/project-codec.js',
  'src/persistence/project-storage.js',
  'src/persistence/zip.js',
  'src/rendering/effects/advanced-quality.js',
  'src/rendering/effects/ambient-occlusion.js',
  'src/rendering/effects/audio.js',
  'src/rendering/effects/cache.js',
  'src/rendering/effects/image-finish.js',
  'src/rendering/effects/materials.js',
  'src/rendering/effects/metrics.js',
  'src/rendering/effects/particles.js',
  'src/rendering/effects/postprocessing.js',
  'src/rendering/effects/quality.js',
  'src/rendering/effects/reflections.js',
  'src/rendering/effects/registry.js',
  'src/rendering/effects/river.js',
  'src/rendering/effects/scenery.js',
  'src/rendering/effects/vegetation-math.js',
  'src/rendering/effects/vegetation.js',
  'src/rendering/effects/visibility.js',
  'src/rendering/effects/water.js',
  'src/rendering/effects/wildlife.js',
  'src/rendering/feature-flags.js',
  'src/rendering/lighting/room-light-map.js',
  'src/rendering/lighting/shadows.js',
  'src/rendering/lighting/sky.js',
  'src/rendering/lighting/window-layout.js',
  'src/rendering/lighting/window-lighting.js',
  'src/rendering/lighting/window-shader.js',
  'src/rendering/lod.js',
  'src/rendering/materials/style-materials.js',
  'src/rendering/mesh-batching.js',
  'src/rendering/mesh-primitives.js',
  'src/rendering/walls.js',
  'src/ui/game/hud.js',
  'src/ui/game/panels.js',
  'src/ui/styles/main.css',
  'src/workers/effects-worker.js',
  'src/workers/lod-worker.js',
  'src/workers/pool.js',
  'src/workers/tasks.js',
  'src/world/block-geometry.js',
  'src/world/building-models.js',
  'src/world/city-block-data.js',
  'src/world/city-block.js',
  'src/world/coordinates.js',
  'src/world/floor-loader.js',
  'src/world/floor-panel.js',
  'src/world/floor-session.js',
  'src/world/lite-city.js',
  'src/world/neighborhood.js',
  'src/world/neighborhood/coordinates.js',
  'src/world/neighborhood/geometry-batches.js',
  'src/world/neighborhood/map-data.js',
  'src/world/neighborhood/scenery.js',
  'src/world/visibility.js',
  'vendor/BufferGeometryUtils.js',
  'vendor/GLTFExporter.js',
  'vendor/GLTFLoader.js',
  'vendor/RoundedBoxGeometry.js',
  'vendor/SkeletonUtils.js',
  'vendor/meshopt_decoder.module.js',
  'vendor/meshopt_simplifier.js',
  'vendor/three.module.min.js',
];
const isFont = (url) => /^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
const shellUrls = new Set(shell.map((path) => new URL(path, self.registration.scope).href));
const versions = new Map();

async function checkVersion() {
  try {
    const response = await fetch(self.location.href, { cache: 'no-store' });
    if (response.ok && (await response.text()).includes(`const cacheName = '${cacheName}';`)) {
      return 'current';
    }
    return 'unknown';
  } catch {
    return 'offline';
  }
}

self.addEventListener('install', (event) => {
  // Do not replace an installed version with a partially downloaded module graph.
  event.waitUntil(
    caches
      .open(cacheName)
      .then((cache) =>
        cache.addAll([...shellUrls].map((url) => new Request(url, { cache: 'reload' }))),
      )
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('interiores-') && key !== cacheName)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

async function save(request, response) {
  if (response.ok || response.type === 'opaque') {
    // A full cache must not prevent online use.
    await caches
      .open(cacheName)
      .then((cache) => cache.put(request, response))
      .catch(() => {});
  }
}

// The first visit may have loaded resources before the worker took control.
self.addEventListener('message', (event) => {
  if (!Array.isArray(event.data?.guarda)) return;
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      for (const path of event.data.guarda) {
        const url = new URL(path, self.location);
        if ((url.origin === self.location.origin || isFont(url)) && !(await cache.match(url))) {
          await fetch(url, isFont(url) ? { mode: 'no-cors' } : {})
            .then((response) => save(url, response))
            .catch(() => {});
        }
      }
      event.ports[0]?.postMessage('pronto');
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (
    request.method !== 'GET' ||
    request.headers.has('range') ||
    (url.origin !== self.location.origin && !isFont(url))
  )
    return;
  let key = request;
  if (request.mode === 'navigate') {
    const mobileEntry = new URL('./celular.html', self.registration.scope);
    key = url.pathname === mobileEntry.pathname ? mobileEntry.href : self.registration.scope;
  }
  const cached = () => caches.match(key, { cacheName, ignoreVary: true });
  const network = async (revalidate = false) => {
    const response = await fetch(request, revalidate ? { cache: 'no-cache' } : undefined);
    // Only installation writes the shell, so a newer deploy never mixes into this version's cache.
    if (!shellUrls.has(key.url || key)) event.waitUntil(save(key, response.clone()));
    return response;
  };
  const networkFirst = (revalidate) =>
    network(revalidate).catch(async (error) => {
      const response = await cached();
      if (response) return response;
      throw error;
    });

  if (request.mode === 'navigate') {
    const version = checkVersion();
    if (event.resultingClientId) {
      const previous = [...versions.keys()];
      versions.set(event.resultingClientId, version);
      if (previous.length) {
        event.waitUntil(
          self.clients.matchAll({ includeUncontrolled: true }).then((clients) => {
            const live = new Set(clients.map((client) => client.id));
            for (const id of previous) if (!live.has(id)) versions.delete(id);
          }),
        );
      }
    }
    // Use the page response from the network while checking which cache can serve its dependencies.
    event.respondWith(
      Promise.all([networkFirst(true), version]).then(
        // A failed check serves cached modules, which need the page from the same version.
        async ([page, status]) => (status === 'offline' && (await cached())) || page,
      ),
    );
    return;
  }

  const version = versions.get(event.clientId);
  const font = isFont(url);
  if (font || /\/(?:optimized-)?models\/.+\.(glb|png|jpg)$/.test(url.pathname)) {
    event.respondWith(
      cached().then(async (response) => {
        // The HTTP cache can still hold the previous bytes right after a deploy.
        if (!response) return network(!font);
        if (!font) {
          const status = await version;
          if (status !== 'current' && status !== 'offline') {
            event.waitUntil(network(true).catch(() => {}));
          }
        }
        return response;
      }),
    );
  } else if (shellUrls.has(url.href)) {
    event.respondWith(
      (async () => {
        const status = await version;
        if (status === 'current' || status === 'offline') {
          return (await cached()) || network(true);
        }
        return networkFirst(true);
      })(),
    );
  } else {
    // Keep on-demand data, such as Atlas meshes, in step with the revalidated shell.
    event.respondWith(networkFirst(url.pathname.endsWith('.json')));
  }
});
