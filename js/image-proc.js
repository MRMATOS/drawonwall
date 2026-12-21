(function (global) {
  'use strict';

  const MAX_DIM = 1600;

  function hexToRgb(hex) {
    const clean = String(hex || '').replace('#', '');
    if (clean.length !== 6) return null;
    const n = parseInt(clean, 16);
    if (Number.isNaN(n)) return null;
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  /**
   * Scales an HTMLImageElement onto an offscreen canvas (capped at MAX_DIM)
   * so pixel processing stays instant on mobile devices.
   */
  function rasterizeImage(img, maxDim = MAX_DIM) {
    const natW = img.naturalWidth || img.width || 1;
    const natH = img.naturalHeight || img.height || 1;
    const scale = Math.min(1, maxDim / Math.max(natW, natH));
    const w = Math.max(1, Math.round(natW * scale));
    const h = Math.max(1, Math.round(natH * scale));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    return {
      canvas: c,
      imageData: ctx.getImageData(0, 0, w, h),
      width: w,
      height: h,
      aspect: natW / natH,
    };
  }

  /**
   * Renders processed artwork onto targetCanvas based on options:
   * - mode: 'none' | 'white' | 'black' | 'edges'
   * - threshold: 10..250
   * - lineColor: 'original' | '#rrggbb'
   */
  function processImageToCanvas(source, targetCanvas, opts) {
    if (!source) return;
    const { imageData, width, height } = source;
    if (targetCanvas.width !== width) targetCanvas.width = width;
    if (targetCanvas.height !== height) targetCanvas.height = height;

    const ctx = targetCanvas.getContext('2d');
    const mode = opts.mode || 'none';
    const threshold = Number(opts.threshold ?? 210);
    const recolor = opts.lineColor && opts.lineColor !== 'original' ? hexToRgb(opts.lineColor) : null;

    if (mode === 'none') {
      ctx.putImageData(imageData, 0, 0);
      return;
    }

    const src = imageData.data;
    const out = ctx.createImageData(width, height);
    const dst = out.data;

    if (mode === 'white' || mode === 'black') {
      const feather = 32;
      const isWhite = mode === 'white';

      for (let i = 0; i < src.length; i += 4) {
        const r = src[i];
        const g = src[i + 1];
        const b = src[i + 2];
        const a = src[i + 3];
        if (a === 0) continue;

        // Perceptual luminance (0..255)
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        // Also consider saturation so light colored lines aren't erased as aggressively as white
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        const sat = maxC - minC;

        let alphaFactor = 1;
        if (isWhite) {
          const eff = lum - sat * 0.35;
          if (eff >= threshold) {
            alphaFactor = 0;
          } else if (eff > threshold - feather) {
            alphaFactor = (threshold - eff) / feather;
          }
        } else {
          const cutoff = 255 - threshold;
          const eff = lum + sat * 0.35;
          if (eff <= cutoff) {
            alphaFactor = 0;
          } else if (eff < cutoff + feather) {
            alphaFactor = (eff - cutoff) / feather;
          }
        }

        const outA = Math.round(a * alphaFactor);
        if (outA <= 0) continue;

        if (recolor) {
          dst[i] = recolor.r;
          dst[i + 1] = recolor.g;
          dst[i + 2] = recolor.b;
        } else {
          dst[i] = r;
          dst[i + 1] = g;
          dst[i + 2] = b;
        }
        dst[i + 3] = outA;
      }

      ctx.putImageData(out, 0, 0);
      return;
    }

    if (mode === 'edges') {
      // Grayscale buffer (composite transparent pixels over white so outer PNG edges work cleanly)
      const gray = new Float32Array(width * height);
      for (let p = 0, i = 0; p < gray.length; p++, i += 4) {
        const a = src[i + 3] / 255;
        const r = src[i] * a + 255 * (1 - a);
        const g = src[i + 1] * a + 255 * (1 - a);
        const b = src[i + 2] * a + 255 * (1 - a);
        gray[p] = 0.299 * r + 0.587 * g + 0.114 * b;
      }

      // Invert threshold intuition: higher slider = more sensitive (lower gradient cutoff)
      const cutoff = Math.max(12, 265 - threshold) * 1.15;
      const stroke = recolor || { r: 34, g: 211, b: 238 };

      for (let y = 1; y < height - 1; y++) {
        const row = y * width;
        for (let x = 1; x < width - 1; x++) {
          const idx = row + x;
          const tl = gray[idx - width - 1];
          const tc = gray[idx - width];
          const tr = gray[idx - width + 1];
          const ml = gray[idx - 1];
          const mr = gray[idx + 1];
          const bl = gray[idx + width - 1];
          const bc = gray[idx + width];
          const br = gray[idx + width + 1];

          const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
          const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
          const mag = Math.hypot(gx, gy);

          if (mag >= cutoff) {
            const strength = Math.min(1, (mag - cutoff * 0.6) / (cutoff * 1.2 + 1));
            const outIdx = idx * 4;
            dst[outIdx] = stroke.r;
            dst[outIdx + 1] = stroke.g;
            dst[outIdx + 2] = stroke.b;
            dst[outIdx + 3] = Math.round(strength * 255);
          }
        }
      }

      ctx.putImageData(out, 0, 0);
    }
  }

  global.DrawOnWallImageProc = {
    rasterizeImage,
    processImageToCanvas,
  };
})(window);
