/** Injected before page scripts. Records fingerprinting API use on window.__rhFp. */
export const FINGERPRINT_SOURCE = `(() => {
  const signals = [];
  const seen = new Set();
  function report(api, detail) {
    const key = api + '|' + (detail || '');
    if (seen.has(key)) return;
    seen.add(key);
    signals.push({ api: api, detail: detail || '', ts: Date.now() });
    window.__rhFp = signals;
  }
  window.__rhFp = signals;

  function wrap(obj, method, api) {
    try {
      if (!obj || typeof obj[method] !== 'function') return;
      const orig = obj[method];
      obj[method] = function () {
        try { report(api, method); } catch (e) {}
        return orig.apply(this, arguments);
      };
    } catch (e) {}
  }

  try {
    wrap(HTMLCanvasElement.prototype, 'toDataURL', 'canvas.toDataURL');
    wrap(HTMLCanvasElement.prototype, 'toBlob', 'canvas.toBlob');
    if (typeof CanvasRenderingContext2D !== 'undefined') {
      wrap(CanvasRenderingContext2D.prototype, 'getImageData', 'canvas.getImageData');
    }
  } catch (e) {}

  try {
    if (typeof WebGLRenderingContext !== 'undefined') {
      wrap(WebGLRenderingContext.prototype, 'getParameter', 'webgl.getParameter');
      wrap(WebGLRenderingContext.prototype, 'readPixels', 'webgl.readPixels');
    }
  } catch (e) {}
  try {
    if (typeof WebGL2RenderingContext !== 'undefined') {
      wrap(WebGL2RenderingContext.prototype, 'getParameter', 'webgl2.getParameter');
      wrap(WebGL2RenderingContext.prototype, 'readPixels', 'webgl2.readPixels');
    }
  } catch (e) {}

  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) {
      wrap(AC.prototype, 'createOscillator', 'audio.createOscillator');
      wrap(AC.prototype, 'createAnalyser', 'audio.createAnalyser');
    }
    if (window.OfflineAudioContext) {
      wrap(OfflineAudioContext.prototype, 'startRendering', 'audio.offline.startRendering');
    }
  } catch (e) {}

  try {
    if (document.fonts && typeof document.fonts.check === 'function') {
      const orig = document.fonts.check.bind(document.fonts);
      let checks = 0;
      document.fonts.check = function () {
        checks += 1;
        if (checks >= 5) report('fonts.check', String(checks));
        return orig.apply(document.fonts, arguments);
      };
    }
  } catch (e) {}

  function watch(proto, prop, api) {
    try {
      const desc = Object.getOwnPropertyDescriptor(proto, prop);
      if (!desc || typeof desc.get !== 'function') return;
      Object.defineProperty(proto, prop, {
        configurable: true,
        enumerable: desc.enumerable,
        get: function () {
          try { report(api, prop); } catch (e) {}
          return desc.get.call(this);
        },
      });
    } catch (e) {}
  }

  try { watch(Navigator.prototype, 'deviceMemory', 'navigator.deviceMemory'); } catch (e) {}
  try { watch(Navigator.prototype, 'hardwareConcurrency', 'navigator.hardwareConcurrency'); } catch (e) {}
  try { watch(Navigator.prototype, 'plugins', 'navigator.plugins'); } catch (e) {}
})();`;
