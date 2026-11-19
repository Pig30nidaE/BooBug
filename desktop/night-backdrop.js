// Paint the distant estate once per viewport size, on the same pixel grid as the atlas.
export function nightBackdrop(width, height, sheet, atlas) {
  const sky = document.createElement('canvas');
  const scale = Math.max(1, Math.round(height / 280));
  const w = sky.width = Math.max(1, Math.ceil(width / scale));
  const h = sky.height = Math.max(1, Math.ceil(height / scale));
  const ctx = sky.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const wash = ctx.createLinearGradient(0, 0, 0, h);
  wash.addColorStop(0, '#211b32');
  wash.addColorStop(0.22, '#573745');
  wash.addColorStop(0.41, '#37293c');
  wash.addColorStop(1, '#151422');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, w, h);

  function stamp(name, left, top, size) {
    const f = atlas.frames[name].frame;
    ctx.drawImage(sheet, f.x, f.y, f.w, f.h, Math.round(left), Math.round(top), size, size);
  }
  let state = 4321;
  function random() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  }
  for (let i = 0; i < w / 4; i++) {
    const x = Math.floor(random() * w), y = Math.floor(random() * h * 0.28);
    ctx.fillStyle = i % 5 ? '#835d69' : '#bc8b83';
    ctx.fillRect(x, y, 1, 1);
  }
  const moon = Math.round(Math.min(w * 0.16, h * 0.235));
  const cx = Math.round(w * 0.76), cy = Math.round(h * 0.178);
  if (moon > 1) {
    const halo = ctx.createRadialGradient(cx, cy, 1, cx, cy, moon * 1.32);
    halo.addColorStop(0, '#ee996178');
    halo.addColorStop(0.45, '#c171505c');
    halo.addColorStop(1, '#b8654d00');
    ctx.fillStyle = halo;
    ctx.fillRect(cx - moon * 1.4, cy - moon * 1.4, moon * 2.8, moon * 2.8);
    ctx.globalAlpha = .90;
    stamp('harvestMoon', cx-moon/2, cy-moon/2, moon);
    ctx.globalAlpha = 1;
    // Low, horizontal bands partly veil the disk and sit behind the ridgeline.
    for (const [dx, dy, len] of [[-.57,.15,.42],[.18,-.12,.56],[-.45,.31,.73]]) {
      ctx.fillStyle = '#69434d96';
      ctx.fillRect(Math.round(cx+moon*dx), Math.round(cy+moon*dy), Math.round(moon*len), 2);
    }
    stamp('nightBat', cx-moon*.83, cy-moon*.28, Math.max(8, Math.round(moon*.34)));
    stamp('nightBat', cx-moon*.51, cy-moon*.41, Math.max(6, Math.round(moon*.22)));
  }
  function ridgeY(x, layer) {
    return h * (layer ? .372 : .298) + Math.sin(x / 55 + layer) * h * .032 +
      Math.sin(x / 24 + layer * 3) * h * .016 + Math.sin(x / 9) * 1.3;
  }
  function ridge(layer, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w + 2; x += 2) ctx.lineTo(x, Math.round(ridgeY(x, layer)));
    ctx.lineTo(w, h);
    ctx.fill();
  }
  const manorSize = Math.max(24, Math.round(moon * 1.08));
  const hill = Math.round(w * .84);
  stamp('manorSilhouette', hill - manorSize / 2, ridgeY(hill, 0) - manorSize*.63, manorSize);
  ridge(0, '#34293e');
  for (let x = -9; x < w; x += 7 + Math.floor(random()*10)) {
    const size = 9 + Math.floor(random() * 11);
    ctx.globalAlpha = .5;
    stamp('pine', x, ridgeY(x, 1)-size*.7, size);
  }
  ctx.globalAlpha = 1;
  ridge(1, '#252033');
  const valley = ctx.createLinearGradient(0, h*.35, 0, h);
  valley.addColorStop(0,'#251e3200');
  valley.addColorStop(.35,'#201b2dbd');
  valley.addColorStop(1,'#141321');
  ctx.fillStyle = valley;
  ctx.fillRect(0, h*.35, w, h);
  return sky;
}
