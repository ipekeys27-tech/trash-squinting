import { IMAGE_ASSETS, LAYER_CONFIG } from './gameConfig';

export interface ProcessedSprite {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  // Bounding box inside the original 1600x900 canvas (for pre-aligned scene layers)
  offsetX: number;
  offsetY: number;
}

export interface LoadedGameAssets {
  clouds: HTMLCanvasElement;
  hillsFull: HTMLCanvasElement;
  ferry: ProcessedSprite;
  waterBase: ProcessedSprite;
  quay: ProcessedSprite;
  leftLeg: ProcessedSprite;
  rightLeg: ProcessedSprite;
  jellyfishWhole: ProcessedSprite;
  jellyfishTorn: ProcessedSprite;
  trashTray: ProcessedSprite;
  trashDomestos: ProcessedSprite;
  trashKeys: ProcessedSprite;
  npcBottle: ProcessedSprite;
  npcFlipflop: ProcessedSprite;
  npcBag: ProcessedSprite;
  npcCan: ProcessedSprite;
  npcPaper: ProcessedSprite;
  npcLeaf: ProcessedSprite;
  waveCrest: ProcessedSprite;
}

/** Crops a native transparent RGBA PNG directly to a given region (with tight auto-trim). */
function cropTransparentRegion(
  img: HTMLImageElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  scale = 1
): ProcessedSprite {
  const dw = Math.max(1, Math.round(sw * scale));
  const dh = Math.max(1, Math.round(sh * scale));
  const canvas = document.createElement('canvas');
  canvas.width = dw;
  canvas.height = dh;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);

  const data = ctx.getImageData(0, 0, dw, dh).data;
  let minX = dw;
  let maxX = -1;
  let minY = dh;
  let maxY = -1;

  for (let y = 0; y < dh; y++) {
    for (let x = 0; x < dw; x++) {
      if (data[(y * dw + x) * 4 + 3] > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return { canvas, width: dw, height: dh, offsetX: 0, offsetY: 0 };
  }

  const pad = 2;
  const bx = Math.max(0, minX - pad);
  const by = Math.max(0, minY - pad);
  const bw = Math.min(dw - bx, maxX - minX + 1 + pad * 2);
  const bh = Math.min(dh - by, maxY - minY + 1 + pad * 2);

  const trimmed = document.createElement('canvas');
  trimmed.width = bw;
  trimmed.height = bh;
  const tCtx = trimmed.getContext('2d')!;
  tCtx.imageSmoothingEnabled = true;
  tCtx.imageSmoothingQuality = 'high';
  tCtx.drawImage(canvas, bx, by, bw, bh, 0, 0, bw, bh);

  return { canvas: trimmed, width: bw, height: bh, offsetX: bx, offsetY: by };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${src}`));
    img.src = src;
  });
}

/**
 * Edge-connected flood-fill alpha extraction for JPEG assets exported over solid
 * black (#000000) or solid white (#FFFFFF) backgrounds.
 * Preserves interior dark/white details completely and feathers 1px boundary halos.
 */
function extractForegroundSprite(
  img: HTMLImageElement,
  bgMode: 'black' | 'white',
  targetWidth?: number,
  targetHeight?: number,
  cropBounds?: { xMin: number; xMax: number; yMin: number; yMax: number },
  seedMode: 'all-borders' | 'top-only' | 'bottom-only' = 'all-borders',
  defringeBlackEdge = false
): ProcessedSprite {
  const w = targetWidth ?? img.naturalWidth;
  const h = targetHeight ?? img.naturalHeight;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);

  const imageData = ctx.getImageData(0, 0, w, h);
  const data = imageData.data;
  const total = w * h;
  const visited = new Uint8Array(total);
  const isBg = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const xStart = cropBounds ? Math.max(0, cropBounds.xMin) : 0;
  const xEnd = cropBounds ? Math.min(w - 1, cropBounds.xMax) : w - 1;
  const yStart = cropBounds ? Math.max(0, cropBounds.yMin) : 0;
  const yEnd = cropBounds ? Math.min(h - 1, cropBounds.yMax) : h - 1;

  const matchesBg = (idx: number): boolean => {
    const p = idx * 4;
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    if (bgMode === 'black') {
      return r < 24 && g < 24 && b < 24;
    }
    return r > 236 && g > 236 && b > 236;
  };

  const trySeed = (x: number, y: number) => {
    if (x < xStart || x > xEnd || y < yStart || y > yEnd) return;
    const idx = y * w + x;
    if (visited[idx]) return;
    if (matchesBg(idx)) {
      visited[idx] = 1;
      isBg[idx] = 1;
      queue[tail++] = idx;
    }
  };

  if (seedMode === 'all-borders') {
    for (let x = xStart; x <= xEnd; x++) {
      trySeed(x, yStart);
      trySeed(x, yEnd);
    }
    for (let y = yStart; y <= yEnd; y++) {
      trySeed(xStart, y);
      trySeed(xEnd, y);
    }
  } else if (seedMode === 'top-only') {
    for (let x = xStart; x <= xEnd; x++) {
      trySeed(x, yStart);
    }
  } else if (seedMode === 'bottom-only') {
    for (let x = xStart; x <= xEnd; x++) {
      trySeed(x, yEnd);
    }
  }

  while (head < tail) {
    const idx = queue[head++];
    const x = idx % w;
    const y = (idx - x) / w;

    if (x > xStart) {
      const n = idx - 1;
      if (!visited[n] && matchesBg(n)) {
        visited[n] = 1;
        isBg[n] = 1;
        queue[tail++] = n;
      }
    }
    if (x < xEnd) {
      const n = idx + 1;
      if (!visited[n] && matchesBg(n)) {
        visited[n] = 1;
        isBg[n] = 1;
        queue[tail++] = n;
      }
    }
    if (y > yStart) {
      const n = idx - w;
      if (!visited[n] && matchesBg(n)) {
        visited[n] = 1;
        isBg[n] = 1;
        queue[tail++] = n;
      }
    }
    if (y < yEnd) {
      const n = idx + w;
      if (!visited[n] && matchesBg(n)) {
        visited[n] = 1;
        isBg[n] = 1;
        queue[tail++] = n;
      }
    }
  }

  // Apply transparency and 1px soft edge feathering + determine tight bounding box
  let minX = w;
  let maxX = -1;
  let minY = h;
  let maxY = -1;

  for (let y = yStart; y <= yEnd; y++) {
    for (let x = xStart; x <= xEnd; x++) {
      const idx = y * w + x;
      const p = idx * 4;
      if (isBg[idx]) {
        data[p + 3] = 0;
        continue;
      }

      // Check 4-neighborhood for background contact to feather JPEG fringe
      const nearBg =
        (x > xStart && isBg[idx - 1]) ||
        (x < xEnd && isBg[idx + 1]) ||
        (y > yStart && isBg[idx - w]) ||
        (y < yEnd && isBg[idx + w]);

      if (nearBg) {
        const r = data[p];
        const g = data[p + 1];
        const b = data[p + 2];
        if (bgMode === 'black') {
          const maxC = Math.max(r, g, b);
          const featherCeil = defringeBlackEdge ? 68 : 44;
          const featherFloor = defringeBlackEdge ? 22 : 16;
          if (maxC < featherCeil) {
            const alpha = Math.max(
              0,
              Math.min(
                255,
                ((maxC - featherFloor) / (featherCeil - featherFloor)) * 255
              )
            );
            data[p + 3] = alpha;
          } else if (defringeBlackEdge) {
            // Soften outermost anti-aliased edge pixel slightly against sky/sea
            data[p + 3] = Math.min(data[p + 3], 210);
          }
        } else {
          const minC = Math.min(r, g, b);
          if (minC > 195) {
            const alpha = Math.max(0, Math.min(255, ((242 - minC) / 47) * 255));
            data[p + 3] = alpha;
          }
        }
      }

      if (data[p + 3] > 6) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  // Color-decontaminate 1px border pixels darkened by JPEG compression over solid black
  if (bgMode === 'black' && defringeBlackEdge) {
    const isBorder = new Uint8Array(total);
    for (let y = yStart; y <= yEnd; y++) {
      for (let x = xStart; x <= xEnd; x++) {
        const idx = y * w + x;
        if (isBg[idx]) continue;
        if (
          (x > xStart && isBg[idx - 1]) ||
          (x < xEnd && isBg[idx + 1]) ||
          (y > yStart && isBg[idx - w]) ||
          (y < yEnd && isBg[idx + w])
        ) {
          isBorder[idx] = 1;
        }
      }
    }

    const replacements: Array<{ p: number; r: number; g: number; b: number }> = [];
    for (let y = yStart; y <= yEnd; y++) {
      for (let x = xStart; x <= xEnd; x++) {
        const idx = y * w + x;
        if (!isBorder[idx]) continue;
        const p = idx * 4;
        if (data[p + 3] <= 0) continue;

        let sr = 0;
        let sg = 0;
        let sb = 0;
        let count = 0;
        for (let dy = -2; dy <= 2; dy++) {
          const ny = y + dy;
          if (ny < yStart || ny > yEnd) continue;
          for (let dx = -2; dx <= 2; dx++) {
            const nx = x + dx;
            if (nx < xStart || nx > xEnd) continue;
            const nIdx = ny * w + nx;
            if (isBg[nIdx] || isBorder[nIdx]) continue;
            const np = nIdx * 4;
            if (data[np + 3] > 180) {
              sr += data[np];
              sg += data[np + 1];
              sb += data[np + 2];
              count++;
            }
          }
        }
        if (count > 0) {
          const avgR = sr / count;
          const avgG = sg / count;
          const avgB = sb / count;
          const curLum = (data[p] + data[p + 1] + data[p + 2]) / 3;
          const avgLum = (avgR + avgG + avgB) / 3;
          // Only lift pixels clearly darkened by black-background bleed
          if (curLum < avgLum - 12) {
            replacements.push({
              p,
              r: Math.round(avgR),
              g: Math.round(avgG),
              b: Math.round(avgB),
            });
          }
        }
      }
    }
    for (const rep of replacements) {
      data[rep.p] = rep.r;
      data[rep.p + 1] = rep.g;
      data[rep.p + 2] = rep.b;
    }
  }

  // Zero out pixels outside cropBounds if specified
  if (cropBounds) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (x < xStart || x > xEnd || y < yStart || y > yEnd) {
          data[(y * w + x) * 4 + 3] = 0;
        }
      }
    }
  }

  ctx.putImageData(imageData, 0, 0);

  if (maxX < minX || maxY < minY) {
    return { canvas, width: w, height: h, offsetX: 0, offsetY: 0 };
  }

  const pad = 2;
  const bx = Math.max(0, minX - pad);
  const by = Math.max(0, minY - pad);
  const bw = Math.min(w - bx, maxX - minX + 1 + pad * 2);
  const bh = Math.min(h - by, maxY - minY + 1 + pad * 2);

  const cropped = document.createElement('canvas');
  cropped.width = bw;
  cropped.height = bh;
  const cCtx = cropped.getContext('2d')!;
  cCtx.imageSmoothingEnabled = true;
  cCtx.imageSmoothingQuality = 'high';
  cCtx.drawImage(canvas, bx, by, bw, bh, 0, 0, bw, bh);

  return {
    canvas: cropped,
    width: bw,
    height: bh,
    offsetX: bx,
    offsetY: by,
  };
}

/**
 * Prepares the single painted clouds illustration cleanly (without horizontal
 * wrap-tiling seams) and softly extends the bottom hill-cutout into horizon
 * mist so gentle 1.08x horizontal breathing sway never exposes a gap.
 */
function buildSeamlessCloudsCanvas(img: HTMLImageElement): HTMLCanvasElement {
  const w = LAYER_CONFIG.width;
  const h = LAYER_CONFIG.height;
  const raw = extractForegroundSprite(img, 'black', w, h, undefined, 'bottom-only');

  const full = document.createElement('canvas');
  full.width = w;
  full.height = h;
  const fCtx = full.getContext('2d', { willReadFrequently: true })!;
  fCtx.drawImage(raw.canvas, raw.offsetX, raw.offsetY);

  // Fill any hill-cutout dip cleanly from 14px higher inside the cloud/sky bank
  // so no dark/tan hill edge ever smears into the clouds layer.
  const imgData = fCtx.getImageData(0, 0, w, h);
  const d = imgData.data;
  const fillHorizonY = 435;

  for (let x = 0; x < w; x++) {
    let lastOpaqueY = 0;
    for (let y = 0; y < fillHorizonY; y++) {
      const p = (y * w + x) * 4;
      if (d[p + 3] > 210) {
        lastOpaqueY = y;
      } else if (y > 260 && lastOpaqueY > 18) {
        const sampleY = Math.max(0, lastOpaqueY - 14);
        const sp = (sampleY * w + x) * 4;
        const dist = y - lastOpaqueY;
        const alpha = Math.max(0, Math.round(255 * Math.max(0, 1 - dist / 120)));
        d[p] = d[sp];
        d[p + 1] = d[sp + 1];
        d[p + 2] = d[sp + 2];
        d[p + 3] = Math.max(d[p + 3], alpha);
      }
    }
  }
  fCtx.putImageData(imgData, 0, 0);

  return full;
}

/**
 * Generates the hand-drawn M-shaped mid-ground wave_crest sprite matching the
 * user's reference art (with an opaque painted sea skirt underneath to mask the
 * submerged lower portion of the approaching mystery trash).
 */
function buildWaveCrestSprite(): ProcessedSprite {
  const w = 340;
  const h = 130;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Crest ridge curve: gentle double-peak M shape matching 8_b936bb5f.jpeg
  const traceCrest = () => {
    ctx.moveTo(16, 42);
    ctx.bezierCurveTo(46, 40, 74, 34, 96, 26);
    ctx.bezierCurveTo(116, 18, 134, 15, 148, 24);
    ctx.bezierCurveTo(160, 32, 168, 34, 178, 28);
    ctx.bezierCurveTo(194, 18, 214, 14, 236, 24);
    ctx.bezierCurveTo(262, 35, 294, 41, 324, 44);
  };

  // 1. Sea-colored body skirt below the crest curve (feathered softly at left/right/bottom)
  ctx.save();
  ctx.beginPath();
  traceCrest();
  ctx.lineTo(332, 118);
  ctx.lineTo(8, 118);
  ctx.closePath();

  const skirtGrad = ctx.createLinearGradient(0, 16, 0, 118);
  skirtGrad.addColorStop(0, 'rgba(176, 191, 196, 0.99)');
  skirtGrad.addColorStop(0.55, 'rgba(181, 195, 199, 0.95)');
  skirtGrad.addColorStop(0.85, 'rgba(181, 195, 199, 0.55)');
  skirtGrad.addColorStop(1, 'rgba(181, 195, 199, 0)');
  ctx.fillStyle = skirtGrad;
  ctx.fill();
  ctx.restore();

  // Horizontal edge fade mask on the skirt so left/right edges dissolve smoothly into sea_c2d99aca
  ctx.save();
  ctx.globalCompositeOperation = 'destination-in';
  const hMask = ctx.createLinearGradient(0, 0, w, 0);
  hMask.addColorStop(0, 'rgba(0,0,0,0)');
  hMask.addColorStop(0.14, 'rgba(0,0,0,1)');
  hMask.addColorStop(0.86, 'rgba(0,0,0,1)');
  hMask.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = hMask;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();

  // 2. Soft sunlit foam highlight beneath the crest ridge
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(48, 42);
  ctx.bezierCurveTo(80, 39, 108, 30, 134, 26);
  ctx.bezierCurveTo(156, 23, 168, 37, 184, 32);
  ctx.bezierCurveTo(206, 24, 234, 23, 272, 38);
  ctx.strokeStyle = 'rgba(246, 243, 232, 0.88)';
  ctx.lineWidth = 7.5;
  ctx.stroke();

  // 3. Hand-drawn dark grey-blue crest outline
  ctx.beginPath();
  traceCrest();
  ctx.strokeStyle = 'rgba(89, 102, 110, 0.92)';
  ctx.lineWidth = 6.5;
  ctx.stroke();

  // Subtle secondary swell stroke below
  ctx.beginPath();
  ctx.moveTo(88, 56);
  ctx.quadraticCurveTo(170, 50, 250, 58);
  ctx.strokeStyle = 'rgba(128, 144, 152, 0.48)';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();

  return {
    canvas,
    width: w,
    height: h,
    offsetX: 0,
    offsetY: 0,
  };
}

export async function loadAllGameAssets(): Promise<LoadedGameAssets> {
  const [
    cloudsImg,
    hillsImg,
    ferryImg,
    waterImg,
    quayImg,
    legsImg,
    jellyWholeImg,
    jellyTornImg,
    trayImg,
    domestosImg,
    keysImg,
    npcSheetImg,
  ] = await Promise.all([
    loadImage(IMAGE_ASSETS.clouds),
    loadImage(IMAGE_ASSETS.hills),
    loadImage(IMAGE_ASSETS.ferry),
    loadImage(IMAGE_ASSETS.waterBase),
    loadImage(IMAGE_ASSETS.quay),
    loadImage(IMAGE_ASSETS.legs),
    loadImage(IMAGE_ASSETS.jellyfishWhole),
    loadImage(IMAGE_ASSETS.jellyfishTorn),
    loadImage(IMAGE_ASSETS.trashTray),
    loadImage(IMAGE_ASSETS.trashDomestos),
    loadImage(IMAGE_ASSETS.trashKeys),
    loadImage(IMAGE_ASSETS.npcTrashSheet),
  ]);

  const clouds = buildSeamlessCloudsCanvas(cloudsImg);
  const hillsCrop = extractForegroundSprite(
    hillsImg,
    'black',
    1600,
    900,
    undefined,
    'all-borders',
    true
  );
  const hillsFull = document.createElement('canvas');
  hillsFull.width = LAYER_CONFIG.width;
  hillsFull.height = LAYER_CONFIG.height;
  const hillsCtx = hillsFull.getContext('2d')!;
  hillsCtx.imageSmoothingEnabled = true;
  hillsCtx.imageSmoothingQuality = 'high';
  hillsCtx.drawImage(
    hillsCrop.canvas,
    Math.round(hillsCrop.offsetX),
    Math.round(hillsCrop.offsetY)
  );
  const ferry = extractForegroundSprite(
    ferryImg,
    'black',
    1600,
    900,
    undefined,
    'all-borders',
    true
  );
  const waterBase = extractForegroundSprite(
    waterImg,
    'black',
    1600,
    900,
    undefined,
    'top-only'
  );
  const quay = extractForegroundSprite(
    quayImg,
    'black',
    1600,
    900,
    undefined,
    'top-only',
    true
  );

  // Split left and right legs cleanly around x = 800 so each leg sways/kicks independently
  const leftLeg = extractForegroundSprite(legsImg, 'black', 1600, 900, {
    xMin: 0,
    xMax: 798,
    yMin: 600,
    yMax: 899,
  });
  const rightLeg = extractForegroundSprite(legsImg, 'black', 1600, 900, {
    xMin: 799,
    xMax: 1599,
    yMin: 600,
    yMax: 899,
  });

  // Downsample 2048x2048 hand-drawn sprites to 768x768 for ultra-crisp, fast alpha extraction
  const jellyfishWhole = extractForegroundSprite(jellyWholeImg, 'white', 768, 768);
  const jellyfishTorn = extractForegroundSprite(jellyTornImg, 'white', 768, 768);
  const trashTray = extractForegroundSprite(trayImg, 'white', 768, 768);
  const trashDomestos = extractForegroundSprite(domestosImg, 'white', 768, 768);

  // Native transparent RGBA PNGs (no flood-fill needed — preserve clean edges & ripples)
  const trashKeys = cropTransparentRegion(
    keysImg,
    0,
    0,
    keysImg.naturalWidth,
    keysImg.naturalHeight,
    0.5
  );

  // Slice individual floating litter pieces from npc_trash_c5ab6752.png (1650x1650)
  const npcBottle = cropTransparentRegion(npcSheetImg, 175, 690, 455, 148, 0.55);
  const npcFlipflop = cropTransparentRegion(npcSheetImg, 775, 608, 352, 128, 0.55);
  const npcBag = cropTransparentRegion(npcSheetImg, 1095, 686, 480, 160, 0.55);
  const npcCan = cropTransparentRegion(npcSheetImg, 1196, 926, 358, 150, 0.55);
  const npcPaper = cropTransparentRegion(npcSheetImg, 66, 876, 238, 90, 0.65);
  const npcLeaf = cropTransparentRegion(npcSheetImg, 976, 796, 190, 90, 0.65);

  const waveCrest = buildWaveCrestSprite();

  return {
    clouds,
    hillsFull,
    ferry,
    waterBase,
    quay,
    leftLeg,
    rightLeg,
    jellyfishWhole,
    jellyfishTorn,
    trashTray,
    trashDomestos,
    trashKeys,
    npcBottle,
    npcFlipflop,
    npcBag,
    npcCan,
    npcPaper,
    npcLeaf,
    waveCrest,
  };
}
