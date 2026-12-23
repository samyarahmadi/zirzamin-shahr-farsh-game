/* enemy.js — Pejman Jamshidi: a 3D pursuer with a photo-textured face,
   walking/running animation, head tracking, hearing, sight and search AI. */
(function () {
  'use strict';

  const UP = new THREE.Vector3(0, 1, 0);

  function angleDiff(a, b) {
    let d = (a - b) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  function randRange(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function dampAngle(cur, target, rate, dt) {
    return cur + angleDiff(target, cur) * (1 - Math.exp(-rate * dt));
  }
  function damp(cur, target, rate, dt) {
    return cur + (target - cur) * (1 - Math.exp(-rate * dt));
  }
  function dist2D(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }

  function Enemy(options) {
    this.world = options.world;
    this.root = this.world.root;
    this.faceTexture = options.faceTexture || null;
    this.worldTex = this.world.tex;
    this.cfg = this.world.cfg;
    this.diffKey = this.world.difficultyKey;
    this.events = [];
    this.caught = false;
    this.state = 'patrol';
    this.elapsed = 0;
    this.threatStage = 0;
    this.position = this.world.enemyStart.clone();
    this.position.y = 0;

    this.bodyYaw = 0;
    this.headYaw = 0;
    this.headPitch = 0;
    this.animSpeed = 0;
    this.walkPhase = 0;
    this.lastStepIndex = 0;
    this.moving = false;
    this.arrived = false;

    this.seesPlayer = false;
    this.distance = 999;
    this.lastKnown = this.position.clone();
    this.sinceSeen = 99;
    this.lastSeenTime = -999;
    this.visionTimer = 0;
    this.thinkTimer = 0;
    this.pathTimer = 0;
    this.stuckTimer = 0;
    this.waitTimer = 0;
    this.searchTimer = 0;
    this.roamPause = 0;
    this.hideCheckTimer = 0;
    this.suspectedHide = null;
    this.noDirectUntil = 0;
    this.voiceTimes = {};
    this.ambushCount = 0;
    this.nextAmbushAt = randRange(this.cfg.enemy.ambushMin, this.cfg.enemy.ambushMax);

    this.pathPoints = [];
    this.pathIndex = 0;
    this.pathTargetCell = -1;
    this.patrolPoint = null;
    this.searchPoint = null;
    this.searchPause = 0;
    this.facePoint = null;

    this.group = new THREE.Group();
    this.group.name = 'pejman';
    this.group.position.copy(this.position);
    this.root.add(this.group);

    this._buildModel();
  }

  Enemy.prototype._buildModel = function () {
    const worldTex = this.worldTex;
    const group = this.group;

    const skinMat = new THREE.MeshStandardMaterial({ color: 0x93654f, roughness: 0.86, metalness: 0.0 });
    const skinShadowMat = new THREE.MeshStandardMaterial({ color: 0x704838, roughness: 0.9 });
    const shirtMat = new THREE.MeshStandardMaterial({ color: 0x6e8ba3, roughness: 0.91, metalness: 0.0 });
    const shirtDarkMat = new THREE.MeshStandardMaterial({ color: 0x547086, roughness: 0.94 });
    const teeMat = new THREE.MeshStandardMaterial({ color: 0x0b0e12, roughness: 0.96 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x171b21, roughness: 0.95 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0x090a0b, roughness: 0.7 });
    const hairMat = new THREE.MeshStandardMaterial({
      map: worldTex ? worldTex.hair : null, color: 0x9a9a96, roughness: 0.98, metalness: 0.0
    });
    const hairDarkMat = new THREE.MeshStandardMaterial({ color: 0x4b4c4c, roughness: 0.98 });
    const faceMat = new THREE.MeshStandardMaterial({
      map: this.faceTexture || null,
      color: 0xffffff, roughness: 0.77, metalness: 0.0,
      transparent: !!this.faceTexture, alphaTest: 0.02, side: THREE.DoubleSide
    });
    if (this.faceTexture) faceMat.emissive = new THREE.Color(0x1d1712);
    faceMat.emissiveIntensity = 0.14;
    this.faceMat = faceMat;

    const cast = function (mesh) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    };

    // --------------------------------------------------------------
    // legs and shoes, each leg pivots at the hip for a genuine walk
    // --------------------------------------------------------------
    this.legs = [];
    for (let side = -1; side <= 1; side += 2) {
      const hip = new THREE.Group();
      hip.position.set(0.14 * side, 0.88, 0);
      const leg = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.62, 5, 9), pantsMat));
      leg.position.y = -0.40;
      hip.add(leg);
      const shoe = cast(new THREE.Mesh(new THREE.BoxGeometry(0.195, 0.105, 0.35), shoeMat));
      shoe.position.set(0, -0.82, 0.065);
      hip.add(shoe);
      // a narrow sole edge gives the shoes a recognisable profile in the torch
      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.205, 0.03, 0.36), shoeMat);
      sole.position.set(0, -0.865, 0.065);
      hip.add(sole);
      group.add(hip);
      this.legs.push(hip);
    }

    // --------------------------------------------------------------
    // upper body: torso, open collar over a black tee, arms and head
    // --------------------------------------------------------------
    this.upperPivot = new THREE.Group();
    this.upperPivot.position.y = 0.88;
    group.add(this.upperPivot);
    this.upper = new THREE.Group();
    this.upper.position.y = -0.88;
    this.upperPivot.add(this.upper);

    const torso = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.235, 0.32, 7, 14), shirtMat));
    torso.scale.set(1.09, 1.0, 0.68);
    torso.position.y = 1.19;
    this.upper.add(torso);

    const shoulder = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.36, 5, 12), shirtMat));
    shoulder.rotation.z = Math.PI / 2;
    shoulder.scale.set(1.0, 1.0, 0.75);
    shoulder.position.set(0, 1.43, 0.005);
    this.upper.add(shoulder);

    // black tee showing through the open collar
    const tee = new THREE.Mesh(new THREE.BoxGeometry(0.185, 0.36, 0.032), teeMat);
    tee.position.set(0, 1.36, 0.162);
    this.upper.add(tee);
    const teeStrip = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.17, 0.028), teeMat);
    teeStrip.position.set(0, 1.49, 0.149);
    this.upper.add(teeStrip);

    // open collar flaps on either side of the black tee
    for (let s = -1; s <= 1; s += 2) {
      const flap = cast(new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.17, 0.045), shirtMat));
      flap.position.set(0.105 * s, 1.47, 0.165);
      flap.rotation.z = -0.43 * s;
      this.upper.add(flap);
      const collarEdge = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.025, 0.022), shirtDarkMat);
      collarEdge.position.set(0.105 * s, 1.405, 0.196);
      collarEdge.rotation.z = -0.43 * s;
      this.upper.add(collarEdge);
    }

    // shirt buttons and placket, subtle but they catch the torch on close approach
    const placket = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.58, 0.026), shirtDarkMat);
    placket.position.set(0, 1.11, 0.164);
    this.upper.add(placket);
    for (let b = 0; b < 3; b++) {
      const button = new THREE.Mesh(new THREE.SphereGeometry(0.017, 8, 6), shirtDarkMat);
      button.position.set(0, 1.29 - b * 0.16, 0.183);
      button.scale.z = 0.35;
      this.upper.add(button);
    }

    // arms
    this.arms = [];
    for (let side = -1; side <= 1; side += 2) {
      const shoulderPivot = new THREE.Group();
      shoulderPivot.position.set(0.325 * side, 1.44, 0);
      const arm = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.56, 5, 9), shirtMat));
      arm.position.y = -0.345;
      shoulderPivot.add(arm);
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.086, 0.086, 0.055, 10), shirtDarkMat);
      cuff.position.y = -0.68;
      shoulderPivot.add(cuff);
      const hand = cast(new THREE.Mesh(new THREE.SphereGeometry(0.083, 11, 8), skinMat));
      hand.position.y = -0.755;
      hand.scale.set(0.86, 1.05, 0.7);
      shoulderPivot.add(hand);
      // a few fingers, curled and far from friendly
      for (let f = -1; f <= 1; f++) {
        const finger = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.065, 3, 6), skinMat);
        finger.position.set(f * 0.038, -0.82, 0.025);
        finger.rotation.x = 0.18;
        shoulderPivot.add(finger);
      }
      this.upper.add(shoulderPivot);
      this.arms.push(shoulderPivot);
    }

    // neck
    const neck = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.105, 0.19, 14), skinShadowMat));
    neck.position.y = 1.545;
    this.upper.add(neck);
    const collarBand = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.024, 6, 22), shirtMat);
    collarBand.rotation.x = Math.PI / 2;
    collarBand.position.y = 1.525;
    collarBand.scale.z = 0.82;
    this.upper.add(collarBand);

    // --------------------------------------------------------------
    // head rig — the reference photo is mapped onto a curved face plate
    // --------------------------------------------------------------
    this.headPivot = new THREE.Group();
    this.headPivot.position.set(0, 1.585, 0.005);
    this.upper.add(this.headPivot);

    const skull = cast(new THREE.Mesh(new THREE.SphereGeometry(0.148, 28, 22), skinShadowMat));
    skull.scale.set(1.06, 1.3, 1.04);
    skull.position.y = 0.075;
    this.headPivot.add(skull);

    // ears
    for (let s = -1; s <= 1; s += 2) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.033, 10, 8), skinMat);
      ear.scale.set(0.62, 1.3, 0.8);
      ear.position.set(0.158 * s, 0.065, 0.012);
      ear.castShadow = true;
      this.headPivot.add(ear);
    }

    // The face plate is bent back at its edges instead of a flat card: this
    // keeps the photo close to the skull and makes the face readable in 3D.
    const faceGeo = new THREE.PlaneGeometry(0.305, 0.405, 20, 24);
    const pos = faceGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      // Follow the ellipsoid of the skull, then lift the photo surface a
      // little in front of it. A flat card would sink into the head and be
      // hidden on close approach, which would defeat the whole portrait.
      const nx = x / 0.156;
      const ny = (y - 0.075) / 0.196;
      const r2 = nx * nx + ny * ny;
      const bulge = Math.sqrt(Math.max(0.08, 1 - r2 * 0.86));
      pos.setZ(i, 0.158 * bulge + 0.008);
    }
    pos.needsUpdate = true;
    faceGeo.computeVertexNormals();
    const face = new THREE.Mesh(faceGeo, faceMat);
    face.position.y = 0.065;
    face.castShadow = false;
    face.receiveShadow = true;
    this.headPivot.add(face);
    this.faceMesh = face;

    // grey hair cap, textured on the sides and back of the head
    const capGeo = new THREE.SphereGeometry(0.153, 26, 16, 0, Math.PI * 2, 0, Math.PI * 0.54);
    const cap = new THREE.Mesh(capGeo, hairMat);
    cap.scale.set(1.06, 1.28, 1.06);
    cap.position.y = 0.083;
    cap.castShadow = true;
    cap.receiveShadow = true;
    this.headPivot.add(cap);
    this.hairCap = cap;

    // a darker hairline at the forehead and temples helps the photo blend
    const hairlineMat = new THREE.MeshStandardMaterial({
      map: worldTex ? worldTex.hair : null, color: 0x5a5b5a, roughness: 0.98
    });
    const hairline = new THREE.Mesh(new THREE.BoxGeometry(0.285, 0.045, 0.035), hairlineMat);
    hairline.position.set(0, 0.255, 0.12);
    this.headPivot.add(hairline);

    // short grey tufts break up the silhouette, visible at close range
    const tuftGeo = new THREE.CylinderGeometry(0.004, 0.009, 0.06, 4);
    const tuftMat = new THREE.MeshStandardMaterial({ color: 0x8d8e8b, roughness: 0.98 });
    const tuftCount = 110;
    const tufts = new THREE.InstancedMesh(tuftGeo, tuftMat, tuftCount);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const scl = new THREE.Vector3(1, 1, 1);
    const dir = new THREE.Vector3();
    const color = new THREE.Color();
    for (let i = 0; i < tuftCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const polar = Math.acos(1 - Math.random() * 0.88); // mostly top and sides
      const rad = 0.145;
      const x = Math.sin(polar) * Math.cos(a) * rad * 1.05;
      const y = 0.08 + Math.cos(polar) * rad * 1.28;
      const z = Math.sin(polar) * Math.sin(a) * rad * 1.05;
      // do not grow a tuft directly through the eyes or mouth of the photo
      if (z > 0.105 && y < 0.25 && y > -0.07) {
        p.set(x, y, z - 0.18);
      } else {
        p.set(x, y, z);
      }
      dir.set(x, y - 0.08, z).normalize();
      q.setFromUnitVectors(UP, dir);
      scl.set(0.7 + Math.random() * 0.8, 0.55 + Math.random() * 0.9, 0.7 + Math.random() * 0.8);
      m4.compose(p, q, scl);
      tufts.setMatrixAt(i, m4);
      color.setHSL(0, 0, 0.33 + Math.random() * 0.36);
      tufts.setColorAt(i, color);
    }
    tufts.instanceMatrix.needsUpdate = true;
    if (tufts.instanceColor) tufts.instanceColor.needsUpdate = true;
    tufts.castShadow = false;
    this.headPivot.add(tufts);
    this.hairTufts = tufts;

    // narrow sideburns blend the reference beard into the sides of the face
    for (let side = -1; side <= 1; side += 2) {
      for (let k = 0; k < 5; k++) {
        const burn = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.013, 0.065, 4), hairlineMat);
        burn.position.set(side * (0.135 - k * 0.008), 0.005 - k * 0.036, 0.085 - k * 0.008);
        burn.rotation.z = side * 0.15;
        this.headPivot.add(burn);
      }
    }

    // A tiny cold glint in the eyes catches torch light at close range.
    const glintMat = new THREE.MeshBasicMaterial({ color: 0xb8c3c4, transparent: true, opacity: 0.36 });
    for (let s = -1; s <= 1; s += 2) {
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 5), glintMat);
      glint.position.set(0.046 * s, 0.143, 0.147);
      this.headPivot.add(glint);
    }

    this.materials = [skinMat, skinShadowMat, shirtMat, shirtDarkMat, teeMat, pantsMat, shoeMat, hairMat, hairDarkMat, faceMat, hairlineMat, tuftMat, glintMat];
    this.geometries = [];
    const self = this;
    group.traverse(function (obj) {
      if (obj.geometry && self.geometries.indexOf(obj.geometry) === -1) self.geometries.push(obj.geometry);
    });

    // start facing roughly toward the middle of the map
    const mid = new THREE.Vector3(0, 0, 0);
    this.bodyYaw = Math.atan2(mid.x - this.position.x, mid.z - this.position.z);
    this.group.rotation.y = this.bodyYaw;
  };

  Enemy.prototype._emit = function (event) {
    this.events.push(event);
  };

  Enemy.prototype._voice = function (kind, cooldown) {
    const now = this.elapsed;
    const last = this.voiceTimes[kind] == null ? -999 : this.voiceTimes[kind];
    if (now - last < (cooldown == null ? 9 : cooldown)) return;
    this.voiceTimes[kind] = now;
    this._emit({ type: 'voice', kind: kind });
  };

  Enemy.prototype._setState = function (state) {
    if (this.state === state) return;
    const prev = this.state;
    this.state = state;
    this.pathTimer = 0;
    this.stuckTimer = 0;
    this.pathPoints = [];
    this.pathIndex = 0;
    this.pathTargetCell = -1;
    if (state === 'wait') {
      this.waitTimer = this.cfg.enemy.waitTime * (this.diffKey === 'easy' ? 1.2 : (this.diffKey === 'nightmare' ? 0.8 : 1.0));
    } else if (state === 'search') {
      this.searchTimer = this.cfg.enemy.searchTime * randRange(0.82, 1.18);
      this.searchPause = 0;
      this.searchPoint = null;
    } else if (state === 'chase') {
      this.sinceSeen = 0;
    } else if (state === 'patrol') {
      this.roamPause = 0;
      this.patrolPoint = null;
    }
    if (prev === 'chase' && state !== 'chase' && !this.caught) {
      // losing sight of the player makes him mutter, which is a relief
      this._voice('lost', 13);
    }
  };

  Enemy.prototype._beginChase = function (ctx) {
    this.lastKnown.set(ctx.playerPos.x, 0, ctx.playerPos.z);
    this.lastSeenTime = this.elapsed;
    this.sinceSeen = 0;
    this.suspectedHide = null;
    this.hideCheckTimer = 0;
    this._setState('chase');
    this._voice('spotted', 10);
    this._emit({ type: 'spotted' });
  };

  Enemy.prototype.notifyKeyFound = function () {
    this._voice('key', 3);
  };

  Enemy.prototype.notifyHide = function (hideSpot, suspected) {
    if (this.caught) return;
    this.lastKnown.copy(hideSpot.point);
    this.lastKnown.y = 0;
    this.hideCheckTimer = 0;
    if (suspected) {
      this.suspectedHide = hideSpot;
      this._setState('search');
      this.searchTimer = Math.max(this.searchTimer, 8);
    } else {
      this.suspectedHide = null;
      if (this.state === 'chase') {
        this.sinceSeen = 0;
        this._setState('search');
      } else if (this.state === 'patrol' || this.state === 'wait') {
        this._setState('investigate');
      }
    }
    this.pathTimer = 0;
  };

  Enemy.prototype.notifyUnhide = function () {
    this.suspectedHide = null;
    this.hideCheckTimer = 0;
    if (this.state === 'search') {
      this.pathTimer = 0;
      this.searchPoint = null;
    }
  };

  Enemy.prototype.hearNoise = function (x, z, radius) {
    if (this.caught) return false;
    const dx = x - this.position.x, dz = z - this.position.z;
    const dist = Math.hypot(dx, dz);
    const hearing = this.cfg.enemy.hearing * (1 + this.threatStage * 0.043);
    if (dist > radius * hearing) return false;
    this.lastKnown.set(x, 0, z);
    this.lastHeardAt = this.elapsed;
    this.pathTimer = 0;
    if (this.state === 'chase') {
      this.lastKnown.set(x, 0, z);
      return true;
    }
    if (this.suspectedHide) {
      // If he is already checking a wardrobe, a sound pulls him away to the
      // noise; the player can use that to draw him off a hiding spot.
      this.suspectedHide = null;
      this.hideCheckTimer = 0;
    }
    this._setState('investigate');
    // A short period of listening before he moves toward the sound.
    this.thinkTimer = this.diffKey === 'easy' ? 0.85 : (this.diffKey === 'nightmare' ? 0.32 : 0.55);
    return true;
  };

  Enemy.prototype._canSee = function (ctx) {
    if (ctx.hidden) return false;
    if (this.suspectedHide && ctx.hidden) return false;
    const dx = ctx.playerPos.x - this.position.x;
    const dz = ctx.playerPos.z - this.position.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.001) {
      const forwardX = Math.sin(this.bodyYaw + this.headYaw);
      const forwardZ = Math.cos(this.bodyYaw + this.headYaw);
      const dot = (dx * forwardX + dz * forwardZ) / d;
      const fov = this.cfg.enemy.fov + (this.state === 'chase' ? 0.35 : 0) +
        (this.state === 'wait' || this.state === 'search' ? 0.22 : 0);
      if (d > 2.35 && dot < Math.cos(fov / 2)) return false;
    }
    if (d > 0.5 && this.world.lineBlocked(this.position.x, this.position.z, ctx.playerPos.x, ctx.playerPos.z)) return false;
    return true;
  };

  Enemy.prototype._visionRange = function (ctx) {
    let range = this.cfg.enemy.vision * (1 + this.threatStage * 0.058);
    if (ctx.flashlightOn) range *= 1.36;
    if (ctx.running) range *= 1.11;
    if (ctx.crouching) range *= 0.67;
    if (this.state === 'chase') range *= 1.16;
    if (this.state === 'wait' || this.state === 'search') range *= 1.08;
    return range;
  };

  Enemy.prototype._pickPatrolTarget = function () {
    const world = this.world;
    const from = world.cellAt(this.position.x, this.position.z).i;
    const b = world._bfs(from, true);
    const cands = [];
    for (let i = 0; i < world.n; i++) {
      const d = b.dist[i];
      if (d < 7) continue;
      if (i === this.world.exitIdx) continue;
      cands.push({ i: i, w: Math.min(20, d) });
    }
    if (!cands.length) {
      for (let i = 0; i < world.n; i++) {
        if (b.dist[i] > 0) cands.push({ i: i, w: 1 });
      }
    }
    if (!cands.length) return null;
    let total = 0;
    for (let k = 0; k < cands.length; k++) total += cands[k].w;
    let pick = Math.random() * total;
    let cell = cands[cands.length - 1].i;
    for (let k = 0; k < cands.length; k++) {
      if (pick <= cands[k].w) { cell = cands[k].i; break; }
      pick -= cands[k].w;
    }
    return world.cellPoint(cell);
  };

  Enemy.prototype._pickSearchTarget = function () {
    const world = this.world;
    const from = world.cellAt(this.position.x, this.position.z).i;
    const b = world._bfs(from, true);
    const lx = this.lastKnown.x, lz = this.lastKnown.z;
    const near = [];
    const fallback = [];
    for (let i = 0; i < world.n; i++) {
      if (b.dist[i] <= 0) continue;
      const p = world.cellPoint(i);
      const d = Math.hypot(p.x - lx, p.z - lz);
      if (d > 11.5) continue;
      fallback.push({ i: i, d: d });
      if (d >= 2.3 && d <= 9.5) near.push(i);
    }
    if (near.length) return world.cellPoint(near[Math.floor(Math.random() * near.length)]);
    if (fallback.length) {
      fallback.sort(function (a, b2) { return a.d - b2.d; });
      return world.cellPoint(fallback[Math.floor(Math.random() * Math.min(3, fallback.length))].i);
    }
    return world.cellPoint(from);
  };

  Enemy.prototype._planPathTo = function (target, skipLocked) {
    const w = this.world;
    const result = w.findPathPoints(this.position.x, this.position.z, target.x, target.z, skipLocked !== false);
    this.pathPoints = result.points;
    this.pathIndex = 1;
    this.pathTargetCell = result.targetCell;
    this.pathTimer = this.diffKey === 'nightmare' ? 0.18 : (this.diffKey === 'easy' ? 0.34 : 0.24);
    if (this.pathPoints.length <= 1) {
      this.pathIndex = 0;
      this.pathPoints = [];
      return false;
    }
    // skip the point under our feet
    if (Math.hypot(this.pathPoints[0].x - this.position.x, this.pathPoints[0].z - this.position.z) < 0.75) {
      this.pathIndex = 1;
    }
    return true;
  };

  Enemy.prototype._moveToward = function (target, speed, dt) {
    const dx = target.x - this.position.x, dz = target.z - this.position.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.0001) {
      this.moving = false;
      this.moveDX = 0; this.moveDZ = 0;
      return true;
    }
    const step = Math.min(d, speed * dt);
    const moveX = dx / d * step, moveZ = dz / d * step;
    this.moveDX = moveX;
    this.moveDZ = moveZ;
    this.moving = true;
    this.world.moveWithCollision(this.position, moveX, moveZ, 0.43, true);
    return false;
  };

  Enemy.prototype._followPath = function (dt, speed) {
    if (!this.pathPoints.length || this.pathIndex >= this.pathPoints.length) {
      this.moving = false;
      return true;
    }
    while (this.pathIndex < this.pathPoints.length) {
      const wp = this.pathPoints[this.pathIndex];
      if (Math.hypot(wp.x - this.position.x, wp.z - this.position.z) < 0.72) this.pathIndex++;
      else break;
    }
    if (this.pathIndex >= this.pathPoints.length) {
      this.moving = false;
      return true;
    }
    this._moveToward(this.pathPoints[this.pathIndex], speed, dt);
    return false;
  };

  Enemy.prototype._inDeadEnd = function () {
    const w = this.world;
    const cell = w.cellAt(this.position.x, this.position.z).i;
    let open = 0;
    for (let d = 0; d < 4; d++) {
      const p = w.cellAt(this.position.x, this.position.z);
      // use the world graph directly, so a closed or locked door counts as solid
      const cx = p.cx + w.constructor.DIRS[d].dx, cz = p.cz + w.constructor.DIRS[d].dz;
      if (cx < 0 || cz < 0 || cx >= w.grid || cz >= w.grid) continue;
      const ni = w.idx(cx, cz);
      if (w.isOpenEdge(cell, ni)) open++;
    }
    return open <= 1;
  };

  Enemy.prototype._tryAmbush = function (ctx) {
    const now = this.elapsed;
    const cfg = this.cfg.enemy;
    const stageFreq = 1 - Math.min(0.38, this.threatStage * 0.085);
    this.nextAmbushAt = now + randRange(cfg.ambushMin, cfg.ambushMax) * stageFreq;
    if (ctx.hidden || this.suspectedHide || this.caught) return;
    if (this.seesPlayer) return;
    if (this.state !== 'patrol' && this.state !== 'search' && this.state !== 'wait') return;
    if (this.world.exitDist < 4) return;

    const world = this.world;
    const pCell = world.cellAt(ctx.playerPos.x, ctx.playerPos.z).i;
    const pC = world.cellFromIndex ? world.cellFromIndex(pCell) : { cx: Math.floor(pCell % world.grid), cz: Math.floor(pCell / world.grid) };
    const px = pC.cx, pz = pC.cz;
    const pbfs = world._bfs(pCell, true);
    const pYaw = ctx.playerYaw || 0;
    const fwdX = -Math.sin(pYaw), fwdZ = -Math.cos(pYaw);
    const candidates = [];
    for (let i = 0; i < world.n; i++) {
      const steps = pbfs.dist[i];
      if (steps < 2 || steps > (this.diffKey === 'nightmare' ? 6 : 5)) continue;
      const cx = i % world.grid, cz = Math.floor(i / world.grid);
      const point = world.cellPoint(i);
      const dx = point.x - ctx.playerPos.x, dz = point.z - ctx.playerPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 6.2 || dist > 19) continue;
      const dot = (dx * fwdX + dz * fwdZ) / Math.max(0.001, dist);
      if (dot < 0.2) continue; // must be in the direction the player is heading
      // out of the player's line of sight: he should be around a corner
      if (!world.lineBlocked(ctx.playerPos.x, ctx.playerPos.z, point.x, point.z)) continue;
      // never teleport into the exit stairwell, or onto the player's own cell
      if (i === pCell || i === world.exitIdx) continue;
      const curCell = world.cellAt(this.position.x, this.position.z).i;
      if (i === curCell) continue;
      candidates.push({ i: i, dist: dist, dot: dot });
    }
    if (!candidates.length) return;
    let total = 0;
    for (let k = 0; k < candidates.length; k++) total += candidates[k].dist * (0.5 + candidates[k].dot);
    let pick = Math.random() * total;
    let choice = candidates[candidates.length - 1];
    for (let k = 0; k < candidates.length; k++) {
      const w = candidates[k].dist * (0.5 + candidates[k].dot);
      if (pick <= w) { choice = candidates[k]; break; }
      pick -= w;
    }
    const p = world.cellPoint(choice.i);
    this.position.set(p.x, 0, p.z);
    this.bodyYaw = Math.atan2(ctx.playerPos.x - p.x, ctx.playerPos.z - p.z);
    this.headYaw = 0;
    this.headPitch = 0;
    this.group.position.copy(this.position);
    this.group.rotation.y = this.bodyYaw;
    this.pathPoints = [];
    this.pathIndex = 0;
    this.pathTargetCell = -1;
    this.searchPoint = null;
    this.suspectedHide = null;
    this.lastKnown.set(ctx.playerPos.x, 0, ctx.playerPos.z);
    this._setState('wait');
    this.waitTimer = randRange(2.0, 4.2) * (this.diffKey === 'nightmare' ? 0.78 : 1);
    this.ambushCount++;
    this._voice('search', 7);
    this._emit({ type: 'ambush', x: p.x, z: p.z });
  };

  Enemy.prototype._catch = function (reason) {
    if (this.caught) return;
    this.caught = true;
    this.state = 'caught';
    this.moving = false;
    this.moveDX = 0; this.moveDZ = 0;
    this._emit({ type: 'catch', reason: reason || 'reach' });
  };

  Enemy.prototype.update = function (dt, ctx) {
    if (this.caught) {
      this._animate(dt, 0);
      return;
    }
    this.elapsed = ctx.elapsed == null ? this.elapsed + dt : ctx.elapsed;
    this.threatStage = ctx.threatStage || 0;
    this.facePoint = null;
    this.moving = false;
    this.moveDX = 0; this.moveDZ = 0;

    const px = ctx.playerPos.x, pz = ctx.playerPos.z;
    const dx = px - this.position.x, dz = pz - this.position.z;
    this.distance = Math.hypot(dx, dz);

    // Doors: Pejman shoulders through an ordinary or unlocked door rather
    // than politely waiting for the player to hold it open.
    this.world.openDoorNear(this.position.x, this.position.z, 1.38, true);

    // Sight is sampled a little less often than the render loop. This is both
    // fairer to the player and much cheaper on a phone.
    this.visionTimer -= dt;
    if (this.visionTimer <= 0) {
      this.visionTimer = this.diffKey === 'nightmare' ? 0.075 : 0.10;
      const seenNow = ctx.hidden ? false :
        (this.distance <= this._visionRange(ctx) && this._canSee(ctx));
      this.seesPlayer = seenNow;
    }
    if (this.seesPlayer && !ctx.hidden) {
      this.lastKnown.set(px, 0, pz);
      this.lastSeenTime = this.elapsed;
      this.sinceSeen = 0;
      if (this.suspectedHide) { this.suspectedHide = null; this.hideCheckTimer = 0; }
      if (this.state !== 'chase') this._beginChase(ctx);
    } else {
      this.sinceSeen += dt;
    }

    if (!ctx.hidden && this.suspectedHide) {
      this.suspectedHide = null;
      this.hideCheckTimer = 0;
    }

    // If he saw the player step into a wardrobe, he walks straight to it.
    if (ctx.hidden && this.suspectedHide) {
      this._updateSuspectedHide(dt, ctx);
      this._finishFrame(dt, ctx);
      return;
    }

    const stageBonus = this.threatStage * (this.diffKey === 'nightmare' ? 0.30 : (this.diffKey === 'normal' ? 0.20 : 0.13));
    const speeds = this.cfg.enemy;
    const patrolSpeed = speeds.patrol + stageBonus;
    const investigateSpeed = speeds.investigate + stageBonus;
    const searchSpeed = speeds.search + stageBonus;
    const chaseSpeed = Math.min(
      this.diffKey === 'nightmare' ? 5.95 : (this.diffKey === 'normal' ? 5.25 : 4.15),
      speeds.chase + stageBonus
    );
    const lostGrace = this.diffKey === 'easy' ? 2.65 : (this.diffKey === 'nightmare' ? 1.7 : 2.15);

    if (this.state === 'chase') {
      if (!this.seesPlayer && this.sinceSeen > lostGrace - this.threatStage * 0.06) {
        this._setState('wait');
        this.waitTimer = Math.max(2.2, this.cfg.enemy.waitTime * 0.85);
        this._emit({ type: 'lost' });
      } else {
        const target = this.seesPlayer ? new THREE.Vector3(px, 0, pz) : this.lastKnown;
        const exactDist = Math.hypot(target.x - this.position.x, target.z - this.position.z);
        const directOk = exactDist < 9.5 && this.elapsed > this.noDirectUntil &&
          !this.world.lineBlocked(this.position.x, this.position.z, target.x, target.z) &&
          this.world.segmentClear(this.position.x, this.position.z, target.x, target.z);
        if (directOk) {
          this._moveToward(target, chaseSpeed, dt);
          this.pathPoints = [];
          this.pathIndex = 0;
          this.facePoint = target;
        } else {
          this.pathTimer -= dt;
          if (this.pathTimer <= 0 || !this.pathPoints.length || this.pathIndex >= this.pathPoints.length) {
            this._planPathTo(target, true);
            if (!this.pathPoints.length) {
              // Same cell and no clear line: shoulder forward toward the sound.
              this._moveToward(target, chaseSpeed, dt);
              this.facePoint = target;
            }
          }
          if (this.pathPoints.length) this._followPath(dt, chaseSpeed);
        }
        if (this.seesPlayer && this.distance < 3.5) this._voice('near', 8);
      }
    } else if (this.state === 'wait') {
      this.moving = false;
      this.waitTimer -= dt;
      this.facePoint = this.lastKnown;
      if (this.waitTimer <= 0) {
        this._setState('search');
        this._voice('search', 12);
        this._emit({ type: 'search' });
      }
    } else if (this.state === 'investigate') {
      const distToKnown = Math.hypot(this.lastKnown.x - this.position.x, this.lastKnown.z - this.position.z);
      if (distToKnown < 1.25) {
        this._setState('wait');
        this.waitTimer = this.cfg.enemy.waitTime * (this._inDeadEnd() ? 1.35 : 0.9);
        this.facePoint = this.lastKnown;
        this._emit({ type: 'search' });
      } else {
        // Listen briefly at the spot where the sound came from.
        if (this.thinkTimer > 0) {
          this.thinkTimer -= dt;
          this.moving = false;
          this.facePoint = this.lastKnown;
        } else {
          this.pathTimer -= dt;
          if (this.pathTimer <= 0 || !this.pathPoints.length || this.pathIndex >= this.pathPoints.length) {
            this._planPathTo(this.lastKnown, true);
          }
          if (this.pathPoints.length) {
            const arrived = this._followPath(dt, investigateSpeed);
            if (arrived) {
              this._setState('wait');
              this.facePoint = this.lastKnown;
              this._emit({ type: 'search' });
            }
          } else {
            // The point is behind a locked storeroom door: wait outside it.
            const d2 = Math.hypot(this.lastKnown.x - this.position.x, this.lastKnown.z - this.position.z);
            if (d2 < 2.0) {
              this._setState('wait');
              this.waitTimer = this.cfg.enemy.waitTime;
              this.facePoint = this.lastKnown;
            }
          }
        }
      }
    } else if (this.state === 'search') {
      if (this.searchTimer != null) this.searchTimer -= dt;
      if (this.searchTimer <= 0) {
        this._setState('patrol');
      } else {
        if (this.thinkTimer > 0) {
          this.thinkTimer -= dt;
          this.moving = false;
          this.facePoint = this.lastKnown;
        } else if (this.searchPause > 0) {
          this.searchPause -= dt;
          this.moving = false;
        } else {
          if (!this.searchPoint) {
            this.searchPoint = this._pickSearchTarget();
            this.pathPoints = [];
            this.pathTimer = 0;
          }
          const dsearch = Math.hypot(this.searchPoint.x - this.position.x, this.searchPoint.z - this.position.z);
          if (dsearch < 1.0) {
            this.searchPause = randRange(0.35, 0.9);
            this.searchPoint = null;
            this.moving = false;
          } else {
            this.pathTimer -= dt;
            if (this.pathTimer <= 0 || !this.pathPoints.length || this.pathIndex >= this.pathPoints.length) {
              this._planPathTo(this.searchPoint, true);
            }
            if (this.pathPoints.length) {
              const arrived = this._followPath(dt, searchSpeed);
              if (arrived) {
                this.searchPause = randRange(0.35, 0.85);
                this.searchPoint = null;
              }
            } else {
              this._moveToward(this.searchPoint, searchSpeed, dt);
              this.facePoint = this.searchPoint;
            }
          }
        }
      }
      if (!this.seesPlayer && this.elapsed >= this.nextAmbushAt) this._tryAmbush(ctx);
    } else {
      // patrol — stopping at dead-ends to listen, which makes him feel alive
      if (this.roamPause > 0) {
        this.roamPause -= dt;
        this.moving = false;
        this.facePoint = this.patrolPoint || this.lastKnown;
      } else {
        if (!this.patrolPoint) this.patrolPoint = this._pickPatrolTarget();
        if (!this.patrolPoint) {
          this.roamPause = 0.7;
        } else {
          const dp = Math.hypot(this.patrolPoint.x - this.position.x, this.patrolPoint.z - this.position.z);
          if (dp < 1.0) {
            this.patrolPoint = null;
            if (this._inDeadEnd()) this.roamPause = randRange(2.2, 4.2);
          } else {
            this.pathTimer -= dt;
            if (this.pathTimer <= 0 || !this.pathPoints.length || this.pathIndex >= this.pathPoints.length) {
              this._planPathTo(this.patrolPoint, true);
            }
            if (this.pathPoints.length) {
              const arrived = this._followPath(dt, patrolSpeed);
              if (arrived) {
                this.patrolPoint = null;
                this.roamPause = randRange(0.15, 0.5);
              }
            } else {
              this._moveToward(this.patrolPoint, patrolSpeed, dt);
              this.facePoint = this.patrolPoint;
            }
          }
        }
      }
      if (!this.seesPlayer && this.elapsed >= this.nextAmbushAt) this._tryAmbush(ctx);
    }

    // Handle stuck: open nearby doors and force a fresh route.
    this._finishFrame(dt, ctx);
  };

  Enemy.prototype._updateSuspectedHide = function (dt, ctx) {
    const h = this.suspectedHide;
    if (!h) return;
    const target = h.point;
    const d = Math.hypot(target.x - this.position.x, target.z - this.position.z);
    if (d < 1.35) {
      this.moving = false;
      this.facePoint = target;
      this.hideCheckTimer += dt;
      if (d < 2.3) this._voice('hidden', 10);
      const checkTime = this.diffKey === 'easy' ? 2.6 : (this.diffKey === 'nightmare' ? 1.5 : 2.0);
      if (this.hideCheckTimer >= checkTime) {
        this._catch('hidden');
      }
      return;
    }
    this.hideCheckTimer = 0;
    this.pathTimer -= dt;
    if (this.pathTimer <= 0 || !this.pathPoints.length || this.pathIndex >= this.pathPoints.length) {
      this._planPathTo(target, true);
    }
    const speed = this.cfg.enemy.search + this.threatStage * 0.16;
    if (this.pathPoints.length) this._followPath(dt, speed);
    else this._moveToward(target, speed, dt);
    this.facePoint = target;
  };

  Enemy.prototype._finishFrame = function (dt, ctx) {
    // catch checks
    if (!this.caught) {
      if (!ctx.hidden) {
        if (this.distance < 0.93 && (this.state === 'chase' || this.seesPlayer || this.distance < 0.68)) {
          this._catch('reach');
        }
      } else if (this.suspectedHide) {
        const h = this.suspectedHide;
        const d = Math.hypot(h.point.x - this.position.x, h.point.z - this.position.z);
        if (d < 1.35) {
          this.hideCheckTimer += dt * 0.0; // hide check is advanced in _updateSuspectedHide
        }
      }
    }

    if (this.caught) {
      this._animate(dt, 0);
      return;
    }

    // Stuck detection: if he's pushing against a shelf or a wall, force a new plan.
    const beforeX = this._prevX == null ? this.position.x : this._prevX;
    const beforeZ = this._prevZ == null ? this.position.z : this._prevZ;
    const moved = Math.hypot(this.position.x - beforeX, this.position.z - beforeZ);
    this._prevX = this.position.x;
    this._prevZ = this.position.z;
    if (this.moving && moved < 0.004 && dt > 0) {
      this.stuckTimer += dt;
      if (this.stuckTimer > 0.6) {
        this.world.openDoorNear(this.position.x, this.position.z, 1.5, true);
        this.pathTimer = 0;
        this.pathPoints = [];
        this.pathIndex = 0;
        this.noDirectUntil = this.elapsed + 0.85;
        this.stuckTimer = 0;
      }
    } else {
      this.stuckTimer = Math.max(0, this.stuckTimer - dt * 2);
    }

    const actualSpeed = moved / Math.max(0.0001, dt);
    this.animSpeed = damp(this.animSpeed, this.moving ? actualSpeed : 0, 10, dt);

    // smooth body orientation toward the movement or the last sound
    let desiredBodyYaw = this.bodyYaw;
    if (this.moving && (Math.abs(this.moveDX) + Math.abs(this.moveDZ)) > 0.0001) {
      desiredBodyYaw = Math.atan2(this.moveDX, this.moveDZ);
      if (this.seesPlayer && this.distance < 2.6) {
        desiredBodyYaw = Math.atan2(ctx.playerPos.x - this.position.x, ctx.playerPos.z - this.position.z);
      }
    } else if (this.facePoint) {
      desiredBodyYaw = Math.atan2(this.facePoint.x - this.position.x, this.facePoint.z - this.position.z);
    } else if (this.state === 'wait' || this.state === 'search') {
      desiredBodyYaw = Math.atan2(this.lastKnown.x - this.position.x, this.lastKnown.z - this.position.z);
    }
    this.group.position.set(this.position.x, 0, this.position.z);
    this.bodyYaw = dampAngle(this.bodyYaw, desiredBodyYaw, this.state === 'chase' ? 7.5 : 3.5, dt);
    this.group.rotation.y = this.bodyYaw;

    // the head moves independently: it tracks the player when seen, sweeps in
    // a doorway while listening, and otherwise follows the route ahead.
    let desiredHeadYaw = 0;
    let desiredHeadPitch = 0;
    if (this.seesPlayer && !ctx.hidden) {
      const wy = Math.atan2(ctx.playerPos.x - this.position.x, ctx.playerPos.z - this.position.z);
      desiredHeadYaw = clamp(angleDiff(wy, this.bodyYaw), -1.02, 1.02);
      const dy = (ctx.playerEyeY == null ? 1.64 : ctx.playerEyeY) - 1.66;
      const flat = Math.max(0.6, this.distance);
      desiredHeadPitch = clamp(Math.atan2(dy, flat), -0.55, 0.55);
    } else if (this.state === 'wait' || this.state === 'search' || this.state === 'patrol') {
      const sweep = Math.sin(this.elapsed * 0.88 + this.bodyYaw * 3.1);
      desiredHeadYaw = sweep * (this.state === 'wait' ? 0.9 : 0.42);
      desiredHeadPitch = Math.sin(this.elapsed * 0.53 + this.bodyYaw) * 0.11;
      if (this.state === 'patrol' && this.moving) desiredHeadYaw *= 0.6;
    } else if (!ctx.hidden) {
      // chase, momentarily out of sight: listen toward the last known place
      const wy = Math.atan2(this.lastKnown.x - this.position.x, this.lastKnown.z - this.position.z);
      desiredHeadYaw = clamp(angleDiff(wy, this.bodyYaw), -0.85, 0.85);
    }
    this.headYaw = damp(this.headYaw, desiredHeadYaw, this.state === 'chase' ? 7.2 : 4.2, dt);
    this.headPitch = damp(this.headPitch, desiredHeadPitch, 5.2, dt);
    this.headPivot.rotation.y = this.headYaw;
    this.headPivot.rotation.x = -this.headPitch;

    this._animate(dt, this.animSpeed);
  };

  Enemy.prototype._animate = function (dt, actualSpeed) {
    const speed = Math.max(0, actualSpeed || 0);
    const stepLength = 0.55 + 0.16 * Math.min(speed, 5.6);
    const rate = speed > 0.08 ? Math.PI * speed / stepLength : 0;
    this.walkPhase += dt * rate;
    if (this.walkPhase > Math.PI * 200) this.walkPhase -= Math.PI * 200;

    const stepIndex = Math.floor(this.walkPhase / Math.PI);
    if (stepIndex !== this.lastStepIndex && speed > 0.25 && !this.caught) {
      this.lastStepIndex = stepIndex;
      this._emit({
        type: 'footstep', x: this.position.x, z: this.position.z,
        running: speed > 3.0, speed: speed
      });
    }

    const movingAmount = speed > 0.08 ? Math.min(1, speed / 1.3) : 0;
    const legAmp = (0.32 + Math.min(0.7, speed * 0.145)) * movingAmount;
    const armAmp = legAmp * 0.82;
    const swing = Math.sin(this.walkPhase);
    const swing2 = Math.sin(this.walkPhase + Math.PI);

    if (this.legs && this.legs.length === 2) {
      this.legs[0].rotation.x = swing * legAmp;
      this.legs[1].rotation.x = swing2 * legAmp;
    }
    if (this.arms && this.arms.length === 2) {
      this.arms[0].rotation.x = swing2 * armAmp - 0.05;
      this.arms[1].rotation.x = swing * armAmp - 0.05;
      // arms draw in slightly when he is running, like a person in a hurry
      this.arms[0].rotation.z = 0.03 + Math.min(0.12, speed * 0.022);
      this.arms[1].rotation.z = -0.03 - Math.min(0.12, speed * 0.022);
    }
    if (this.upperPivot) {
      const bob = Math.abs(swing) * Math.min(0.038, speed * 0.008);
      this.upperPivot.position.y = 0.88 + bob;
      // a slight forward lean while running, pivoting from the hips
      const lean = Math.min(0.07, speed * 0.014);
      this.upperPivot.rotation.z = swing * 0.018 * movingAmount;
      this.upperPivot.rotation.x = lean * movingAmount;
    }
    if (this.headPivot) {
      // subtle vertical head bob, opposite the torso so the neck doesn't detach
      const bobNow = this.upperPivot ? this.upperPivot.position.y - 0.88 : 0;
      this.headPivot.position.y = 1.585 - bobNow * 0.35;
    }
  };

  Enemy.prototype.getSaveState = function () {
    return {
      x: this.position.x, z: this.position.z,
      bodyYaw: this.bodyYaw, headYaw: this.headYaw, headPitch: this.headPitch,
      state: this.state, caught: this.caught,
      lastKnownX: this.lastKnown.x, lastKnownZ: this.lastKnown.z,
      waitTimer: this.waitTimer, searchTimer: this.searchTimer,
      elapsed: this.elapsed, threatStage: this.threatStage,
      pathTimer: this.pathTimer, lastSeenTime: this.lastSeenTime,
      sinceSeen: this.sinceSeen,
      suspectedHideId: this.suspectedHide ? this.suspectedHide.id : null
    };
  };

  Enemy.prototype.restoreState = function (s) {
    if (!s) return;
    this.position.set(s.x, 0, s.z);
    this.lastKnown.set(s.lastKnownX, 0, s.lastKnownZ);
    this.bodyYaw = s.bodyYaw || 0;
    this.headYaw = s.headYaw || 0;
    this.headPitch = s.headPitch || 0;
    this.state = s.state || 'patrol';
    this.caught = !!s.caught;
    this.waitTimer = s.waitTimer || 0;
    this.searchTimer = s.searchTimer || 0;
    this.elapsed = s.elapsed || 0;
    this.threatStage = s.threatStage || 0;
    this.pathTimer = s.pathTimer || 0;
    this.lastSeenTime = s.lastSeenTime == null ? -999 : s.lastSeenTime;
    this.sinceSeen = s.sinceSeen == null ? 99 : s.sinceSeen;
    this.visionTimer = 0;
    if (s.suspectedHideId) {
      for (let i = 0; i < this.world.hideSpots.length; i++) {
        if (this.world.hideSpots[i].id === s.suspectedHideId) {
          this.suspectedHide = this.world.hideSpots[i];
          break;
        }
      }
    }
    this.group.position.set(this.position.x, 0, this.position.z);
    this.group.rotation.y = this.bodyYaw;
    this.headPivot.rotation.y = this.headYaw;
    this.headPivot.rotation.x = -this.headPitch;
    if (this.upperPivot) {
      this.upperPivot.position.y = 0.88;
      this.upperPivot.rotation.x = 0;
      this.upperPivot.rotation.z = 0;
    }
    if (this.upper) this.upper.position.y = -0.88;
    this.walkPhase = 0;
    this.animSpeed = 0;
    this.moving = false;
    this._prevX = this.position.x;
    this._prevZ = this.position.z;
    this.ambushCount = 0;
    this.nextAmbushAt = this.elapsed + randRange(this.cfg.enemy.ambushMin, this.cfg.enemy.ambushMax);
    this._prevX = this.position.x;
    this._prevZ = this.position.z;
    return;
  };

  Enemy.prototype.setStage = function (stage) {
    this.threatStage = stage;
  };

  Enemy.prototype.drainEvents = function () {
    if (!this.events.length) return [];
    const e = this.events;
    this.events = [];
    return e;
  };

  Enemy.prototype.dispose = function () {
    this.caught = true;
    if (this.group && this.group.parent) this.group.parent.remove(this.group);
    if (this.geometries) {
      for (let i = 0; i < this.geometries.length; i++) {
        if (this.geometries[i].dispose) this.geometries[i].dispose();
      }
    }
    if (this.materials) {
      for (let i = 0; i < this.materials.length; i++) {
        if (this.materials[i] && this.materials[i].dispose) this.materials[i].dispose();
      }
    }
    this.geometries = [];
    this.materials = [];
    this.group = null;
  };

  Enemy.prototype.getHeadWorldPosition = function () {
    return new THREE.Vector3(this.position.x, 1.66, this.position.z);
  };

  window.HorrorEnemy = Enemy;
})();
