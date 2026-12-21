(function (global) {
  'use strict';

  const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const PEER_PREFIX = 'drawonwall-mrmatos-v1-';

  function generateCode(length = 4) {
    const bytes = new Uint8Array(length);
    if (global.crypto && global.crypto.getRandomValues) {
      global.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < length; i++) {
        bytes[i] = Math.floor(Math.random() * 256);
      }
    }
    let out = '';
    for (let i = 0; i < length; i++) {
      out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    }
    return out;
  }

  function sanitizeCode(raw) {
    return String(raw || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 4);
  }

  function cameraPeerId(code) {
    return PEER_PREFIX + 'cam-' + sanitizeCode(code);
  }

  function viewerPeerId() {
    return PEER_PREFIX + 'view-' + generateCode(6) + '-' + Date.now().toString(36).slice(-4);
  }

  function buildViewerUrl(code) {
    const url = new URL('viewer.html', global.location.href);
    url.searchParams.set('code', sanitizeCode(code));
    return url.toString();
  }

  function createPeerOptions() {
    return {
      debug: 1,
      config: {
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' },
        ],
      },
    };
  }

  // Fallback range progress CSS variable for browsers without accent-color support
  function initRangeFallbacks() {
    if (typeof CSS !== 'undefined' && CSS.supports && CSS.supports('accent-color', '#22d3ee')) {
      return;
    }
    const update = (el) => {
      const min = parseFloat(el.min || '0');
      const max = parseFloat(el.max || '100');
      const val = parseFloat(el.value || '0');
      const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
      el.style.setProperty('--progress', `${pct}%`);
    };
    document.querySelectorAll('input[type="range"]').forEach((el) => {
      update(el);
      el.addEventListener('input', () => update(el));
    });
  }

  global.DrawOnWallConfig = {
    generateCode,
    sanitizeCode,
    cameraPeerId,
    viewerPeerId,
    buildViewerUrl,
    createPeerOptions,
    initRangeFallbacks,
  };
})(window);
