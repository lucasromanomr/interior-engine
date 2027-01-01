// Let modulepreload discover static dependencies without fetching the entire game.
if (!navigator.connection?.saveData) {
  addEventListener('load', () =>
    setTimeout(() => {
      (window.requestIdleCallback || setTimeout)(() => {
        for (const href of ['./src/world/city-block.js', './src/rendering/effects/registry.js']) {
          document.head.append(
            Object.assign(document.createElement('link'), { rel: 'modulepreload', href }),
          );
        }
      });
    }, 1500),
  );
}
