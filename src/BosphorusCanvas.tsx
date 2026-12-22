import React, { useEffect, useRef } from 'react';
import { LAYER_CONFIG, RoundConfig } from './gameConfig';
import { LoadedGameAssets, ProcessedSprite } from './imageProcessor';

export interface CanvasSimulationState {
  phase: 'LOADING' | 'TITLE' | 'DIALOGUE' | 'PLAYING' | 'REVEAL' | 'SCOREBOARD';
  currentRound: RoundConfig | null;
  timeRemaining: number;
  isPostWaveDialogue: boolean;
  revealStartTimeMs: number;
}

interface JellyfishEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  swimAngle: number;
  turnSpeed: number;
  cyclePhase: number;
  cycleSpeed: number;
  depthPhase: number;
  depthSpeed: number; // 7–10s full dive-and-breach cycle
  torn: boolean;
}

type NpcSpriteKey =
  | 'npcBottle'
  | 'npcFlipflop'
  | 'npcBag'
  | 'npcCan'
  | 'npcPaper'
  | 'npcLeaf';

interface NpcLitterItem {
  key: NpcSpriteKey;
  x: number;
  y: number;
  scale: number;
  phase: number;
  speed: number;
  ring: boolean;
}

interface ShimmerSpot {
  x: number;
  y: number;
  rx: number;
  ry: number;
  phase: number;
  speed: number;
}

interface MediumRollingCrest {
  baseX: number;
  driftSpeedX: number;
  rollProgress: number; // 0..1 rolling from mid-ground toward shore
  rollSpeed: number;
  scaleBase: number;
  phase: number;
}

interface SurfaceSquiggle {
  x: number;
  y: number;
  speed: number;
  width: number;
  isCreamGlint: boolean;
  undulatePhase: number;
  bobPhase: number;
}

interface Props {
  assets: LoadedGameAssets | null;
  simStateRef: React.MutableRefObject<CanvasSimulationState>;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * Math.max(0, Math.min(1, t));
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

function easeOutSpringBounce(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  const c1 = 1.75;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(c - 1, 3) + c1 * Math.pow(c - 1, 2);
}

function createJellyfishPool(): JellyfishEntity[] {
  // Staggered depthPhases so 2–3 are always breaching cleanly while others dive/resurface
  const specs = [
    { x: 245, y: 515, angle: -0.35, torn: false, phase: 0.4, depthPhase: 0.15, cycleSec: 7.4 },
    { x: 475, y: 605, angle: -0.75, torn: true, phase: 1.9, depthPhase: 3.1, cycleSec: 8.6 },
    { x: 1110, y: 540, angle: -2.35, torn: false, phase: 3.1, depthPhase: 0.45, cycleSec: 9.2 },
    { x: 1345, y: 635, angle: -1.85, torn: false, phase: 4.5, depthPhase: 2.2, cycleSec: 7.9 },
    { x: 195, y: 645, angle: -0.55, torn: true, phase: 2.6, depthPhase: 4.9, cycleSec: 9.8 },
    { x: 1405, y: 485, angle: -2.55, torn: false, phase: 5.2, depthPhase: 1.35, cycleSec: 8.2 },
  ];

  return specs.slice(0, LAYER_CONFIG.jellyfishCount).map((s, idx) => ({
    x: s.x,
    y: s.y,
    vx: Math.cos(s.angle) * 11,
    vy: Math.sin(s.angle) * 6,
    swimAngle: s.angle,
    turnSpeed: (idx % 2 === 0 ? 1 : -1) * 0.07,
    cyclePhase: s.phase,
    cycleSpeed: 2.1 + (idx % 3) * 0.3,
    depthPhase: s.depthPhase,
    depthSpeed: (Math.PI * 2) / s.cycleSec,
    torn: s.torn,
  }));
}

function createNpcLitter(): NpcLitterItem[] {
  // Tucked near the concrete quay on left & right (avoids sneakers at x=600..990 & center wave path)
  return [
    { key: 'npcBottle', x: 315, y: 690, scale: 0.56, phase: 0.3, speed: 1.4, ring: true },
    { key: 'npcPaper', x: 155, y: 698, scale: 0.58, phase: 1.7, speed: 1.7, ring: false },
    { key: 'npcLeaf', x: 225, y: 668, scale: 0.56, phase: 2.8, speed: 1.9, ring: false },
    { key: 'npcFlipflop', x: 1135, y: 662, scale: 0.58, phase: 0.9, speed: 1.3, ring: true },
    { key: 'npcBag', x: 1365, y: 692, scale: 0.58, phase: 2.2, speed: 1.15, ring: true },
    { key: 'npcCan', x: 465, y: 702, scale: 0.44, phase: 3.6, speed: 1.5, ring: true },
  ];
}

function createWaterShimmers(): ShimmerSpot[] {
  return Array.from({ length: 24 }, (_, i) => {
    const t = i / 23;
    const spread = 80 + t * 280;
    return {
      x: LAYER_CONFIG.sunCenterX + Math.sin(i * 2.17) * spread * 0.75,
      y: LAYER_CONFIG.horizonY + 24 + t * 265,
      rx: 18 + (i % 5) * 12 + t * 18,
      ry: 2.5 + (i % 3) * 1.1,
      phase: i * 0.9,
      speed: 1.4 + (i % 4) * 0.45,
    };
  });
}

function createMediumRollingCrests(): MediumRollingCrest[] {
  const specs = [
    { baseX: 310, driftSpeedX: 9, rollProgress: 0.18, rollSpeed: 0.068, scaleBase: 0.9, phase: 0.2 },
    { baseX: 590, driftSpeedX: -7, rollProgress: 0.56, rollSpeed: 0.062, scaleBase: 1.0, phase: 1.5 },
    { baseX: 1030, driftSpeedX: 8, rollProgress: 0.34, rollSpeed: 0.074, scaleBase: 0.95, phase: 2.8 },
    { baseX: 1320, driftSpeedX: -9, rollProgress: 0.75, rollSpeed: 0.065, scaleBase: 1.05, phase: 4.1 },
    { baseX: 840, driftSpeedX: 6, rollProgress: 0.88, rollSpeed: 0.058, scaleBase: 0.85, phase: 5.0 },
  ];
  return specs.slice(0, LAYER_CONFIG.mediumWaveCrestCount);
}

function createSurfaceSquiggles(): SurfaceSquiggle[] {
  const count = LAYER_CONFIG.waveRippleCount;
  const topY = LAYER_CONFIG.waveRippleTopY;
  const botY = LAYER_CONFIG.waveRippleBottomY;
  return Array.from({ length: count }, (_, i) => {
    const rowT = (i + 0.5) / count;
    const y = lerp(topY, botY, rowT) + Math.sin(i * 3.1) * 7;
    return {
      x: ((i * 227 + (i % 4) * 70) % (LAYER_CONFIG.width + 140)) - 70,
      y: Math.max(topY, Math.min(botY, y)),
      speed: (i % 2 === 0 ? 1 : 0.85) * (14 + rowT * 16 + (i % 3) * 3),
      width: lerp(42, 108, rowT),
      isCreamGlint: i % 2 === 1, // Alternating dark slate-blue & sunlit cream glints
      undulatePhase: i * 1.17,
      bobPhase: i * 0.83,
    };
  });
}

function getTrashSprite(
  assets: LoadedGameAssets,
  round: RoundConfig
): ProcessedSprite {
  if (round.spriteKey === 'trashDomestos') return assets.trashDomestos;
  if (round.spriteKey === 'jellyfishTorn') return assets.jellyfishTorn;
  if (round.spriteKey === 'trashKeys') return assets.trashKeys;
  return assets.trashTray;
}

export const BosphorusCanvas: React.FC<Props> = ({ assets, simStateRef }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTs = performance.now();
    let elapsed = 0;
    let ferryX = LAYER_CONFIG.ferryStartX;
    let idleWaveRoll = 0.15;

    const lastWavePose: { x: number; y: number; scale: number; rot: number } = {
      x: LAYER_CONFIG.trashStartX,
      y: LAYER_CONFIG.trashStartY,
      scale: LAYER_CONFIG.trashStartScale,
      rot: (-6 * Math.PI) / 180,
    };

    const jellyfishPool = createJellyfishPool();
    const npcLitter = createNpcLitter();
    const shimmers = createWaterShimmers();
    const mediumCrests = createMediumRollingCrests();
    const surfaceSquiggles = createSurfaceSquiggles();

    const drawBackgroundSky = () => {
      const w = LAYER_CONFIG.width;
      const h = LAYER_CONFIG.height;
      const skyGrad = ctx.createLinearGradient(0, 0, w * 0.85, LAYER_CONFIG.horizonY);
      skyGrad.addColorStop(0, '#c6d3d9');
      skyGrad.addColorStop(0.45, '#cfd9dc');
      skyGrad.addColorStop(1, '#dce0d8');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, w, h);

      const sunGrad = ctx.createRadialGradient(
        LAYER_CONFIG.sunCenterX,
        LAYER_CONFIG.sunCenterY,
        15,
        LAYER_CONFIG.sunCenterX,
        LAYER_CONFIG.sunCenterY,
        470
      );
      sunGrad.addColorStop(0, 'rgba(255, 243, 188, 0.92)');
      sunGrad.addColorStop(0.35, 'rgba(247, 232, 178, 0.58)');
      sunGrad.addColorStop(0.7, 'rgba(236, 224, 186, 0.22)');
      sunGrad.addColorStop(1, 'rgba(236, 224, 186, 0)');
      ctx.fillStyle = sunGrad;
      ctx.fillRect(0, 0, w, LAYER_CONFIG.horizonY + 80);
    };

    const drawStarSparkle = (
      x: number,
      y: number,
      radius: number,
      alpha: number
    ) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.fillStyle = '#fffef2';
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const isMainAxis = i % 2 === 0;
        const r = isMainAxis ? radius : radius * 0.2;
        const a = (i * Math.PI) / 4;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    const drawNpcLitterItem = (item: NpcLitterItem) => {
      if (!assets) return;
      const sprite = assets[item.key];
      const bobY = Math.sin(elapsed * item.speed + item.phase) * 3.2;
      const swayX = Math.sin(elapsed * item.speed * 0.65 + item.phase) * 5.5;
      const rot = Math.sin(elapsed * item.speed * 0.8 + item.phase) * 0.055;
      const dw = sprite.width * item.scale;
      const dh = sprite.height * item.scale;
      const px = item.x + swayX;
      const py = item.y + bobY;

      if (item.ring) {
        const pulse = (elapsed * 12 + item.phase * 15) % 22;
        const rAlpha = Math.max(0, 0.5 * (1 - pulse / 22));
        ctx.save();
        ctx.strokeStyle = `rgba(240, 240, 232, ${rAlpha.toFixed(3)})`;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.ellipse(
          px,
          py + dh * 0.24,
          dw * 0.42 + pulse * 0.85,
          dh * 0.22 + pulse * 0.24,
          0,
          0,
          Math.PI * 2
        );
        ctx.stroke();
        ctx.restore();
      }

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(rot);
      ctx.globalAlpha = 0.9;
      ctx.drawImage(sprite.canvas, -dw * 0.5, -dh * 0.5, dw, dh);
      ctx.restore();
    };

    const drawArchedWaveCrest = (
      x: number,
      y: number,
      scale: number,
      alpha: number,
      undulate: number
    ) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);
      ctx.globalAlpha = alpha;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Pale shadow wash underneath the arched wave crest
      ctx.fillStyle = 'rgba(115, 132, 136, 0.24)';
      ctx.beginPath();
      ctx.moveTo(-64, 8);
      ctx.bezierCurveTo(-40, 5, -24, -7 - undulate, -10, -2);
      ctx.bezierCurveTo(-2, 2, 5, 2, 14, -4);
      ctx.bezierCurveTo(28, -9 + undulate, 45, 5, 64, 8);
      ctx.quadraticCurveTo(0, 22, -64, 8);
      ctx.closePath();
      ctx.fill();

      // Soft cream highlight (#f4f1e6) hugging beneath the crest ridge
      ctx.strokeStyle = '#f4f1e6';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(-50, 7);
      ctx.bezierCurveTo(-32, 4, -20, -4 - undulate, -9, 0);
      ctx.bezierCurveTo(-1, 3, 6, 3, 15, -2);
      ctx.bezierCurveTo(27, -6 + undulate, 38, 4, 52, 7);
      ctx.stroke();

      // Smooth curved dark slate-grey top stroke (#556469) at 2.5px width
      ctx.strokeStyle = '#556469';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-62, 6);
      ctx.bezierCurveTo(-38, 3, -24, -8 - undulate, -10, -3);
      ctx.bezierCurveTo(-2, 1, 5, 1, 14, -5);
      ctx.bezierCurveTo(28, -10 + undulate, 44, 3, 62, 6);
      ctx.stroke();

      ctx.restore();
    };

    const renderFrame = (now: number) => {
      const rawDt = (now - lastTs) / 1000;
      lastTs = now;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);
      elapsed += dt;

      const sim = simStateRef.current;
      const W = LAYER_CONFIG.width;
      const H = LAYER_CONFIG.height;

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      if (!assets) {
        drawBackgroundSky();
        rafId = requestAnimationFrame(renderFrame);
        return;
      }

      // ------------------------------------------------------------------
      // 1. Static Sky + 1.08x Scaled Clouds with Gentle Breathing Sway (No Seam)
      // ------------------------------------------------------------------
      drawBackgroundSky();

      const cloudDrawW = W * LAYER_CONFIG.cloudScale;
      const cloudDrawH = H * LAYER_CONFIG.cloudScale;
      const swayX =
        Math.sin(elapsed * LAYER_CONFIG.cloudSwayFreq) *
        LAYER_CONFIG.cloudSwayAmp;
      const cloudX = (W - cloudDrawW) * 0.5 + swayX;
      const cloudY = -14;
      ctx.drawImage(
        assets.clouds,
        Math.round(cloudX),
        Math.round(cloudY),
        Math.round(cloudDrawW),
        Math.round(cloudDrawH)
      );

      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const sunMist = ctx.createRadialGradient(
        LAYER_CONFIG.sunCenterX,
        LAYER_CONFIG.sunCenterY,
        20,
        LAYER_CONFIG.sunCenterX,
        LAYER_CONFIG.sunCenterY,
        380
      );
      sunMist.addColorStop(0, 'rgba(255, 240, 178, 0.42)');
      sunMist.addColorStop(0.55, 'rgba(255, 224, 150, 0.16)');
      sunMist.addColorStop(1, 'rgba(255, 224, 150, 0)');
      ctx.fillStyle = sunMist;
      ctx.fillRect(0, 0, W, LAYER_CONFIG.horizonY + 40);
      ctx.restore();

      // ------------------------------------------------------------------
      // 2. Water Base (Bosphorus Sea Surface)
      // ------------------------------------------------------------------
      ctx.drawImage(
        assets.waterBase.canvas,
        Math.round(assets.waterBase.offsetX),
        Math.round(assets.waterBase.offsetY)
      );

      // ------------------------------------------------------------------
      // 3. Distant Istanbul Hills (Exact 1.0x fit, integer coords, no seams)
      // ------------------------------------------------------------------
      ctx.drawImage(
        assets.hillsFull,
        0,
        0,
        Math.round(canvas.width),
        Math.round(canvas.height)
      );

      // ------------------------------------------------------------------
      // 4. Ferry (100% solid, no shadow/filter/stroke, locked to y = 442)
      // ------------------------------------------------------------------
      ferryX += LAYER_CONFIG.ferrySpeed * dt;
      const ferryW = Math.round(assets.ferry.width);
      const ferryH = Math.round(assets.ferry.height);
      if (ferryX < -ferryW - 95) {
        ferryX = W + 40;
      }
      const ferryBobY =
        Math.sin(elapsed * LAYER_CONFIG.ferryBobSpeed) *
        Math.min(0.5, LAYER_CONFIG.ferryBobAmpY);
      const drawFerryX = Math.round(ferryX);
      const drawHullY = Math.round(LAYER_CONFIG.ferryHullBottomY + ferryBobY);
      const drawFerryTopY = Math.round(drawHullY - ferryH);
      const ferryCenterX = Math.round(drawFerryX + ferryW * 0.5);

      // Draw ferry sprite cleanly at integer coordinates (no shadow, filter, or dark stroke)
      ctx.save();
      ctx.globalAlpha = 1.0;
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.filter = 'none';
      ctx.drawImage(assets.ferry.canvas, drawFerryX, drawFerryTopY, ferryW, ferryH);
      ctx.restore();

      const drawFerryWake = (fx: number, fy: number, fw: number, fh: number) => {
        // assets.ferry is tightly cropped, so the baked wake sits along the bottom ~16% of fh
        const wakeY = fy + fh * 0.86;
        const wakeW = fw * 1.18;
        const shift = Math.sin(elapsed * 1.6) * 5;

        ctx.save();
        // Soft sea-colored feathered patch fading to transparent at top, bottom, and sides
        const patchCenterX = fx + fw * 0.5 + shift * 0.35;
        const patchCenterY = wakeY + 3;
        const patchRx = wakeW * 0.54;
        const patchRy = Math.max(13, fh * 0.22);

        const grad = ctx.createRadialGradient(0, 0, 0.08, 0, 0, 1);
        grad.addColorStop(0, 'rgba(154, 168, 170, 0.88)');
        grad.addColorStop(0.55, 'rgba(154, 168, 170, 0.72)');
        grad.addColorStop(1, 'rgba(154, 168, 170, 0)');

        ctx.save();
        ctx.translate(patchCenterX, patchCenterY);
        ctx.scale(patchRx, patchRy);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, 1, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // 3 layered procedural wave ridges matching the existing sea ripples & arched crests
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        const layers = [
          { dy: -1, amp: 5, stroke: 'rgba(85, 100, 105, 0.55)', width: 2.2 },
          { dy: 4, amp: 4.5, stroke: 'rgba(244, 241, 230, 0.68)', width: 2.5 },
          { dy: 9, amp: 3.5, stroke: 'rgba(244, 241, 230, 0.42)', width: 1.8 },
        ];
        for (const l of layers) {
          ctx.strokeStyle = l.stroke;
          ctx.lineWidth = l.width;
          ctx.beginPath();
          ctx.moveTo(fx - fw * 0.06 + shift, wakeY + l.dy);
          ctx.quadraticCurveTo(
            fx + fw * 0.5 + shift,
            wakeY + l.dy - l.amp,
            fx + fw * 1.08 + shift,
            wakeY + l.dy + 1.5
          );
          ctx.stroke();
        }
        ctx.restore();
      };

      drawFerryWake(drawFerryX, drawFerryTopY, ferryW, ferryH);

      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (const s of shimmers) {
        const pulse = 0.5 + 0.5 * Math.sin(elapsed * s.speed + s.phase);
        const driftX = Math.sin(elapsed * 0.6 + s.phase) * 9;
        ctx.fillStyle = `rgba(255, 236, 174, ${(0.07 + pulse * 0.15).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(
          s.x + driftX,
          s.y,
          s.rx * (0.85 + pulse * 0.25),
          s.ry,
          0,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
      ctx.restore();

      // ------------------------------------------------------------------
      // 5. 25 Clearly Visible Moving Surface Ripples (Alternating Slate & Cream)
      // ------------------------------------------------------------------
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 2;
      for (const sq of surfaceSquiggles) {
        sq.x += sq.speed * dt;
        if (sq.x > W + 90) sq.x = -90;

        const yBob = Math.sin(elapsed * 1.45 + sq.bobPhase) * 2.1;
        const und1 = Math.sin(elapsed * 2.2 + sq.undulatePhase) * 3.4;
        const und2 = Math.cos(elapsed * 1.8 + sq.undulatePhase) * 3.0;

        const x0 = sq.x - sq.width * 0.5;
        const x1 = sq.x - sq.width * 0.18;
        const x2 = sq.x + sq.width * 0.18;
        const x3 = sq.x + sq.width * 0.5;
        const y0 = sq.y + yBob;

        ctx.strokeStyle = sq.isCreamGlint
          ? 'rgba(248, 245, 232, 0.65)'
          : 'rgba(88, 104, 108, 0.55)';
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.bezierCurveTo(x1, y0 - und1, x2, y0 + und2, x3, y0);
        ctx.stroke();
      }
      ctx.restore();

      // ------------------------------------------------------------------
      // 6. 4–5 Medium Rolling Arched Wave Crests (Hand-Drawn Look)
      // ------------------------------------------------------------------
      for (const mc of mediumCrests) {
        mc.rollProgress += mc.rollSpeed * dt;
        if (mc.rollProgress >= 1) {
          mc.rollProgress -= 1;
        }
        const waveY = lerp(460, 668, mc.rollProgress);
        const waveX =
          ((mc.baseX + mc.driftSpeedX * elapsed + W * 4) % (W + 160)) - 80;
        const perspScale = lerp(0.68, 1.25, mc.rollProgress) * mc.scaleBase;
        // Fade in near start (0..0.18), stay crisp, fade out near end (0.78..1.0)
        const fadeIn = Math.min(1, mc.rollProgress / 0.18);
        const fadeOut = Math.min(1, (1 - mc.rollProgress) / 0.22);
        const alpha = Math.min(fadeIn, fadeOut) * 0.88;
        const undulate = Math.sin(elapsed * 2.1 + mc.phase) * 2.2;
        const bobY = Math.sin(elapsed * 1.9 + mc.phase) * 2.5;

        drawArchedWaveCrest(waveX, waveY + bobY, perspScale, alpha, undulate);
      }

      // ------------------------------------------------------------------
      // 7. Two-Pass Breaching & Diving Jellyfish (y strictly 460..675)
      // ------------------------------------------------------------------
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, LAYER_CONFIG.horizonY, W, 710 - LAYER_CONFIG.horizonY);
      ctx.clip();

      for (const jf of jellyfishPool) {
        // 7–10s dive-and-breach cycle: 0.0 = breaching surface, 1.0 = diving deep
        jf.depthPhase += jf.depthSpeed * dt;
        const depth = 0.5 - 0.5 * Math.cos(jf.depthPhase); // 0..1 smooth oscillation
        const diveDirection = Math.sin(jf.depthPhase); // >0 diving down, <0 rising up

        jf.cyclePhase += jf.cycleSpeed * dt;
        const cycleSine = Math.sin(jf.cyclePhase);
        const powerStroke = Math.max(0, cycleSine);

        jf.swimAngle +=
          Math.sin(elapsed * 0.42 + jf.cyclePhase * 0.2) * jf.turnSpeed * dt;

        if (powerStroke > 0.15) {
          const thrust = 32 * powerStroke * dt;
          jf.vx += Math.cos(jf.swimAngle) * thrust;
          jf.vy += Math.sin(jf.swimAngle) * thrust * 0.55 + diveDirection * 18 * dt;
        }
        const drag = Math.pow(0.45, dt);
        jf.vx *= drag;
        jf.vy *= drag;

        jf.x += (jf.vx + 5.0) * dt;
        jf.y += jf.vy * dt;

        const pad = 95;
        if (jf.x > W + pad) jf.x = -pad;
        if (jf.x < -pad) jf.x = W + pad;

        // Strictly inside water region (y between 460 and 675)
        if (jf.y < LAYER_CONFIG.jellyfishWaterTop) {
          jf.y = LAYER_CONFIG.jellyfishWaterTop;
          jf.vy = Math.abs(jf.vy) * 0.4;
          jf.swimAngle = Math.abs(jf.swimAngle) * 0.6;
        }
        if (jf.y > LAYER_CONFIG.jellyfishWaterBottom) {
          jf.y = LAYER_CONFIG.jellyfishWaterBottom;
          jf.vy = -Math.abs(jf.vy) * 0.4;
          jf.swimAngle = -Math.abs(jf.swimAngle) * 0.6;
        }

        const perspectiveT =
          (jf.y - LAYER_CONFIG.jellyfishWaterTop) /
          (LAYER_CONFIG.jellyfishWaterBottom - LAYER_CONFIG.jellyfishWaterTop);
        const perspectiveScale = lerp(
          LAYER_CONFIG.jellyfishMinScale,
          LAYER_CONFIG.jellyfishMaxScale,
          perspectiveT
        );

        const sprite = jf.torn ? assets.jellyfishTorn : assets.jellyfishWhole;
        const normFactor =
          LAYER_CONFIG.jellyfishBaseSizePx /
          Math.max(sprite.width, sprite.height);
        const drawW = sprite.width * normFactor * perspectiveScale;
        const drawH = sprite.height * normFactor * perspectiveScale;

        const contractX = 1 + 0.14 * powerStroke;
        const contractY = 1 - 0.13 * powerStroke;

        // Horizontal waterlineY: at depth=0 (breach), waterline splits bell (above) & tentacles (below).
        // As depth increases toward 0.58, waterline rises above top of dome so full jellyfish submerges.
        const breachWindow = 0.58;
        const breachT = Math.min(1, depth / breachWindow);
        const waterlineY = jf.y - drawH * lerp(-0.02, 0.56, breachT);

        const drawJellySprite = () => {
          ctx.translate(jf.x, jf.y);
          ctx.rotate(jf.swimAngle + Math.PI / 2);
          ctx.scale(contractX, contractY);
          ctx.drawImage(sprite.canvas, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
        };

        // Pass 1: ABOVE waterlineY (Crisp Bell / Top Dome, opacity = 0.92, NO water tint)
        if (depth < breachWindow) {
          const aboveAlpha = lerp(
            LAYER_CONFIG.jellyfishAboveWaterAlpha,
            LAYER_CONFIG.jellyfishSubmergedAlpha,
            breachT * 0.5
          );
          ctx.save();
          ctx.beginPath();
          ctx.rect(0, 0, W, waterlineY);
          ctx.clip();
          ctx.globalAlpha = aboveAlpha;
          drawJellySprite();
          ctx.restore();
        }

        // Pass 2: BELOW waterlineY (Submerged Tentacles at 0.32 -> fading to 0.12 when diving deep)
        const belowAlpha = lerp(
          LAYER_CONFIG.jellyfishSubmergedAlpha,
          LAYER_CONFIG.jellyfishDeepAlpha,
          depth
        );
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, waterlineY, W, 710 - waterlineY);
        ctx.clip();
        ctx.globalAlpha = belowAlpha;
        drawJellySprite();
        ctx.restore();

        // Surface Ripple Ring along waterlineY when breaking the surface
        if (depth < breachWindow) {
          const ringStrength = 1 - breachT;
          const expandT = (elapsed * 0.85 + jf.depthPhase) % 1;
          const ringRx = lerp(drawW * 0.36, drawW * 0.78, expandT);
          const ringRy = ringRx * 0.27;

          ctx.save();
          ctx.strokeStyle = `rgba(245, 243, 232, ${(0.75 * ringStrength * (1 - expandT * 0.45)).toFixed(3)})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(jf.x, waterlineY, ringRx, ringRy, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }
      ctx.restore();

      // (NPC foreground litter renders tucked against the quay right after the main wave crest)

      // ------------------------------------------------------------------
      // 9. Main Central Wave (wave_crest.png) + Active Wave-Reveal Mechanic
      // ------------------------------------------------------------------
      const isPlayingWave = sim.phase === 'PLAYING' && sim.currentRound !== null;
      const progress = isPlayingWave
        ? 1 -
          Math.max(
            0,
            Math.min(1, sim.timeRemaining / LAYER_CONFIG.roundDurationSec)
          )
        : 0;

      // Advance idle rolling loop when not actively tracking round trash
      if (!isPlayingWave) {
        idleWaveRoll = (idleWaveRoll + dt * 0.068) % 1;
      }

      const idleBobY = Math.sin(elapsed * 2.15) * 4.5;
      const baseWaveX =
        isPlayingWave && sim.currentRound
          ? sim.currentRound.startX + sim.currentRound.driftX * progress
          : LAYER_CONFIG.trashStartX;
      const waveX = baseWaveX + Math.sin(elapsed * 0.85) * 8;

      const waterlineY = isPlayingWave
        ? lerp(LAYER_CONFIG.trashStartY, LAYER_CONFIG.trashEndY, progress) +
          idleBobY
        : lerp(468, 622, idleWaveRoll) + idleBobY;

      const waveScale = isPlayingWave
        ? lerp(LAYER_CONFIG.waveStartScale, LAYER_CONFIG.waveEndScale, progress)
        : lerp(0.92, 1.48, idleWaveRoll) + Math.sin(elapsed * 1.5) * 0.02;

      const idleFade = isPlayingWave
        ? 1
        : Math.min(
            Math.min(1, idleWaveRoll / 0.14),
            Math.min(1, (1 - idleWaveRoll) / 0.18)
          );

      const waveDrawW = assets.waveCrest.width * waveScale;
      const waveDrawH = assets.waveCrest.height * waveScale;
      const waveSpriteCenterY = waterlineY + waveDrawH * 0.23;

      if (isPlayingWave && sim.currentRound) {
        const round = sim.currentRound;
        const targetSprite = getTrashSprite(assets, round);
        const isMetal = Boolean(round.isMetal);

        const driftMult = round.driftScaleMultiplier ?? 1;
        const logicalScale =
          lerp(
            LAYER_CONFIG.trashStartScale,
            LAYER_CONFIG.trashEndScale,
            progress
          ) * driftMult;
        const normFactor =
          LAYER_CONFIG.trashNormalizedBaseSize /
          Math.max(targetSprite.width, targetSprite.height);
        const drawW = targetSprite.width * normFactor * logicalScale;
        const drawH = targetSprite.height * normFactor * logicalScale;

        const visibleRatio = lerp(
          LAYER_CONFIG.peekStartVisibleRatio,
          LAYER_CONFIG.peekEndVisibleRatio,
          progress
        );
        const trashTopY = waterlineY - drawH * visibleRatio;
        const trashCenterX = waveX;
        const trashCenterY = trashTopY + drawH * 0.5;
        const trashRock =
          round.initialRotationRad + Math.sin(elapsed * 1.85 + 0.5) * 0.035;

        lastWavePose.x = trashCenterX;
        lastWavePose.y = trashCenterY;
        lastWavePose.scale = logicalScale;
        lastWavePose.rot = trashRock;

        // Clip below the wave crest waterline so 85% -> 0% stays hidden behind wave
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, W, waterlineY + 3 * waveScale);
        ctx.clip();

        ctx.translate(trashCenterX, trashCenterY);
        ctx.rotate(trashRock);
        ctx.drawImage(
          targetSprite.canvas,
          -drawW * 0.5,
          -drawH * 0.5,
          drawW,
          drawH
        );
        ctx.restore();

        // Warm, pulsing golden sun-glare highlight (extra bright for Wave 4 metal keys!)
        const distFade = Math.max(0.18, 1 - progress * 0.72);
        const pulse = 0.78 + 0.22 * Math.sin(elapsed * (isMetal ? 5.2 : 4.4));
        const glareAlpha = isMetal
          ? Math.max(0.45, 0.78 + 0.16 * Math.sin(elapsed * 3.8))
          : Math.max(0, 1 - progress * 1.12) * LAYER_CONFIG.sunGlareMaxAlpha;
        const glareRadius = isMetal
          ? Math.max(46, drawW * 1.9) * (0.95 + 0.12 * pulse)
          : Math.max(38, drawW * 0.88) * (0.95 + 0.12 * pulse);
        const glareY = waterlineY - drawH * visibleRatio * 0.48;

        if (glareAlpha > 0.02) {
          ctx.save();
          ctx.globalCompositeOperation = 'screen';
          const glareGrad = ctx.createRadialGradient(
            trashCenterX,
            glareY,
            3,
            trashCenterX,
            glareY,
            glareRadius
          );
          glareGrad.addColorStop(
            0,
            `rgba(255, 250, 212, ${(glareAlpha * pulse).toFixed(3)})`
          );
          glareGrad.addColorStop(
            0.42,
            `rgba(255, 214, 118, ${(glareAlpha * (isMetal ? 0.72 : 0.6) * pulse).toFixed(3)})`
          );
          glareGrad.addColorStop(1, 'rgba(255, 200, 90, 0)');
          ctx.fillStyle = glareGrad;
          ctx.beginPath();
          ctx.arc(trashCenterX, glareY, glareRadius, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Animated 8-point star-flare sparkles for metal keys (and subtle glint on others)
        if (isMetal) {
          const s1 = Math.max(0, Math.sin(elapsed * 5.2));
          const s2 = Math.max(0, Math.sin(elapsed * 4.1 + 2.0));
          const s3 = Math.max(0, Math.sin(elapsed * 6.3 + 0.9));
          if (s1 > 0.18) {
            drawStarSparkle(
              trashCenterX - drawW * 0.18,
              glareY - drawH * 0.08,
              11 + s1 * 20,
              0.94 * s1
            );
          }
          if (s2 > 0.22) {
            drawStarSparkle(
              trashCenterX + drawW * 0.2,
              glareY + drawH * 0.08,
              9 + s2 * 16,
              0.9 * s2
            );
          }
          if (s3 > 0.35) {
            drawStarSparkle(
              trashCenterX + drawW * 0.02,
              glareY - drawH * 0.18,
              7 + s3 * 12,
              0.85 * s3
            );
          }
        } else if (Math.sin(elapsed * 4.0) > 0.76) {
          drawStarSparkle(
            trashCenterX,
            glareY - drawH * 0.06,
            7 + logicalScale * 8,
            0.68 * distFade
          );
        }
      }

      // Draw central wave_crest rolling forward smoothly
      ctx.save();
      ctx.globalAlpha = idleFade;
      ctx.drawImage(
        assets.waveCrest.canvas,
        waveX - waveDrawW * 0.5,
        waveSpriteCenterY - waveDrawH * 0.5,
        waveDrawW,
        waveDrawH
      );
      ctx.restore();

      // ------------------------------------------------------------------
      // 9b. Decorative Hand-Drawn Foreground NPC Litter (tucked near quay)
      // ------------------------------------------------------------------
      for (const item of npcLitter) {
        drawNpcLitterItem(item);
      }

      // ------------------------------------------------------------------
      // 10. Foreground Quay & Swaying/Kicking Player Legs
      // ------------------------------------------------------------------
      ctx.drawImage(
        assets.quay.canvas,
        Math.round(assets.quay.offsetX),
        Math.round(assets.quay.offsetY)
      );

      const kickCycle = elapsed % LAYER_CONFIG.legsKickIntervalSec;
      const leftKick =
        kickCycle < 0.75 ? Math.sin((kickCycle / 0.75) * Math.PI) * 0.055 : 0;
      const rightKick =
        kickCycle > 2.1 && kickCycle < 2.85
          ? Math.sin(((kickCycle - 2.1) / 0.75) * Math.PI) * -0.055
          : 0;

      const leftSway =
        Math.sin(elapsed * LAYER_CONFIG.legsSwaySpeed) * 0.022 + leftKick;
      const rightSway =
        Math.sin(elapsed * LAYER_CONFIG.legsSwaySpeed + 1.35) * 0.022 + rightKick;

      const leftPivotX = Math.round(
        assets.leftLeg.offsetX + assets.leftLeg.width * 0.48
      );
      const leftPivotY = Math.round(H);
      ctx.save();
      ctx.translate(leftPivotX, leftPivotY);
      ctx.rotate(leftSway);
      ctx.drawImage(
        assets.leftLeg.canvas,
        Math.round(assets.leftLeg.offsetX - leftPivotX),
        Math.round(assets.leftLeg.offsetY - leftPivotY)
      );
      ctx.restore();

      const rightPivotX = Math.round(
        assets.rightLeg.offsetX + assets.rightLeg.width * 0.52
      );
      const rightPivotY = Math.round(H);
      ctx.save();
      ctx.translate(rightPivotX, rightPivotY);
      ctx.rotate(rightSway);
      ctx.drawImage(
        assets.rightLeg.canvas,
        Math.round(assets.rightLeg.offsetX - rightPivotX),
        Math.round(assets.rightLeg.offsetY - rightPivotY)
      );
      ctx.restore();

      // ------------------------------------------------------------------
      // 11. Dramatic 1.5s Trash Reveal Animation (Center Showcase + Glow)
      // ------------------------------------------------------------------
      const showRevealShowcase =
        sim.currentRound !== null &&
        (sim.phase === 'REVEAL' ||
          (sim.phase === 'DIALOGUE' && sim.isPostWaveDialogue));

      if (showRevealShowcase && sim.currentRound) {
        const targetSprite = getTrashSprite(assets, sim.currentRound);
        const normFactor =
          LAYER_CONFIG.trashNormalizedBaseSize /
          Math.max(targetSprite.width, targetSprite.height);

        const revealMult = sim.currentRound.revealScaleMultiplier ?? 1;
        const targetRevealScale = LAYER_CONFIG.revealTargetScale * revealMult;

        let curX: number = LAYER_CONFIG.revealTargetX;
        let curY: number = LAYER_CONFIG.revealTargetY;
        let curScale: number = targetRevealScale;
        let curRot = 0;
        let glowAlpha = 0.85;

        if (sim.phase === 'REVEAL') {
          const revealT = Math.max(
            0,
            Math.min(
              1,
              (now - sim.revealStartTimeMs) /
                (LAYER_CONFIG.revealDurationSec * 1000)
            )
          );
          const moveEase = easeOutCubic(revealT);
          const scaleEase = easeOutSpringBounce(revealT);

          curX = lerp(lastWavePose.x, LAYER_CONFIG.revealTargetX, moveEase);
          curY = lerp(lastWavePose.y, LAYER_CONFIG.revealTargetY, moveEase);
          curScale =
            lastWavePose.scale +
            (targetRevealScale - lastWavePose.scale) * scaleEase;
          curRot = lerp(lastWavePose.rot, 0, moveEase);
          glowAlpha = 0.25 + 0.65 * moveEase;
        } else {
          curY = 325 + Math.sin(elapsed * 1.8) * 6;
          curScale = 0.96 * revealMult;
          curRot = Math.sin(elapsed * 1.2) * 0.02;
          glowAlpha = 0.72;
        }

        const drawW = targetSprite.width * normFactor * curScale;
        const drawH = targetSprite.height * normFactor * curScale;

        const isMetalReveal = Boolean(sim.currentRound.isMetal);
        const glowPulse = 0.92 + 0.08 * Math.sin(elapsed * 3.5);
        const glowRadius = isMetalReveal
          ? Math.max(150, Math.max(drawW, drawH) * 1.65) * glowPulse
          : Math.max(drawW, drawH) * 0.88 * glowPulse;

        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        const revealGlow = ctx.createRadialGradient(
          curX,
          curY,
          12,
          curX,
          curY,
          glowRadius
        );
        revealGlow.addColorStop(
          0,
          `rgba(255, 248, 206, ${(glowAlpha * (isMetalReveal ? 0.98 : 0.92)).toFixed(3)})`
        );
        revealGlow.addColorStop(
          0.45,
          `rgba(255, 212, 118, ${(glowAlpha * (isMetalReveal ? 0.65 : 0.5)).toFixed(3)})`
        );
        revealGlow.addColorStop(1, 'rgba(255, 196, 86, 0)');
        ctx.fillStyle = revealGlow;
        ctx.beginPath();
        ctx.arc(curX, curY, glowRadius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        ctx.save();
        ctx.translate(curX, curY);
        ctx.rotate(curRot);
        ctx.shadowColor = isMetalReveal
          ? 'rgba(255, 240, 178, 0.78)'
          : 'rgba(255, 232, 165, 0.55)';
        ctx.shadowBlur = isMetalReveal ? 30 : 24;
        ctx.drawImage(
          targetSprite.canvas,
          -drawW * 0.5,
          -drawH * 0.5,
          drawW,
          drawH
        );
        ctx.restore();

        if (isMetalReveal) {
          drawStarSparkle(
            curX - drawW * 0.2,
            curY - drawH * 0.14,
            22 + Math.sin(elapsed * 7) * 6,
            0.94
          );
          drawStarSparkle(
            curX + drawW * 0.24,
            curY + drawH * 0.08,
            16 + Math.cos(elapsed * 6) * 4,
            0.88
          );
          drawStarSparkle(
            curX - drawW * 0.06,
            curY + drawH * 0.26,
            12 + Math.sin(elapsed * 5.3 + 1.1) * 4,
            0.82
          );
        }
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [assets, simStateRef]);

  return (
    <canvas
      ref={canvasRef}
      width={LAYER_CONFIG.width}
      height={LAYER_CONFIG.height}
      className="block w-full h-full select-none"
    />
  );
};
