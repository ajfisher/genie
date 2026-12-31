// Served only with --adapter examples/lamp.adapter.js. Capture just the lamp.
window.geniePreview = {
  version: 1,
  context() {
    return { lit: document.body.classList.contains('lit') };
  },
  capture(paint) {
    const lit = this.context().lit;
    const icon = document.querySelector('main img');
    const src = icon.src;
    icon.decode().then(() => {
      if (icon.src !== src) return;
      const scene = document.createElement('canvas');
      scene.width = 512;
      scene.height = 432;
      const ctx = scene.getContext('2d');
      ctx.fillStyle = lit ? '#655626' : '#122823';
      ctx.fillRect(0, 0, scene.width, scene.height);
      ctx.drawImage(icon, -14, -16, 540, 465);
      paint(scene);
    }).catch(() => {
      // The overlay times out an unavailable frame and keeps the draft.
    });
  },
};
