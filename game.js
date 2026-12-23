/* زیرزمین شهر فرش — main game: player, camera, input, HUD, sound flow and saves. */
(function () {
  'use strict';

  const SAVE_KEY = 'zirzamin-shahrfarsh-save-v1';
  const SETTINGS_KEY = 'zirzamin-shahrfarsh-settings-v1';
  const LAST_DIFF_KEY = 'zirzamin-shahrfarsh-difficulty';
  const SAVE_VERSION = 1;

  const DIFFS = window.HorrorWorld.DIFFICULTIES;
  const DIRS = window.HorrorWorld.DIRS;
  const CELL = window.HorrorWorld.CELL;
  const audio = window.HorrorAudio;
  const COUNTDOWNS = { easy: 480, normal: 390, nightmare: 300 };
  const THREAT_LABELS = ['آرام', 'هشیار', 'نگران', 'خطرناک', 'بسیار خطرناک', 'تاریکی کامل'];
  const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

  const $ = function (id) { return document.getElementById(id); };
  const el = {
    canvas: $('game-canvas'), hud: $('hud'), menu: $('menu'),
    objectiveText: $('objective-text'), clueCount: $('clue-count'),
    keyStatus: $('key-status'), batteryCount: $('battery-count'),
    threatStage: $('threat-stage'), threatBarFill: $('threat-bar-fill'),
    threatPanel: document.querySelector('.threat-panel'), threatStatus: $('threat-status'),
    timerValue: $('timer-value'), chaseBadge: $('chase-badge'),
    compass: $('compass'), compassArrow: $('compass-arrow'), compassLabel: $('compass-label'),
    interactionPrompt: $('interaction-prompt'), interactionText: $('interaction-text'),
    subtitle: $('subtitle'), toastContainer: $('toast-container'),
    batteryFill: $('battery-fill'), batteryValue: $('battery-value'),
    batteryIcon: document.querySelector('.battery-icon'), flashState: $('flash-state'),
    nearbyHint: $('nearby-hint'), mobileControls: $('mobile-controls'),
    joystick: $('joystick'), joystickKnob: $('joystick-knob'),
    touchRun: $('touch-run'), touchInteract: $('touch-interact'),
    touchFlash: $('touch-flash'), touchCrouch: $('touch-crouch'),
    lookZone: $('look-zone'), hideOverlay: $('hide-overlay'), hideLabel: $('hide-label'),
    jumpscare: $('jumpscare'), jumpscareFace: $('jumpscare-face'),
    dangerOverlay: $('danger-overlay'), heartbeatOverlay: $('heartbeat-overlay'),
    flashWhite: $('flash-white'), fadeOverlay: $('fade-overlay'),
    introCard: $('intro-card'), loading: $('loading-screen'), loadingText: $('loading-text'),
    rotateHint: $('rotate-hint'), errorToast: $('error-toast'),
    continueBtn: $('continue-btn'), continueInfo: $('continue-info'),
    newGameBtn: $('new-game-btn'), difficultyDesc: $('difficulty-desc'),
    settingsBtn: $('settings-btn'), controlsBtn: $('controls-btn'),
    settingsScreen: $('settings-screen'), settingsBack: $('settings-back'),
    settingQuality: $('setting-quality'), settingSound: $('setting-sound'),
    settingVolume: $('setting-volume'), settingVolumeLabel: $('setting-volume-label'),
    settingSensitivity: $('setting-sensitivity'), settingSensitivityLabel: $('setting-sensitivity-label'),
    settingFullscreen: $('setting-fullscreen'),
    controlsScreen: $('controls-screen'), controlsBack: $('controls-back'),
    pauseScreen: $('pause-screen'), pauseResume: $('pause-resume'),
    pauseRestart: $('pause-restart'), pauseMenu: $('pause-menu'),
    pauseControls: $('pause-controls'), pauseStats: $('pause-stats'),
    deathScreen: $('death-screen'), deathQuote: $('death-quote'), deathStats: $('death-stats'),
    retryBtn: $('retry-btn'), deathMenu: $('death-menu'),
    winScreen: $('win-screen'), winQuote: $('win-quote'), winStats: $('win-stats'),
    winNew: $('win-new'), winMenu: $('win-menu')
  };
  const diffButtons = Array.prototype.slice.call(document.querySelectorAll('.seg-btn'));

  const isTouch = window.matchMedia('(pointer: coarse)').matches ||
    (('ontouchstart' in window) && (navigator.maxTouchPoints || 0) > 0);
  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let prefersReduced = motionQuery.matches;
  if (motionQuery.addEventListener) motionQuery.addEventListener('change', function (e) { prefersReduced = e.matches; });

  let state = 'menu';
  let scene = null, camera = null, world = null, enemy = null;
  let renderer = null, flashlight = null, flashlightTarget = null;
  let hemi = null, ambient = null;
  let faceAssets = null, facePromise = null;
  let selectedDifficulty = 'normal';
  let runDifficulty = 'normal';
  let runSeed = 0;
  let elapsed = 0;
  let countdownTotal = COUNTDOWNS.normal;
  let countdownRemaining = countdownTotal;
  let blackout = false;
  let threatStage = 0;
  let hasKey = false;
  let battery = 100;
  let flashlightOn = true;
  let cluesFound = 0;
  let lowBatteryWarned = false;
  let batteryDeadWarned = false;
  let saveData = null;
  let saveTimer = 0;
  let buildToken = 0;
  let dyingTimer = null;
  let introTimeout = null;
  let subtitleTimeout = null;
  let errorTimeout = null;
  let rotateTimer = null;
  let pointerLockBroken = false;
  let scareTimer = 30;

  let settings = loadSettings();
  let player = {
    x: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vz: 0,
    crouch: false, hidden: false, eyeY: 1.68, bobX: 0, bobY: 0,
    roll: 0, running: false, moving: false, actualSpeed: 0
  };
  let hideSpot = null, preHide = null;
  let hideLookYaw = 0, hideLookPitch = 0;
  let stepTimer = 0, bumpTimer = 0, bobPhase = 0;
  let cameraShake = 0, cameraKick = 0, dangerAmount = 0;
  let currentInteract = null;
  let interactionTextLast = '';
  let objectiveTextLast = '';
  let chaseBadgeText = '';
  let hideLabelLast = '';
  let lastNearbyClass = '';
  let lastNearbyText = '';
  let uiTick = 0;
  let saveInfoLast = '';
  let lastFrameTime = performance.now();
  let perfAccum = 0, perfFrames = 0, perfCheck = 2;
  let dynamicScale = 1;
  let ignoreEscUntil = 0;
  let controlsFrom = 'menu';
  let keyBeaconShown = false;

  // input state
  const keys = new Set();
  const touchJoy = { x: 0, y: 0 };
  let touchRunHeld = false;
  let joystickPointerId = null, joystickCenterX = 0, joystickCenterY = 0, joystickMax = 1;
  let lookPointerId = null, lookLastX = 0, lookLastY = 0;
  let mouseDrag = null;

  const playerPos = new THREE.Vector3();

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function damp(cur, target, rate, dt) { return cur + (target - cur) * (1 - Math.exp(-rate * dt)); }
  function toFa(v) {
    return String(v).replace(/\d/g, function (d) { return FA_DIGITS[+d]; }).replace(/\./g, '٫');
  }
  function formatTime(sec) {
    const s = Math.max(0, Math.ceil(sec || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return toFa(m) + ':' + toFa((r < 10 ? '0' : '') + r);
  }
  function setText(node, text) {
    if (node && node.textContent !== text) node.textContent = text;
  }

  function storageGet(key) {
    try { return window.localStorage.getItem(key); } catch (err) { return null; }
  }
  function storageSet(key, value) {
    try { window.localStorage.setItem(key, value); return true; } catch (err) { return false; }
  }
  function storageRemove(key) {
    try { window.localStorage.removeItem(key); } catch (err) {}
  }

  function defaultQuality() {
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    const cores = navigator.hardwareConcurrency || 4;
    const mem = navigator.deviceMemory || 4;
    if (coarse) return (cores >= 6 && mem >= 4) ? 'high' : (cores >= 4 ? 'medium' : 'low');
    return (cores >= 8 || mem >= 8) ? 'high' : 'medium';
  }

  function loadSettings() {
    const def = { quality: defaultQuality(), sound: true, volume: 0.8, sensitivity: 1 };
    const raw = storageGet(SETTINGS_KEY);
    if (!raw) return def;
    try {
      const s = JSON.parse(raw);
      if (!s || typeof s !== 'object') return def;
      if (s.quality !== 'high' && s.quality !== 'medium' && s.quality !== 'low') s.quality = def.quality;
      if (typeof s.sound !== 'boolean') s.sound = def.sound;
      if (typeof s.volume !== 'number' || !isFinite(s.volume)) s.volume = def.volume;
      if (typeof s.sensitivity !== 'number' || !isFinite(s.sensitivity)) s.sensitivity = def.sensitivity;
      s.volume = clamp(s.volume, 0, 1);
      s.sensitivity = clamp(s.sensitivity, 0.3, 2.5);
      return s;
    } catch (err) { return def; }
  }
  function saveSettings() { storageSet(SETTINGS_KEY, JSON.stringify(settings)); }

  function loadLastDifficulty() {
    const raw = storageGet(LAST_DIFF_KEY);
    return DIFFS[raw] ? raw : 'normal';
  }
  function storeLastDifficulty() { storageSet(LAST_DIFF_KEY, selectedDifficulty); }

  function validSave(s) {
    return !!(s && s.version === SAVE_VERSION && typeof s.seed === 'number' &&
      isFinite(s.seed) && DIFFS[s.difficulty] && typeof s.elapsed === 'number' &&
      isFinite(s.elapsed) && s.player && s.enemy && s.world &&
      !s.enemy.caught && s.enemy.state !== 'caught' && typeof s.player.x === 'number' &&
      typeof s.player.z === 'number');
  }
  function loadSave() {
    const raw = storageGet(SAVE_KEY);
    if (!raw) return null;
    try {
      const s = JSON.parse(raw);
      if (!validSave(s)) return null;
      return s;
    } catch (err) { return null; }
  }
  function clearSave() {
    storageRemove(SAVE_KEY);
    saveData = null;
    updateContinueUi();
  }

  // ------------------------------- UI --------------------------------- //
  function toast(text, kind, duration, title) {
    if (!el.toastContainer) return;
    const box = document.createElement('div');
    box.className = 'toast' + (kind ? ' ' + kind : '');
    if (title) {
      const strong = document.createElement('strong');
      strong.textContent = title;
      box.appendChild(strong);
    }
    const span = document.createElement('span');
    span.textContent = text;
    box.appendChild(span);
    while (el.toastContainer.children.length >= 3) {
      el.toastContainer.removeChild(el.toastContainer.firstElementChild);
    }
    el.toastContainer.appendChild(box);
    const ms = duration || 4200;
    window.setTimeout(function () {
      box.classList.add('out');
      window.setTimeout(function () {
        if (box.parentNode) box.parentNode.removeChild(box);
      }, 230);
    }, ms);
  }
  function clearToasts() {
    if (el.toastContainer) el.toastContainer.innerHTML = '';
  }
  function showError(message, duration) {
    console.error(message);
    if (!el.errorToast) return;
    el.errorToast.textContent = message;
    el.errorToast.classList.remove('hidden');
    if (errorTimeout) window.clearTimeout(errorTimeout);
    errorTimeout = window.setTimeout(function () {
      el.errorToast.classList.add('hidden');
    }, duration || 6500);
  }
  function saySubtitle(text, seconds) {
    if (!el.subtitle || !text) return;
    el.subtitle.textContent = text;
    el.subtitle.classList.add('show');
    if (subtitleTimeout) window.clearTimeout(subtitleTimeout);
    subtitleTimeout = window.setTimeout(function () {
      el.subtitle.classList.remove('show');
    }, (seconds || 3.4) * 1000);
  }
  function hideSubtitle() {
    if (subtitleTimeout) window.clearTimeout(subtitleTimeout);
    if (el.subtitle) el.subtitle.classList.remove('show');
  }

  function updateContinueUi() {
    if (!el.continueBtn) return;
    const valid = !!saveData;
    el.continueBtn.disabled = !valid;
    let info = 'ذخیره‌ای وجود ندارد';
    if (valid) {
      const d = DIFFS[saveData.difficulty];
      info = 'ذخیره: ' + (d ? d.label : '') + ' · ' + formatTime(saveData.elapsed) +
        ' · ' + toFa(saveData.cluesFound || 0) + ' سرنخ';
      if (saveData.player && saveData.player.hidden) info += ' · پنهان در کمد';
    }
    if (el.continueInfo && saveInfoLast !== info) {
      el.continueInfo.textContent = info;
      saveInfoLast = info;
    }
  }

  function updateRangeFill(input) {
    if (!input) return;
    const min = parseFloat(input.min || '0'), max = parseFloat(input.max || '1');
    const val = parseFloat(input.value || '0');
    const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
    input.style.setProperty('--fill', clamp(pct, 0, 100).toFixed(1) + '%');
  }

  function refreshSettingsUi() {
    if (!el.settingQuality) return;
    el.settingQuality.value = settings.quality;
    el.settingSound.checked = settings.sound;
    el.settingVolume.value = String(settings.volume);
    el.settingSensitivity.value = String(settings.sensitivity);
    setText(el.settingVolumeLabel, toFa(Math.round(settings.volume * 100)) + '٪');
    setText(el.settingSensitivityLabel, toFa(settings.sensitivity.toFixed(1)));
    updateRangeFill(el.settingVolume);
    updateRangeFill(el.settingSensitivity);
    if (el.settingFullscreen) {
      const supported = !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
      el.settingFullscreen.classList.toggle('hidden', !supported);
      setText(el.settingFullscreen, document.fullscreenElement ? 'خروج از تمام‌صفحه' : 'تمام‌صفحه');
    }
  }

  function refreshMenu() {
    for (let i = 0; i < diffButtons.length; i++) {
      const b = diffButtons[i];
      const active = b.getAttribute('data-difficulty') === selectedDifficulty;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    const desc = {
      easy: 'پژمان کندتر و قابل‌پیش‌بینی‌تر است؛ محل کلید با اولین سرنخ روی نشانگر طلایی پیدا می‌شود و باتری بیشتری داری.',
      normal: 'تعقیب متعادل، جست‌وجوی هوشمند، منابع معمولی و سه سرنخ برای روشن شدن محل کلید.',
      nightmare: 'پژمان بسیار سریع و غیرقابل‌پیش‌بینی است؛ نقشه پیچیده‌تر، مه غلیظ‌تر، باتری کم و اتاق‌های قفل‌شدهٔ بیشتر.'
    };
    if (el.difficultyDesc) el.difficultyDesc.textContent = desc[selectedDifficulty] || desc.normal;
    updateContinueUi();
    refreshSettingsUi();
  }

  function setDifficulty(diff) {
    if (!DIFFS[diff]) return;
    selectedDifficulty = diff;
    storeLastDifficulty();
    refreshMenu();
  }

  function setTextIfChanged(elNode, cacheName, value) {
    if (el[cacheName] === value) return;
    el[cacheName] = value;
    if (elNode) elNode.textContent = value;
  }

  function objectiveString() {
    if (!world) return 'زیرزمین را بگرد و کلید خروج را پیدا کن.';
    if (player.hidden) return 'پشت کمد پنهان شده‌ای. با E بیرون بیا.';
    if (hasKey) {
      const dir = DIRS[world.exitSide] ? DIRS[world.exitSide].name : '';
      return 'کلید را داری؛ به در خروج در بخش ' + dir + ' برو و بازش کن.';
    }
    const need = world.cfg.cluesForBeacon;
    if (cluesFound >= need) return 'نشانگر طلایی را دنبال کن؛ کلید اصلی میان رول‌های فرش پنهان است.';
    if (cluesFound > 0) return 'سرنخ بعدی را پیدا کن؛ به صدای قدم‌ها و نفس‌ها گوش بده.';
    return 'زیرزمین را بگرد و سرنخ‌های محل کلید را پیدا کن.';
  }

  function updateObjective(force) {
    const text = objectiveString();
    if (!force && text === objectiveTextLast) return;
    objectiveTextLast = text;
    setText(el.objectiveText, text);
  }

  function updateKeyBeacon() {
    if (!world) return;
    const show = cluesFound >= world.cfg.cluesForBeacon && !hasKey;
    if (show !== keyBeaconShown || (world.keyHalo && world.keyHalo.visible !== show)) {
      world.setKeyBeaconVisible(show);
      keyBeaconShown = show;
    }
  }

  function collectedBatteryCount() {
    if (!world) return 0;
    let n = 0;
    for (let i = 0; i < world.pickups.length; i++) {
      if (world.pickups[i].kind === 'battery' && world.pickups[i].collected) n++;
    }
    return n;
  }

  function chaseStateText() {
    if (!enemy || enemy.caught) return '';
    if (player.hidden && enemy.suspectedHide) return 'پشت کمد منتظر است';
    if (enemy.state === 'chase') return 'در تعقیب توست';
    return '';
  }

  function threatStatusString() {
    if (blackout) return 'تاریکی کامل؛ با گوش می‌شنود';
    if (!enemy || enemy.caught) return 'ساکت است';
    if (player.hidden && enemy.suspectedHide) return 'جلوی کمدت منتظر است';
    if (enemy.state === 'chase') return 'در تعقیب توست';
    if (enemy.state === 'wait') return 'پشت گوشه‌ای گوش می‌دهد';
    if (enemy.state === 'search') return 'اطراف آخرین جایت را می‌گردد';
    if (enemy.state === 'investigate') return 'سراغ صدایی رفته';
    if (threatStage <= 0) return 'هنوز صدایش را نشنیده‌ای';
    return 'در راهروها می‌گردد';
  }

  function nearbyHintInfo() {
    if (!enemy || enemy.caught) return { text: 'ساکت است', cls: '' };
    if (player.hidden && enemy.suspectedHide) {
      const d = Math.hypot(enemy.position.x - enemy.suspectedHide.point.x, enemy.position.z - enemy.suspectedHide.point.z);
      if (d < 3.2) return { text: 'نزدیک کمد است', cls: 'close' };
      return { text: 'دنبال کمدت می‌گردد', cls: 'near' };
    }
    const d = enemy.distance;
    if (d < 3.0) return { text: 'نفس‌هایش را می‌شنوم', cls: 'close' };
    if (d < 6.5) return { text: 'صدای قدم‌هایش نزدیک است', cls: 'near' };
    if (enemy.state === 'chase') return { text: 'دنبال توست', cls: 'near' };
    if (d < 11.5) return { text: 'از دور صدایش می‌آید', cls: 'near' };
    return { text: 'ساکت است', cls: '' };
  }

  function updateCompass() {
    if (!el.compass || !el.compassArrow || !el.compassLabel) return;
    if (state !== 'playing' || !world || !player || player.hidden) {
      if (!el.compass.classList.contains('hidden')) el.compass.classList.add('hidden');
      return;
    }
    let target = null, label = '';
    if (hasKey) {
      target = world.exitDoor && world.exitDoor.pos ? world.exitDoor.pos : world.exitBoundary;
      label = 'در خروج — بخش ' + (DIRS[world.exitSide] ? DIRS[world.exitSide].name : '');
    } else if (cluesFound >= world.cfg.cluesForBeacon) {
      target = world.keyPos;
      label = 'کلید اصلی — ' + world.keyRoomName;
    }
    if (!target) {
      if (!el.compass.classList.contains('hidden')) el.compass.classList.add('hidden');
      return;
    }
    const dx = target.x - player.x, dz = target.z - player.z;
    const fwdX = -Math.sin(player.yaw), fwdZ = -Math.cos(player.yaw);
    const rightX = Math.cos(player.yaw), rightZ = -Math.sin(player.yaw);
    const angle = Math.atan2(dx * rightX + dz * rightZ, dx * fwdX + dz * fwdZ);
    el.compassArrow.style.transform = 'rotate(' + angle.toFixed(3) + 'rad)';
    setText(el.compassLabel, label);
    if (el.compass.classList.contains('hidden')) el.compass.classList.remove('hidden');
  }

  function updateInteractionPrompt() {
    if (!el.interactionPrompt) return;
    if (state !== 'playing' || !world || !player) {
      if (!el.interactionPrompt.classList.contains('hidden')) el.interactionPrompt.classList.add('hidden');
      return;
    }
    let prompt = '', locked = false;
    currentInteract = null;
    if (player.hidden) {
      prompt = 'خروج از کمد';
    } else {
      const inter = world.nearestInteraction(playerPos, hasKey, false);
      currentInteract = inter;
      if (inter) {
        prompt = inter.prompt;
        if (inter.type === 'door') {
          const d = inter.target;
          locked = ((d.kind === 'exit' || (d.locked && !d.unlocked)) && !hasKey);
        }
      }
    }
    if (prompt !== interactionTextLast) {
      interactionTextLast = prompt;
      setText(el.interactionText, prompt);
    }
    const hidden = !prompt;
    if (el.interactionPrompt.classList.contains('hidden') !== hidden) el.interactionPrompt.classList.toggle('hidden', hidden);
    if (el.interactionPrompt.classList.contains('locked') !== locked) el.interactionPrompt.classList.toggle('locked', locked);
    if (el.touchInteract) {
      const active = !!prompt;
      if (el.touchInteract.classList.contains('active') !== active) el.touchInteract.classList.toggle('active', active);
    }
  }

  function updateHud(dt, force) {
    if (state !== 'playing' || !world) return;
    uiTick -= dt || 0;
    updateCompass();
    if (!force && uiTick > 0) return;
    uiTick = 0.09;

    updateObjective(false);
    updateKeyBeacon();

    const clueCount = world.getClueProgress();
    cluesFound = clueCount;
    setText(el.clueCount, toFa(clueCount));
    setText(el.batteryCount, toFa(collectedBatteryCount()));

    let keyText = 'بدون کلید';
    if (hasKey) keyText = 'کلید اصلی داری';
    else if (clueCount >= world.cfg.cluesForBeacon) keyText = 'کلید پیدا نشده';
    setText(el.keyStatus, keyText);
    if (el.keyStatus) {
      const ready = hasKey;
      if (el.keyStatus.classList.contains('key-ready') !== ready) el.keyStatus.classList.toggle('key-ready', ready);
    }

    const stage = clamp(threatStage, 0, 5);
    setText(el.threatStage, THREAT_LABELS[stage] || THREAT_LABELS[0]);
    if (el.threatBarFill) {
      const w = Math.max(5, (stage / 5) * 100);
      el.threatBarFill.style.width = w.toFixed(1) + '%';
    }
    if (el.threatPanel) {
      const high = stage >= 3;
      if (el.threatPanel.classList.contains('high') !== high) el.threatPanel.classList.toggle('high', high);
    }
    setText(el.threatStatus, threatStatusString());

    const badgeText = chaseStateText();
    if (badgeText !== chaseBadgeText) {
      chaseBadgeText = badgeText;
      if (el.chaseBadge) {
        el.chaseBadge.innerHTML = '';
        const dot = document.createElement('span');
        dot.className = 'chase-dot';
        el.chaseBadge.appendChild(dot);
        el.chaseBadge.appendChild(document.createTextNode(badgeText));
      }
    }
    if (el.chaseBadge) {
      const hide = !badgeText;
      if (el.chaseBadge.classList.contains('hidden') !== hide) el.chaseBadge.classList.toggle('hidden', hide);
    }

    setText(el.timerValue, formatTime(Math.max(0, countdownRemaining)));

    const bNow = clamp(battery, 0, 100);
    if (el.batteryFill) el.batteryFill.style.width = bNow.toFixed(0) + '%';
    setText(el.batteryValue, toFa(Math.round(bNow)));
    let flashText = 'روشن';
    if (battery <= 0.01) flashText = 'تمام';
    else if (!flashlightOn) flashText = 'خاموش';
    else if (battery < 22) flashText = 'کم';
    setText(el.flashState, flashText);
    if (el.flashState) {
      const off = !flashlightOn || battery <= 0.01;
      if (el.flashState.classList.contains('off') !== off) el.flashState.classList.toggle('off', off);
    }
    if (el.batteryIcon) {
      const low = bNow < 21 && bNow > 0.01;
      const empty = bNow <= 0.01;
      const off = !flashlightOn;
      if (el.batteryIcon.classList.contains('low') !== low) el.batteryIcon.classList.toggle('low', low);
      if (el.batteryIcon.classList.contains('empty') !== empty) el.batteryIcon.classList.toggle('empty', empty);
      if (el.batteryIcon.classList.contains('off') !== off) el.batteryIcon.classList.toggle('off', off);
    }

    const near = nearbyHintInfo();
    if (near.text !== lastNearbyText || near.cls !== lastNearbyClass) {
      lastNearbyText = near.text;
      lastNearbyClass = near.cls;
      setText(el.nearbyHint, near.text);
      if (el.nearbyHint) {
        el.nearbyHint.classList.toggle('near', near.cls === 'near');
        el.nearbyHint.classList.toggle('close', near.cls === 'close');
      }
    }

    if (player.hidden) {
      let label = 'پشت درِ کمد پنهان شده‌ای — E برای خروج';
      if (enemy && !enemy.caught && enemy.suspectedHide) {
        const d = Math.hypot(enemy.position.x - enemy.suspectedHide.point.x, enemy.position.z - enemy.suspectedHide.point.z);
        label = d < 4.4
          ? 'او پشت کمد است... نفس‌هایت را نگه دار — E برای خروج'
          : 'پژمان دیدت وارد کمد شدی... — E برای خروج';
      }
      if (label !== hideLabelLast) {
        hideLabelLast = label;
        setText(el.hideLabel, label);
      }
    }
  }

  // ------------------------------ audio -------------------------------- //
  function panFor(x, z) {
    if (!player) return 0;
    const yaw = player.hidden && hideSpot ? hideSpot.yaw + hideLookYaw : player.yaw;
    const dx = x - player.x, dz = z - player.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.01) return 0;
    const rightX = Math.cos(yaw), rightZ = -Math.sin(yaw);
    return clamp((dx * rightX + dz * rightZ) / dist, -1, 1);
  }

  function emitNoise(x, z, radius, kind) {
    if (state !== 'playing' || !enemy || enemy.caught) return;
    if (player.hidden && kind !== 'hide-enter' && kind !== 'hide-exit') return;
    enemy.hearNoise(x, z, radius);
  }

  function drainWorldEvents() {
    if (!world) return;
    const evs = world.drainEvents();
    for (let i = 0; i < evs.length; i++) {
      const ev = evs[i];
      if (ev.type !== 'door') continue;
      const d = ev.door;
      const pan = panFor(d.x, d.z);
      const lockedTone = d.kind === 'locked' && !d.unlocked;
      audio.playDoor(lockedTone, pan);
      if (!ev.byEnemy) {
        emitNoise(d.x, d.z, ev.opened ? 8.4 : 6.3, 'door');
      }
    }
  }

  function drainEnemyEvents() {
    if (!enemy) return;
    const evs = enemy.drainEvents();
    for (let i = 0; i < evs.length; i++) {
      const ev = evs[i];
      if (ev.type === 'footstep') {
        const dx = ev.x - player.x, dz = ev.z - player.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 22) continue;
        const fall = Math.pow(clamp(1 - dist / 22, 0, 1), 1.55);
        const gain = fall * (ev.running ? 0.52 : 0.34);
        if (gain < 0.01) continue;
        audio.playFootstep({ enemy: true, running: !!ev.running, gain: gain, pan: panFor(ev.x, ev.z) });
      } else if (ev.type === 'voice') {
        const kind = ev.kind;
        const text = audio.pickLine(kind);
        if (!text) continue;
        const dist = enemy.distance;
        if (dist < 25 || kind === 'key') {
          const chars = kind === 'near' ? 2.5 : (kind === 'hidden' ? 2.8 : 3.6);
          saySubtitle(text, chars);
        }
        if (settings.sound) {
          const vol = clamp(1 - dist / 34, 0.12, 1);
          audio.speakText(text, { volume: vol });
        }
      } else if (ev.type === 'catch') {
        if (state === 'playing') triggerCaught(ev.reason || 'reach');
      } else if (ev.type === 'ambush') {
        audio.playWhisper(panFor(ev.x, ev.z));
        cameraShake = Math.max(cameraShake, 0.08);
      } else if (ev.type === 'spotted') {
        cameraShake = Math.max(cameraShake, 0.07);
        uiTick = 0;
      } else if (ev.type === 'lost') {
        uiTick = 0;
      } else if (ev.type === 'search') {
        uiTick = 0;
      }
    }
  }

  // ----------------------------- flashlight ---------------------------- //
  function configureFlashlightForQuality() {
    if (!flashlight) return;
    const size = settings.quality === 'high' ? 1024 : 512;
    try {
      if (flashlight.shadow.map) {
        flashlight.shadow.map.dispose();
        flashlight.shadow.map = null;
      }
      flashlight.shadow.mapSize.set(size, size);
      flashlight.shadow.camera.near = 0.12;
      flashlight.shadow.camera.far = 27;
      flashlight.shadow.bias = -0.0007;
      flashlight.shadow.normalBias = 0.025;
      flashlight.castShadow = settings.quality !== 'low';
    } catch (err) {}
    flashlight.angle = 0.47;
    flashlight.penumbra = 0.66;
    flashlight.decay = 1.45;
    flashlight.distance = 27;
  }

  function applyFlashlightState(on) {
    flashlightOn = !!on && battery > 0;
    if (flashlight) flashlight.visible = flashlightOn;
    if (el.flashState) el.flashState.classList.toggle('off', !flashlightOn);
    updateFlashlight(0);
  }

  function toggleFlashlight() {
    if (state !== 'playing' || !player) return;
    if (player.hidden) {
      toast('داخل کمد چراغ خاموش است. اول بیرون بیا.', '', 2600);
      return;
    }
    if (!flashlightOn && battery <= 0.01) {
      audio.uiClick();
      toast('باتری چراغ‌قوه تمام شده است؛ باتری پیدا کن.', 'warn', 3800);
      return;
    }
    applyFlashlightState(!flashlightOn);
    audio.uiClick();
    updateHud(0, true);
  }

  function updateFlashlight(dt) {
    if (!flashlight) return;
    if (!flashlightOn || battery <= 0.01) {
      flashlight.visible = false;
      return;
    }
    flashlight.visible = true;
    let factor = 1;
    if (battery < 24) {
      const low = 1 - battery / 24;
      const flick = prefersReduced ? 0.82 : (0.68 + 0.32 * Math.abs(Math.sin(elapsed * 11 + Math.sin(elapsed * 3.1))));
      factor = flick * (1 - low * 0.56);
      if (battery < 7) factor *= (Math.sin(elapsed * 19) > 0.1 ? 1 : 0.08);
    }
    if (blackout) factor *= 1.09;
    flashlight.intensity = 3.15 * Math.max(0.04, factor);
  }

  function updateBattery(dt) {
    if (battery <= 0) {
      if (!batteryDeadWarned) {
        batteryDeadWarned = true;
        if (flashlightOn) {
          applyFlashlightState(false);
          toast('باتری چراغ‌قوه تمام شد. در تاریکی مراقب باش.', 'warn', 4200);
          audio.playBump();
        }
      }
      return;
    }
    if (flashlightOn) {
      const drain = 0.42 * DIFFS[runDifficulty].batteryDrain;
      battery = Math.max(0, battery - drain * dt);
    }
    if (battery < 20 && !lowBatteryWarned) {
      lowBatteryWarned = true;
      audio.playBump();
      toast('باتری چراغ‌قوه کم است؛ دنبال باتری بگرد.', 'warn', 3800);
    }
    if (battery > 24) lowBatteryWarned = false;
    if (battery <= 0) {
      battery = 0;
      if (flashlightOn) applyFlashlightState(false);
      if (!batteryDeadWarned) {
        batteryDeadWarned = true;
        toast('باتری چراغ‌قوه تمام شد. در تاریکی مراقب باش.', 'warn', 4200);
      }
    }
  }

  // --------------------------- state & flow ---------------------------- //
  function resetTouchMovement() {
    touchJoy.x = 0; touchJoy.y = 0;
    if (el.joystickKnob) el.joystickKnob.style.transform = 'translate(0px, 0px)';
    touchRunHeld = false;
    if (el.touchRun) el.touchRun.classList.remove('active');
    joystickPointerId = null;
  }
  function resetLookPointer() {
    lookPointerId = null;
  }

  function syncTouchUi() {
    const show = isTouch && state === 'playing';
    if (el.mobileControls) el.mobileControls.classList.toggle('hidden', !show);
    if (document.body.classList.contains('touch-playing') !== show) document.body.classList.toggle('touch-playing', show);
    if (document.body.classList.contains('playing') !== (state === 'playing')) document.body.classList.toggle('playing', state === 'playing');
  }

  function showRotateHintIfNeeded() {
    if (!el.rotateHint) return;
    if (!isTouch || state !== 'playing') { el.rotateHint.classList.add('hidden'); return; }
    if (rotateTimer) window.clearTimeout(rotateTimer);
    if (window.innerHeight > window.innerWidth) {
      el.rotateHint.classList.remove('hidden');
      rotateTimer = window.setTimeout(function () {
        el.rotateHint.classList.add('hidden');
      }, 4200);
    } else {
      el.rotateHint.classList.add('hidden');
    }
  }

  function letGoPointer() {
    if (document.pointerLockElement === el.canvas && document.exitPointerLock) {
      try { document.exitPointerLock(); } catch (err) {}
    }
  }

  function prepareStart() {
    if (el.errorToast) el.errorToast.classList.add('hidden');
    clearToasts();
    hideSubtitle();
    if (introTimeout) { window.clearTimeout(introTimeout); introTimeout = null; }
    if (dyingTimer) { window.clearTimeout(dyingTimer); dyingTimer = null; }
    // hide all visible screens/sheets first; loading takes over
    const screens = document.querySelectorAll('.screen');
    for (let i = 0; i < screens.length; i++) screens[i].classList.add('hidden');
    if (el.jumpscare) el.jumpscare.classList.add('hidden');
    if (el.flashWhite) el.flashWhite.classList.remove('show');
    if (el.fadeOverlay) el.fadeOverlay.classList.add('hidden');
    if (el.hideOverlay) el.hideOverlay.classList.add('hidden');
    if (document.body.classList.contains('in-hide-spot')) document.body.classList.remove('in-hide-spot');
    state = 'loading';
    buildToken++;
    syncTouchUi();
    if (el.hud) el.hud.classList.add('hidden');
    if (el.loading) el.loading.classList.remove('hidden');
    if (el.loadingText) el.loadingText.textContent = 'رول‌های فرش و راهروهای تاریک آماده می‌شوند.';
    keys.clear();
    resetTouchMovement();
    if (document.activeElement && document.activeElement.blur) {
      try { document.activeElement.blur(); } catch (err) {}
    }
    audio.init();
    audio.setEnabled(settings.sound);
    audio.setVolume(settings.volume);
    audio.resumeAll();
    if (!isTouch) requestMouseLook();
  }

  function getFacePromise() {
    if (faceAssets) return Promise.resolve(faceAssets);
    if (!facePromise) {
      facePromise = window.HorrorAssets.loadFace().then(function (res) {
        faceAssets = res;
        return res;
      }).catch(function (err) {
        console.error('face load failed', err);
        faceAssets = null;
        facePromise = null;
        return null;
      });
    }
    return facePromise;
  }

  function buildFaceFallback() {
    const canvas = window.HorrorAssets.drawFallbackFace();
    const tex = new THREE.CanvasTexture(canvas);
    window.HorrorAssets.markSRGB(tex);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    return { faceTexture: tex, faceCanvas: canvas, fromPhoto: false };
  }

  function newSeed() {
    let seed = 0;
    try {
      if (window.crypto && window.crypto.getRandomValues) {
        const a = new Uint32Array(1);
        window.crypto.getRandomValues(a);
        seed = a[0] >>> 0;
      }
    } catch (err) { seed = 0; }
    if (!seed) seed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
    return seed || 1;
  }

  function beginNewGame(difficulty, opts) {
    if (state === 'loading' || state === 'dying' || state === 'winning') return;
    const diff = DIFFS[difficulty] ? difficulty : 'normal';
    selectedDifficulty = diff;
    storeLastDifficulty();
    refreshMenu();
    clearSave();
    prepareStart();
    const token = buildToken;
    const seed = newSeed();
    getFacePromise().then(function () {
      window.requestAnimationFrame(function () {
        window.setTimeout(function () {
          if (token !== buildToken || state !== 'loading') return;
          startRun({ seed: seed, difficulty: diff, restore: null, token: token });
        }, 35);
      });
    });
  }

  function continueGame() {
    if (state === 'loading' || state === 'dying' || state === 'winning') return;
    if (!validSave(saveData)) {
      saveData = loadSave();
      refreshMenu();
      if (!saveData) {
        toast('ذخیره‌ای برای ادامه پیدا نشد.', '', 2600);
        return;
      }
    }
    const data = saveData;
    prepareStart();
    const token = buildToken;
    getFacePromise().then(function () {
      window.requestAnimationFrame(function () {
        window.setTimeout(function () {
          if (token !== buildToken || state !== 'loading') return;
          startRun({ seed: data.seed, difficulty: data.difficulty, restore: data, token: token });
        }, 35);
      });
    });
  }

  function initRenderer() {
    if (renderer) return true;
    if (!window.THREE) {
      showError('کتابخانهٔ سه‌بعدی بارگذاری نشد. صفحه را دوباره باز کن.');
      return false;
    }
    if (!window.WebGLRenderingContext) {
      showError('مرورگر تو از WebGL پشتیبانی نمی‌کند؛ این بازی به گرافیک سه‌بعدی نیاز دارد.');
      return false;
    }
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: el.canvas,
        antialias: settings.quality !== 'low',
        alpha: false,
        powerPreference: 'high-performance'
      });
    } catch (err) {
      try {
        renderer = new THREE.WebGLRenderer({ canvas: el.canvas });
      } catch (err2) {
        renderer = null;
        showError('ساخت گرافیک سه‌بعدی ممکن نشد. WebGL در مرورگر یا وب‌ویو غیرفعال است.');
        return false;
      }
    }
    renderer.setClearColor(0x020303, 1);
    if (THREE.SRGBColorSpace) renderer.outputColorSpace = THREE.SRGBColorSpace;
    else if (THREE.sRGBEncoding) renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    camera = new THREE.PerspectiveCamera(68, window.innerWidth / Math.max(1, window.innerHeight), 0.06, 70);
    camera.rotation.order = 'YXZ';
    resizeRenderer();
    return true;
  }

  function currentBasePixelRatio() {
    const dpr = window.devicePixelRatio || 1;
    if (settings.quality === 'high') return Math.min(dpr, 1.65);
    if (settings.quality === 'medium') return Math.min(dpr, 1.25);
    return Math.min(dpr, 1);
  }
  function applyRendererSize() {
    if (!renderer) return;
    const base = currentBasePixelRatio();
    const ratio = Math.max(0.75, base * dynamicScale);
    renderer.setPixelRatio(ratio);
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  }
  function resizeRenderer() {
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
    if (camera) {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    applyRendererSize();
    if (renderer && scene && camera && state === 'paused') {
      try { renderer.render(scene, camera); } catch (err) {}
    }
    showRotateHintIfNeeded();
  }

  function createSceneAndLights() {
    if (renderer) {
      // Quality may have been changed in the menu since the last run.
      renderer.shadowMap.enabled = settings.quality !== 'low';
      renderer.shadowMap.needsUpdate = true;
      applyRendererSize();
    }
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x020303);
    if (!camera) return;
    scene.add(camera);

    if (!flashlight) {
      flashlight = new THREE.SpotLight(0xffdfb5, 3.1, 27, 0.47, 0.66, 1.45);
      flashlight.position.set(0.12, -0.16, -0.02);
      camera.add(flashlight);
      flashlightTarget = new THREE.Object3D();
      flashlightTarget.position.set(0.12, -0.16, -10);
      camera.add(flashlightTarget);
      flashlight.target = flashlightTarget;
    }
    configureFlashlightForQuality();

    hemi = new THREE.HemisphereLight(0x33434f, 0x060606, settings.quality === 'low' ? 0.5 : 0.37);
    scene.add(hemi);
    ambient = new THREE.AmbientLight(0x17202a, settings.quality === 'low' ? 0.24 : 0.16);
    scene.add(ambient);
  }

  function disposeRun() {
    if (dyingTimer) { window.clearTimeout(dyingTimer); dyingTimer = null; }
    if (introTimeout) { window.clearTimeout(introTimeout); introTimeout = null; }
    if (enemy) {
      try { enemy.dispose(); } catch (err) { console.error(err); }
      enemy = null;
    }
    if (world) {
      try { world.dispose(); } catch (err) { console.error(err); }
      world = null;
    }
    if (el.hideOverlay) el.hideOverlay.classList.add('hidden');
    if (document.body.classList.contains('in-hide-spot')) document.body.classList.remove('in-hide-spot');
    hideSubtitle();
    hideSpot = null; preHide = null; currentInteract = null;
    hideLookYaw = hideLookPitch = 0;
    dangerAmount = 0; cameraShake = 0; cameraKick = 0;
    if (el.dangerOverlay) el.dangerOverlay.style.opacity = '0';
    if (el.heartbeatOverlay) el.heartbeatOverlay.style.opacity = '0';
    if (el.compass) el.compass.classList.add('hidden');
    if (el.chaseBadge) el.chaseBadge.classList.add('hidden');
    if (el.interactionPrompt) el.interactionPrompt.classList.add('hidden');
    interactionTextLast = '';
    chaseBadgeText = '';
    hideLabelLast = '';
  }

  function playerStartYaw(worldObj) {
    const start = worldObj.cellPoint(worldObj.startIdx);
    let dx = 0 - start.x, dz = 0 - start.z;
    // prefer the first step of the real route into the basement
    try {
      const route = worldObj.findPathPoints(start.x, start.z, worldObj.exitPos.x, worldObj.exitPos.z, true);
      if (route.points.length > 1) {
        dx = route.points[1].x - start.x;
        dz = route.points[1].z - start.z;
      }
    } catch (err) {}
    if (Math.abs(dx) + Math.abs(dz) < 0.001) { dx = 0; dz = 1; }
    return Math.atan2(-dx, -dz);
  }

  function startRun(opts) {
    if (!initRenderer()) {
      state = 'menu';
      if (el.loading) el.loading.classList.add('hidden');
      if (el.menu) el.menu.classList.remove('hidden');
      syncTouchUi();
      refreshMenu();
      return;
    }
    if (!faceAssets) faceAssets = buildFaceFallback();

    disposeRun();
    if (renderer && renderer.renderLists && renderer.renderLists.dispose) {
      try { renderer.renderLists.dispose(); } catch (e0) {}
    }
    keys.clear();
    resetTouchMovement();
    resetLookPointer();
    mouseDrag = null;
    clearToasts();
    if (el.jumpscare) el.jumpscare.classList.add('hidden');
    if (el.flashWhite) el.flashWhite.classList.remove('show');
    if (el.fadeOverlay) { el.fadeOverlay.classList.remove('show'); el.fadeOverlay.classList.add('hidden'); }

    runSeed = opts.seed >>> 0 || 1;
    runDifficulty = DIFFS[opts.difficulty] ? opts.difficulty : 'normal';
    selectedDifficulty = runDifficulty;
    storeLastDifficulty();
    countdownTotal = COUNTDOWNS[runDifficulty] || COUNTDOWNS.normal;

    try {
      createSceneAndLights();
      world = new window.HorrorWorld({
        scene: scene,
        seed: runSeed,
        difficulty: runDifficulty,
        quality: settings.quality,
        assets: window.HorrorAssets
      });
      enemy = new window.HorrorEnemy({
        world: world,
        faceTexture: faceAssets.faceTexture
      });
    } catch (err) {
      console.error(err);
      if (enemy) { try { enemy.dispose(); } catch (e1) {} enemy = null; }
      if (world) { try { world.dispose(); } catch (e2) {} world = null; }
      state = 'menu';
      buildToken++;
      if (el.loading) el.loading.classList.add('hidden');
      if (el.menu) el.menu.classList.remove('hidden');
      syncTouchUi();
      refreshMenu();
      showError('ساخت زیرزمین با خطا روبه‌رو شد: ' + (err && err.message ? err.message : err));
      return;
    }

    const restore = opts.restore;
    enemy.suspectedHide = null;
    enemy.hideCheckTimer = 0;
    enemy.seesPlayer = false;
    enemy.pathPoints = [];
    enemy.pathIndex = 0;
    enemy._prevX = enemy.position.x;
    enemy._prevZ = enemy.position.z;
    let hideRestored = false;

    if (restore) {
      elapsed = Math.max(0, restore.elapsed || 0);
      countdownRemaining = restore.countdownRemaining == null ? Math.max(0, countdownTotal - elapsed) : Math.max(0, restore.countdownRemaining);
      blackout = !!restore.blackout || countdownRemaining <= 0;
      threatStage = blackout ? 5 : clamp(Math.floor((1 - countdownRemaining / countdownTotal) * 5), 0, 4);

      try {
        world.restoreState(restore.world);
        enemy.restoreState(restore.enemy);
      } catch (err) {
        console.error('restore failed', err);
        showError('بازگردانی ذخیره با خطا روبه‌رو شد؛ بازی ادامه پیدا می‌کند.');
      }
      const sp = restore.player;
      player.x = sp.x; player.z = sp.z;
      player.yaw = sp.yaw || 0; player.pitch = clamp(sp.pitch || 0, -1.35, 1.35);
      player.crouch = !!sp.crouch;
      player.eyeY = player.crouch ? 1.06 : 1.68;
      player.vx = 0; player.vz = 0; player.moving = false; player.running = false;
      player.bobX = player.bobY = player.roll = 0;
      hasKey = !!world.keyPickup.collected;
      cluesFound = world.getClueProgress();
      battery = clamp(typeof restore.battery === 'number' ? restore.battery : 100, 0, 100);
      batteryDeadWarned = battery <= 0;
      lowBatteryWarned = battery < 20;
      flashlightOn = !!restore.flashlightOn && battery > 0;
      hideLookYaw = 0; hideLookPitch = 0;

      if (sp.hidden) {
        let found = null;
        for (let k = 0; k < world.hideSpots.length; k++) {
          if (world.hideSpots[k].id === sp.hideSpotId) { found = world.hideSpots[k]; break; }
        }
        if (found) {
          hideSpot = found;
          player.hidden = true;
          preHide = sp.preHide || { x: found.point.x, z: found.point.z, yaw: player.yaw, pitch: player.pitch, flashlightOn: !!restore.preHideFlashlight };
          player.x = found.point.x; player.z = found.point.z;
          hideLookYaw = clamp(sp.hideLookYaw || 0, -0.32, 0.32);
          hideLookPitch = clamp(sp.hideLookPitch || 0, -0.16, 0.16);
          flashlightOn = false;
          if (el.hideOverlay) el.hideOverlay.classList.remove('hidden');
          document.body.classList.add('in-hide-spot');
        } else {
          player.hidden = false;
          hideSpot = null;
          preHide = null;
          player.eyeY = player.crouch ? 1.06 : 1.68;
        }
      } else {
        player.hidden = false;
        hideSpot = null;
        preHide = null;
        player.eyeY = player.crouch ? 1.06 : 1.68;
      }
      playerPos.set(player.x, 0, player.z);
      if (world.resolvePenetration(playerPos, 0.345)) {
        player.x = playerPos.x; player.z = playerPos.z;
      }
      if (hasKey) {
        world.setExitUnlockedVisual();
      } else if (world.exitDoor) {
        const exitD = world.exitDoor;
        if (exitD.lockMesh) {
          exitD.lockMesh.material = (exitD.locked && !exitD.unlocked)
            ? world._doorMats.lockMatOn : world._doorMats.lockMatOff;
        }
        if (exitD.signMat) exitD.signMat.color.set(exitD.unlocked ? 0xffffff : 0xff7064);
        if (world.exitGlow) world.exitGlow.material.color.set(exitD.unlocked ? 0x7dffc0 : 0x3f705d);
      }
      hideRestored = player.hidden;
    } else {
      elapsed = 0;
      countdownRemaining = countdownTotal;
      blackout = false;
      threatStage = 0;
      cluesFound = 0;
      hasKey = false;
      battery = 100;
      lowBatteryWarned = false;
      batteryDeadWarned = false;
      flashlightOn = true;
      const start = world.cellPoint(world.startIdx);
      player.x = start.x; player.z = start.z;
      player.yaw = playerStartYaw(world);
      player.pitch = -0.03;
      player.crouch = false;
      player.hidden = false;
      player.vx = 0; player.vz = 0; player.moving = false; player.running = false;
      player.eyeY = 1.68; player.bobX = player.bobY = player.roll = 0;
      hideSpot = null; preHide = null;
      hideLookYaw = hideLookPitch = 0;
      playerPos.set(player.x, 0, player.z);
      if (el.hideOverlay) el.hideOverlay.classList.add('hidden');
      if (document.body.classList.contains('in-hide-spot')) document.body.classList.remove('in-hide-spot');
      world.setKeyBeaconVisible(false);
      keyBeaconShown = false;
      // fresh world: the exit is locked, dark and red until the key is found
      if (world.exitDoor) {
        world.exitDoor.unlocked = false;
        world.exitDoor.locked = true;
        if (world.exitDoor.lockMesh) world.exitDoor.lockMesh.material = world._doorMats.lockMatOn;
        if (world.exitDoor.signMat) world.exitDoor.signMat.color.set(0xff7064);
        if (world.exitGlow) world.exitGlow.material.color.set(0x3f705d);
      }
    }

    world.blackout = blackout;
    world.threatStage = threatStage;
    world.time = 0;
    enemy.setStage(threatStage);
    keyBeaconShown = false;
    applyFlashlightState(flashlightOn);

    playerPos.set(player.x, 0, player.z);
    stepTimer = 0.2;
    bumpTimer = 0;
    bobPhase = 0;
    uiTick = 0;
    objectiveTextLast = '';
    interactionTextLast = '';
    chaseBadgeText = '';
    hideLabelLast = '';
    lastNearbyText = '';
    lastNearbyClass = '';
    saveTimer = 7.5;
    dynamicScale = 1;
    applyRendererSize();
    scareTimer = restore ? 24 : (runDifficulty === 'nightmare' ? 18 : (runDifficulty === 'easy' ? 34 : 26)) + Math.random() * 12;
    perfAccum = 0; perfFrames = 0; perfCheck = 2;
    pointerLockBroken = false;

    state = 'playing';
    buildToken++;
    if (el.loading) el.loading.classList.add('hidden');
    if (el.hud) el.hud.classList.remove('hidden');
    if (el.pauseScreen) el.pauseScreen.classList.add('hidden');
    if (el.deathScreen) el.deathScreen.classList.add('hidden');
    if (el.winScreen) el.winScreen.classList.add('hidden');
    if (el.settingsScreen) el.settingsScreen.classList.add('hidden');
    if (el.controlsScreen) el.controlsScreen.classList.add('hidden');
    if (el.menu) el.menu.classList.add('hidden');
    if (document.body.classList.contains('touch-playing') !== isTouch) {
      document.body.classList.toggle('touch-playing', isTouch);
    }
    document.body.classList.add('playing');
    document.body.classList.toggle('in-hide-spot', !!player.hidden);
    syncTouchUi();
    if (el.dangerOverlay) el.dangerOverlay.classList.remove('critical');
    audio.setEnabled(settings.sound);
    audio.setVolume(settings.volume);
    audio.resumeAll();

    lastFrameTime = performance.now();
    updatePlayer(0);
    updateAmbient(0);
    updateFlashlight(0);
    updateInteractionPrompt();
    updateHud(0, true);
    updateCamera(0);
    updateContinueUi();

    if (!restore) {
      clearToasts();
      if (el.introCard) {
        el.introCard.classList.remove('hidden');
        if (introTimeout) window.clearTimeout(introTimeout);
        introTimeout = window.setTimeout(function () {
          if (el.introCard) el.introCard.classList.add('hidden');
          introTimeout = null;
        }, 4300);
      }
      toast('زیرزمین را بگرد؛ پیش از رسیدن پژمان، کلید خروج را پیدا کن.', '', 4600);
    } else if (hideRestored) {
      toast('از همان‌جا که پنهان شده بودی ادامه دادی.', '', 3000);
    }

    if (el.jumpscare) el.jumpscare.classList.add('hidden');
    if (el.flashWhite) el.flashWhite.classList.remove('show');
    if (el.fadeOverlay) { el.fadeOverlay.classList.remove('show'); el.fadeOverlay.classList.add('hidden'); }
    if (!isTouch) requestMouseLook();
    showRotateHintIfNeeded();
  }

  function pauseGame() {
    if (state !== 'playing') return;
    state = 'paused';
    keys.clear();
    resetTouchMovement();
    resetLookPointer();
    mouseDrag = null;
    if (player) {
      player.vx = 0; player.vz = 0; player.moving = false; player.running = false;
    }
    if (introTimeout) { window.clearTimeout(introTimeout); introTimeout = null; }
    if (el.introCard) el.introCard.classList.add('hidden');
    if (rotateTimer) { window.clearTimeout(rotateTimer); rotateTimer = null; }
    if (el.rotateHint) el.rotateHint.classList.add('hidden');
    if (el.hud) el.hud.classList.add('hidden');
    if (el.mobileControls) el.mobileControls.classList.add('hidden');
    document.body.classList.remove('touch-playing', 'playing');
    hideSubtitle();
    if (el.interactionPrompt) el.interactionPrompt.classList.add('hidden');
    if (el.compass) el.compass.classList.add('hidden');
    if (el.pauseScreen) {
      if (el.pauseStats) {
        let stats = 'زمان: ' + formatTime(elapsed) + ' · سرنخ‌ها: ' + toFa(cluesFound) + ' از ۳';
        if (hasKey) stats += ' · کلید اصلی را داری';
        if (enemy && !enemy.caught) {
          stats += enemy.state === 'chase' ? ' · پژمان در تعقیب توست' :
            ' · فاصلهٔ پژمان: ' + toFa(Math.round(enemy.distance)) + ' متر';
        }
        if (blackout) stats += ' · تاریکی کامل';
        el.pauseStats.textContent = stats;
      }
      el.pauseScreen.classList.remove('hidden');
    }
    saveGame(true);
    audio.pauseAll();
    letGoPointer();
    ignoreEscUntil = performance.now() + 330;
  }

  function resumeGame() {
    if (state !== 'paused') return;
    if (!world || !enemy) {
      goMenu();
      return;
    }
    state = 'playing';
    if (el.pauseScreen) el.pauseScreen.classList.add('hidden');
    if (el.controlsScreen) el.controlsScreen.classList.add('hidden');
    if (el.hud) el.hud.classList.remove('hidden');
    syncTouchUi();
    document.body.classList.add('playing');
    if (player.hidden && el.hideOverlay) el.hideOverlay.classList.remove('hidden');
    if (!player.hidden && el.hideOverlay) el.hideOverlay.classList.add('hidden');
    audio.setEnabled(settings.sound);
    audio.setVolume(settings.volume);
    audio.resumeAll();
    keys.clear();
    resetTouchMovement();
    uiTick = 0;
    lastFrameTime = performance.now();
    updateInteractionPrompt();
    updateHud(0, true);
    if (!isTouch) requestMouseLook();
    showRotateHintIfNeeded();
  }

  function goMenu() {
    if (state === 'playing') pauseGame();
    else if (state === 'paused') saveGame(true);
    audio.pauseAll();
    audio.stopSpeech();
    letGoPointer();
    state = 'menu';
    buildToken++;
    const screens = document.querySelectorAll('.screen');
    for (let i = 0; i < screens.length; i++) screens[i].classList.add('hidden');
    if (el.jumpscare) el.jumpscare.classList.add('hidden');
    if (el.hideOverlay) el.hideOverlay.classList.add('hidden');
    if (el.introCard) el.introCard.classList.add('hidden');
    if (el.loading) el.loading.classList.add('hidden');
    if (el.flashWhite) el.flashWhite.classList.remove('show');
    if (el.fadeOverlay) { el.fadeOverlay.classList.remove('show'); el.fadeOverlay.classList.add('hidden'); }
    if (el.hud) el.hud.classList.add('hidden');
    if (el.mobileControls) el.mobileControls.classList.add('hidden');
    if (el.compass) el.compass.classList.add('hidden');
    if (el.dangerOverlay) el.dangerOverlay.style.opacity = '0';
    if (el.heartbeatOverlay) el.heartbeatOverlay.style.opacity = '0';
    document.body.classList.remove('playing', 'touch-playing', 'in-hide-spot');
    if (el.menu) el.menu.classList.remove('hidden');
    disposeRun();
    if (player) {
      player.hidden = false; player.crouch = false; player.moving = false; player.running = false;
    }
    selectedDifficulty = DIFFS[runDifficulty] ? runDifficulty : selectedDifficulty;
    saveData = loadSave();
    refreshMenu();
    syncTouchUi();
  }

  function clearDeathTimer() {
    if (dyingTimer) { window.clearTimeout(dyingTimer); dyingTimer = null; }
  }

  function triggerCaught(reason) {
    if (state !== 'playing') return;
    state = 'dying';
    keys.clear();
    resetTouchMovement();
    resetLookPointer();
    mouseDrag = null;
    if (player) {
      player.vx = 0; player.vz = 0; player.moving = false; player.running = false;
    }
    clearSave();
    clearToasts();
    hideSubtitle();
    if (introTimeout) { window.clearTimeout(introTimeout); introTimeout = null; }
    if (el.introCard) el.introCard.classList.add('hidden');
    if (el.hud) el.hud.classList.add('hidden');
    if (el.mobileControls) el.mobileControls.classList.add('hidden');
    if (el.interactionPrompt) el.interactionPrompt.classList.add('hidden');
    if (el.compass) el.compass.classList.add('hidden');
    document.body.classList.remove('playing', 'touch-playing');
    letGoPointer();
    audio.stopSpeech();
    audio.playJumpscare();
    cameraShake = prefersReduced ? 0.2 : 0.9;
    if (el.flashWhite) el.flashWhite.classList.remove('show');
    if (el.jumpscare) {
      el.jumpscare.classList.remove('hidden');
      el.jumpscare.setAttribute('aria-hidden', 'false');
    }
    window.setTimeout(function () { if (el.flashWhite) el.flashWhite.classList.add('show'); }, 40);
    window.setTimeout(function () { if (el.flashWhite) el.flashWhite.classList.remove('show'); }, 190);

    const caughtLine = reason === 'hidden'
      ? 'پشت کمد ایستاده بود؛ در را کشید. در آن تاریکی، صدایش آخرین چیزی بود که شنیدی. او قصد تعرض داشت؛ تو میان کمد گیر افتادی.'
      : 'در تاریکی زیرزمین، پژمان به تو رسید. نفس‌هایش نزدیک بود و راه فراری نمانده بود. او قصد تعرض داشت.';
    clearDeathTimer();
    dyingTimer = window.setTimeout(function () {
      dyingTimer = null;
      if (state !== 'dying') return;
      if (el.jumpscare) el.jumpscare.classList.add('hidden');
      if (el.jumpscare) el.jumpscare.setAttribute('aria-hidden', 'true');
      if (el.flashWhite) el.flashWhite.classList.remove('show');
      state = 'dead';
      showDeathScreen(caughtLine);
    }, 1600);
  }

  function endStats() {
    let s = 'سختی: ' + DIFFS[runDifficulty].label + ' · زمان: ' + formatTime(elapsed) +
      ' · سرنخ‌ها: ' + toFa(cluesFound) + ' از ۳';
    s += ' · باتری‌های برداشته‌شده: ' + toFa(collectedBatteryCount());
    if (blackout) s += ' · زیرزمین در تاریکی کامل بود';
    return s;
  }

  function showDeathScreen(line) {
    if (el.deathQuote) el.deathQuote.textContent = line;
    if (el.deathStats) el.deathStats.textContent = endStats();
    if (el.deathScreen) el.deathScreen.classList.remove('hidden');
    syncTouchUi();
    updateContinueUi();
    audio.pauseAll();
  }

  function escapeWin() {
    if (state !== 'playing') return;
    state = 'winning';
    keys.clear();
    resetTouchMovement();
    resetLookPointer();
    mouseDrag = null;
    if (player) {
      player.vx = 0; player.vz = 0; player.moving = false; player.running = false;
    }
    clearSave();
    hideSubtitle();
    if (introTimeout) { window.clearTimeout(introTimeout); introTimeout = null; }
    if (el.introCard) el.introCard.classList.add('hidden');
    if (el.hud) el.hud.classList.add('hidden');
    if (el.mobileControls) el.mobileControls.classList.add('hidden');
    if (el.interactionPrompt) el.interactionPrompt.classList.add('hidden');
    if (el.compass) el.compass.classList.add('hidden');
    document.body.classList.remove('playing', 'touch-playing');
    letGoPointer();
    audio.stopSpeech();
    if (el.fadeOverlay) {
      el.fadeOverlay.classList.remove('hidden');
      el.fadeOverlay.classList.add('show');
    }
    window.setTimeout(function () {
      if (state !== 'winning') return;
      state = 'won';
      if (el.fadeOverlay) { el.fadeOverlay.classList.remove('show'); el.fadeOverlay.classList.add('hidden'); }
      if (el.flashWhite) el.flashWhite.classList.remove('show');
      if (el.winQuote) {
        el.winQuote.textContent = 'درِ خروج باز شد و پله‌ها تو را به هوای سردِ بیرون رساندند. پشت سرت، هنوز صدای قدم‌های پژمان از زیرزمین می‌آمد.';
      }
      if (el.winStats) el.winStats.textContent = endStats();
      if (el.winScreen) el.winScreen.classList.remove('hidden');
      syncTouchUi();
      audio.pauseAll();
      updateContinueUi();
    }, 980);
  }

  // ------------------------------ player ------------------------------- //
  function enterHide(spot) {
    if (state !== 'playing' || !player || player.hidden || !spot) return;
    preHide = {
      x: player.x, z: player.z, yaw: player.yaw, pitch: player.pitch,
      flashlightOn: flashlightOn
    };
    player.hidden = true;
    hideSpot = spot;
    player.crouch = false;
    player.vx = 0; player.vz = 0; player.moving = false; player.running = false;
    player.x = spot.point.x; player.z = spot.point.z;
    playerPos.set(player.x, 0, player.z);
    hideLookYaw = 0; hideLookPitch = 0;
    keys.clear();
    resetTouchMovement();
    if (flashlightOn) applyFlashlightState(false);

    // Decide whether Pejman saw the player go in before telling him.
    let suspected = false;
    if (enemy && !enemy.caught) {
      const recently = enemy.elapsed - enemy.lastSeenTime < 3.2 && enemy.distance < 9.5;
      suspected = enemy.seesPlayer || recently || (enemy.state === 'chase' && enemy.distance < 10.5);
      emitNoise(spot.point.x, spot.point.z, 5.0, 'hide-enter');
      if (suspected) enemy.notifyHide(spot, true);
      else if (enemy.state === 'chase') enemy.notifyHide(spot, false);
    } else {
      emitNoise(spot.point.x, spot.point.z, 5.0, 'hide-enter');
    }

    if (el.hideOverlay) el.hideOverlay.classList.remove('hidden');
    document.body.classList.add('in-hide-spot');
    hideLabelLast = '';
    if (el.hideLabel) {
      el.hideLabel.textContent = suspected
        ? 'او دیدت وارد کمد شدی... نفس‌هایت را نگه دار'
        : 'پشت درِ کمد پنهان شده‌ای — E برای خروج';
      hideLabelLast = el.hideLabel.textContent;
    }
    audio.playDoor(false, panFor(spot.x, spot.z));
    toast(suspected ? 'پژمان دیدت وارد کمد شدی...' : 'پنهان شدی. چراغ خاموش است و دیرتر می‌بیندت.', suspected ? 'warn' : '', 3800);
    updateInteractionPrompt();
    updateHud(0, true);
  }

  function exitHide() {
    if (state !== 'playing' || !player || !player.hidden) return;
    const spot = hideSpot;
    const restore = preHide;
    player.hidden = false;
    hideSpot = null;
    hideLookYaw = 0; hideLookPitch = 0;
    if (restore) {
      player.x = restore.x; player.z = restore.z;
      player.yaw = restore.yaw; player.pitch = restore.pitch;
    }
    playerPos.set(player.x, 0, player.z);
    if (world && world.resolvePenetration(playerPos, 0.345)) {
      player.x = playerPos.x; player.z = playerPos.z;
    }
    if (el.hideOverlay) el.hideOverlay.classList.add('hidden');
    document.body.classList.remove('in-hide-spot');
    const wasSuspected = !!(enemy && enemy.suspectedHide === spot);
    if (enemy && !enemy.caught) enemy.notifyUnhide();
    if (spot) audio.playDoor(false, panFor(spot.x, spot.z));
    emitNoise(player.x, player.z, 6.7, 'hide-exit');
    if (restore && restore.flashlightOn && battery > 0) applyFlashlightState(true);
    preHide = null;
    toast(wasSuspected ? 'از کمد بیرون آمدی؛ او هنوز نزدیک است.' : 'از کمد بیرون آمدی.', wasSuspected ? 'warn' : '', 2400);
    updateInteractionPrompt();
    updateHud(0, true);
  }

  function toggleCrouch() {
    if (state !== 'playing' || !player) return;
    if (player.hidden) {
      toast('داخل کمد جا برای خم شدن نیست.', '', 1800);
      return;
    }
    player.crouch = !player.crouch;
    audio.uiClick();
    toast(player.crouch ? 'خم شدی؛ قدم‌هایت آرام‌تر و صدایت کمتر است.' : 'ایستادی.', '', 1700);
  }

  function usePickup(p) {
    if (!p || p.collected || !world) return;
    if (p.kind === 'battery') {
      if (battery >= 99.5) {
        toast('باتری پر است؛ برای بعد نگهش دار.', 'warn', 2400);
        audio.playBump();
        return;
      }
      world.collectPickup(p);
      battery = Math.min(100, battery + 35);
      lowBatteryWarned = battery < 20;
      batteryDeadWarned = battery <= 0;
      audio.playPickup('battery');
      toast('باتری برداشتی: ۳۵٪ شارژ بیشتر.', 'good', 3000);
      emitNoise(p.pos.x, p.pos.z, 2.5, 'pickup');
      updateFlashlight(0);
      updateHud(0, true);
      saveGame(true);
      return;
    }
    world.collectPickup(p);
    if (p.kind === 'clue') {
      cluesFound = world.getClueProgress();
      audio.playPickup('clue');
      toast(p.text, 'clue', 9200, 'سرنخ ' + toFa(cluesFound) + ' از ۳');
      emitNoise(p.pos.x, p.pos.z, 2.4, 'pickup');
      updateObjective(true);
      updateKeyBeacon();
      updateHud(0, true);
      saveGame(true);
    } else if (p.kind === 'key') {
      hasKey = true;
      cluesFound = world.getClueProgress();
      audio.playPickup('key');
      world.setKeyBeaconVisible(false);
      world.setExitUnlockedVisual();
      toast('کلید اصلی را پیدا کردی! حالا به در خروج برس و بازش کن.', 'good', 5600);
      if (enemy && !enemy.caught) enemy.notifyKeyFound();
      emitNoise(p.pos.x, p.pos.z, 6.2, 'key');
      updateObjective(true);
      updateKeyBeacon();
      updateHud(0, true);
      saveGame(true);
    }
  }

  function interact() {
    if (state !== 'playing' || !world || !player) return;
    if (player.hidden) {
      exitHide();
      return;
    }
    playerPos.set(player.x, 0, player.z);
    const inter = world.nearestInteraction(playerPos, hasKey, false);
    if (!inter) return;
    if (inter.type === 'pickup') {
      usePickup(inter.target);
      return;
    }
    if (inter.type === 'hide') {
      const spot = inter.target;
      audio.uiClick();
      enterHide(spot);
      return;
    }
    if (inter.type === 'door') {
      const d = inter.target;
      const result = world.toggleDoor(d, 'player', hasKey, playerPos);
      if (result.type === 'exit-opened') {
        audio.playDoor(false, panFor(d.x, d.z));
        emitNoise(d.x, d.z, 7.5, 'door');
        escapeWin();
      } else if (result.type === 'locked') {
        audio.playDoor(true, panFor(d.x, d.z));
        const keyWord = d.kind === 'exit' ? 'در خروج' : 'این در';
        toast(keyWord + ' قفل است؛ کلید اصلی لازم است.', 'warn', 3100);
        emitNoise(d.x, d.z, 4.3, 'door');
      } else if (result.type === 'blocked') {
        audio.playBump();
        toast('در به پایت گیر کرده؛ کمی عقب‌تر بایست.', '', 2100);
      }
      // opened / closed / unlocked-opened are queued as world events and play next frame
      uiTick = 0;
      updateInteractionPrompt();
    }
  }

  function updatePlayer(dt) {
    if (!world || !player) return;
    playerPos.set(player.x, 0, player.z);

    let forwardInput = 0, strafeInput = 0;
    if (keys.has('KeyW')) forwardInput += 1;
    if (keys.has('KeyS')) forwardInput -= 1;
    if (keys.has('KeyD')) strafeInput += 1;
    if (keys.has('KeyA')) strafeInput -= 1;
    if (isTouch) {
      forwardInput += -touchJoy.y;
      strafeInput += touchJoy.x;
    }
    const inputMag = Math.hypot(forwardInput, strafeInput);
    if (inputMag > 1) { forwardInput /= inputMag; strafeInput /= inputMag; }

    const runHeld = keys.has('ShiftLeft') || keys.has('ShiftRight') || touchRunHeld;
    const wantsMove = Math.hypot(forwardInput, strafeInput) > 0.07;
    player.running = wantsMove && runHeld && !player.crouch && !player.hidden;

    const sinY = Math.sin(player.yaw), cosY = Math.cos(player.yaw);
    const dirX = -sinY * forwardInput + cosY * strafeInput;
    const dirZ = -cosY * forwardInput - sinY * strafeInput;
    let speed = 0;
    if (!player.hidden) {
      speed = player.crouch ? 1.65 : (player.running ? 5.65 : 3.15);
    }
    const targetVX = dirX * speed, targetVZ = dirZ * speed;
    const accel = 1 - Math.exp(-dt * 13);
    player.vx += (targetVX - player.vx) * accel;
    player.vz += (targetVZ - player.vz) * accel;
    if (Math.abs(player.vx) + Math.abs(player.vz) < 0.003) {
      player.vx = 0; player.vz = 0;
    }

    if (dt <= 0) {
      player.actualSpeed = 0;
      player.moving = false;
      return;
    }

    if (world.resolvePenetration(playerPos, 0.345)) {
      player.x = playerPos.x; player.z = playerPos.z;
    }

    const baseX = playerPos.x, baseZ = playerPos.z;
    if (!player.hidden) {
      const mx = player.vx * dt, mz = player.vz * dt;
      const res = world.moveWithCollision(playerPos, mx, mz, 0.34, false);
      if (Math.abs(mx) > 0.00001 && !res.movedX) player.vx = 0;
      if (Math.abs(mz) > 0.00001 && !res.movedZ) player.vz = 0;
      const movedX = playerPos.x - baseX, movedZ = playerPos.z - baseZ;
      const actualMoved = Math.hypot(movedX, movedZ);
      const actualSpeed = actualMoved / dt;
      player.actualSpeed = damp(player.actualSpeed, actualSpeed, 14, dt);
      player.moving = actualSpeed > 0.22;
      player.x = playerPos.x; player.z = playerPos.z;

      const wantMove = wantsMove ? Math.hypot(targetVX, targetVZ) * dt : 0;
      bumpTimer = Math.max(0, bumpTimer - dt);
      if (wantMove > 0.018 && actualMoved < wantMove * 0.44 && bumpTimer <= 0) {
        bumpTimer = 0.62;
        audio.playBump();
        cameraKick = Math.max(cameraKick, prefersReduced ? 0.025 : 0.075);
        emitNoise(player.x, player.z, 4.4, 'bump');
      }

      if (player.moving) {
        stepTimer -= dt;
        if (stepTimer <= 0) {
          const gain = player.crouch ? 0.045 : (player.running ? 0.15 : 0.09);
          audio.playFootstep({ gain: gain, pan: 0 });
          const noiseRadius = player.crouch ? 3.0 : (player.running ? 15.0 : 7.4);
          emitNoise(player.x, player.z, noiseRadius, 'step');
          stepTimer = player.crouch ? 0.67 : (player.running ? 0.295 : 0.49);
        }
      } else {
        stepTimer = Math.min(stepTimer, 0.25);
      }

      if (player.moving) {
        bobPhase += dt * (player.running ? 11.8 : 7.1) * (player.crouch ? 0.8 : 1);
      }
      if (bobPhase > Math.PI * 400) bobPhase -= Math.PI * 400;
      const bobAmp = player.moving ? (player.crouch ? 0.008 : (player.running ? 0.036 : 0.018)) * (prefersReduced ? 0.35 : 1) : 0;
      player.eyeY = damp(player.eyeY, player.crouch ? 1.06 : 1.68, 11, dt);
      player.bobY = damp(player.bobY, Math.sin(bobPhase * 2) * bobAmp, 14, dt);
      player.bobX = damp(player.bobX, Math.cos(bobPhase) * bobAmp * 0.52, 14, dt);
      const strafeAmount = wantsMove ? strafeInput : 0;
      player.roll = damp(player.roll, Math.cos(bobPhase) * bobAmp * 0.13 + strafeAmount * 0.012, 10, dt);
    } else {
      player.vx = 0; player.vz = 0; player.moving = false; player.running = false;
      player.actualSpeed = 0;
      player.eyeY = damp(player.eyeY, 1.68, 9, dt);
      player.bobY = damp(player.bobY, 0, 12, dt);
      player.bobX = damp(player.bobX, 0, 12, dt);
      player.roll = damp(player.roll, 0, 10, dt);
    }
    playerPos.set(player.x, 0, player.z);
  }

  function updateCountdown(dt) {
    if (!world) return;
    if (countdownRemaining > 0) {
      countdownRemaining = Math.max(0, countdownRemaining - dt);
    }
    if (countdownRemaining <= 0 && !blackout) {
      blackout = true;
      world.blackout = true;
      audio.playStinger();
      cameraShake = Math.max(cameraShake, prefersReduced ? 0.12 : 0.34);
      toast('برق زیرزمین کامل قطع شد. پژمان دیگر با چشم نمی‌بیند؛ با گوش می‌شنود.', 'warn', 6400);
      uiTick = 0;
    }
    const stage = blackout ? 5 : clamp(Math.floor((1 - countdownRemaining / countdownTotal) * 5), 0, 4);
    if (stage !== threatStage) {
      threatStage = stage;
      if (enemy) enemy.setStage(stage);
      uiTick = 0;
    }
    world.threatStage = threatStage;
    world.blackout = blackout;
  }

  function updateAmbient(dt) {
    if (!hemi || !ambient) return;
    const blackoutFactor = blackout ? 0.28 : 1;
    const stageFactor = Math.max(0.55, 1 - threatStage * 0.065);
    const baseHemi = settings.quality === 'low' ? 0.5 : 0.37;
    const baseAmbient = settings.quality === 'low' ? 0.24 : 0.16;
    const targetHemi = baseHemi * blackoutFactor * stageFactor;
    const targetAmbient = baseAmbient * (blackout ? 0.42 : 1) * Math.max(0.62, 1 - threatStage * 0.05);
    hemi.intensity = damp(hemi.intensity, targetHemi, 2.2, dt || 1);
    ambient.intensity = damp(ambient.intensity, targetAmbient, 2.2, dt || 1);
    if (scene && scene.fog && world && typeof scene.fog.density === 'number') {
      const targetFog = world.cfg.fog * (blackout ? 1.42 : 1) * (1 + threatStage * 0.022);
      scene.fog.density = damp(scene.fog.density, targetFog, 1.5, dt || 1);
    }
  }

  function updateRandomScare(dt) {
    if (!enemy || enemy.caught || player.hidden) return;
    scareTimer -= dt;
    if (scareTimer > 0) return;
    const scale = runDifficulty === 'easy' ? 1.28 : (runDifficulty === 'nightmare' ? 0.76 : 1);
    scareTimer = (27 + Math.random() * 22) * scale;
    // A sudden face and a scrape in the dark; it never harms the player, but
    // it makes the basement feel unpredictable even when he is far away.
    if (state !== 'playing' || enemy.state === 'chase' || enemy.distance < 6.5) return;
    if (!el.jumpscare || !el.jumpscare.classList.contains('hidden')) return;
    el.jumpscare.classList.remove('hidden');
    el.jumpscare.setAttribute('aria-hidden', 'false');
    audio.playStinger();
    audio.playWhisper(Math.random() * 1.6 - 0.8);
    cameraShake = Math.max(cameraShake, prefersReduced ? 0.06 : 0.15);
    window.setTimeout(function () {
      if (state === 'playing' || state === 'paused') {
        if (el.jumpscare) el.jumpscare.classList.add('hidden');
        if (el.jumpscare) el.jumpscare.setAttribute('aria-hidden', 'true');
      }
    }, 205);
  }

  function updateDanger(dt) {
    if (!el.dangerOverlay || !el.heartbeatOverlay) return;
    if (!world || !enemy || !player) {
      el.dangerOverlay.style.opacity = '0';
      el.heartbeatOverlay.style.opacity = '0';
      return;
    }
    let prox = 0;
    let checkingHide = false;
    if (player.hidden && enemy.suspectedHide) {
      checkingHide = true;
      const hp = enemy.suspectedHide.point;
      const d = Math.hypot(enemy.position.x - hp.x, enemy.position.z - hp.z);
      prox = clamp(1 - (d - 1.2) / 8.5, 0, 1);
      if (enemy.state === 'search') prox = Math.max(prox, 0.68);
    } else {
      prox = clamp(1 - (enemy.distance - 1.2) / 11.5, 0, 1);
    }
    const chase = !enemy.caught && (enemy.state === 'chase' || (checkingHide && enemy.state === 'search'));
    let danger = clamp(prox * 0.74 + (chase ? 0.36 : 0), 0, 1);
    if (checkingHide) danger = Math.max(danger, 0.6 + prox * 0.4);
    if (enemy.caught) danger = 1;
    dangerAmount = damp(dangerAmount, danger, 5.5, dt || 1);
    const pulseRate = checkingHide ? 9.8 : (chase ? 7.4 : 3.6);
    const pulse = 0.5 + 0.5 * Math.sin(elapsed * pulseRate + Math.sin(elapsed * 1.7) * 0.8);
    const rs = prefersReduced ? 0.45 : 1;
    el.dangerOverlay.style.opacity = (dangerAmount * (0.17 + 0.43 * pulse) * (prefersReduced ? 0.7 : 1)).toFixed(3);
    el.heartbeatOverlay.style.opacity = (dangerAmount * (0.16 + 0.3 * pulse) * 0.9).toFixed(3);
    if (el.dangerOverlay.classList.contains('critical') !== (dangerAmount > 0.72)) {
      el.dangerOverlay.classList.toggle('critical', dangerAmount > 0.72);
    }
    const targetShake = dangerAmount * (chase ? 0.034 : 0.015) * rs + (checkingHide ? 0.026 * rs : 0);
    if (targetShake > 0.002) cameraShake = Math.max(cameraShake, targetShake);
    audio.update(dt || 0, {
      proximity: prox,
      chase: chase,
      danger: dangerAmount,
      stage: threatStage,
      hidden: !!player.hidden
    });
  }

  function updateCamera(dt) {
    if (!camera || !player) return;
    const shakeDecay = dt || 0.016;
    cameraShake = damp(cameraShake, 0, 3.6, shakeDecay);
    if (cameraShake < 0.0005) cameraShake = 0;
    cameraKick = damp(cameraKick, 0, 9, shakeDecay);
    if (cameraKick < 0.0003) cameraKick = 0;

    let targetFov = 68;
    if (prefersReduced) targetFov = 66;
    else if (player.hidden) targetFov = 66;
    else if (enemy && !enemy.caught) {
      targetFov = 68 + (enemy.state === 'chase' ? 4.2 : 0) + dangerAmount * 2.3;
    }
    targetFov = clamp(targetFov, 62, 78);
    const newFov = damp(camera.fov, targetFov, 2.8, dt || 0.016);
    if (Math.abs(newFov - camera.fov) > 0.008) {
      camera.fov = newFov;
      camera.updateProjectionMatrix();
    }

    const shake = cameraShake * (prefersReduced ? 0.38 : 1);
    if (player.hidden && hideSpot) {
      camera.position.set(hideSpot.cameraPos.x, hideSpot.cameraPos.y, hideSpot.cameraPos.z);
      camera.rotation.y = hideSpot.yaw + hideLookYaw + (Math.random() - 0.5) * shake * 0.05;
      camera.rotation.x = hideLookPitch + (Math.random() - 0.5) * shake * 0.04;
      camera.rotation.z = (Math.random() - 0.5) * shake * 0.05;
    } else {
      camera.position.set(
        player.x + player.bobX * 0.55 + (Math.random() - 0.5) * shake,
        player.eyeY + player.bobY + (Math.random() - 0.5) * shake * 0.68,
        player.z + (Math.random() - 0.5) * shake * 0.34
      );
      camera.rotation.y = player.yaw + (Math.random() - 0.5) * shake * 0.075;
      camera.rotation.x = player.pitch + cameraKick * 0.24 + (Math.random() - 0.5) * shake * 0.075;
      camera.rotation.z = player.roll + (Math.random() - 0.5) * shake * 0.09;
    }
  }

  // ------------------------------- save -------------------------------- //
  function buildSaveData() {
    if (!world || !enemy || !player || enemy.caught) return null;
    if (state !== 'playing' && state !== 'paused') return null;
    return {
      version: SAVE_VERSION,
      seed: runSeed,
      difficulty: runDifficulty,
      elapsed: elapsed,
      countdownRemaining: countdownRemaining,
      blackout: blackout,
      threatStage: threatStage,
      cluesFound: world.getClueProgress(),
      hasKey: !!world.keyPickup.collected,
      battery: battery,
      flashlightOn: flashlightOn,
      player: {
        x: player.x, z: player.z, yaw: player.yaw, pitch: player.pitch,
        crouch: player.crouch, hidden: player.hidden,
        hideSpotId: hideSpot ? hideSpot.id : null,
        preHide: preHide,
        preHideFlashlight: preHide ? !!preHide.flashlightOn : false,
        hideLookYaw: hideLookYaw,
        hideLookPitch: hideLookPitch
      },
      enemy: enemy.getSaveState(),
      world: world.getSaveState(),
      savedAt: Date.now()
    };
  }

  function saveGame(silent) {
    if (state !== 'playing' && state !== 'paused') return false;
    if (!world || !enemy || enemy.caught) return false;
    let data = null;
    try { data = buildSaveData(); } catch (err) { console.error('save failed', err); }
    if (!data) return false;
    const ok = storageSet(SAVE_KEY, JSON.stringify(data));
    if (ok) saveData = data;
    updateContinueUi();
    if (!silent && ok) toast('بازی ذخیره شد.', 'good', 1700);
    return ok;
  }

  // ---------------------------- main update ---------------------------- //
  function updateGame(dt) {
    elapsed += dt;
    updateCountdown(dt);
    updatePlayer(dt);
    if (world) {
      world.threatStage = threatStage;
      world.blackout = blackout;
    }
    if (world) world.update(dt, playerPos);
    if (enemy) {
      const ctx = {
        playerPos: playerPos,
        playerEyeY: player.eyeY + player.bobY,
        playerYaw: player.yaw,
        hidden: player.hidden,
        crouching: player.crouch,
        running: player.running,
        flashlightOn: flashlightOn && battery > 0,
        elapsed: elapsed,
        threatStage: threatStage
      };
      enemy.update(dt, ctx);
    }
    if (state === 'playing') {
      drainWorldEvents();
      drainEnemyEvents();
    }
    if (state !== 'playing') return;
    updateBattery(dt);
    updateFlashlight(dt);
    updateAmbient(dt);
    updateRandomScare(dt);
    updateInteractionPrompt();
    updateDanger(dt);
    updateHud(dt, false);
    updateCamera(dt);
    saveTimer -= dt;
    if (saveTimer <= 0) {
      saveTimer = 8.5;
      saveGame(true);
    }
  }

  // ----------------------------- input --------------------------------- //
  function requestMouseLook() {
    if (isTouch || !el.canvas || !el.canvas.requestPointerLock) return;
    if (document.pointerLockElement === el.canvas) return;
    try {
      const p = el.canvas.requestPointerLock();
      if (p && typeof p.catch === 'function') p.catch(function () { pointerLockBroken = true; });
    } catch (err) {
      pointerLockBroken = true;
    }
  }

  function handleLook(dx, dy, touch) {
    if (state !== 'playing' || !player) return;
    if (!isFinite(dx) || !isFinite(dy)) return;
    dx = clamp(dx, -150, 150);
    dy = clamp(dy, -150, 150);
    const sens = (touch ? 0.0042 : 0.00215) * settings.sensitivity;
    if (player.hidden) {
      hideLookYaw = clamp(hideLookYaw - dx * sens * 0.9, -0.32, 0.32);
      hideLookPitch = clamp(hideLookPitch - dy * sens * 0.9, -0.16, 0.16);
    } else {
      player.yaw -= dx * sens;
      if (player.yaw > Math.PI) player.yaw -= Math.PI * 2;
      if (player.yaw < -Math.PI) player.yaw += Math.PI * 2;
      player.pitch = clamp(player.pitch - dy * sens, -1.32, 1.32);
    }
  }

  function onKeyDown(e) {
    const code = e.code;
    if (code === 'Escape') {
      if (el.controlsScreen && !el.controlsScreen.classList.contains('hidden')) {
        e.preventDefault();
        closeControls();
        return;
      }
      if (el.settingsScreen && !el.settingsScreen.classList.contains('hidden')) {
        e.preventDefault();
        closeSettings();
        return;
      }
      if (state === 'playing') {
        if (performance.now() < ignoreEscUntil) return;
        e.preventDefault();
        pauseGame();
        return;
      }
      if (state === 'paused' && performance.now() >= ignoreEscUntil) {
        e.preventDefault();
        resumeGame();
        return;
      }
      return;
    }
    if (state !== 'playing') return;
    if (e.repeat) {
      if (code === 'KeyW' || code === 'KeyA' || code === 'KeyS' || code === 'KeyD') e.preventDefault();
      return;
    }
    if (code === 'KeyW' || code === 'KeyA' || code === 'KeyS' || code === 'KeyD') {
      e.preventDefault();
      keys.add(code);
    } else if (code === 'ShiftLeft' || code === 'ShiftRight') {
      e.preventDefault();
      keys.add(code);
    } else if (code === 'KeyE') {
      e.preventDefault();
      interact();
    } else if (code === 'KeyF') {
      e.preventDefault();
      toggleFlashlight();
    } else if (code === 'KeyC') {
      e.preventDefault();
      toggleCrouch();
    }
  }
  function onKeyUp(e) {
    keys.delete(e.code);
  }

  function bindInputs() {
    window.addEventListener('keydown', onKeyDown, { passive: false });
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', function () {
      keys.clear();
      resetTouchMovement();
      mouseDrag = null;
      if (state === 'playing') pauseGame();
    });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && state === 'playing') pauseGame();
    });
    window.addEventListener('beforeunload', function () {
      if (state === 'playing' || state === 'paused') saveGame(true);
    });
    document.addEventListener('pointerlockchange', function () {
      if (document.pointerLockElement === el.canvas) {
        mouseDrag = null;
        pointerLockBroken = false;
      } else {
        if (state === 'playing' && !isTouch) {
          ignoreEscUntil = performance.now() + 330;
          pauseGame();
        }
      }
    });
    document.addEventListener('pointerlockerror', function () {
      pointerLockBroken = true;
    });

    if (!isTouch) {
      el.canvas.addEventListener('mousedown', function (e) {
        if (state !== 'playing' || e.button !== 0) return;
        if (document.pointerLockElement === el.canvas) return;
        mouseDrag = { x: e.clientX, y: e.clientY };
        requestMouseLook();
      });
      window.addEventListener('mousemove', function (e) {
        if (state !== 'playing') return;
        if (document.pointerLockElement === el.canvas) {
          handleLook(e.movementX || 0, e.movementY || 0, false);
        } else if (mouseDrag) {
          const dx = e.clientX - mouseDrag.x, dy = e.clientY - mouseDrag.y;
          mouseDrag.x = e.clientX; mouseDrag.y = e.clientY;
          handleLook(dx, dy, false);
        }
      });
      window.addEventListener('mouseup', function () { mouseDrag = null; });
    }
  }

  function bindTouch() {
    if (!el.joystick || !el.lookZone) return;

    function joyUpdate(e) {
      let dx = e.clientX - joystickCenterX, dy = e.clientY - joystickCenterY;
      const d = Math.hypot(dx, dy);
      if (d > joystickMax) { dx = dx / d * joystickMax; dy = dy / d * joystickMax; }
      touchJoy.x = dx / joystickMax;
      touchJoy.y = dy / joystickMax;
      if (el.joystickKnob) el.joystickKnob.style.transform = 'translate(' + dx.toFixed(1) + 'px, ' + dy.toFixed(1) + 'px)';
    }
    el.joystick.addEventListener('pointerdown', function (e) {
      if (state !== 'playing' || player.hidden) return;
      e.preventDefault();
      e.stopPropagation();
      joystickPointerId = e.pointerId;
      try { el.joystick.setPointerCapture(e.pointerId); } catch (err) {}
      const r = el.joystick.getBoundingClientRect();
      joystickCenterX = r.left + r.width / 2;
      joystickCenterY = r.top + r.height / 2;
      joystickMax = r.width * 0.33;
      joyUpdate(e);
    });
    el.joystick.addEventListener('pointermove', function (e) {
      if (e.pointerId !== joystickPointerId) return;
      e.preventDefault();
      joyUpdate(e);
    });
    function joyEnd(e) {
      if (e.pointerId !== joystickPointerId) return;
      joystickPointerId = null;
      touchJoy.x = 0; touchJoy.y = 0;
      if (el.joystickKnob) el.joystickKnob.style.transform = 'translate(0px, 0px)';
    }
    el.joystick.addEventListener('pointerup', joyEnd);
    el.joystick.addEventListener('pointercancel', joyEnd);

    // run: press and hold
    el.touchRun.addEventListener('pointerdown', function (e) {
      if (state !== 'playing') return;
      e.preventDefault();
      e.stopPropagation();
      try { el.touchRun.setPointerCapture(e.pointerId); } catch (err) {}
      touchRunHeld = true;
      el.touchRun.classList.add('active');
    });
    function runEnd() {
      touchRunHeld = false;
      el.touchRun.classList.remove('active');
    }
    el.touchRun.addEventListener('pointerup', runEnd);
    el.touchRun.addEventListener('pointercancel', runEnd);
    el.touchRun.addEventListener('lostpointercapture', runEnd);

    function press(btn, fn) {
      btn.addEventListener('pointerdown', function (e) {
        e.preventDefault();
        e.stopPropagation();
        try { btn.setPointerCapture(e.pointerId); } catch (err) {}
        if (state === 'playing') fn();
        btn.classList.add('active');
      });
      function up() { btn.classList.remove('active'); }
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
    }
    press(el.touchInteract, interact);
    press(el.touchFlash, toggleFlashlight);
    press(el.touchCrouch, toggleCrouch);

    // Drag anywhere outside the controls to look around.
    el.lookZone.addEventListener('pointerdown', function (e) {
      if (state !== 'playing') return;
      e.preventDefault();
      lookPointerId = e.pointerId;
      lookLastX = e.clientX; lookLastY = e.clientY;
      try { el.lookZone.setPointerCapture(e.pointerId); } catch (err) {}
    });
    el.lookZone.addEventListener('pointermove', function (e) {
      if (e.pointerId !== lookPointerId || state !== 'playing') return;
      e.preventDefault();
      const dx = e.clientX - lookLastX, dy = e.clientY - lookLastY;
      lookLastX = e.clientX; lookLastY = e.clientY;
      handleLook(dx, dy, true);
    });
    function lookEnd(e) {
      if (e.pointerId !== lookPointerId) return;
      lookPointerId = null;
    }
    el.lookZone.addEventListener('pointerup', lookEnd);
    el.lookZone.addEventListener('pointercancel', lookEnd);
    el.lookZone.addEventListener('lostpointercapture', lookEnd);
  }

  // ------------------------- settings & menus --------------------------- //
  function setVolumeLabel() { setText(el.settingVolumeLabel, toFa(Math.round(settings.volume * 100)) + '٪'); }
  function setSensitivityLabel() { setText(el.settingSensitivityLabel, toFa(settings.sensitivity.toFixed(1))); }

  function openSettings() {
    if (state !== 'menu') return;
    refreshSettingsUi();
    if (el.settingsScreen) el.settingsScreen.classList.remove('hidden');
  }
  function closeSettings() {
    if (el.settingsScreen) el.settingsScreen.classList.add('hidden');
    if (state === 'menu' && el.menu) el.menu.classList.remove('hidden');
    refreshMenu();
  }
  function openControls(from) {
    controlsFrom = from === 'pause' ? 'pause' : 'menu';
    if (controlsFrom === 'pause') {
      if (el.pauseScreen) el.pauseScreen.classList.add('hidden');
      if (el.hud) el.hud.classList.add('hidden');
    }
    if (el.controlsScreen) el.controlsScreen.classList.remove('hidden');
  }
  function closeControls() {
    if (el.controlsScreen) el.controlsScreen.classList.add('hidden');
    if (controlsFrom === 'pause' && state === 'paused') {
      if (el.pauseScreen) el.pauseScreen.classList.remove('hidden');
    }
  }
  function toggleFullscreen() {
    const root = document.documentElement;
    try {
      if (document.fullscreenElement) {
        if (document.exitFullscreen) document.exitFullscreen();
      } else if (root.requestFullscreen) {
        const p = root.requestFullscreen();
        if (p && p.catch) p.catch(function () {});
      } else if (root.webkitRequestFullscreen) {
        root.webkitRequestFullscreen();
      }
    } catch (err) {}
  }

  function bindUi() {
    if (el.newGameBtn) el.newGameBtn.addEventListener('click', function () {
      beginNewGame(selectedDifficulty);
    });
    if (el.continueBtn) el.continueBtn.addEventListener('click', continueGame);
    for (let i = 0; i < diffButtons.length; i++) {
      diffButtons[i].addEventListener('click', function () {
        setDifficulty(this.getAttribute('data-difficulty'));
      });
    }
    if (el.settingsBtn) el.settingsBtn.addEventListener('click', openSettings);
    if (el.settingsBack) el.settingsBack.addEventListener('click', closeSettings);
    if (el.controlsBtn) el.controlsBtn.addEventListener('click', function () { openControls('menu'); });
    if (el.controlsBack) el.controlsBack.addEventListener('click', closeControls);
    if (el.pauseResume) el.pauseResume.addEventListener('click', function () {
      resumeGame();
      requestMouseLook();
    });
    if (el.pauseRestart) el.pauseRestart.addEventListener('click', function () {
      beginNewGame(runDifficulty);
    });
    if (el.pauseMenu) el.pauseMenu.addEventListener('click', goMenu);
    if (el.pauseControls) el.pauseControls.addEventListener('click', function () { openControls('pause'); });
    if (el.retryBtn) el.retryBtn.addEventListener('click', function () {
      beginNewGame(runDifficulty);
    });
    if (el.deathMenu) el.deathMenu.addEventListener('click', goMenu);
    if (el.winNew) el.winNew.addEventListener('click', function () {
      beginNewGame(runDifficulty);
    });
    if (el.winMenu) el.winMenu.addEventListener('click', goMenu);

    if (el.settingQuality) el.settingQuality.addEventListener('change', function () {
      const val = this.value;
      if (val !== 'high' && val !== 'medium' && val !== 'low') return;
      settings.quality = val;
      saveSettings();
      refreshSettingsUi();
    });
    if (el.settingSound) el.settingSound.addEventListener('change', function () {
      settings.sound = !!this.checked;
      saveSettings();
      audio.init();
      audio.setEnabled(settings.sound);
      audio.setVolume(settings.volume);
      audio.resumeAll();
      if (settings.sound) audio.uiClick();
    });
    if (el.settingVolume) {
      el.settingVolume.addEventListener('input', function () {
        settings.volume = clamp(parseFloat(this.value) || 0, 0, 1);
        setVolumeLabel();
        updateRangeFill(this);
        saveSettings();
        audio.init();
        audio.setVolume(settings.volume);
      });
      el.settingVolume.addEventListener('change', function () {
        audio.init();
        audio.setEnabled(settings.sound);
        if (settings.sound) audio.uiClick();
      });
    }
    if (el.settingSensitivity) {
      el.settingSensitivity.addEventListener('input', function () {
        settings.sensitivity = clamp(parseFloat(this.value) || 1, 0.3, 2.5);
        setSensitivityLabel();
        updateRangeFill(this);
        saveSettings();
      });
    }
    if (el.settingFullscreen) el.settingFullscreen.addEventListener('click', toggleFullscreen);
    document.addEventListener('fullscreenchange', refreshSettingsUi);
    document.addEventListener('webkitfullscreenchange', refreshSettingsUi);

    // Do not let a click on a menu/sheet button accidentally lock the mouse.
    const buttons = document.querySelectorAll('button');
    for (let i = 0; i < buttons.length; i++) {
      buttons[i].addEventListener('click', function (e) {
        if (this === el.pauseResume || this === el.newGameBtn || this === el.continueBtn ||
          this === el.retryBtn || this === el.winNew) return;
        if (audio.ctx && settings.sound) audio.uiClick();
      });
    }
  }

  // ------------------------------ loop --------------------------------- //
  function adaptQuality(rawFrameTime) {
    if (rawFrameTime <= 0 || rawFrameTime > 0.25) return;
    perfAccum += rawFrameTime;
    perfFrames++;
    perfCheck -= rawFrameTime;
    if (perfCheck > 0) return;
    const avg = perfAccum / Math.max(1, perfFrames);
    perfAccum = 0; perfFrames = 0; perfCheck = 2;
    if (avg > 0.034 && dynamicScale > 0.75) {
      dynamicScale = Math.max(0.75, dynamicScale - 0.07);
      applyRendererSize();
    }
  }

  function frame(now) {
    window.requestAnimationFrame(frame);
    const raw = (now - lastFrameTime) / 1000;
    lastFrameTime = now;
    if (state === 'playing') {
      const dt = clamp(isFinite(raw) ? raw : 0.016, 0.001, 0.052);
      adaptQuality(raw);
      try {
        updateGame(dt);
      } catch (err) {
        console.error(err);
        showError('خطای اجرای بازی: ' + (err && err.message ? err.message : err), 7000);
      }
      if (scene && camera && renderer) {
        try {
          renderer.render(scene, camera);
        } catch (err) {
          console.error(err);
          showError('خطای رسم گرافیک: ' + (err && err.message ? err.message : err), 7000);
        }
      }
    } else if (state === 'paused') {
      // Scene is static behind the pause sheet; only redraw after a resize.
    }
  }

  // ------------------------------- boot -------------------------------- //
  function boot() {
    if (document.body) document.body.classList.toggle('portrait-touch', isTouch);
    if (el.rotateHint) el.rotateHint.classList.add('hidden');
    if (el.loading) el.loading.classList.add('hidden');
    if (el.settingsScreen) el.settingsScreen.classList.add('hidden');
    if (el.controlsScreen) el.controlsScreen.classList.add('hidden');
    if (el.pauseScreen) el.pauseScreen.classList.add('hidden');
    if (el.deathScreen) el.deathScreen.classList.add('hidden');
    if (el.winScreen) el.winScreen.classList.add('hidden');
    if (el.jumpscare) el.jumpscare.classList.add('hidden');
    if (el.hideOverlay) el.hideOverlay.classList.add('hidden');
    if (el.hud) el.hud.classList.add('hidden');
    if (el.mobileControls) el.mobileControls.classList.add('hidden');
    if (el.menu) el.menu.classList.remove('hidden');
    selectedDifficulty = loadLastDifficulty();
    saveData = loadSave();
    refreshMenu();
    bindInputs();
    bindUi();
    bindTouch();
    getFacePromise();
    window.addEventListener('resize', resizeRenderer);
    window.addEventListener('orientationchange', function () { window.setTimeout(resizeRenderer, 220); });
    if (window.visualViewport) window.visualViewport.addEventListener('resize', resizeRenderer);
    window.addEventListener('error', function (e) {
      if (e && e.message) showError('خطای اجرا: ' + e.message, 6500);
    });
    window.addEventListener('unhandledrejection', function (e) {
      const r = e ? e.reason : null;
      showError('خطای اجرا: ' + (r && r.message ? r.message : r), 6500);
    });
    window.requestAnimationFrame(frame);
  }

  window.__zirzamin = {
    getState: function () {
      return {
        state: state, elapsed: elapsed, difficulty: runDifficulty,
        selectedDifficulty: selectedDifficulty, seed: runSeed,
        countdown: countdownRemaining, blackout: blackout, threatStage: threatStage,
        cluesFound: cluesFound, hasKey: hasKey, battery: battery,
        flashlightOn: flashlightOn, hidden: !!(player && player.hidden),
        enemyState: enemy ? enemy.state : null,
        enemyDistance: enemy ? enemy.distance : null,
        enemyCaught: enemy ? enemy.caught : false,
        saved: !!saveData
      };
    },
    getWorldInfo: function () {
      if (!world) return null;
      return {
        grid: world.grid, startIdx: world.startIdx, exitIdx: world.exitIdx,
        keyIdx: world.keyIdx, keySide: world.keySide, keyRoomName: world.keyRoomName,
        clues: world.clues.map(function (c) { return { cellIdx: c.cellIdx, text: c.text, collected: world.cluePickups[c.idx].collected }; }),
        vaults: world.vaults.length, doors: world.doors.length,
        colliders: world.colliders.length, hideSpots: world.hideSpots.length,
        rooms: world.rooms.map(function (r) { return { id: r.id, name: r.name, vault: r.vault }; }),
        exitSide: world.exitSide,
        keyPos: { x: world.keyPos.x, z: world.keyPos.z },
        exitPos: { x: world.exitPos.x, z: world.exitPos.z },
        player: { x: player.x, z: player.z, yaw: player.yaw, hidden: player.hidden },
        enemy: enemy ? { x: enemy.position.x, z: enemy.position.z, state: enemy.state } : null
      };
    },
    startNew: beginNewGame,
    continueGame: continueGame,
    interact: interact,
    toggleFlashlight: toggleFlashlight,
    toggleCrouch: toggleCrouch,
    pause: pauseGame,
    resume: resumeGame,
    menu: goMenu,
    teleportCell: function (cx, cz) {
      if (!world || !player || player.hidden) return false;
      cx = clamp(Math.round(cx), 0, world.grid - 1);
      cz = clamp(Math.round(cz), 0, world.grid - 1);
      const p = world.cellPoint(world.idx(cx, cz));
      player.x = p.x; player.z = p.z;
      playerPos.set(player.x, 0, player.z);
      if (world.resolvePenetration(playerPos, 0.345)) { player.x = playerPos.x; player.z = playerPos.z; }
      player.vx = 0; player.vz = 0;
      return true;
    },
    teleportToKey: function () {
      if (!world) return false;
      const c = world.cellAt(world.keyPos.x, world.keyPos.z);
      return window.__zirzamin.teleportCell(c.cx, c.cz);
    },
    teleportToExit: function () {
      if (!world) return false;
      return window.__zirzamin.teleportCell(world.exitCx, world.exitCz);
    },
    teleportToEnemy: function (distance) {
      if (!world || !player || !enemy || player.hidden) return false;
      let d = distance == null ? 0.8 : distance;
      let dx = player.x - enemy.position.x, dz = player.z - enemy.position.z;
      let len = Math.hypot(dx, dz);
      if (len < 0.01) { dx = 0; dz = 1; len = 1; }
      player.x = enemy.position.x + dx / len * d;
      player.z = enemy.position.z + dz / len * d;
      playerPos.set(player.x, 0, player.z);
      if (world.resolvePenetration(playerPos, 0.345)) { player.x = playerPos.x; player.z = playerPos.z; }
      player.vx = 0; player.vz = 0;
      return true;
    },
    getEnemy: function () { return enemy; },
    getPlayer: function () { return player; },
    getSave: function () { return saveData; }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
