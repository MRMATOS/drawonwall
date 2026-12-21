(function () {
  'use strict';

  const cfg = window.DrawOnWallConfig;
  const homo = window.DrawOnWallHomography;
  const imgProc = window.DrawOnWallImageProc;

  const STORAGE_KEY = 'drawonwall_viewer_state_v1';
  const QUAD_W = 1000;
  const QUAD_H = 1000;

  // DOM refs
  const stageViewport = document.getElementById('stageViewport');
  const stageWorld = document.getElementById('stageWorld');
  const stageDemoBg = document.getElementById('stageDemoBg');
  const remoteVideo = document.getElementById('remoteVideo');
  const ghostCanvas = document.getElementById('ghostCanvas');
  const overlayPlane = document.getElementById('overlayPlane');
  const overlayCanvas = document.getElementById('overlayCanvas');
  const gridSvg = document.getElementById('gridSvg');
  const markersSvg = document.getElementById('markersSvg');
  const cornersLayer = document.getElementById('cornersLayer');
  const cornersPolygon = document.getElementById('cornersPolygon');
  const cornerHandles = Array.from(document.querySelectorAll('.corner-handle'));

  const viewerStatus = document.getElementById('viewerStatus');
  const viewerStatusText = document.getElementById('viewerStatusText');
  const modePanBtn = document.getElementById('modePanBtn');
  const modeCalibBtn = document.getElementById('modeCalibBtn');
  const modeMarkerBtn = document.getElementById('modeMarkerBtn');
  const lockBtn = document.getElementById('lockBtn');
  const fullscreenBtn = document.getElementById('fullscreenBtn');
  const zoomBadge = document.getElementById('zoomBadge');
  const modeHint = document.getElementById('modeHint');

  const dockPanel = document.getElementById('dockPanel');
  const collapseDockBtn = document.getElementById('collapseDockBtn');
  const tabButtons = Array.from(document.querySelectorAll('.tab-btn'));
  const tabPanes = Array.from(document.querySelectorAll('.tab-pane'));

  // Image controls
  const imageInput = document.getElementById('imageInput');
  const uploadBtnLabel = document.getElementById('uploadBtnLabel');
  const clearImageBtn = document.getElementById('clearImageBtn');
  const opacitySlider = document.getElementById('opacitySlider');
  const opacityVal = document.getElementById('opacityVal');
  const bgModeButtons = Array.from(document.querySelectorAll('[data-bgmode]'));
  const thresholdGroup = document.getElementById('thresholdGroup');
  const thresholdLabel = document.getElementById('thresholdLabel');
  const thresholdSlider = document.getElementById('thresholdSlider');
  const thresholdVal = document.getElementById('thresholdVal');
  const lineColorGroup = document.getElementById('lineColorGroup');
  const lineColorButtons = Array.from(document.querySelectorAll('[data-color]'));
  const flipImgHBtn = document.getElementById('flipImgHBtn');
  const flipImgVBtn = document.getElementById('flipImgVBtn');
  const rotateImgBtn = document.getElementById('rotateImgBtn');
  const fitModeBtn = document.getElementById('fitModeBtn');

  // Grid controls
  const gridEnabledEl = document.getElementById('gridEnabled');
  const gridCoordsEl = document.getElementById('gridCoords');
  const gridCrosshairEl = document.getElementById('gridCrosshair');
  const gridDiagonalsEl = document.getElementById('gridDiagonals');
  const gridColsSlider = document.getElementById('gridColsSlider');
  const gridColsVal = document.getElementById('gridColsVal');
  const gridRowsSlider = document.getElementById('gridRowsSlider');
  const gridRowsVal = document.getElementById('gridRowsVal');
  const gridOpacitySlider = document.getElementById('gridOpacitySlider');
  const gridOpacityVal = document.getElementById('gridOpacityVal');
  const gridColorButtons = Array.from(document.querySelectorAll('[data-gridcolor]'));

  // Calib & markers controls
  const resetCornersBtn = document.getElementById('resetCornersBtn');
  const matchAspectBtn = document.getElementById('matchAspectBtn');
  const mirrorVideoEl = document.getElementById('mirrorVideo');
  const markerCountEl = document.getElementById('markerCount');
  const undoMarkerBtn = document.getElementById('undoMarkerBtn');
  const clearMarkersBtn = document.getElementById('clearMarkersBtn');
  const captureGhostBtn = document.getElementById('captureGhostBtn');
  const clearGhostBtn = document.getElementById('clearGhostBtn');
  const ghostOpacityGroup = document.getElementById('ghostOpacityGroup');
  const ghostOpacitySlider = document.getElementById('ghostOpacitySlider');
  const ghostOpacityVal = document.getElementById('ghostOpacityVal');

  // Connection controls
  const activeCodeLabel = document.getElementById('activeCodeLabel');
  const reconnectBtn = document.getElementById('reconnectBtn');
  const changeCodeBtn = document.getElementById('changeCodeBtn');
  const resetZoomBtn = document.getElementById('resetZoomBtn');
  const demoModeBtn = document.getElementById('demoModeBtn');

  // Connect modal
  const connectOverlay = document.getElementById('connectOverlay');
  const connectForm = document.getElementById('connectForm');
  const codeInput = document.getElementById('codeInput');
  const connectError = document.getElementById('connectError');
  const startDemoBtn = document.getElementById('startDemoBtn');
  const toastEl = document.getElementById('toast');

  // Default state
  function defaultCorners() {
    return [
      { x: 0.16, y: 0.14 }, // TL
      { x: 0.84, y: 0.14 }, // TR
      { x: 0.84, y: 0.86 }, // BR
      { x: 0.16, y: 0.86 }, // BL
    ];
  }

  const state = {
    code: '',
    demo: false,
    mode: 'pan', // 'pan' | 'calib' | 'marker'
    locked: false,
    videoW: 1280,
    videoH: 720,
    view: { scale: 1, tx: 0, ty: 0 },
    opacity: 45,
    bgMode: 'none', // 'none' | 'white' | 'black' | 'edges'
    threshold: 210,
    lineColor: 'original',
    flipH: false,
    flipV: false,
    rotation: 0, // 0, 90, 180, 270
    fitContain: true,
    gridEnabled: true,
    gridCoords: true,
    gridCrosshair: true,
    gridDiagonals: false,
    gridCols: 6,
    gridRows: 6,
    gridOpacity: 75,
    gridColor: '#22d3ee',
    mirrorVideo: false,
    corners: defaultCorners(),
    markers: [], // [{ u, v }] in quad-space 0..1
  };

  let sourceImage = null; // rasterized image from image-proc.js
  let peer = null;
  let dataConn = null;
  let mediaCall = null;
  let currentH = null;
  let currentHInv = null;
  let toastTimer = null;
  let processRaf = null;

  // Load saved preferences (not the image itself)
  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      const keys = [
        'opacity', 'bgMode', 'threshold', 'lineColor',
        'flipH', 'flipV', 'rotation', 'fitContain',
        'gridEnabled', 'gridCoords', 'gridCrosshair', 'gridDiagonals',
        'gridCols', 'gridRows', 'gridOpacity', 'gridColor',
        'mirrorVideo', 'corners', 'markers',
      ];
      keys.forEach((k) => {
        if (saved[k] !== undefined) state[k] = saved[k];
      });
      if (!Array.isArray(state.corners) || state.corners.length !== 4) {
        state.corners = defaultCorners();
      }
      if (!Array.isArray(state.markers)) state.markers = [];
    } catch (_) {}
  }

  function saveState() {
    try {
      const payload = {
        opacity: state.opacity,
        bgMode: state.bgMode,
        threshold: state.threshold,
        lineColor: state.lineColor,
        flipH: state.flipH,
        flipV: state.flipV,
        rotation: state.rotation,
        fitContain: state.fitContain,
        gridEnabled: state.gridEnabled,
        gridCoords: state.gridCoords,
        gridCrosshair: state.gridCrosshair,
        gridDiagonals: state.gridDiagonals,
        gridCols: state.gridCols,
        gridRows: state.gridRows,
        gridOpacity: state.gridOpacity,
        gridColor: state.gridColor,
        mirrorVideo: state.mirrorVideo,
        corners: state.corners,
        markers: state.markers,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (_) {}
  }

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 2000);
  }

  function setStatus(s, text) {
    viewerStatus.dataset.state = s;
    viewerStatusText.textContent = text;
  }

  // Stage sizing & view transform
  function syncWorldSize() {
    stageWorld.style.width = `${state.videoW}px`;
    stageWorld.style.height = `${state.videoH}px`;
    overlayPlane.style.width = `${QUAD_W}px`;
    overlayPlane.style.height = `${QUAD_H}px`;
    gridSvg.setAttribute('viewBox', `0 0 ${QUAD_W} ${QUAD_H}`);
    markersSvg.setAttribute('viewBox', `0 0 ${state.videoW} ${state.videoH}`);
    renderOverlayGeometry();
  }

  function fitView() {
    const vw = stageViewport.clientWidth || window.innerWidth;
    const vh = stageViewport.clientHeight || window.innerHeight;
    const scale = Math.min(vw / state.videoW, vh / state.videoH);
    state.view.scale = scale;
    state.view.tx = (vw - state.videoW * scale) / 2;
    state.view.ty = (vh - state.videoH * scale) / 2;
    applyViewTransform();
  }

  function applyViewTransform() {
    const { scale, tx, ty } = state.view;
    stageWorld.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${scale})`;
    zoomBadge.textContent = `${scale.toFixed(1)}×`;
    zoomBadge.classList.toggle('hidden', Math.abs(scale - fitScale()) < 0.05);
    // Keep corner handle hit size comfortable regardless of zoom
    const inv = Math.max(0.45, Math.min(1.8, 1 / Math.max(scale, 0.25)));
    cornerHandles.forEach((h) => {
      h.style.setProperty('width', `${Math.round(52 * inv)}px`);
      h.style.setProperty('height', `${Math.round(52 * inv)}px`);
      h.style.setProperty('margin-left', `${Math.round(-26 * inv)}px`);
      h.style.setProperty('margin-top', `${Math.round(-26 * inv)}px`);
    });
  }

  function fitScale() {
    const vw = stageViewport.clientWidth || window.innerWidth;
    const vh = stageViewport.clientHeight || window.innerHeight;
    return Math.min(vw / state.videoW, vh / state.videoH);
  }

  function clientToWorld(clientX, clientY) {
    const rect = stageViewport.getBoundingClientRect();
    const x = (clientX - rect.left - state.view.tx) / state.view.scale;
    const y = (clientY - rect.top - state.view.ty) / state.view.scale;
    return { x, y };
  }

  // Homography & geometry rendering
  function renderOverlayGeometry() {
    const dst = state.corners.map((c) => ({ x: c.x * state.videoW, y: c.y * state.videoH }));
    const src = [
      { x: 0, y: 0 },
      { x: QUAD_W, y: 0 },
      { x: QUAD_W, y: QUAD_H },
      { x: 0, y: QUAD_H },
    ];

    currentH = homo.computeHomography(src, dst);
    currentHInv = homo.computeHomography(dst, [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ]);

    if (currentH) {
      overlayPlane.style.transform = homo.homographyToMatrix3d(currentH);
    }

    // Update corner handle positions + polygon outline
    const polyPts = dst.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    cornersPolygon.setAttribute('points', polyPts);
    cornerHandles.forEach((el, idx) => {
      el.style.left = `${dst[idx].x}px`;
      el.style.top = `${dst[idx].y}px`;
    });

    renderMarkers();
    applyImageVisuals();
  }

  function colLabel(idx) {
    let n = idx;
    let out = '';
    do {
      out = String.fromCharCode(65 + (n % 26)) + out;
      n = Math.floor(n / 26) - 1;
    } while (n >= 0);
    return out;
  }

  function renderGrid() {
    if (!state.gridEnabled) {
      gridSvg.innerHTML = '';
      return;
    }

    const cols = Math.max(1, Number(state.gridCols));
    const rows = Math.max(1, Number(state.gridRows));
    const color = state.gridColor;
    const op = state.gridOpacity / 100;
    const parts = [];

    parts.push(`<g opacity="${op}" fill="none" stroke="${color}">`);
    // Outer frame
    parts.push(`<rect x="0" y="0" width="${QUAD_W}" height="${QUAD_H}" stroke-width="4"/>`);

    // Inner grid lines
    for (let c = 1; c < cols; c++) {
      const x = (c / cols) * QUAD_W;
      parts.push(`<line x1="${x}" y1="0" x2="${x}" y2="${QUAD_H}" stroke-width="2" stroke-opacity="0.8"/>`);
    }
    for (let r = 1; r < rows; r++) {
      const y = (r / rows) * QUAD_H;
      parts.push(`<line x1="0" y1="${y}" x2="${QUAD_W}" y2="${y}" stroke-width="2" stroke-opacity="0.8"/>`);
    }

    // Diagonals
    if (state.gridDiagonals) {
      parts.push(`<line x1="0" y1="0" x2="${QUAD_W}" y2="${QUAD_H}" stroke-width="2.5" stroke-dasharray="14 10" stroke-opacity="0.85"/>`);
      parts.push(`<line x1="${QUAD_W}" y1="0" x2="0" y2="${QUAD_H}" stroke-width="2.5" stroke-dasharray="14 10" stroke-opacity="0.85"/>`);
    }

    // Center crosshair
    if (state.gridCrosshair) {
      parts.push(`<line x1="${QUAD_W / 2}" y1="0" x2="${QUAD_W / 2}" y2="${QUAD_H}" stroke-width="4" stroke-dasharray="18 10"/>`);
      parts.push(`<line x1="0" y1="${QUAD_H / 2}" x2="${QUAD_W}" y2="${QUAD_H / 2}" stroke-width="4" stroke-dasharray="18 10"/>`);
      parts.push(`<circle cx="${QUAD_W / 2}" cy="${QUAD_H / 2}" r="16" stroke-width="3.5"/>`);
    }
    parts.push('</g>');

    // Cell coordinates (A1, B2...)
    if (state.gridCoords) {
      const fontSize = Math.max(16, Math.min(34, Math.floor(Math.min(QUAD_W / cols, QUAD_H / rows) * 0.22)));
      parts.push(`<g opacity="${Math.min(1, op + 0.12)}" font-family="ui-monospace, monospace" font-weight="700" font-size="${fontSize}" fill="${color}" stroke="#000" stroke-width="3" paint-order="stroke fill">`);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = (c / cols) * QUAD_W + 8;
          const y = (r / rows) * QUAD_H + fontSize + 6;
          parts.push(`<text x="${x}" y="${y}">${colLabel(c)}${r + 1}</text>`);
        }
      }
      parts.push('</g>');
    }

    gridSvg.innerHTML = parts.join('');
  }

  function renderMarkers() {
    markerCountEl.textContent = String(state.markers.length);
    if (!state.markers.length || !currentH) {
      markersSvg.innerHTML = '';
      return;
    }

    const r = Math.max(8, Math.min(16, Math.min(state.videoW, state.videoH) * 0.015));
    const fontSize = Math.round(r * 1.15);
    const parts = [];

    state.markers.forEach((m, i) => {
      const pt = homo.projectPoint(currentH, m.u * QUAD_W, m.v * QUAD_H);
      if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) return;
      parts.push(
        `<g transform="translate(${pt.x.toFixed(1)}, ${pt.y.toFixed(1)})">` +
        `<circle r="${r + 4}" fill="none" stroke="#facc15" stroke-width="2" opacity="0.85"/>` +
        `<circle r="${r}" fill="#0a0b0e" fill-opacity="0.72" stroke="#ffffff" stroke-width="2"/>` +
        `<line x1="${-r * 0.5}" y1="0" x2="${r * 0.5}" y2="0" stroke="#facc15" stroke-width="1.5"/>` +
        `<line x1="0" y1="${-r * 0.5}" x2="0" y2="${r * 0.5}" stroke="#facc15" stroke-width="1.5"/>` +
        `<text x="${r + 7}" y="${fontSize * 0.35}" font-family="ui-monospace, monospace" font-weight="800" font-size="${fontSize}" fill="#facc15" stroke="#000" stroke-width="3.5" paint-order="stroke fill">${i + 1}</text>` +
        `</g>`
      );
    });

    markersSvg.innerHTML = parts.join('');
  }

  // Image overlay transforms & processing
  function getQuadAspect() {
    const pts = state.corners.map((c) => ({ x: c.x * state.videoW, y: c.y * state.videoH }));
    const topW = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    const botW = Math.hypot(pts[2].x - pts[3].x, pts[2].y - pts[3].y);
    const leftH = Math.hypot(pts[3].x - pts[0].x, pts[3].y - pts[0].y);
    const rightH = Math.hypot(pts[2].x - pts[1].x, pts[2].y - pts[1].y);
    const avgW = (topW + botW) / 2;
    const avgH = Math.max(1, (leftH + rightH) / 2);
    return avgW / avgH;
  }

  function applyImageVisuals() {
    overlayCanvas.style.opacity = String(state.opacity / 100);
    overlayCanvas.style.objectFit = 'fill';

    const sx = state.flipH ? -1 : 1;
    const sy = state.flipV ? -1 : 1;
    const rot = state.rotation % 360;
    const isRotated = (rot % 180) !== 0;

    if (sourceImage && state.fitContain) {
      const quadAspect = getQuadAspect();
      const imgAspect = isRotated ? (1 / sourceImage.aspect) : sourceImage.aspect;
      // Box dimensions in % of quad (representing the rotated visible footprint)
      let boxW = 100;
      let boxH = 100;
      if (imgAspect > quadAspect) {
        boxH = (quadAspect / imgAspect) * 100;
      } else {
        boxW = (imgAspect / quadAspect) * 100;
      }
      // When rotated 90/270 deg, CSS width/height are pre-rotation, so swap them
      const cssW = isRotated ? boxH : boxW;
      const cssH = isRotated ? boxW : boxH;
      overlayCanvas.style.width = `${cssW}%`;
      overlayCanvas.style.height = `${cssH}%`;
      overlayCanvas.style.left = `${(100 - cssW) / 2}%`;
      overlayCanvas.style.top = `${(100 - cssH) / 2}%`;
      overlayCanvas.style.right = 'auto';
      overlayCanvas.style.bottom = 'auto';
    } else {
      overlayCanvas.style.width = '100%';
      overlayCanvas.style.height = '100%';
      overlayCanvas.style.left = '0';
      overlayCanvas.style.top = '0';
      overlayCanvas.style.right = '0';
      overlayCanvas.style.bottom = '0';
    }

    overlayCanvas.style.transform = `scale(${sx}, ${sy}) rotate(${rot}deg)`;

    fitModeBtn.textContent = state.fitContain ? 'Ajuste: Proporção' : 'Ajuste: Preencher';
    flipImgHBtn.classList.toggle('is-active', state.flipH);
    flipImgVBtn.classList.toggle('is-active', state.flipV);
    remoteVideo.classList.toggle('is-mirrored', state.mirrorVideo);
    ghostCanvas.classList.toggle('is-mirrored', state.mirrorVideo);
  }

  function scheduleProcessImage() {
    if (!sourceImage) return;
    if (processRaf) cancelAnimationFrame(processRaf);
    processRaf = requestAnimationFrame(() => {
      processRaf = null;
      imgProc.processImageToCanvas(sourceImage, overlayCanvas, {
        mode: state.bgMode,
        threshold: state.threshold,
        lineColor: state.lineColor,
      });
    });
  }

  function matchCornersToImageAspect() {
    if (!sourceImage) {
      toast('Suba uma imagem primeiro.');
      return;
    }
    const isRotated = (state.rotation % 180) !== 0;
    const imgAspect = isRotated ? (1 / sourceImage.aspect) : sourceImage.aspect;
    const vidAspect = state.videoW / state.videoH;

    // Fit nicely within 72% of the video frame
    let w = 0.72;
    let h = (w * vidAspect) / imgAspect;
    if (h > 0.76) {
      h = 0.76;
      w = (h * imgAspect) / vidAspect;
    }
    const cx = 0.5;
    const cy = 0.5;
    state.corners = [
      { x: cx - w / 2, y: cy - h / 2 },
      { x: cx + w / 2, y: cy - h / 2 },
      { x: cx + w / 2, y: cy + h / 2 },
      { x: cx - w / 2, y: cy + h / 2 },
    ];
    renderOverlayGeometry();
    saveState();
    toast('Cantos ajustados à proporção da imagem.');
  }

  // Sync UI controls to state
  function syncControlsUI() {
    opacitySlider.value = String(state.opacity);
    opacityVal.textContent = `${state.opacity}%`;

    bgModeButtons.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.bgmode === state.bgMode);
    });
    const showProc = state.bgMode !== 'none';
    thresholdGroup.classList.toggle('hidden', !showProc);
    lineColorGroup.classList.toggle('hidden', !showProc);
    thresholdSlider.value = String(state.threshold);
    thresholdVal.textContent = String(state.threshold);
    thresholdLabel.textContent =
      state.bgMode === 'edges' ? 'Sensibilidade do contorno' :
      state.bgMode === 'black' ? 'Sensibilidade do preto' :
      'Sensibilidade do branco';

    lineColorButtons.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.color === state.lineColor);
    });

    gridEnabledEl.checked = state.gridEnabled;
    gridCoordsEl.checked = state.gridCoords;
    gridCrosshairEl.checked = state.gridCrosshair;
    gridDiagonalsEl.checked = state.gridDiagonals;
    gridColsSlider.value = String(state.gridCols);
    gridColsVal.textContent = String(state.gridCols);
    gridRowsSlider.value = String(state.gridRows);
    gridRowsVal.textContent = String(state.gridRows);
    gridOpacitySlider.value = String(state.gridOpacity);
    gridOpacityVal.textContent = `${state.gridOpacity}%`;
    gridColorButtons.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.gridcolor === state.gridColor);
    });

    mirrorVideoEl.checked = state.mirrorVideo;
    applyImageVisuals();
    renderGrid();
    updateModeUI();
  }

  function updateModeUI() {
    modePanBtn.classList.toggle('is-active', state.mode === 'pan');
    modeCalibBtn.classList.toggle('is-active', state.mode === 'calib');
    modeMarkerBtn.classList.toggle('is-active', state.mode === 'marker');

    lockBtn.classList.toggle('is-locked', state.locked);
    lockBtn.setAttribute('aria-pressed', String(state.locked));
    lockBtn.textContent = state.locked ? 'Travado' : 'Travar';

    const showCorners = state.mode === 'calib' && !state.locked;
    cornersLayer.classList.toggle('hidden', !showCorners);

    if (state.locked && state.mode !== 'pan') {
      modeHint.textContent = 'Travado — destrave para mover cantos ou pontos.';
      modeHint.classList.remove('hidden');
    } else if (state.mode === 'calib') {
      modeHint.textContent = 'Arraste os cantos 1–4 até as fitas na parede.';
      modeHint.classList.remove('hidden');
    } else if (state.mode === 'marker') {
      modeHint.textContent = 'Toque para adicionar ponto (ou toque em cima para remover).';
      modeHint.classList.remove('hidden');
    } else {
      modeHint.classList.add('hidden');
    }
  }

  function setMode(nextMode) {
    if (state.locked && nextMode !== 'pan') {
      toast('Destrave primeiro para editar.');
      return;
    }
    state.mode = nextMode;
    updateModeUI();
  }

  // Pointer interactions: pan + pinch zoom + marker placement
  const activePointers = new Map();
  let lastPinchDist = null;
  let lastPinchCenter = null;
  let tapCandidate = null;

  stageViewport.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.corner-handle')) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    stageViewport.setPointerCapture(e.pointerId);

    if (activePointers.size === 1) {
      tapCandidate = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
      lastPinchDist = null;
      lastPinchCenter = null;
    } else if (activePointers.size === 2) {
      tapCandidate = null;
      const pts = Array.from(activePointers.values());
      lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      lastPinchCenter = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
    }
  });

  stageViewport.addEventListener('pointermove', (e) => {
    if (!activePointers.has(e.pointerId)) return;
    const prev = activePointers.get(e.pointerId);
    const curr = { x: e.clientX, y: e.clientY };
    activePointers.set(e.pointerId, curr);

    if (tapCandidate && tapCandidate.id === e.pointerId) {
      if (Math.hypot(curr.x - tapCandidate.x, curr.y - tapCandidate.y) > 8) {
        tapCandidate.moved = true;
      }
    }

    if (activePointers.size === 1) {
      state.view.tx += curr.x - prev.x;
      state.view.ty += curr.y - prev.y;
      applyViewTransform();
    } else if (activePointers.size === 2) {
      const pts = Array.from(activePointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const center = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      if (lastPinchDist && dist > 10) {
        const rect = stageViewport.getBoundingClientRect();
        const cx = center.x - rect.left;
        const cy = center.y - rect.top;
        const ratio = dist / lastPinchDist;
        const nextScale = Math.max(0.4, Math.min(8, state.view.scale * ratio));
        const applied = nextScale / state.view.scale;
        state.view.tx = cx - (cx - state.view.tx) * applied + (center.x - lastPinchCenter.x);
        state.view.ty = cy - (cy - state.view.ty) * applied + (center.y - lastPinchCenter.y);
        state.view.scale = nextScale;
        applyViewTransform();
      }
      lastPinchDist = dist;
      lastPinchCenter = center;
    }
  });

  const endPointer = (e) => {
    if (tapCandidate && tapCandidate.id === e.pointerId && !tapCandidate.moved) {
      if (state.mode === 'marker' && !state.locked && currentHInv && currentH) {
        handleMarkerTap(e.clientX, e.clientY);
      }
    }
    activePointers.delete(e.pointerId);
    if (activePointers.size < 2) {
      lastPinchDist = null;
      lastPinchCenter = null;
    }
    if (activePointers.size === 0) {
      tapCandidate = null;
    }
  };
  stageViewport.addEventListener('pointerup', endPointer);
  stageViewport.addEventListener('pointercancel', endPointer);

  // Mouse wheel zoom (desktop testing)
  stageViewport.addEventListener('wheel', (e) => {
    e.preventDefault();
    const rect = stageViewport.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const nextScale = Math.max(0.4, Math.min(8, state.view.scale * factor));
    const applied = nextScale / state.view.scale;
    state.view.tx = cx - (cx - state.view.tx) * applied;
    state.view.ty = cy - (cy - state.view.ty) * applied;
    state.view.scale = nextScale;
    applyViewTransform();
  }, { passive: false });

  function handleMarkerTap(clientX, clientY) {
    const w = clientToWorld(clientX, clientY);
    const hitRadius = Math.max(18, 26 / state.view.scale);
    // Check if tapping an existing marker to remove it
    for (let i = state.markers.length - 1; i >= 0; i--) {
      const m = state.markers[i];
      const pt = homo.projectPoint(currentH, m.u * QUAD_W, m.v * QUAD_H);
      if (Math.hypot(pt.x - w.x, pt.y - w.y) <= hitRadius) {
        state.markers.splice(i, 1);
        renderMarkers();
        saveState();
        toast('Ponto removido.');
        return;
      }
    }
    const q = homo.projectPoint(currentHInv, w.x, w.y);
    if (!Number.isFinite(q.x) || !Number.isFinite(q.y)) return;
    state.markers.push({ u: q.x, v: q.y });
    renderMarkers();
    saveState();
  }

  // Corner handle dragging (supports S Pen & touch precisely)
  cornerHandles.forEach((handle) => {
    const idx = Number(handle.dataset.corner);
    let dragging = false;

    handle.addEventListener('pointerdown', (e) => {
      if (state.locked) return;
      e.stopPropagation();
      dragging = true;
      handle.classList.add('is-dragging');
      handle.setPointerCapture(e.pointerId);
    });

    handle.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      e.stopPropagation();
      const w = clientToWorld(e.clientX, e.clientY);
      const nx = Math.max(-0.2, Math.min(1.2, w.x / state.videoW));
      const ny = Math.max(-0.2, Math.min(1.2, w.y / state.videoH));

      const next = state.corners.map((c, i) => (i === idx ? { x: nx, y: ny } : c));
      if (homo.isConvexQuad(next)) {
        state.corners = next;
        renderOverlayGeometry();
      }
    });

    const stopDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      handle.classList.remove('is-dragging');
      e.stopPropagation();
      saveState();
    };
    handle.addEventListener('pointerup', stopDrag);
    handle.addEventListener('pointercancel', stopDrag);
  });

  // Top bar buttons
  modePanBtn.addEventListener('click', () => setMode('pan'));
  modeCalibBtn.addEventListener('click', () => setMode('calib'));
  modeMarkerBtn.addEventListener('click', () => setMode('marker'));
  lockBtn.addEventListener('click', () => {
    state.locked = !state.locked;
    if (state.locked) state.mode = 'pan';
    updateModeUI();
    toast(state.locked ? 'Overlay travado.' : 'Overlay liberado.');
  });

  fullscreenBtn.addEventListener('click', async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        fullscreenBtn.textContent = 'Sair';
      } else {
        await document.exitFullscreen();
        fullscreenBtn.textContent = 'Tela cheia';
      }
    } catch (_) {
      toast('Tela cheia não suportada aqui.');
    }
  });

  // Tabs & collapse
  tabButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tab;
      tabButtons.forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', String(active));
      });
      tabPanes.forEach((p) => p.classList.toggle('is-active', p.dataset.pane === target));
      if (dockPanel.classList.contains('is-collapsed')) {
        dockPanel.classList.remove('is-collapsed');
        collapseDockBtn.setAttribute('aria-expanded', 'true');
      }
    });
  });

  collapseDockBtn.addEventListener('click', () => {
    const collapsed = dockPanel.classList.toggle('is-collapsed');
    collapseDockBtn.setAttribute('aria-expanded', String(!collapsed));
    collapseDockBtn.style.transform = collapsed ? 'rotate(180deg)' : '';
  });

  // Image controls
  imageInput.addEventListener('change', () => {
    const file = imageInput.files && imageInput.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        sourceImage = imgProc.rasterizeImage(img);
        uploadBtnLabel.textContent = 'Trocar imagem';
        clearImageBtn.classList.remove('hidden');
        scheduleProcessImage();
        applyImageVisuals();
        toast('Imagem carregada!');
      };
      img.onerror = () => toast('Não foi possível abrir essa imagem.');
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });

  clearImageBtn.addEventListener('click', () => {
    sourceImage = null;
    imageInput.value = '';
    const ctx = overlayCanvas.getContext('2d');
    ctx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
    uploadBtnLabel.textContent = 'Escolher imagem';
    clearImageBtn.classList.add('hidden');
    toast('Imagem removida.');
  });

  opacitySlider.addEventListener('input', () => {
    state.opacity = Number(opacitySlider.value);
    opacityVal.textContent = `${state.opacity}%`;
    overlayCanvas.style.opacity = String(state.opacity / 100);
    saveState();
  });

  bgModeButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.bgMode = btn.dataset.bgmode;
      if (state.bgMode === 'edges' && state.lineColor === 'original') {
        state.lineColor = '#22d3ee';
      }
      if (state.bgMode === 'white' && state.threshold < 120) {
        state.threshold = 210;
      }
      syncControlsUI();
      scheduleProcessImage();
      saveState();
    });
  });

  thresholdSlider.addEventListener('input', () => {
    state.threshold = Number(thresholdSlider.value);
    thresholdVal.textContent = String(state.threshold);
    scheduleProcessImage();
    saveState();
  });

  lineColorButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.lineColor = btn.dataset.color;
      lineColorButtons.forEach((b) => b.classList.toggle('is-active', b === btn));
      scheduleProcessImage();
      saveState();
    });
  });

  flipImgHBtn.addEventListener('click', () => {
    state.flipH = !state.flipH;
    applyImageVisuals();
    saveState();
  });

  flipImgVBtn.addEventListener('click', () => {
    state.flipV = !state.flipV;
    applyImageVisuals();
    saveState();
  });

  rotateImgBtn.addEventListener('click', () => {
    state.rotation = (state.rotation + 90) % 360;
    applyImageVisuals();
    saveState();
  });

  fitModeBtn.addEventListener('click', () => {
    state.fitContain = !state.fitContain;
    applyImageVisuals();
    saveState();
  });

  // Grid controls
  [gridEnabledEl, gridCoordsEl, gridCrosshairEl, gridDiagonalsEl].forEach((el) => {
    el.addEventListener('change', () => {
      state.gridEnabled = gridEnabledEl.checked;
      state.gridCoords = gridCoordsEl.checked;
      state.gridCrosshair = gridCrosshairEl.checked;
      state.gridDiagonals = gridDiagonalsEl.checked;
      renderGrid();
      saveState();
    });
  });

  gridColsSlider.addEventListener('input', () => {
    state.gridCols = Number(gridColsSlider.value);
    gridColsVal.textContent = String(state.gridCols);
    renderGrid();
    saveState();
  });

  gridRowsSlider.addEventListener('input', () => {
    state.gridRows = Number(gridRowsSlider.value);
    gridRowsVal.textContent = String(state.gridRows);
    renderGrid();
    saveState();
  });

  gridOpacitySlider.addEventListener('input', () => {
    state.gridOpacity = Number(gridOpacitySlider.value);
    gridOpacityVal.textContent = `${state.gridOpacity}%`;
    renderGrid();
    saveState();
  });

  gridColorButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.gridColor = btn.dataset.gridcolor;
      gridColorButtons.forEach((b) => b.classList.toggle('is-active', b === btn));
      renderGrid();
      saveState();
    });
  });

  // Calibration & markers controls
  resetCornersBtn.addEventListener('click', () => {
    state.corners = defaultCorners();
    renderOverlayGeometry();
    saveState();
    toast('Cantos resetados.');
  });

  matchAspectBtn.addEventListener('click', matchCornersToImageAspect);

  mirrorVideoEl.addEventListener('change', () => {
    state.mirrorVideo = mirrorVideoEl.checked;
    applyImageVisuals();
    saveState();
  });

  undoMarkerBtn.addEventListener('click', () => {
    if (!state.markers.length) return;
    state.markers.pop();
    renderMarkers();
    saveState();
  });

  clearMarkersBtn.addEventListener('click', () => {
    state.markers = [];
    renderMarkers();
    saveState();
    toast('Pontos limpos.');
  });

  // Tripod bump detector (difference snapshot)
  captureGhostBtn.addEventListener('click', () => {
    if (state.demo || !remoteVideo.videoWidth) {
      toast('Disponível com a câmera ao vivo.');
      return;
    }
    ghostCanvas.width = remoteVideo.videoWidth;
    ghostCanvas.height = remoteVideo.videoHeight;
    const ctx = ghostCanvas.getContext('2d');
    ctx.drawImage(remoteVideo, 0, 0, ghostCanvas.width, ghostCanvas.height);
    ghostCanvas.classList.remove('hidden');
    clearGhostBtn.classList.remove('hidden');
    ghostOpacityGroup.classList.remove('hidden');
    ghostOpacitySlider.value = '80';
    ghostOpacityVal.textContent = '80%';
    ghostCanvas.style.opacity = '0.8';
    toast('Referência salva! Parede preta = tripé parado.');
  });

  ghostOpacitySlider.addEventListener('input', () => {
    const val = Number(ghostOpacitySlider.value);
    ghostOpacityVal.textContent = `${val}%`;
    ghostCanvas.style.opacity = String(val / 100);
  });

  clearGhostBtn.addEventListener('click', () => {
    ghostCanvas.classList.add('hidden');
    clearGhostBtn.classList.add('hidden');
    ghostOpacityGroup.classList.add('hidden');
    ghostCanvas.style.opacity = '0';
  });

  // Connection controls
  resetZoomBtn.addEventListener('click', fitView);

  function startDemoMode() {
    state.demo = true;
    connectOverlay.classList.add('hidden');
    stageDemoBg.classList.remove('hidden');
    remoteVideo.classList.add('hidden');
    state.videoW = 1280;
    state.videoH = 720;
    syncWorldSize();
    fitView();
    setStatus('demo', 'Modo Demo');
    activeCodeLabel.textContent = 'DEMO';
    toast('Modo demo ativo — teste imagem, fundo e cantos!');
  }

  startDemoBtn.addEventListener('click', startDemoMode);
  demoModeBtn.addEventListener('click', () => {
    cleanupPeer();
    startDemoMode();
  });

  function cleanupPeer() {
    if (mediaCall) { try { mediaCall.close(); } catch (_) {} mediaCall = null; }
    if (dataConn) { try { dataConn.close(); } catch (_) {} dataConn = null; }
    if (peer) { try { peer.destroy(); } catch (_) {} peer = null; }
  }

  function connectToCamera(rawCode) {
    const code = cfg.sanitizeCode(rawCode);
    if (code.length !== 4) {
      connectError.textContent = 'Digite os 4 caracteres exibidos no celular da câmera.';
      return;
    }

    connectError.textContent = '';
    state.code = code;
    state.demo = false;
    activeCodeLabel.textContent = code;
    stageDemoBg.classList.add('hidden');
    remoteVideo.classList.remove('hidden');
    setStatus('connecting', `Conectando ${code}…`);
    cleanupPeer();

    peer = new window.Peer(cfg.viewerPeerId(), cfg.createPeerOptions());

    peer.on('open', () => {
      const targetId = cfg.cameraPeerId(code);
      dataConn = peer.connect(targetId, { reliable: true });

      dataConn.on('open', () => {
        setStatus('connecting', 'Aguardando vídeo…');
      });

      dataConn.on('error', (err) => {
        connectError.textContent = 'Não encontrou a câmera ' + code + '. Verifique se ela está aberta.';
        setStatus('error', 'Falha ao conectar');
        console.warn('dataConn error', err);
      });

      dataConn.on('close', () => {
        if (!state.demo) {
          setStatus('waiting', 'Câmera desconectou');
        }
      });
    });

    peer.on('call', (call) => {
      mediaCall = call;
      call.answer(); // receive-only

      call.on('stream', (stream) => {
        remoteVideo.srcObject = stream;
        remoteVideo.play().catch(() => {});
        connectOverlay.classList.add('hidden');
        setStatus('live', 'Ao vivo');
        toast('Conectado ao vivo!');
      });

      call.on('close', () => {
        if (!state.demo) setStatus('waiting', 'Transmissão encerrada');
      });

      call.on('error', () => {
        if (!state.demo) setStatus('error', 'Erro no vídeo');
      });
    });

    peer.on('error', (err) => {
      if (err && err.type === 'peer-unavailable') {
        connectError.textContent = `Câmera "${code}" não encontrada. Confirme o código na tela do iPhone.`;
        setStatus('error', 'Não encontrada');
      } else {
        connectError.textContent = 'Erro de conexão: ' + (err.message || err.type);
        setStatus('error', 'Erro WebRTC');
      }
      connectOverlay.classList.remove('hidden');
    });
  }

  remoteVideo.addEventListener('loadedmetadata', () => {
    if (remoteVideo.videoWidth && remoteVideo.videoHeight) {
      state.videoW = remoteVideo.videoWidth;
      state.videoH = remoteVideo.videoHeight;
      syncWorldSize();
      fitView();
    }
  });

  connectForm.addEventListener('submit', (e) => {
    e.preventDefault();
    connectToCamera(codeInput.value);
  });

  codeInput.addEventListener('input', () => {
    codeInput.value = cfg.sanitizeCode(codeInput.value);
  });

  reconnectBtn.addEventListener('click', () => {
    if (state.code) {
      if (dataConn && dataConn.open) {
        dataConn.send({ type: 'request-stream' });
        toast('Re-solicitando vídeo…');
      } else {
        connectToCamera(state.code);
      }
    } else {
      connectOverlay.classList.remove('hidden');
    }
  });

  changeCodeBtn.addEventListener('click', () => {
    cleanupPeer();
    connectError.textContent = '';
    codeInput.value = state.code || '';
    connectOverlay.classList.remove('hidden');
  });

  window.addEventListener('resize', () => {
    fitView();
  });

  // Boot
  cfg.initRangeFallbacks();
  loadState();
  syncWorldSize();
  fitView();
  syncControlsUI();

  const urlCode = new URLSearchParams(window.location.search).get('code');
  if (urlCode) {
    const clean = cfg.sanitizeCode(urlCode);
    codeInput.value = clean;
    if (clean.length === 4) {
      connectToCamera(clean);
    }
  }
})();
