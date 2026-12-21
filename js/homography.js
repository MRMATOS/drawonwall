(function (global) {
  'use strict';

  /**
   * Solves an 8x8 linear system Ax = b via Gaussian elimination with partial pivoting.
   * Returns solution vector x (length 8) or null if singular.
   */
  function solveLinear8(A, b) {
    const n = 8;
    const M = new Array(n);
    for (let i = 0; i < n; i++) {
      M[i] = A[i].slice();
      M[i].push(b[i]);
    }

    for (let col = 0; col < n; col++) {
      let pivotRow = col;
      let maxAbs = Math.abs(M[col][col]);
      for (let row = col + 1; row < n; row++) {
        const v = Math.abs(M[row][col]);
        if (v > maxAbs) {
          maxAbs = v;
          pivotRow = row;
        }
      }
      if (maxAbs < 1e-12) return null;

      if (pivotRow !== col) {
        const tmp = M[col];
        M[col] = M[pivotRow];
        M[pivotRow] = tmp;
      }

      const pivot = M[col][col];
      for (let j = col; j <= n; j++) {
        M[col][j] /= pivot;
      }

      for (let row = 0; row < n; row++) {
        if (row === col) continue;
        const factor = M[row][col];
        if (factor === 0) continue;
        for (let j = col; j <= n; j++) {
          M[row][j] -= factor * M[col][j];
        }
      }
    }

    const x = new Array(n);
    for (let i = 0; i < n; i++) x[i] = M[i][n];
    return x;
  }

  /**
   * Computes a 3x3 planar homography H (row-major array of 9 numbers, H[8] = 1)
   * mapping 4 source points [{x,y}, ...] to 4 destination points [{x,y}, ...].
   */
  function computeHomography(src, dst) {
    const A = [];
    const b = [];
    for (let i = 0; i < 4; i++) {
      const sx = src[i].x;
      const sy = src[i].y;
      const dx = dst[i].x;
      const dy = dst[i].y;
      A.push([sx, sy, 1, 0, 0, 0, -dx * sx, -dx * sy]);
      b.push(dx);
      A.push([0, 0, 0, sx, sy, 1, -dy * sx, -dy * sy]);
      b.push(dy);
    }
    const h = solveLinear8(A, b);
    if (!h) return null;
    return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
  }

  /**
   * Converts a 3x3 row-major homography H into a CSS matrix3d(...) string.
   */
  function homographyToMatrix3d(H) {
    if (!H) return 'none';
    const [h00, h01, h02, h10, h11, h12, h20, h21, h22] = H;
    // Column-major 4x4 matrix
    const m = [
      h00, h10, 0, h20,
      h01, h11, 0, h21,
      0,   0,   1, 0,
      h02, h12, 0, h22,
    ];
    return 'matrix3d(' + m.map((v) => Number(v.toFixed(8))).join(',') + ')';
  }

  /**
   * Projects a point (x, y) using 3x3 row-major homography H.
   */
  function projectPoint(H, x, y) {
    if (!H) return { x, y };
    const w = H[6] * x + H[7] * y + H[8];
    if (Math.abs(w) < 1e-12) return { x: NaN, y: NaN };
    return {
      x: (H[0] * x + H[1] * y + H[2]) / w,
      y: (H[3] * x + H[4] * y + H[5]) / w,
    };
  }

  /**
   * Quick check whether 4 ordered corners (TL, TR, BR, BL) form a valid non-degenerate convex quad.
   */
  function isConvexQuad(pts) {
    if (!pts || pts.length !== 4) return false;
    let sign = 0;
    for (let i = 0; i < 4; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % 4];
      const c = pts[(i + 2) % 4];
      const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
      if (Math.abs(cross) < 1e-3) return false;
      const s = cross > 0 ? 1 : -1;
      if (sign === 0) sign = s;
      else if (s !== sign) return false;
    }
    return true;
  }

  const api = {
    computeHomography,
    homographyToMatrix3d,
    projectPoint,
    isConvexQuad,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    global.DrawOnWallHomography = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
