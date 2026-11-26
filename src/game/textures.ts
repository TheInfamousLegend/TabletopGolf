import * as THREE from 'three';

export interface ProceduralTextureSet {
  turfMapCache: Map<string, THREE.CanvasTexture>;
  turfBump: THREE.CanvasTexture;
  woodMap: THREE.CanvasTexture;
  woodBump: THREE.CanvasTexture;
  stoneMap: THREE.CanvasTexture;
  sandMap: THREE.CanvasTexture;
  boostMap: THREE.CanvasTexture;
  waterMap: THREE.CanvasTexture;
  ballBump: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

export function createProceduralTextureSet(maxAnisotropy: number): ProceduralTextureSet {
  const turfMapCache = new Map<string, THREE.CanvasTexture>();
  const allTextures: THREE.Texture[] = [];

  const register = (tex: THREE.CanvasTexture, isColor: boolean, repeatX = 1, repeatY = 1) => {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = maxAnisotropy;
    if (isColor) {
      tex.colorSpace = THREE.SRGBColorSpace;
    }
    allTextures.push(tex);
    return tex;
  };

  // Turf micro-grain bump (linear space)
  const [tbCanvas, tbCtx] = makeCanvas(256, 256);
  tbCtx.fillStyle = '#808080';
  tbCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4200; i++) {
    const x = (i * 73) % 256;
    const y = (i * 137 + Math.floor(i / 256) * 29) % 256;
    const v = 100 + ((i * 31) % 60);
    tbCtx.fillStyle = `rgb(${v},${v},${v})`;
    tbCtx.fillRect(x, y, 2, 2);
  }
  const turfBump = register(new THREE.CanvasTexture(tbCanvas), false, 3, 3);

  // Warm walnut / oiled mahogany wood grain
  const [wCanvas, wCtx] = makeCanvas(256, 256);
  wCtx.fillStyle = '#6c472d';
  wCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    const wave = Math.sin(y * 0.11) * 14 + Math.cos(y * 0.27) * 7;
    const shade = Math.round(wave);
    wCtx.fillStyle = `rgb(${106 + shade}, ${69 + Math.round(shade * 0.7)}, ${43 + Math.round(shade * 0.5)})`;
    wCtx.fillRect(0, y, 256, 2);
  }
  wCtx.strokeStyle = 'rgba(40, 22, 12, 0.25)';
  wCtx.lineWidth = 1;
  for (let i = 0; i < 24; i++) {
    wCtx.beginPath();
    const y0 = (i * 11) % 256;
    wCtx.moveTo(0, y0);
    wCtx.bezierCurveTo(85, y0 + 6, 170, y0 - 6, 256, y0);
    wCtx.stroke();
  }
  const woodMap = register(new THREE.CanvasTexture(wCanvas), true, 2, 2);

  // Wood plank bump
  const [wbCanvas, wbCtx] = makeCanvas(256, 256);
  wbCtx.fillStyle = '#888888';
  wbCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    wbCtx.fillStyle = '#404040';
    wbCtx.fillRect(0, y, 256, 2);
  }
  const woodBump = register(new THREE.CanvasTexture(wbCanvas), false, 2, 2);

  // Limestone / courtyard paver texture
  const [stCanvas, stCtx] = makeCanvas(256, 256);
  stCtx.fillStyle = '#c9c2b2';
  stCtx.fillRect(0, 0, 256, 256);
  const cols = 4;
  const rows = 4;
  const cw = 256 / cols;
  const ch = 256 / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const offset = (r % 2) * (cw * 0.5);
      const tone = 192 + (((r * 7 + c * 13) % 5) - 2) * 6;
      stCtx.fillStyle = `rgb(${tone}, ${tone - 6}, ${tone - 18})`;
      stCtx.fillRect((c * cw + offset) % 256, r * ch + 2, cw - 3, ch - 3);
    }
  }
  const stoneMap = register(new THREE.CanvasTexture(stCanvas), true, 2, 2);

  // Golden sand ripple texture
  const [saCanvas, saCtx] = makeCanvas(256, 256);
  saCtx.fillStyle = '#dfb96b';
  saCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 4) {
    const ripple = Math.sin(y * 0.25) * 12;
    saCtx.fillStyle = `rgb(${223 + Math.round(ripple)}, ${185 + Math.round(ripple * 0.8)}, ${107 + Math.round(ripple * 0.55)})`;
    saCtx.fillRect(0, y, 256, 3);
  }
  const sandMap = register(new THREE.CanvasTexture(saCanvas), true, 2, 2);

  // Boost strip chevron texture
  const [boCanvas, boCtx] = makeCanvas(128, 256);
  boCtx.fillStyle = '#185b6e';
  boCtx.fillRect(0, 0, 128, 256);
  boCtx.fillStyle = '#38d9c0';
  for (let y = 16; y < 256; y += 64) {
    boCtx.beginPath();
    boCtx.moveTo(18, y + 36);
    boCtx.lineTo(64, y);
    boCtx.lineTo(110, y + 36);
    boCtx.lineTo(110, y + 52);
    boCtx.lineTo(64, y + 16);
    boCtx.lineTo(18, y + 52);
    boCtx.closePath();
    boCtx.fill();
  }
  const boostMap = register(new THREE.CanvasTexture(boCanvas), true, 1, 2);

  // Water ripple texture
  const [waCanvas, waCtx] = makeCanvas(256, 256);
  waCtx.fillStyle = '#2b8da3';
  waCtx.fillRect(0, 0, 256, 256);
  waCtx.strokeStyle = 'rgba(180, 240, 250, 0.28)';
  waCtx.lineWidth = 3;
  for (let i = 0; i < 16; i++) {
    const x = ((i * 53) % 210) + 23;
    const y = ((i * 89) % 210) + 23;
    waCtx.beginPath();
    waCtx.arc(x, y, 14 + (i % 3) * 8, 0, Math.PI * 2);
    waCtx.stroke();
  }
  const waterMap = register(new THREE.CanvasTexture(waCanvas), true, 2, 2);

  // Golf ball dimple bump map
  const [baCanvas, baCtx] = makeCanvas(256, 128);
  baCtx.fillStyle = '#d8d8d8';
  baCtx.fillRect(0, 0, 256, 128);
  for (let r = 0; r < 10; r++) {
    const y = 8 + r * 12;
    const offset = (r % 2) * 8;
    for (let c = 0; c < 16; c++) {
      const x = offset + c * 16;
      const g = baCtx.createRadialGradient(x, y, 0.5, x, y, 5.2);
      g.addColorStop(0, '#555555');
      g.addColorStop(1, '#d8d8d8');
      baCtx.fillStyle = g;
      baCtx.beginPath();
      baCtx.arc(x, y, 5.2, 0, Math.PI * 2);
      baCtx.fill();
    }
  }
  const ballBump = register(new THREE.CanvasTexture(baCanvas), false, 1, 1);

  // Soft radial contact shadow disc
  const [csCanvas, csCtx] = makeCanvas(128, 128);
  const grad = csCtx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(10, 18, 12, 0.65)');
  grad.addColorStop(0.55, 'rgba(10, 18, 12, 0.28)');
  grad.addColorStop(1, 'rgba(10, 18, 12, 0)');
  csCtx.fillStyle = grad;
  csCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(csCanvas);
  contactShadow.colorSpace = THREE.SRGBColorSpace;
  allTextures.push(contactShadow);

  return {
    turfMapCache,
    turfBump,
    woodMap,
    woodBump,
    stoneMap,
    sandMap,
    boostMap,
    waterMap,
    ballBump,
    contactShadow,
    dispose: () => {
      for (const t of allTextures) t.dispose();
      turfMapCache.forEach((t) => t.dispose());
      turfMapCache.clear();
    },
  };
}

export function getTurfTexture(
  set: ProceduralTextureSet,
  primary: string,
  secondary: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const key = `${primary}|${secondary}`;
  const existing = set.turfMapCache.get(key);
  if (existing) return existing;

  const [canvas, ctx] = makeCanvas(256, 256);
  const stripeH = 32;
  for (let y = 0; y < 256; y += stripeH) {
    ctx.fillStyle = (y / stripeH) % 2 === 0 ? primary : secondary;
    ctx.fillRect(0, y, 256, stripeH);
  }
  // Subtle organic grass speckle
  for (let i = 0; i < 1600; i++) {
    const x = (i * 97) % 256;
    const y = (i * 53 + Math.floor(i / 40) * 17) % 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(x, y, 2, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  set.turfMapCache.set(key, tex);
  return tex;
}
