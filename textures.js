/* Procedural textures and the photo-based face asset for زیرزمین شهر فرش.
   Everything here is generated in the browser. No network request is needed. */
(function () {
  'use strict';

  const FACE_URLS = [
    'assets/pejman-reference-front.jpg'
  ];

  function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  function rand(seed) {
    let s = (seed >>> 0) || 1;
    return function () {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      return ((s >>> 0) / 4294967296);
    };
  }

  function loadImage(url) {
    return new Promise(function (resolve, reject) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.decoding = 'async';
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('image failed: ' + url)); };
      img.src = url;
    });
  }

  function markSRGB(tex) {
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    else if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    tex.needsUpdate = true;
    return tex;
  }

  function setTextureDefaults(tex, repeatX, repeatY) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    if (repeatX || repeatY) tex.repeat.set(repeatX || 1, repeatY || 1);
    tex.anisotropy = 4;
    markSRGB(tex);
    return tex;
  }

  function drawFallbackFace() {
    const c = canvas(640, 800);
    const x = c.getContext('2d');
    x.clearRect(0, 0, 640, 800);

    // neck and shoulders of the portrait, kept in shadow
    x.fillStyle = '#171b20';
    x.beginPath();
    x.moveTo(120, 800);
    x.quadraticCurveTo(180, 650, 320, 625);
    x.quadraticCurveTo(460, 650, 520, 800);
    x.closePath();
    x.fill();

    // ears
    x.fillStyle = '#8c5c45';
    x.beginPath();
    x.ellipse(150, 355, 32, 65, 0, 0, Math.PI * 2);
    x.ellipse(490, 355, 32, 65, 0, 0, Math.PI * 2);
    x.fill();

    // face
    const skin = x.createLinearGradient(170, 160, 470, 650);
    skin.addColorStop(0, '#b58060');
    skin.addColorStop(0.5, '#a06a4f');
    skin.addColorStop(1, '#754a38');
    x.fillStyle = skin;
    x.beginPath();
    x.ellipse(320, 380, 170, 235, 0, 0, Math.PI * 2);
    x.fill();

    // forehead shadow from the hair
    let g = x.createLinearGradient(0, 160, 0, 310);
    g.addColorStop(0, 'rgba(30,25,22,.78)');
    g.addColorStop(1, 'rgba(30,25,22,0)');
    x.fillStyle = g;
    x.fillRect(145, 150, 350, 180);

    // thick salt-and-pepper hair
    for (let i = 0; i < 700; i++) {
      const r = rand(700 + i * 31)();
      const r2 = rand(900 + i * 17)();
      const ang = -Math.PI + r * Math.PI;
      const rad = 105 + r2 * 62;
      const px = 320 + Math.cos(ang) * rad;
      const py = 260 + Math.sin(ang) * rad * 1.05 - 44;
      const h = 14 + r2 * 30;
      x.strokeStyle = (i % 7 === 0) ? 'rgba(42,42,44,.8)' : (i % 3 === 0 ? '#d6d5cf' : '#777875');
      x.lineWidth = 2 + r * 3.2;
      x.beginPath();
      x.moveTo(px, py + h);
      x.quadraticCurveTo(px - 5 + r * 10, py, px - 4 + r * 8, py - h * .4);
      x.stroke();
    }

    // eyebrows
    x.strokeStyle = '#4e4d4a';
    x.lineWidth = 19;
    x.lineCap = 'round';
    x.beginPath();
    x.moveTo(200, 310);
    x.quadraticCurveTo(242, 286, 286, 304);
    x.moveTo(354, 304);
    x.quadraticCurveTo(396, 284, 440, 308);
    x.stroke();

    // eye sockets and eyes
    x.fillStyle = 'rgba(40,24,18,.45)';
    x.beginPath();
    x.ellipse(243, 350, 54, 25, 0.05, 0, Math.PI * 2);
    x.ellipse(397, 350, 54, 25, -0.05, 0, Math.PI * 2);
    x.fill();
    for (const ex of [244, 396]) {
      x.fillStyle = '#e7ded0';
      x.beginPath();
      x.ellipse(ex, 351, 27, 13, 0, 0, Math.PI * 2);
      x.fill();
      x.fillStyle = '#3a281e';
      x.beginPath();
      x.arc(ex, 351, 10, 0, Math.PI * 2);
      x.fill();
      x.fillStyle = '#090909';
      x.beginPath();
      x.arc(ex, 351, 5, 0, Math.PI * 2);
      x.fill();
      x.fillStyle = 'rgba(255,255,255,.72)';
      x.beginPath();
      x.arc(ex - 4, 347, 2.3, 0, Math.PI * 2);
      x.fill();
    }

    // nose
    g = x.createLinearGradient(300, 360, 370, 480);
    g.addColorStop(0, 'rgba(255,220,190,.08)');
    g.addColorStop(0.6, 'rgba(90,50,35,.45)');
    g.addColorStop(1, 'rgba(35,20,15,.5)');
    x.fillStyle = g;
    x.beginPath();
    x.moveTo(320, 348);
    x.quadraticCurveTo(300, 430, 288, 458);
    x.quadraticCurveTo(320, 483, 353, 458);
    x.quadraticCurveTo(340, 420, 327, 349);
    x.fill();
    x.fillStyle = '#3c241a';
    x.beginPath();
    x.ellipse(300, 467, 10, 5, -0.25, 0, Math.PI * 2);
    x.ellipse(343, 467, 10, 5, 0.25, 0, Math.PI * 2);
    x.fill();

    // moustache
    x.fillStyle = '#5c5c59';
    x.beginPath();
    x.moveTo(240, 512);
    x.quadraticCurveTo(320, 478, 400, 512);
    x.quadraticCurveTo(380, 538, 320, 522);
    x.quadraticCurveTo(260, 538, 240, 512);
    x.fill();

    // mouth, tight and unsmiling
    x.strokeStyle = '#3e201b';
    x.lineWidth = 9;
    x.beginPath();
    x.moveTo(268, 527);
    x.quadraticCurveTo(320, 514, 372, 527);
    x.stroke();
    x.strokeStyle = 'rgba(235,187,168,.35)';
    x.lineWidth = 3;
    x.beginPath();
    x.moveTo(282, 536);
    x.quadraticCurveTo(320, 550, 358, 536);
    x.stroke();

    // full grey beard
    for (let i = 0; i < 950; i++) {
      const r = rand(301 + i * 13)();
      const r2 = rand(811 + i * 29)();
      const ang = r * Math.PI * 2;
      const rad = 120 + r2 * 62;
      let px = 320 + Math.cos(ang) * rad * 1.03;
      let py = 520 + Math.sin(ang) * rad * .82 + 26;
      if (py < 490 && Math.abs(px - 320) < 78) continue; // keep the mouth clear
      if (py < 500 || py > 690) continue;
      const len = 12 + r2 * 23;
      x.strokeStyle = (i % 8 === 0) ? '#3d3d3e' : (i % 2 ? '#bcbcb7' : '#777876');
      x.lineWidth = 1.5 + r * 2.6;
      x.beginPath();
      x.moveTo(px, py);
      x.quadraticCurveTo(px + (r - .5) * 14, py + len * .6, px + (r2 - .5) * 15, py + len);
      x.stroke();
    }

    // tiny scars and skin grain
    for (let i = 0; i < 130; i++) {
      const r = rand(5151 + i * 3)();
      const r2 = rand(3222 + i * 5)();
      x.fillStyle = 'rgba(60,35,25,' + (0.05 + r * .08) + ')';
      x.beginPath();
      x.arc(180 + r * 280, 220 + r2 * 370, 1 + r2 * 2.6, 0, Math.PI * 2);
      x.fill();
    }

    return c;
  }

  function drawFaceFromPhoto(img) {
    const out = canvas(640, 800);
    const x = out.getContext('2d');

    // Crop the frontal face out of the reference photograph. The coordinates
    // are based on the 1200 x 679 reference image (hair top to chin).
    const tmp = canvas(640, 800);
    const t = tmp.getContext('2d');
    const sx = img.naturalWidth / 1200;
    const sy = img.naturalHeight / 679;
    t.fillStyle = '#000';
    t.fillRect(0, 0, 640, 800);
    if ('filter' in t) t.filter = 'contrast(1.08) saturate(.9) brightness(.94)';
    t.drawImage(img, 300 * sx, 18 * sy, 340 * sx, 410 * sy, 0, 0, 640, 800);
    t.filter = 'none';

    // Feather the background of the photograph away so the head geometry
    // blends into the hair, temples and neck.
    t.globalCompositeOperation = 'destination-in';
    t.save();
    t.translate(320, 415);
    t.scale(1, 1.19);
    const g = t.createRadialGradient(0, 0, 190, 0, 0, 365);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(0.7, 'rgba(0,0,0,1)');
    g.addColorStop(0.89, 'rgba(0,0,0,.95)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    t.fillStyle = g;
    t.fillRect(-380, -500, 760, 1020);
    t.restore();

    x.drawImage(tmp, 0, 0);
    return out;
  }

  function makeWallTexture() {
    const c = canvas(512, 512);
    const x = c.getContext('2d');
    const r = rand(4401);
    x.fillStyle = '#3c3a36';
    x.fillRect(0, 0, 512, 512);

    // old, water-stained plaster
    for (let i = 0; i < 230; i++) {
      const gx = r() * 512;
      const gy = r() * 512;
      const rad = 18 + r() * 110;
      const g = x.createRadialGradient(gx, gy, 1, gx, gy, rad);
      const dark = r() > .42;
      g.addColorStop(0, dark ? 'rgba(16,15,14,.22)' : 'rgba(108,96,77,.13)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g;
      x.fillRect(gx - rad, gy - rad, rad * 2, rad * 2);
    }

    // damp streaks running down from the ceiling
    for (let i = 0; i < 28; i++) {
      const gx = r() * 512;
      let gy = r() * 110;
      const len = 80 + r() * 310;
      const g = x.createLinearGradient(gx, gy, gx + 5, gy + len);
      g.addColorStop(0, 'rgba(10,12,10,.46)');
      g.addColorStop(1, 'rgba(10,12,10,0)');
      x.strokeStyle = g;
      x.lineWidth = 2 + r() * 12;
      x.beginPath();
      x.moveTo(gx, gy);
      x.bezierCurveTo(gx + 12, gy + len * .3, gx - 17, gy + len * .65, gx + 3, gy + len);
      x.stroke();
    }

    // faded vertical panel seams
    x.strokeStyle = 'rgba(12,12,11,.22)';
    x.lineWidth = 2;
    for (let i = 0; i < 5; i++) {
      const px = 28 + i * 108;
      x.beginPath();
      x.moveTo(px, 0);
      x.lineTo(px + (r() - .5) * 7, 512);
      x.stroke();
    }

    // tiny plaster cracks
    for (let i = 0; i < 25; i++) {
      let px = r() * 512;
      let py = r() * 512;
      x.strokeStyle = 'rgba(8,8,8,.28)';
      x.lineWidth = 1;
      x.beginPath();
      x.moveTo(px, py);
      for (let j = 0; j < 5; j++) {
        px += (r() - .5) * 42;
        py += (r() - .5) * 42;
        x.lineTo(px, py);
      }
      x.stroke();
    }

    // subtle stitch-like scrapes
    x.fillStyle = 'rgba(0,0,0,.09)';
    for (let i = 0; i < 1800; i++) x.fillRect(r() * 512, r() * 512, 2 + r() * 4, 1);
    return setTextureDefaults(markSRGB(new THREE.CanvasTexture(c)));
  }

  function makeFloorTexture() {
    const c = canvas(512, 512);
    const x = c.getContext('2d');
    const r = rand(8231);
    x.fillStyle = '#292826';
    x.fillRect(0, 0, 512, 512);

    // concrete mottling
    for (let i = 0; i < 400; i++) {
      const gx = r() * 512;
      const gy = r() * 512;
      const rad = 8 + r() * 65;
      const g = x.createRadialGradient(gx, gy, 1, gx, gy, rad);
      g.addColorStop(0, r() > .5 ? 'rgba(7,7,7,.24)' : 'rgba(78,74,67,.14)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g;
      x.fillRect(gx - rad, gy - rad, rad * 2, rad * 2);
    }

    // cracks
    for (let i = 0; i < 19; i++) {
      let px = r() * 512;
      let py = r() * 512;
      x.strokeStyle = 'rgba(4,4,4,.55)';
      x.lineWidth = 1.4;
      x.beginPath();
      x.moveTo(px, py);
      for (let j = 0; j < 8; j++) {
        px += (r() - .5) * 70;
        py += (r() - .5) * 70;
        x.lineTo(px, py);
        if (r() > .72) x.lineWidth = 2.4;
      }
      x.stroke();
    }

    // black oil stains
    for (let i = 0; i < 12; i++) {
      const gx = r() * 512;
      const gy = r() * 512;
      const rad = 20 + r() * 53;
      const g = x.createRadialGradient(gx, gy, 2, gx, gy, rad);
      g.addColorStop(0, 'rgba(2,3,4,.4)');
      g.addColorStop(1, 'rgba(2,3,4,0)');
      x.fillStyle = g;
      x.beginPath();
      x.ellipse(gx, gy, rad, rad * (.4 + r() * .5), r() * 3, 0, Math.PI * 2);
      x.fill();
    }

    // grit
    for (let i = 0; i < 3200; i++) {
      x.fillStyle = r() > .5 ? 'rgba(150,145,132,.12)' : 'rgba(0,0,0,.18)';
      x.fillRect(r() * 512, r() * 512, 1 + r() * 2, 1 + r() * 2);
    }
    return setTextureDefaults(markSRGB(new THREE.CanvasTexture(c)));
  }

  function makeCeilingTexture() {
    const c = canvas(256, 256);
    const x = c.getContext('2d');
    const r = rand(9312);
    x.fillStyle = '#141516';
    x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 100; i++) {
      x.strokeStyle = 'rgba(58,54,48,' + (.06 + r() * .12) + ')';
      x.lineWidth = 1 + r() * 3;
      const y = r() * 256;
      x.beginPath();
      x.moveTo(0, y);
      x.lineTo(256, y + (r() - .5) * 20);
      x.stroke();
    }
    for (let i = 0; i < 2000; i++) {
      x.fillStyle = 'rgba(0,0,0,' + (.12 + r() * .24) + ')';
      x.fillRect(r() * 256, r() * 256, 1 + r() * 3, 1 + r() * 3);
    }
    return setTextureDefaults(markSRGB(new THREE.CanvasTexture(c)));
  }

  function makeCarpetTexture(seed) {
    const c = canvas(384, 384);
    const x = c.getContext('2d');
    const r = rand(seed || 11);
    const palette = [
      ['#62141a', '#c8b48d', '#1d2439', '#8f4228'],
      ['#1f3343', '#cdbf9d', '#6e1d26', '#3b4959'],
      ['#402b21', '#bca77e', '#2f4d4a', '#7b291e'],
      ['#46343e', '#d0c0a2', '#22243d', '#8e622c']
    ];
    const p = palette[Math.floor(r() * palette.length)];
    x.fillStyle = p[0];
    x.fillRect(0, 0, 384, 384);

    // outer borders
    x.strokeStyle = p[1];
    x.lineWidth = 18;
    x.strokeRect(12, 12, 360, 360);
    x.strokeStyle = p[2];
    x.lineWidth = 8;
    x.strokeRect(29, 29, 326, 326);
    x.strokeStyle = p[3];
    x.lineWidth = 4;
    x.strokeRect(43, 43, 298, 298);

    // repeating border motifs
    x.fillStyle = p[1];
    for (let i = 0; i < 14; i++) {
      const t = 44 + i * 22;
      x.save();
      x.translate(t, 24); x.rotate(Math.PI / 4); x.fillRect(-4, -4, 8, 8); x.restore();
      x.save();
      x.translate(t, 360); x.rotate(Math.PI / 4); x.fillRect(-4, -4, 8, 8); x.restore();
      x.save();
      x.translate(24, t); x.rotate(Math.PI / 4); x.fillRect(-4, -4, 8, 8); x.restore();
      x.save();
      x.translate(360, t); x.rotate(Math.PI / 4); x.fillRect(-4, -4, 8, 8); x.restore();
    }

    // central medallion
    x.save();
    x.translate(192, 192);
    x.fillStyle = p[2];
    x.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const rr = i % 2 ? 94 : 126;
      x[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr);
    }
    x.closePath(); x.fill();
    x.fillStyle = p[0];
    x.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const rr = i % 2 ? 63 : 89;
      x[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr);
    }
    x.closePath(); x.fill();
    x.fillStyle = p[1];
    x.beginPath();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + .2;
      const rr = i % 2 ? 28 : 51;
      x[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr);
    }
    x.closePath(); x.fill();
    x.fillStyle = p[3];
    x.beginPath(); x.arc(0, 0, 17, 0, Math.PI * 2); x.fill();
    x.restore();

    // corner spandrels
    for (const cx of [79, 305]) {
      for (const cy of [79, 305]) {
        x.save();
        x.translate(cx, cy);
        x.rotate(Math.PI / 4);
        x.strokeStyle = p[1]; x.lineWidth = 5;
        x.strokeRect(-24, -24, 48, 48);
        x.fillStyle = p[2]; x.fillRect(-11, -11, 22, 22);
        x.restore();
      }
    }

    // the weave / ageing
    for (let i = 0; i < 4600; i++) {
      x.fillStyle = r() > .5 ? 'rgba(0,0,0,.11)' : 'rgba(255,242,216,.06)';
      x.fillRect(r() * 384, r() * 384, 1 + r() * 2, 1);
    }
    const g = x.createRadialGradient(192, 192, 100, 192, 192, 285);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,.52)');
    x.fillStyle = g;
    x.fillRect(0, 0, 384, 384);

    return setTextureDefaults(markSRGB(new THREE.CanvasTexture(c)));
  }

  function makeExitSignTexture() {
    const c = canvas(512, 192);
    const x = c.getContext('2d');
    x.fillStyle = '#06140d';
    x.fillRect(0, 0, 512, 192);
    x.strokeStyle = '#2bc277';
    x.lineWidth = 7;
    x.strokeRect(7, 7, 498, 178);
    x.fillStyle = '#63f3a9';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.direction = 'rtl';
    x.font = '900 88px Tahoma, sans-serif';
    x.shadowColor = '#2bff9a';
    x.shadowBlur = 22;
    x.fillText('خروج', 290, 86);
    x.font = '900 72px Tahoma, sans-serif';
    x.fillText('➜', 86, 92);
    x.shadowBlur = 0;
    return markSRGB(new THREE.CanvasTexture(c));
  }

  function makeNoteTexture(mark) {
    const c = canvas(256, 320);
    const x = c.getContext('2d');
    const r = rand(330 + (mark || 1) * 71);
    x.fillStyle = '#d2c4a2';
    x.fillRect(0, 0, 256, 320);
    for (let i = 0; i < 900; i++) {
      x.fillStyle = 'rgba(75,57,34,' + (r() * .12) + ')';
      x.fillRect(r() * 256, r() * 320, 2 + r() * 8, 1);
    }
    x.strokeStyle = 'rgba(88,67,41,.54)';
    x.lineWidth = 4;
    x.beginPath();
    x.moveTo(23, 28); x.lineTo(232, 31);
    x.moveTo(22, 292); x.lineTo(234, 290);
    x.stroke();
    x.fillStyle = '#6f1b19';
    x.direction = 'rtl';
    x.textAlign = 'right';
    x.font = '900 31px Tahoma, sans-serif';
    x.fillText('سرنخ ' + ['اول', 'دوم', 'سوم'][Math.min(2, (mark || 1) - 1)], 214, 78);
    x.fillStyle = 'rgba(35,28,21,.7)';
    x.font = '18px Tahoma, sans-serif';
    const lines = ['رد پاها به انبار', 'نزدیک آمده‌اند...', 'کلید آن‌جاست.', 'سریع‌تر بدو.'];
    for (let i = 0; i < 4; i++) x.fillText(lines[(i + (mark || 1)) % 4], 214, 134 + i * 34);
    // small blood-red fingerprint / key sketch
    x.strokeStyle = 'rgba(110,23,21,.62)';
    x.lineWidth = 3;
    x.beginPath();
    x.arc(58, 254, 25, .2, Math.PI * 1.65);
    x.arc(58, 254, 16, .4, Math.PI * 1.8);
    x.stroke();
    return markSRGB(new THREE.CanvasTexture(c));
  }

  function makeMistTexture() {
    const c = canvas(128, 128);
    const x = c.getContext('2d');
    const g = x.createRadialGradient(64, 64, 2, 64, 64, 62);
    g.addColorStop(0, 'rgba(160,175,182,.32)');
    g.addColorStop(.45, 'rgba(128,144,154,.13)');
    g.addColorStop(1, 'rgba(90,105,115,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  function makeDustTexture() {
    const c = canvas(32, 32);
    const x = c.getContext('2d');
    const g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(238,229,207,.95)');
    g.addColorStop(.3, 'rgba(210,202,184,.5)');
    g.addColorStop(1, 'rgba(200,190,170,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 32, 32);
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  function makeHairTexture() {
    const c = canvas(256, 256);
    const x = c.getContext('2d');
    const r = rand(5351);
    x.fillStyle = '#4a4b4b';
    x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1500; i++) {
      const px = r() * 256, py = r() * 256;
      x.strokeStyle = i % 5 === 0 ? 'rgba(28,28,30,.8)' : (i % 2 ? 'rgba(204,203,196,.75)' : 'rgba(103,104,103,.7)');
      x.lineWidth = 1 + r() * 2.7;
      x.beginPath();
      x.moveTo(px, py);
      x.lineTo(px + (r() - .5) * 8, py - 8 - r() * 17);
      x.stroke();
    }
    return setTextureDefaults(markSRGB(new THREE.CanvasTexture(c)), 2, 3);
  }

  async function loadFace() {
    let img = null;
    for (const url of FACE_URLS) {
      try { img = await loadImage(url); break; } catch (err) { img = null; }
    }
    let faceCanvas;
    let fromPhoto = false;
    if (img && window.location && window.location.protocol !== 'file:') {
      try {
        faceCanvas = drawFaceFromPhoto(img);
        fromPhoto = true;
      } catch (err) {
        faceCanvas = drawFallbackFace();
      }
    } else {
      // A photo drawn into a canvas would taint it on file://, and WebGL can
      // refuse a tainted canvas. Use the painted portrait there instead.
      faceCanvas = drawFallbackFace();
    }
    const faceTexture = markSRGB(new THREE.CanvasTexture(faceCanvas));
    faceTexture.wrapS = THREE.ClampToEdgeWrapping;
    faceTexture.wrapT = THREE.ClampToEdgeWrapping;
    faceTexture.minFilter = THREE.LinearFilter;
    faceTexture.magFilter = THREE.LinearFilter;
    faceTexture.generateMipmaps = false;
    faceTexture.anisotropy = 4;
    return { faceTexture: faceTexture, faceCanvas: faceCanvas, fromPhoto: fromPhoto };
  }

  window.HorrorAssets = {
    loadFace: loadFace,
    makeWallTexture: makeWallTexture,
    makeFloorTexture: makeFloorTexture,
    makeCeilingTexture: makeCeilingTexture,
    makeCarpetTexture: makeCarpetTexture,
    makeExitSignTexture: makeExitSignTexture,
    makeNoteTexture: makeNoteTexture,
    makeMistTexture: makeMistTexture,
    makeDustTexture: makeDustTexture,
    makeHairTexture: makeHairTexture,
    markSRGB: markSRGB,
    drawFallbackFace: drawFallbackFace
  };
})();
