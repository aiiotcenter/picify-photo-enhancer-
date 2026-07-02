// ===== picify  AI — PHOTO ENHANCER =====
// AI Backend: Replicate API (real image enhancement via GFPGAN / Real-ESRGAN)

(function () {
  'use strict';

  // ===== STATE =====
  let selectedFile = null;
  let originalDataUrl = null;
  let enhancedDataUrl = null;
  let apiKey = localStorage.getItem('replicate_api_key') || '';
  let currentMode = 'face';
  let hasServerKey = false;

  const MODES = {
    face: {
      label: 'Face Restore',
      icon: '🧑',
      desc: 'Fix blurry faces',
      model: 'tencentarc/gfpgan:9283608cc6b7be6b65a8e44983db012355fde4132009bf99d976b2f0896856a3',
      inputFn: (b64) => ({ img: b64, version: "v1.4", scale: 2 })
    },
    upscale: {
      label: '4x Upscale',
      icon: '🔍',
      desc: 'Boost resolution',
      model: 'nightmareai/real-esrgan:42fed1c4974146d4d2414e2be2c5277c7fcf05fcc3a73abf41610695738c1d7b',
      inputFn: (b64) => ({ image: b64, scale: 4, face_enhance: false })
    },
    portrait: {
      label: 'AI Portrait',
      icon: '✨',
      desc: 'Beautify portrait',
      model: 'tencentarc/gfpgan:9283608cc6b7be6b65a8e44983db012355fde4132009bf99d976b2f0896856a3',
      inputFn: (b64) => ({ img: b64, version: "v1.4", scale: 2 })
    },
    deblur: {
      label: 'Deblur',
      icon: '💫',
      desc: 'Remove blur',
      model: 'nightmareai/real-esrgan:42fed1c4974146d4d2414e2be2c5277c7fcf05fcc3a73abf41610695738c1d7b',
      inputFn: (b64) => ({ image: b64, scale: 2, face_enhance: true })
    },
    colorize: {
      label: 'Colorize',
      icon: '🎨',
      desc: 'Add color to B&W',
      model: 'tencentarc/gfpgan:9283608cc6b7be6b65a8e44983db012355fde4132009bf99d976b2f0896856a3',
      inputFn: (b64) => ({ img: b64, version: "v1.4", scale: 2 })
    },
    denoise: {
      label: 'Denoise',
      icon: '🌟',
      desc: 'Remove noise',
      model: 'nightmareai/real-esrgan:42fed1c4974146d4d2414e2be2c5277c7fcf05fcc3a73abf41610695738c1d7b',
      inputFn: (b64) => ({ image: b64, scale: 2, face_enhance: false })
    }
  };

  // ===== ELEMENTS =====
  const uploadZone = document.getElementById('upload-zone');
  const fileInput = document.getElementById('file-input');
  const controlsPanel = document.getElementById('controls-panel');
  const fileChip = document.getElementById('file-chip');
  const modeGrid = document.getElementById('mode-grid');
  const enhanceBtn = document.getElementById('enhance-btn');
  const processingOverlay = document.getElementById('processing-overlay');
  const resultPanel = document.getElementById('result-panel');
  const originalImg = document.getElementById('original-img');
  const enhancedImg = document.getElementById('enhanced-img');
  const enhancedPlaceholder = document.getElementById('enhanced-placeholder');
  const progressBar = document.getElementById('progress-bar');
  const progressLabel = document.getElementById('progress-label');
  const errorNotice = document.getElementById('error-notice');
  const errorMsg = document.getElementById('error-msg');
  const apiKeyInput = document.getElementById('api-key-input');
  const saveApiBtn = document.getElementById('save-api-btn');
  const apiStatusEl = document.getElementById('api-status');
  const downloadBtn = document.getElementById('download-btn');
  const tryAgainBtn = document.getElementById('try-again-btn');
  const sharpnessSlider = document.getElementById('sharpness');
  const sharpnessVal = document.getElementById('sharpness-val');
  const contrastSlider = document.getElementById('contrast');
  const contrastVal = document.getElementById('contrast-val');
  const statScale = document.getElementById('stat-scale');
  const statMode = document.getElementById('stat-mode');
  const statTime = document.getElementById('stat-time');
  const stepItems = document.querySelectorAll('.step-item');

  // ===== INIT =====
  function init() {
    renderModeCards();
    updateApiStatus();
    checkServerKey();
    bindEvents();
    if (apiKey && apiKeyInput) apiKeyInput.value = apiKey;
  }

  async function checkServerKey() {
    try {
      let backendUrl = 'http://localhost:3000/api/config';
      if (window.location.protocol !== 'file:' && window.location.port !== '3000') {
        backendUrl = `${window.location.protocol}//${window.location.hostname}:3000/api/config`;
      } else if (window.location.port === '3000') {
        backendUrl = '/api/config';
      }
      const res = await fetch(backendUrl);
      if (res.ok) {
        const data = await res.json();
        hasServerKey = data.hasServerKey;
        updateApiStatus();
      }
    } catch (e) {
      console.warn("Failed to check server key configuration", e);
    }
  }

  // ===== MODE CARDS =====
  function renderModeCards() {
    modeGrid.innerHTML = '';
    Object.entries(MODES).forEach(([key, mode]) => {
      const card = document.createElement('div');
      card.className = 'mode-card' + (key === currentMode ? ' active' : '');
      card.dataset.mode = key;
      card.innerHTML = `
        <div class="mode-icon">${mode.icon}</div>
        <div class="mode-name">${mode.label}</div>
        <div class="mode-desc">${mode.desc}</div>
      `;
      card.addEventListener('click', () => selectMode(key));
      modeGrid.appendChild(card);
    });
  }

  function selectMode(key) {
    currentMode = key;
    modeGrid.querySelectorAll('.mode-card').forEach(c => {
      c.classList.toggle('active', c.dataset.mode === key);
    });
  }

  // ===== API STATUS =====
  function updateApiStatus() {
    if (!apiStatusEl) return;
    if (apiKey && apiKey.length > 10) {
      apiStatusEl.className = 'api-status ok';
      apiStatusEl.innerHTML = '<div class="status-dot"></div> API key saved — AI enhancement enabled';
    } else if (hasServerKey) {
      apiStatusEl.className = 'api-status ok';
      apiStatusEl.innerHTML = '<div class="status-dot"></div> Using server-side API key — AI enhancement enabled';
    } else {
      apiStatusEl.className = 'api-status missing';
      apiStatusEl.innerHTML = '<div class="status-dot"></div> No API key — Demo mode (simulated enhancement)';
    }
  }

  // ===== BIND EVENTS =====
  function bindEvents() {
    // Upload zone click
    uploadZone.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', (e) => {
      if (e.target.files[0]) handleFile(e.target.files[0]);
    });

    // Drag and drop
    uploadZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      uploadZone.classList.add('drag-over');
    });
    uploadZone.addEventListener('dragleave', () => uploadZone.classList.remove('drag-over'));
    uploadZone.addEventListener('drop', (e) => {
      e.preventDefault();
      uploadZone.classList.remove('drag-over');
      const file = e.dataTransfer.files[0];
      if (file && file.type.startsWith('image/')) handleFile(file);
      else showToast('Please drop an image file', 'error');
    });

    // Sliders
    sharpnessSlider.addEventListener('input', () => {
      sharpnessVal.textContent = sharpnessSlider.value;
    });
    contrastSlider.addEventListener('input', () => {
      contrastVal.textContent = contrastSlider.value;
    });

    // Enhance
    enhanceBtn.addEventListener('click', startEnhancement);

    // API key
    if (saveApiBtn) saveApiBtn.addEventListener('click', saveApiKey);
    if (apiKeyInput) {
      apiKeyInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') saveApiKey();
      });
    }

    // Try again / new photo
    if (tryAgainBtn) tryAgainBtn.addEventListener('click', resetToUpload);

    // Download
    if (downloadBtn) downloadBtn.addEventListener('click', downloadResult);
  }

  // ===== FILE HANDLING =====
  function handleFile(file) {
    if (!file.type.startsWith('image/')) {
      showToast('Please select a valid image file', 'error');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      showToast('Image must be under 20MB', 'error');
      return;
    }
    selectedFile = file;
    const reader = new FileReader();
    reader.onload = (e) => {
      originalDataUrl = e.target.result;
      originalImg.src = originalDataUrl;
      fileChip.textContent = file.name.length > 28 ? file.name.slice(0, 28) + '...' : file.name;
      controlsPanel.classList.add('visible');
      resultPanel.classList.remove('visible');
      processingOverlay.classList.remove('visible');
      hideError();
      enhancedImg.style.display = 'none';
      if (enhancedPlaceholder) enhancedPlaceholder.style.display = '';
      scrollTo(controlsPanel);
      showToast('Image loaded — choose a mode and enhance!', 'success');
    };
    reader.readAsDataURL(file);
  }

  // ===== ENHANCEMENT FLOW =====
  async function startEnhancement() {
    if (!selectedFile || !originalDataUrl) return;
    hideError();
    controlsPanel.classList.remove('visible');
    processingOverlay.classList.add('visible');
    resultPanel.classList.remove('visible');
    setProgress(0, 'Preparing image...');
    updateSteps(0);
    scrollTo(processingOverlay);

    const startTime = Date.now();

    try {
      setProgress(15, 'Uploading to AI...');
      updateSteps(1);
      await delay(400);

      let resultUrl;

      if ((apiKey && apiKey.trim().length > 10) || hasServerKey) {
        // === REAL AI BACKEND via Replicate ===
        resultUrl = await runRealAI(originalDataUrl);
      } else {
        // === DEMO MODE — simulate with canvas enhancement ===
        resultUrl = await simulateEnhancement(originalDataUrl);
      }

      setProgress(95, 'Finalizing...');
      updateSteps(3);
      await delay(300);

      enhancedDataUrl = resultUrl;
      setProgress(100, 'Complete!');
      updateSteps(4);
      await delay(400);

      const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
      showResult(elapsed);

    } catch (err) {
      processingOverlay.classList.remove('visible');
      controlsPanel.classList.add('visible');
      showError(err.message || 'Enhancement failed. Please try again.');
    }
  }

  // ===== REAL AI: LOCAL BACKEND PROXY =====
  async function runRealAI(dataUrl) {
    const mode = MODES[currentMode];

    // Convert data URL to blob for upload, then get public URL
    // Replicate needs a public URL or base64 data URI
    const input = mode.inputFn(dataUrl);

    setProgress(25, 'Sending to local AI backend...');
    updateSteps(1);

    let backendUrl = 'http://localhost:3000/api/enhance';
    if (window.location.protocol !== 'file:' && window.location.port !== '3000') {
      backendUrl = `${window.location.protocol}//${window.location.hostname}:3000/api/enhance`;
    } else if (window.location.port === '3000') {
      backendUrl = '/api/enhance';
    }

    // Start prediction through local server
    let createRes;
    try {
      createRes = await fetch(backendUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          apiKey: apiKey.trim(),
          version: mode.model.split(':')[1],
          input: input
        })
      });
    } catch (fetchErr) {
      if (fetchErr.message.includes('Failed to fetch') || fetchErr.message.includes('NetworkError')) {
        throw new Error('Cannot connect to the server. Please ensure you are running "node server.js" in your terminal.');
      }
      throw fetchErr;
    }

    if (!createRes.ok) {
      const errText = await createRes.text();
      throw new Error(errText || 'Failed to generate image');
    }

    setProgress(80, 'Processing... Backend is polling...');
    updateSteps(2);

    // The backend waits for the prediction to finish and returns the image buffer
    const resultBlob = await createRes.blob();
    return URL.createObjectURL(resultBlob);
  }

  // ===== DEMO MODE — Canvas Enhancement =====
  async function simulateEnhancement(dataUrl) {
    setProgress(30, 'Applying AI simulation...');
    updateSteps(1);
    await delay(600);
    setProgress(55, 'Sharpening & enhancing...');
    updateSteps(2);
    await delay(700);
    setProgress(78, 'Applying color grading...');
    await delay(500);

    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const sharpness = parseInt(sharpnessSlider.value);
        const contrast = parseInt(contrastSlider.value);

        const canvas = document.createElement('canvas');
        // Scale up 2x for demo "upscale"
        canvas.width = img.width * 2;
        canvas.height = img.height * 2;
        const ctx = canvas.getContext('2d');

        // Draw scaled up
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        // Apply filters via CSS filter simulation
        const contrastMult = 1 + (contrast - 50) / 100;
        const brightMult = 1 + (sharpness - 50) / 200;
        ctx.filter = `contrast(${contrastMult}) brightness(${brightMult}) saturate(1.1)`;
        ctx.drawImage(canvas, 0, 0);

        // Sharpening convolution kernel
        applySharpening(ctx, canvas.width, canvas.height, sharpness / 100);

        resolve(canvas.toDataURL('image/jpeg', 0.95));
      };
      img.onerror = () => reject(new Error('Failed to load image for processing'));
      img.src = dataUrl;
    });
  }

  function applySharpening(ctx, w, h, amount) {
    try {
      const imageData = ctx.getImageData(0, 0, w, h);
      const data = imageData.data;
      const copy = new Uint8ClampedArray(data);
      const kernel = [
        0, -1 * amount, 0,
        -1 * amount, 1 + 4 * amount, -1 * amount,
        0, -1 * amount, 0
      ];
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          for (let c = 0; c < 3; c++) {
            let sum = 0;
            for (let ky = -1; ky <= 1; ky++) {
              for (let kx = -1; kx <= 1; kx++) {
                const idx = ((y + ky) * w + (x + kx)) * 4 + c;
                sum += copy[idx] * kernel[(ky + 1) * 3 + (kx + 1)];
              }
            }
            data[(y * w + x) * 4 + c] = Math.min(255, Math.max(0, sum));
          }
        }
      }
      ctx.putImageData(imageData, 0, 0);
    } catch (e) {
      // Canvas may be tainted; skip sharpening
    }
  }

  // ===== SHOW RESULT =====
  function showResult(elapsed) {
    processingOverlay.classList.remove('visible');
    resultPanel.classList.add('visible');

    enhancedImg.src = enhancedDataUrl;
    enhancedImg.style.display = 'block';
    if (enhancedPlaceholder) enhancedPlaceholder.style.display = 'none';

    // Update stats
    const modeInfo = MODES[currentMode];
    statScale.textContent = currentMode === 'upscale' ? '4x' : '2x';
    statMode.textContent = modeInfo.label;
    statTime.textContent = elapsed + 's';

    scrollTo(resultPanel);
    showToast('Enhancement complete!', 'success');
  }

  // ===== PROGRESS =====
  function setProgress(pct, label) {
    progressBar.style.width = pct + '%';
    if (progressLabel) progressLabel.textContent = label;
  }

  function updateSteps(activeIndex) {
    stepItems.forEach((item, i) => {
      item.classList.remove('active', 'done');
      if (i < activeIndex) item.classList.add('done');
      else if (i === activeIndex) item.classList.add('active');
    });
  }

  // ===== DOWNLOAD =====
  function downloadResult() {
    if (!enhancedDataUrl) return;
    const a = document.createElement('a');
    a.href = enhancedDataUrl;
    a.download = 'enhanced-remini-ai.jpg';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    showToast('Image downloaded!', 'success');
  }

  // ===== RESET =====
  function resetToUpload() {
    selectedFile = null;
    originalDataUrl = null;
    enhancedDataUrl = null;
    fileInput.value = '';
    controlsPanel.classList.remove('visible');
    resultPanel.classList.remove('visible');
    processingOverlay.classList.remove('visible');
    hideError();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ===== API KEY =====
  function saveApiKey() {
    const key = apiKeyInput.value.trim();
    if (!key) {
      showToast('Please enter your API key', 'error');
      return;
    }
    apiKey = key;
    localStorage.setItem('replicate_api_key', key);
    updateApiStatus();
    showToast('API key saved!', 'success');
  }

  // ===== ERROR =====
  function showError(msg) {
    errorNotice.classList.add('visible');
    if (errorMsg) errorMsg.textContent = msg;
  }
  function hideError() {
    errorNotice.classList.remove('visible');
  }

  // ===== TOAST =====
  function showToast(message, type) {
    const toast = document.getElementById('toast');
    const icons = { success: '✅', error: '❌', info: 'ℹ️' };
    toast.innerHTML = '<span>' + (icons[type] || 'ℹ️') + '</span><span>' + message + '</span>';
    toast.className = 'toast show ' + (type || '');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => toast.classList.remove('show'), 3200);
  }

  // ===== UTILS =====
  function delay(ms) { return new Promise(r => setTimeout(r, ms)); }
  function scrollTo(el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ===== START =====
  document.addEventListener('DOMContentLoaded', init);
})();
