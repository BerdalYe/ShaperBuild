// Renderer entry point. The desktop app brings window.native along
// (electron/preload.cjs); browsers and the Android app get a stand-in.
if (!window.native) {
  const { webNative } = await import('./platform/web.js');
  window.native = await webNative();
  document.body.classList.add('web');
}
const { App } = await import('./app.js');

const app = new App();
window.__shaper = app; // handy for debugging and automated tests
app.start();
