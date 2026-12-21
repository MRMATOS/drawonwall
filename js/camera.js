(function () {
  'use strict';

  const cfg = window.DrawOnWallConfig;

  const previewEl = document.getElementById('cameraPreview');
  const statusEl = document.getElementById('cameraStatus');
  const statusTextEl = document.getElementById('cameraStatusText');
  const codeDisplayEl = document.getElementById('roomCodeDisplay');
  const qrBoxEl = document.getElementById('qrBox');
  const cameraSelectEl = document.getElementById('cameraSelect');
  const resolutionSelectEl = document.getElementById('resolutionSelect');
  const cameraErrorEl = document.getElementById('cameraError');
  const dimScreenBtn = document.getElementById('dimScreenBtn');
  const dimOverlay = document.getElementById('dimOverlay');

  const CODE_KEY = 'drawonwall_cam_code';
  let roomCode = sessionStorage.getItem(CODE_KEY);
  if (!roomCode || roomCode.length !== 4) {
    roomCode = cfg.generateCode(4);
    sessionStorage.setItem(CODE_KEY, roomCode);
  }

  let localStream = null;
  let peer = null;
  let activeCall = null;
  let activeConn = null;
  let wakeLock = null;
  let camerasLoaded = false;

  function setStatus(state, text) {
    statusEl.dataset.state = state;
    statusTextEl.textContent = text;
  }

  function showError(msg) {
    if (!msg) {
      cameraErrorEl.textContent = '';
      cameraErrorEl.classList.add('hidden');
      return;
    }
    cameraErrorEl.textContent = msg;
    cameraErrorEl.classList.remove('hidden');
  }

  function renderQR(code) {
    const url = cfg.buildViewerUrl(code);
    codeDisplayEl.textContent = code;
    try {
      const qr = window.qrcode(0, 'M');
      qr.addData(url);
      qr.make();
      qrBoxEl.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
    } catch (err) {
      qrBoxEl.textContent = url;
    }
  }

  async function requestWakeLock() {
    if (!('wakeLock' in navigator)) return;
    try {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => {
        wakeLock = null;
      });
    } catch (_) {
      // Ignored if browser denies wake lock (e.g., low power mode)
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !wakeLock) {
      requestWakeLock();
    }
  });

  function resolutionConstraint() {
    const val = Number(resolutionSelectEl.value || 1080);
    if (val >= 1440) return { width: { ideal: 2560 }, height: { ideal: 1440 } };
    if (val <= 720) return { width: { ideal: 1280 }, height: { ideal: 720 } };
    return { width: { ideal: 1920 }, height: { ideal: 1080 } };
  }

  function pickPreferredBackCamera(devices) {
    const back = devices.filter((d) => /back|rear|traseir|ambiente|environment/i.test(d.label));
    const pool = back.length ? back : devices;
    const main = pool.find((d) => !/ultra|0\.5|tele|macro|front|frontal/i.test(d.label));
    return main || pool[0] || null;
  }

  async function loadCameraList(currentDeviceId) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
    const devices = await navigator.mediaDevices.enumerateDevices();
    const videos = devices.filter((d) => d.kind === 'videoinput');
    if (!videos.length) return;

    cameraSelectEl.innerHTML = '';
    videos.forEach((dev, idx) => {
      const opt = document.createElement('option');
      opt.value = dev.deviceId;
      opt.textContent = dev.label || `Câmera ${idx + 1}`;
      if (currentDeviceId && dev.deviceId === currentDeviceId) {
        opt.selected = true;
      }
      cameraSelectEl.appendChild(opt);
    });
    camerasLoaded = true;
  }

  async function startCamera(deviceId) {
    showError('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setStatus('error', 'Câmera indisponível');
      showError('Este navegador bloqueou a câmera. Verifique se está acessando via HTTPS.');
      return null;
    }

    const res = resolutionConstraint();
    const videoConstraints = deviceId
      ? { deviceId: { exact: deviceId }, ...res }
      : { facingMode: { ideal: 'environment' }, ...res };

    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: videoConstraints, audio: false });
    } catch (err) {
      // Fallback without strict deviceId/resolution
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: false,
        });
      } catch (err2) {
        setStatus('error', 'Sem permissão');
        showError('Não foi possível abrir a câmera: ' + (err2.message || err2.name));
        return null;
      }
    }

    const newTrack = stream.getVideoTracks()[0];
    const oldStream = localStream;
    localStream = stream;
    previewEl.srcObject = stream;

    // Hot-swap track on active WebRTC connection without disconnecting viewer
    if (activeCall && activeCall.peerConnection && newTrack) {
      const senders = activeCall.peerConnection.getSenders();
      const videoSender = senders.find((s) => s.track && s.track.kind === 'video');
      if (videoSender) {
        try {
          await videoSender.replaceTrack(newTrack);
        } catch (_) {
          callViewer(activeCall.peer);
        }
      }
    }

    if (oldStream) {
      oldStream.getTracks().forEach((t) => t.stop());
    }

    const settings = newTrack ? newTrack.getSettings() : {};
    if (!camerasLoaded) {
      await loadCameraList(settings.deviceId);
      // On multi-lens phones (like iPhone 16 Pro), switch automatically if browser picked ultra-wide
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videos = devices.filter((d) => d.kind === 'videoinput');
      const currentLabel = newTrack ? newTrack.label : '';
      if (/ultra|0\.5/i.test(currentLabel) && videos.length > 1) {
        const preferred = pickPreferredBackCamera(videos);
        if (preferred && preferred.deviceId !== settings.deviceId) {
          cameraSelectEl.value = preferred.deviceId;
          return startCamera(preferred.deviceId);
        }
      }
    } else if (settings.deviceId) {
      cameraSelectEl.value = settings.deviceId;
    }

    await requestWakeLock();
    return stream;
  }

  function callViewer(viewerId) {
    if (!peer || !localStream || !viewerId) return;
    if (activeCall) {
      try { activeCall.close(); } catch (_) {}
      activeCall = null;
    }
    setStatus('connecting', 'Enviando vídeo…');
    const call = peer.call(viewerId, localStream);
    if (!call) return;
    activeCall = call;

    call.on('close', () => {
      if (activeCall === call) {
        activeCall = null;
        setStatus('waiting', 'Aguardando visor…');
      }
    });

    call.on('error', () => {
      if (activeCall === call) {
        activeCall = null;
        setStatus('waiting', 'Reconectando…');
      }
    });

    // Monitor ICE connection state directly for accurate live feedback
    const pc = call.peerConnection;
    if (pc) {
      const updateIce = () => {
        if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
          setStatus('live', 'Transmitindo ao vivo');
        } else if (pc.iceConnectionState === 'disconnected' || pc.iceConnectionState === 'failed') {
          setStatus('waiting', 'Visor desconectou');
        }
      };
      pc.addEventListener('iceconnectionstatechange', updateIce);
      updateIce();
    }
  }

  function initPeer() {
    if (peer) {
      try { peer.destroy(); } catch (_) {}
    }
    const id = cfg.cameraPeerId(roomCode);
    peer = new window.Peer(id, cfg.createPeerOptions());

    peer.on('open', () => {
      setStatus('waiting', 'Aguardando visor…');
      showError('');
    });

    peer.on('connection', (conn) => {
      if (activeConn && activeConn !== conn) {
        try { activeConn.close(); } catch (_) {}
      }
      activeConn = conn;
      setStatus('connecting', 'Visor conectando…');

      conn.on('open', () => {
        callViewer(conn.peer);
      });

      conn.on('data', (data) => {
        if (data && data.type === 'request-stream') {
          callViewer(conn.peer);
        }
      });

      conn.on('close', () => {
        if (activeConn === conn) {
          activeConn = null;
          setStatus('waiting', 'Aguardando visor…');
        }
      });
    });

    peer.on('error', (err) => {
      if (err && err.type === 'unavailable-id') {
        roomCode = cfg.generateCode(4);
        sessionStorage.setItem(CODE_KEY, roomCode);
        renderQR(roomCode);
        setTimeout(initPeer, 300);
        return;
      }
      setStatus('error', 'Erro de conexão');
      showError('Falha no sinalizador WebRTC: ' + (err.message || err.type));
    });

    peer.on('disconnected', () => {
      if (peer && !peer.destroyed) {
        setStatus('waiting', 'Reconectando…');
        setTimeout(() => {
          try { peer.reconnect(); } catch (_) {}
        }, 1200);
      }
    });
  }

  // Events
  cameraSelectEl.addEventListener('change', () => {
    startCamera(cameraSelectEl.value || undefined);
  });

  resolutionSelectEl.addEventListener('change', () => {
    startCamera(cameraSelectEl.value || undefined);
  });

  dimScreenBtn.addEventListener('click', () => {
    dimOverlay.classList.remove('hidden');
  });

  const wakeFromDim = () => {
    dimOverlay.classList.add('hidden');
    requestWakeLock();
  };
  dimOverlay.addEventListener('click', wakeFromDim);
  dimOverlay.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') wakeFromDim();
  });

  window.addEventListener('beforeunload', () => {
    if (localStream) localStream.getTracks().forEach((t) => t.stop());
    if (peer) try { peer.destroy(); } catch (_) {}
  });

  // Boot
  renderQR(roomCode);
  startCamera().then(() => {
    initPeer();
  });
})();
