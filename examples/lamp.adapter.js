// Served only with --adapter examples/lamp.adapter.js. Capture just the lamp.
window.geniePreview = {
  version: 1,
  context() {
    return { lit: document.body.classList.contains('lit') };
  },
  capture(paint) {
    const lit = this.context().lit;
    const icon = document.querySelector('main svg').cloneNode(true);
    icon.setAttribute('width', '432');
    icon.setAttribute('height', '372');
    icon.setAttribute('stroke', '#edc273');
    icon.querySelector('.flame').setAttribute('fill', lit ? '#ffdd90' : 'none');
    const image = new Image();
    image.onload = () => {
      const scene = document.createElement('canvas');
      scene.width = 512;
      scene.height = 432;
      const ctx = scene.getContext('2d');
      ctx.fillStyle = lit ? '#655626' : '#122823';
      ctx.fillRect(0, 0, scene.width, scene.height);
      ctx.drawImage(image, 40, 30);
      paint(scene);
    };
    image.src = 'data:image/svg+xml;charset=utf-8,' +
      encodeURIComponent(new XMLSerializer().serializeToString(icon));
  },
};
