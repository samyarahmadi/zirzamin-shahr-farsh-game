/* world.js — procedural basement of the carpet store.
   The map is a real 3D maze: sealed rooms, warehouses, locked storage vaults,
   carpet racks, wardrobes to hide in, broken lights, dust and fog. */
(function () {
  'use strict';

  const DIRS = [
    { dx: 1, dz: 0, name: 'شرق' },
    { dx: 0, dz: 1, name: 'جنوب' },
    { dx: -1, dz: 0, name: 'غرب' },
    { dx: 0, dz: -1, name: 'شمال' }
  ];
  const WALL_H = 4.0;
  const WALL_T = 0.55;
  const CELL = 5.8;
  const CLUE_MARKS = 3;

  const DIFFICULTIES = {
    easy: {
      label: 'آسان', grid: 17, loops: 0.18, rooms: 5, lockedRooms: 1, doors: 4,
      batteries: 7, fog: 0.020, workingLights: 0.64, lightIntensity: 1.55, batteryDrain: 0.74,
      cluesForBeacon: 1,
      enemy: { patrol: 1.35, investigate: 1.8, search: 2.0, chase: 3.55, vision: 19, fov: 1.95, hearing: 0.88, ambushMin: 35, ambushMax: 58, searchTime: 11, waitTime: 5.4, hideDiscovery: 0.4 }
    },
    normal: {
      label: 'عادی', grid: 19, loops: 0.095, rooms: 7, lockedRooms: 1, doors: 6,
      batteries: 5, fog: 0.026, workingLights: 0.49, lightIntensity: 1.3, batteryDrain: 1.0,
      cluesForBeacon: 3,
      enemy: { patrol: 1.65, investigate: 2.2, search: 2.45, chase: 4.25, vision: 23, fov: 1.85, hearing: 1.0, ambushMin: 25, ambushMax: 43, searchTime: 14, waitTime: 4.2, hideDiscovery: 0.62 }
    },
    nightmare: {
      label: 'کابوس', grid: 21, loops: 0.05, rooms: 9, lockedRooms: 2, doors: 7,
      batteries: 3, fog: 0.033, workingLights: 0.36, lightIntensity: 1.02, batteryDrain: 1.35,
      cluesForBeacon: 3,
      enemy: { patrol: 1.92, investigate: 2.62, search: 2.92, chase: 4.95, vision: 27, fov: 1.95, hearing: 1.15, ambushMin: 16, ambushMax: 30, searchTime: 16, waitTime: 3.1, hideDiscovery: 0.82 }
    }
  };

  const ROOM_NAMES = [
    'انبار فرش‌های دستباف', 'انبار رول‌های قدیمی', 'انبار پارچه‌ها',
    'انبار فرش‌های ماشینی', 'انبار رنگ‌شده', 'انبار نمناک',
    'انبار قفسه‌ها', 'انبار پشتی', 'انبار خالی', 'انبار آبی',
    'انبار زیرپله', 'انبار خاک‌گرفته'
  ];

  function hashSeed(value) {
    if (typeof value === 'number' && isFinite(value)) return (value >>> 0) || 1;
    const s = String(value == null ? Date.now() + '-' + Math.random() : value);
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0 || 1;
  }

  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(arr, rng) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  function pairKey(a, b) { return a < b ? a + '-' + b : b + '-' + a; }

  let CACHE = null;
  function textures(assets) {
    if (CACHE) return CACHE;
    const carpetA = assets.makeCarpetTexture(103);
    const carpetB = assets.makeCarpetTexture(811);
    const mist = assets.makeMistTexture();
    const dust = assets.makeDustTexture();
    const exitSign = assets.makeExitSignTexture();
    const wall = assets.makeWallTexture();
    wall.repeat.set(2, 2);
    const floor = assets.makeFloorTexture();
    const ceiling = assets.makeCeilingTexture();
    ceiling.repeat.set(4, 4);
    CACHE = {
      wall: wall, floor: floor, ceiling: ceiling,
      carpetA: carpetA, carpetB: carpetB, hair: assets.makeHairTexture(),
      mist: mist, dust: dust, exitSign: exitSign,
      notes: [1, 2, 3].map(function (n) { return assets.makeNoteTexture(n); })
    };
    return CACHE;
  }

  function World(options) {
    this.THREE = THREE;
    this.scene = options.scene;
    this.assets = options.assets;
    this.seed = hashSeed(options.seed);
    this.difficultyKey = DIFFICULTIES[options.difficulty] ? options.difficulty : 'normal';
    this.cfg = DIFFICULTIES[this.difficultyKey];
    this.quality = options.quality || 'high';
    this.rng = mulberry32(this.seed);
    this.tex = textures(this.assets);
    this.grid = this.cfg.grid;
    this.n = this.grid * this.grid;
    this.cell = CELL;
    this.half = this.grid * CELL / 2;
    this.wallH = WALL_H;
    this.time = 0;
    this.lightStep = 0;
    this.events = [];
    this.open = new Set();
    this.colliders = [];
    this.blockers = [];
    this.doors = [];
    this.doorMap = new Map();
    this.doorsById = new Map();
    this.pickups = [];
    this.pickupsById = new Map();
    this.clues = [];
    this.hideSpots = [];
    this.rooms = [];
    this.cellRoom = new Int16Array(this.n);
    this.cellRoom.fill(-1);
    this.vaults = [];
    this.fixtures = [];
    this.mistSprites = [];
    this.dustPoints = null;
    this.lightPool = [];
    this.blackout = false;
    this.threatStage = 0;
    this.onDoorToggle = null;
    this.destroyed = false;

    this.root = new THREE.Group();
    this.root.name = 'basement-world';
    this.scene.add(this.root);

    this._build();
  }

  World.prototype._cellX = function (cx) { return (cx - (this.grid - 1) / 2) * CELL; };
  World.prototype._cellZ = function (cz) { return (cz - (this.grid - 1) / 2) * CELL; };
  World.prototype.idx = function (cx, cz) { return cz * this.grid + cx; };
  World.prototype.cx = function (i) { return i % this.grid; };
  World.prototype.cz = function (i) { return Math.floor(i / this.grid); };
  World.prototype.cellAt = function (x, z) {
    const cx = Math.max(0, Math.min(this.grid - 1, Math.round(x / CELL + (this.grid - 1) / 2)));
    const cz = Math.max(0, Math.min(this.grid - 1, Math.round(z / CELL + (this.grid - 1) / 2)));
    return { cx: cx, cz: cz, i: this.idx(cx, cz) };
  };
  World.prototype.cellPoint = function (i) {
    const p = new THREE.Vector3(this._cellX(this.cx(i)), 0, this._cellZ(this.cz(i)));
    return p;
  };
  World.prototype.cellPointOf = function (cx, cz) {
    return new THREE.Vector3(this._cellX(cx), 0, this._cellZ(cz));
  };

  World.prototype._addOpen = function (a, b) { this.open.add(pairKey(a, b)); };
  World.prototype._removeOpen = function (a, b) { this.open.delete(pairKey(a, b)); };
  World.prototype.isOpenEdge = function (a, b) { return this.open.has(pairKey(a, b)); };

  World.prototype._build = function () {
    this.scene.background = this.scene.background || new THREE.Color(0x020303);
    this.scene.fog = new THREE.FogExp2(0x050606, this.cfg.fog);
    this._generateMaze();
    this._carveRooms();
    this._chooseExitObjectives();
    this._chooseVaults();
    this._selectDoors();
    this._selectHideSpots();
    this._buildWallSpecs();
    this._buildGeometry();
    this._buildDoorGeometry();
    this._buildProps();
    this._buildPickups();
    this._buildAtmosphere();
    this._buildLights();
    this._buildExitGeometry();
  };

  World.prototype._generateMaze = function () {
    const n = this.n, grid = this.grid, rng = this.rng;
    const start = 0;
    const visited = new Uint8Array(n);
    const stack = [start];
    visited[start] = 1;
    while (stack.length) {
      const cur = stack[stack.length - 1];
      const cx = cur % grid, cz = Math.floor(cur / grid);
      const options = [];
      for (let d = 0; d < 4; d++) {
        const nx = cx + DIRS[d].dx, nz = cz + DIRS[d].dz;
        if (nx < 0 || nz < 0 || nx >= grid || nz >= grid) continue;
        const ni = this.idx(nx, nz);
        if (!visited[ni]) options.push(ni);
      }
      if (!options.length) { stack.pop(); continue; }
      const ni = options[Math.floor(rng() * options.length)];
      this._addOpen(cur, ni);
      visited[ni] = 1;
      stack.push(ni);
    }

    // Loops and branch routes make the basement less predictable.
    for (let cz = 0; cz < grid; cz++) {
      for (let cx = 0; cx < grid; cx++) {
        const i = this.idx(cx, cz);
        if (cx < grid - 1) {
          const j = this.idx(cx + 1, cz);
          if (!this.isOpenEdge(i, j) && rng() < this.cfg.loops) this._addOpen(i, j);
        }
        if (cz < grid - 1) {
          const j = this.idx(cx, cz + 1);
          if (!this.isOpenEdge(i, j) && rng() < this.cfg.loops) this._addOpen(i, j);
        }
      }
    }
  };

  World.prototype._carveRooms = function () {
    const grid = this.grid, rng = this.rng;
    const target = this.cfg.rooms;
    let attempts = 0;
    while (this.rooms.length < target && attempts < 260) {
      attempts++;
      const roll = rng();
      const w = roll < 0.48 ? 2 : (roll < 0.76 ? 3 : (roll < 0.94 ? 2 : 3));
      const h = roll < 0.48 ? 2 : (roll < 0.76 ? 2 : (roll < 0.94 ? 3 : 3));
      if (grid - w - 1 < 2 || grid - h - 1 < 2) continue;
      const x0 = 1 + Math.floor(rng() * (grid - w - 1));
      const z0 = 1 + Math.floor(rng() * (grid - h - 1));
      // leave cell (0,0) free: that is the player's first breath of air
      if (x0 <= 0 + 1 && z0 <= 0 + 1 && x0 + w > 0 && z0 + h > 0) {
        if (x0 === 0 || z0 === 0) continue;
      }
      let ok = true;
      for (let z = z0 - 1; z <= z0 + h && ok; z++) {
        for (let x = x0 - 1; x <= x0 + w && ok; x++) {
          if (x < 0 || z < 0 || x >= grid || z >= grid) continue;
          if (this.cellRoom[this.idx(x, z)] !== -1) ok = false;
        }
      }
      if (!ok) continue;
      const roomId = this.rooms.length;
      const room = {
        id: roomId, x0: x0, z0: z0, w: w, h: h,
        cells: [],
        name: ROOM_NAMES[roomId % ROOM_NAMES.length] + '، شماره ' + (roomId + 1),
        vault: false
      };
      for (let z = z0; z < z0 + h; z++) {
        for (let x = x0; x < x0 + w; x++) {
          const i = this.idx(x, z);
          this.cellRoom[i] = roomId;
          room.cells.push(i);
        }
      }
      // open every internal wall so the room reads as one space full of racks
      for (let z = z0; z < z0 + h; z++) {
        for (let x = x0; x < x0 + w; x++) {
          const i = this.idx(x, z);
          if (x < x0 + w - 1) this._addOpen(i, this.idx(x + 1, z));
          if (z < z0 + h - 1) this._addOpen(i, this.idx(x, z + 1));
        }
      }
      this.rooms.push(room);
    }
  };

  World.prototype._bfs = function (startIdx, skipLocked) {
    const n = this.n, grid = this.grid;
    const dist = new Int32Array(n); dist.fill(-1);
    const prev = new Int32Array(n); prev.fill(-1);
    const queue = new Int32Array(n);
    let head = 0, tail = 0;
    dist[startIdx] = 0;
    queue[tail++] = startIdx;
    while (head < tail) {
      const cur = queue[head++];
      const cx = cur % grid, cz = Math.floor(cur / grid);
      for (let d = 0; d < 4; d++) {
        const nx = cx + DIRS[d].dx, nz = cz + DIRS[d].dz;
        if (nx < 0 || nz < 0 || nx >= grid || nz >= grid) continue;
        const ni = this.idx(nx, nz);
        if (dist[ni] !== -1) continue;
        const key = pairKey(cur, ni);
        if (!this.open.has(key)) continue;
        if (skipLocked) {
          const door = this.doorMap.get(key);
          if (door && door.locked && !door.unlocked) continue;
        }
        dist[ni] = dist[cur] + 1;
        prev[ni] = cur;
        queue[tail++] = ni;
      }
    }
    return { dist: dist, prev: prev };
  };

  World.prototype._sideOf = function (cx, cz) {
    const nx = (cx - (this.grid - 1) / 2) / ((this.grid - 1) / 2);
    const nz = (cz - (this.grid - 1) / 2) / ((this.grid - 1) / 2);
    if (Math.abs(nx) > Math.abs(nz)) return nx < 0 ? 'غرب' : 'شرق';
    return nz < 0 ? 'شمال' : 'جنوب';
  };

  World.prototype._chooseExitObjectives = function () {
    const grid = this.grid, rng = this.rng;
    const startIdx = 0;
    const fromStart = this._bfs(startIdx, false);
    let maxDist = 0;
    for (let i = 0; i < this.n; i++) if (fromStart.dist[i] > maxDist) maxDist = fromStart.dist[i];

    // exit: the most remote boundary cell. The doorway opens outward through
    // the building's perimeter wall, where a real stairwell can exist.
    let best = -1;
    for (let cz = 0; cz < grid; cz++) {
      for (let cx = 0; cx < grid; cx++) {
        if (!(cx === 0 || cz === 0 || cx === grid - 1 || cz === grid - 1)) continue;
        const i = this.idx(cx, cz);
        if (i === startIdx || fromStart.dist[i] < 0) continue;
        if (best === -1 || fromStart.dist[i] > fromStart.dist[best] ||
          (fromStart.dist[i] === fromStart.dist[best] && rng() < 0.35)) best = i;
      }
    }
    if (best === -1) best = this.n - 1;
    this.startIdx = startIdx;
    this.exitIdx = best;
    this.exitCx = this.cx(best);
    this.exitCz = this.cz(best);
    this.exitDist = fromStart.dist[best];
    const sides = [];
    if (this.exitCx === 0) sides.push(2);
    if (this.exitCx === grid - 1) sides.push(0);
    if (this.exitCz === 0) sides.push(3);
    if (this.exitCz === grid - 1) sides.push(1);
    this.exitSide = sides[Math.floor(rng() * sides.length)];
    this.exitOutward = DIRS[this.exitSide];
    this.exitPos = this.cellPoint(best);
    const b = this.exitPos.clone().add(new THREE.Vector3(this.exitOutward.dx, 0, this.exitOutward.dz).multiplyScalar(CELL / 2));
    this.exitBoundary = b;

    // main key: always in a carpet storeroom, never in the exit room, and
    // selected again from scratch every run because the seed is new.
    const keyCandidates = [];
    for (let i = 0; i < this.n; i++) {
      const roomId = this.cellRoom[i];
      if (roomId < 0 || i === this.exitIdx) continue;
      if (roomId === this.cellRoom[this.exitIdx]) continue;
      if (fromStart.dist[i] < 0) continue;
      if (fromStart.dist[i] < maxDist * 0.28) continue;
      keyCandidates.push(i);
    }
    let pool = keyCandidates;
    if (!pool.length) {
      pool = [];
      for (let i = 0; i < this.n; i++) {
        const roomId = this.cellRoom[i];
        if (roomId >= 0 && i !== this.exitIdx && fromStart.dist[i] >= 0) pool.push(i);
      }
    }
    if (!pool.length) {
      pool = [];
      for (let i = 0; i < this.n; i++) if (i !== this.exitIdx && i !== this.startIdx && fromStart.dist[i] >= 0) pool.push(i);
    }
    let total = 0;
    const weights = pool.map(function (i) { total += (0.45 + fromStart.dist[i] / Math.max(1, maxDist)); return total; });
    let pick = rng() * total;
    let chosen = pool[0];
    for (let k = 0; k < pool.length; k++) {
      if (pick <= weights[k]) { chosen = pool[k]; break; }
    }
    this.keyIdx = chosen;
    this.keyCx = this.cx(chosen);
    this.keyCz = this.cz(chosen);
    this.keyPos = this.cellPoint(chosen);
    this.keyRoomId = this.cellRoom[chosen];
    this.keySide = this._sideOf(this.keyCx, this.keyCz);
    this.keyRoomName = this.keyRoomId >= 0 ? this.rooms[this.keyRoomId].name : ('راهروی بخش ' + this.keySide);
    this.keyRoomAnchor = this.keyPos.clone();

    // three clues in different bands of the basement
    const clueCells = [];
    const usedRooms = new Set();
    if (this.keyRoomId >= 0) usedRooms.add(this.keyRoomId);
    const bands = [[0.06, 0.36], [0.34, 0.67], [0.63, 1.0]];
    for (let b = 0; b < CLUE_MARKS; b++) {
      const lo = maxDist * bands[b][0], hi = maxDist * bands[b][1];
      const bandCandidates = [];
      const roomCandidates = [];
      for (let i = 0; i < this.n; i++) {
        if (i === startIdx || i === this.exitIdx || i === this.keyIdx) continue;
        if (fromStart.dist[i] < lo || fromStart.dist[i] > hi) continue;
        if (clueCells.indexOf(i) !== -1) continue;
        const roomId = this.cellRoom[i];
        if (roomId >= 0) {
          if (roomId === this.keyRoomId || usedRooms.has(roomId)) continue;
          roomCandidates.push(i);
        }
        bandCandidates.push(i);
      }
      let source = roomCandidates.length ? roomCandidates : bandCandidates;
      if (!source.length) {
        source = [];
        for (let i = 0; i < this.n; i++) {
          if (i === startIdx || i === this.exitIdx || i === this.keyIdx) continue;
          if (clueCells.indexOf(i) !== -1) continue;
          const roomId = this.cellRoom[i];
          if (roomId >= 0 && (roomId === this.keyRoomId || usedRooms.has(roomId))) continue;
          source.push(i);
        }
      }
      if (!source.length) source = [Math.min(this.exitIdx + 1, this.n - 1)];
      const cell = source[Math.floor(rng() * source.length)];
      clueCells.push(cell);
      const rid = this.cellRoom[cell];
      if (rid >= 0) usedRooms.add(rid);
    }
    this.clueCells = clueCells;
    const exact = this.keyRoomName;
    const texts = [
      'کلید اصلی در بخش ' + this.keySide + ' زیرزمین است. ردش را میان قفسه‌های فرش گم کرده‌اند.',
      'رد کلید به «' + exact + '» می‌رسد؛ قفسه‌های کنار دیوار را بگرد.',
      'کلید اصلی میان رول‌های فرش در «' + exact + '» است؛ پشت قفسهٔ قدیمی.'
    ];
    this.clues = clueCells.map(function (cellIdx, n) {
      return {
        idx: n, cellIdx: cellIdx, id: 'clue-' + n,
        text: texts[n], pos: this.cellPoint(cellIdx)
      };
    }, this);

    // A distant starting point for Pejman, always inside the same maze.
    const startCandidates = [];
    for (let i = 0; i < this.n; i++) {
      if (i === startIdx || i === this.exitIdx || i === this.keyIdx) continue;
      if (clueCells.indexOf(i) !== -1) continue;
      const d = fromStart.dist[i];
      if (d < Math.max(6, maxDist * 0.3) || d > maxDist * 0.72) continue;
      startCandidates.push(i);
    }
    if (!startCandidates.length) {
      for (let i = 0; i < this.n; i++) if (i !== startIdx && fromStart.dist[i] >= 4) startCandidates.push(i);
    }
    this.enemyStartIdx = startCandidates.length ? startCandidates[Math.floor(rng() * startCandidates.length)] : this.n - 1;
    this.enemyStart = this.cellPoint(this.enemyStartIdx);
    this.maxDist = maxDist;
    this._baseDist = fromStart.dist;
  };

  World.prototype._chooseVaults = function () {
    const protectedRooms = new Set();
    if (this.keyRoomId >= 0) protectedRooms.add(this.keyRoomId);
    const startRoom = this.cellRoom[this.startIdx]; if (startRoom >= 0) protectedRooms.add(startRoom);
    const exitRoom = this.cellRoom[this.exitIdx]; if (exitRoom >= 0) protectedRooms.add(exitRoom);
    const enemyRoom = this.cellRoom[this.enemyStartIdx]; if (enemyRoom >= 0) protectedRooms.add(enemyRoom);
    for (let k = 0; k < this.clueCells.length; k++) {
      const rid = this.cellRoom[this.clueCells[k]];
      if (rid >= 0) protectedRooms.add(rid);
    }
    const candidates = this.rooms.filter(function (room) {
      return !room.vault && !protectedRooms.has(room.id) && room.cells.length <= 6;
    });
    const fallback = this.rooms.filter(function (room) {
      return !room.vault && !protectedRooms.has(room.id);
    });
    shuffle(candidates, this.rng);
    shuffle(fallback, this.rng);
    const wanted = Math.min(this.cfg.lockedRooms, fallback.length);
    const chosenRooms = [];
    for (let k = 0; k < candidates.length && chosenRooms.length < wanted; k++) chosenRooms.push(candidates[k]);
    for (let k = 0; k < fallback.length && chosenRooms.length < wanted; k++) {
      if (chosenRooms.indexOf(fallback[k]) === -1) chosenRooms.push(fallback[k]);
    }
    // If a closure would cut off something important, try another room.
    const orderedRooms = chosenRooms.slice();
    for (let k = 0; k < fallback.length; k++) {
      if (orderedRooms.indexOf(fallback[k]) === -1) orderedRooms.push(fallback[k]);
    }

    for (let r = 0; r < orderedRooms.length && this.vaults.length < wanted; r++) {
      const room = orderedRooms[r];
      room.vault = true;
      const inRoom = new Set(room.cells);
      const perimeter = [];
      for (let k = 0; k < room.cells.length; k++) {
        const i = room.cells[k];
        const cx = this.cx(i), cz = this.cz(i);
        for (let d = 0; d < 4; d++) {
          const nx = cx + DIRS[d].dx, nz = cz + DIRS[d].dz;
          if (nx < 0 || nz < 0 || nx >= this.grid || nz >= this.grid) continue;
          const j = this.idx(nx, nz);
          if (inRoom.has(j)) continue;
          const key = pairKey(i, j);
          if (!perimeter.some(function (p) { return p.key === key; })) {
            perimeter.push({ key: key, a: i, b: j, open: this.open.has(key) });
          }
        }
      }
      const openPerimeter = perimeter.filter(function (p) { return p.open; });
      if (!openPerimeter.length) continue;
      const doorEdge = openPerimeter[Math.floor(this.rng() * openPerimeter.length)];
      // seal every other entrance: this becomes a genuine locked storeroom
      for (let k = 0; k < perimeter.length; k++) {
        if (perimeter[k].key !== doorEdge.key) this._removeOpen(perimeter[k].a, perimeter[k].b);
      }
      this._addOpen(doorEdge.a, doorEdge.b);
      // A vault must stay walkable once its key is used, and closing the other
      // entrances must never cut the key, a clue or the exit off from the start.
      this.doorMap.set(doorEdge.key, { locked: true, unlocked: false, temporary: true });
      const check = this._bfs(this.startIdx, true);
      let stillConnected = check.dist[this.exitIdx] >= 0 && check.dist[this.keyIdx] >= 0 &&
        check.dist[this.enemyStartIdx] >= 0;
      if (stillConnected) {
        for (let k = 0; k < this.clueCells.length; k++) {
          if (check.dist[this.clueCells[k]] < 0) { stillConnected = false; break; }
        }
      }
      if (!stillConnected) {
        this.doorMap.delete(doorEdge.key);
        for (let k = 0; k < perimeter.length; k++) {
          if (perimeter[k].open) this._addOpen(perimeter[k].a, perimeter[k].b);
        }
        room.vault = false;
        continue;
      }
      const vault = {
        id: 'vault-' + this.vaults.length, roomId: room.id, cells: room.cells.slice(),
        doorKey: doorEdge.key, doorA: doorEdge.a, doorB: doorEdge.b
      };
      this.vaults.push(vault);
      room.vaultId = vault.id;

      // supplies behind the lock: batteries, tempting but not required
      const cell = room.cells[Math.floor(this.rng() * room.cells.length)];
      this._pendingVaultPickups = this._pendingVaultPickups || [];
      this._pendingVaultPickups.push({ cell: cell, vault: vault.id });
    }
  };

  World.prototype._edgeDoorSpec = function (a, b, kind, id) {
    const ax = this._cellX(this.cx(a)), az = this._cellZ(this.cz(a));
    const bx = this._cellX(this.cx(b)), bz = this._cellZ(this.cz(b));
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    const alongX = Math.abs(bx - ax) > Math.abs(bz - az);
    const openingWidth = kind === 'exit' ? 2.3 : (kind === 'locked' ? 2.05 : 1.9);
    const doorHeight = kind === 'exit' ? 2.72 : (kind === 'locked' ? 2.5 : 2.42);
    return {
      id: id, kind: kind, a: a, b: b, key: pairKey(a, b),
      x: mx, z: mz, alongX: alongX, planeAxis: alongX ? 'z' : 'x',
      openingWidth: openingWidth, doorHeight: doorHeight,
      locked: kind === 'locked' || kind === 'exit',
      unlocked: kind === 'regular',
      isOpen: false, target: 0, openAmount: 0,
      swing: 1.5, collider: null, group: null, panel: null, sign: null,
      baseYaw: 0, hingeX: 0, hingeZ: 0, pos: new THREE.Vector3(mx, 1.2, mz),
      exitSide: null
    };
  };

  World.prototype._selectDoors = function () {
    const edgeToCells = new Map();
    const arr = Array.from(this.open);
    for (let k = 0; k < arr.length; k++) {
      const parts = arr[k].split('-');
      edgeToCells.set(arr[k], [parseInt(parts[0], 10), parseInt(parts[1], 10)]);
    }
    const lockedKeys = new Set();
    for (let v = 0; v < this.vaults.length; v++) lockedKeys.add(this.vaults[v].doorKey);

    // locked storeroom doors
    for (let v = 0; v < this.vaults.length; v++) {
      const vault = this.vaults[v];
      const spec = this._edgeDoorSpec(vault.doorA, vault.doorB, 'locked', 'vault-door-' + v);
      spec.vaultId = vault.id;
      this.doors.push(spec);
    }

    // ordinary doors the player can open and close, and Pejman can shoulder open
    const candidateKeys = shuffle(arr.slice(), this.rng);
    const usedCells = new Set();
    let added = 0;
    for (let k = 0; k < candidateKeys.length && added < this.cfg.doors; k++) {
      const key = candidateKeys[k];
      if (lockedKeys.has(key)) continue;
      const cells = edgeToCells.get(key);
      if (!cells) continue;
      const a = cells[0], b = cells[1];
      const ra = this.cellRoom[a], rb = this.cellRoom[b];
      if (ra >= 0 && ra === rb) continue;
      if (usedCells.has(a) || usedCells.has(b)) continue;
      if (a === this.exitIdx || b === this.exitIdx) continue;
      const spec = this._edgeDoorSpec(a, b, 'regular', 'door-' + added);
      this.doors.push(spec);
      usedCells.add(a); usedCells.add(b);
      added++;
    }

    // the exit door: it is the final locked door, at the perimeter wall
    const exitDoor = this._edgeDoorSpec(this.exitIdx, this.exitIdx, 'exit', 'exit-door');
    const cellX = this._cellX(this.exitCx), cellZ = this._cellZ(this.exitCz);
    const outward = this.exitOutward;
    exitDoor.alongX = Math.abs(outward.dx) > 0.5; // boundary plane is x when moving along x
    exitDoor.planeAxis = exitDoor.alongX ? 'x' : 'z';
    exitDoor.x = this.exitBoundary.x;
    exitDoor.z = this.exitBoundary.z;
    exitDoor.pos.set(this.exitBoundary.x, 1.25, this.exitBoundary.z);
    exitDoor.baseYaw = exitDoor.planeAxis === 'x' ? -Math.PI / 2 : 0;
    if (exitDoor.planeAxis === 'x') exitDoor.swing = outward.x > 0 ? 1.5 : -1.5;
    else exitDoor.swing = -outward.z * 1.5;
    exitDoor.hingeX = exitDoor.x;
    exitDoor.hingeZ = exitDoor.z - exitDoor.openingWidth / 2;
    if (exitDoor.planeAxis === 'z') {
      exitDoor.hingeX = exitDoor.x - exitDoor.openingWidth / 2;
      exitDoor.hingeZ = exitDoor.z;
    }
    exitDoor.cellIdx = this.exitIdx;
    exitDoor.exitOutward = outward;
    this.exitDoor = exitDoor;
    this.doors.push(exitDoor);

    // base yaw and hinge for every interior door, cell boundary midpoint
    for (let k = 0; k < this.doors.length; k++) {
      const d = this.doors[k];
      if (d.kind === 'exit') continue;
      const planeAxis = d.alongX ? 'x' : 'z';
      d.planeAxis = planeAxis;
      if (planeAxis === 'x') {
        d.baseYaw = -Math.PI / 2;
        d.hingeX = d.x;
        d.hingeZ = d.z - d.openingWidth / 2;
      } else {
        d.baseYaw = 0;
        d.hingeX = d.x - d.openingWidth / 2;
        d.hingeZ = d.z;
      }
      if (d.kind === 'locked') d.swing = d.swing >= 0 ? 1.45 : -1.45;
      else d.swing = (this.rng() < 0.5 ? 1 : -1) * 1.52;
    }

    for (let k = 0; k < this.doors.length; k++) {
      const d = this.doors[k];
      this.doorsById.set(d.id, d);
      if (d.kind !== 'exit') this.doorMap.set(d.key, d);
    }
  };

  World.prototype._selectHideSpots = function () {
    const rng = this.rng;
    const protectedCells = new Set([this.startIdx, this.exitIdx, this.keyIdx]);
    for (let k = 0; k < this.clueCells.length; k++) protectedCells.add(this.clueCells[k]);
    const candidates = [];
    for (let r = 0; r < this.rooms.length; r++) {
      const room = this.rooms[r];
      if (room.vault) continue;
      for (let k = 0; k < room.cells.length; k++) {
        const i = room.cells[k];
        if (protectedCells.has(i)) continue;
        candidates.push(i);
      }
    }
    // corridor fallback, in case a tiny map has fewer suitable rooms
    if (candidates.length < 2) {
      for (let i = 0; i < this.n; i++) {
        if (protectedCells.has(i) || this.cellRoom[i] >= 0) continue;
        candidates.push(i);
      }
    }
    shuffle(candidates, rng);
    const used = new Set();
    for (let k = 0; k < candidates.length && this.hideSpots.length < 3; k++) {
      const i = candidates[k];
      if (used.has(i)) continue;
      const cx = this.cx(i), cz = this.cz(i);
      const sides = shuffle([0, 1, 2, 3], rng);
      for (let s = 0; s < sides.length; s++) {
        const dir = sides[s];
        const nx = cx + DIRS[dir].dx, nz = cz + DIRS[dir].dz;
        let wallClosed = false;
        if (nx < 0 || nz < 0 || nx >= this.grid || nz >= this.grid) wallClosed = true;
        else wallClosed = !this.isOpenEdge(i, this.idx(nx, nz));
        if (!wallClosed) continue;
        if (this.doorMap.has(pairKey(i, this.idx(nx, nz))) && nx >= 0 && nz >= 0 && nx < this.grid && nz < this.grid) continue;
        // do not place a wardrobe where the exit stairwell opens
        if (i === this.exitIdx && dir === this.exitSide) continue;
        used.add(i);
        const d = DIRS[dir];
        const center = this.cellPoint(i);
        const offset = CELL / 2 - 0.42;
        const px = center.x + d.dx * offset, pz = center.z + d.dz * offset;
        const alongX = dir === 1 || dir === 3; // wardrobe width along x on z-facing walls
        const width = 1.35, depth = 0.78, height = 2.18;
        const sx = alongX ? width : depth;
        const sz = alongX ? depth : width;
        // the player stands on the room-facing side, the camera sits inside
        const hideX = px - d.dx * 0.98, hideZ = pz - d.dz * 0.98;
        const faceX = -d.dx, faceZ = -d.dz;
        const yaw = Math.atan2(-faceX, -faceZ);
        const collider = {
          minX: px - sx / 2, maxX: px + sx / 2,
          minZ: pz - sz / 2, maxZ: pz + sz / 2,
          height: height, kind: 'wardrobe', enabled: true, blocksSight: true
        };
        this.colliders.push(collider);
        this.blockers.push(collider);
        this.hideSpots.push({
          id: 'hide-' + this.hideSpots.length,
          cell: i, x: px, z: pz, sx: sx, sz: sz, height: height,
          pos: new THREE.Vector3(px, 0, pz),
          point: new THREE.Vector3(hideX, 0, hideZ),
          cameraPos: new THREE.Vector3(px, 1.45, pz),
          yaw: yaw, dir: dir, collider: collider,
          used: false
        });
        break;
      }
    }
  };

  World.prototype._buildWallSpecs = function () {
    const grid = this.grid;
    const specs = [];
    const add = function (x, z, sx, sz, opts) {
      const o = opts || {};
      specs.push({
        x: x, z: z, sx: sx, sz: sz,
        y: o.y == null ? WALL_H / 2 : o.y,
        h: o.h == null ? WALL_H : o.h,
        collider: o.collider !== false,
        blocksSight: o.blocksSight !== false,
        kind: o.kind || 'wall'
      });
    };

    // Internal walls. A linked edge stays open; every other edge is solid.
    for (let cz = 0; cz < grid; cz++) {
      for (let cx = 0; cx < grid; cx++) {
        const i = this.idx(cx, cz);
        const px = this._cellX(cx), pz = this._cellZ(cz);
        if (cx < grid - 1) {
          const j = this.idx(cx + 1, cz);
          if (!this.isOpenEdge(i, j)) add(px + CELL / 2, pz, WALL_T, CELL + WALL_T, { kind: 'wall' });
        }
        if (cz < grid - 1) {
          const j = this.idx(cx, cz + 1);
          if (!this.isOpenEdge(i, j)) add(px, pz + CELL / 2, CELL + WALL_T, WALL_T, { kind: 'wall' });
        }
      }
    }

    // Outer boundary, except the removed segment at the exit doorway.
    for (let cx = 0; cx < grid; cx++) {
      const px = this._cellX(cx);
      if (!(this.exitIdx === this.idx(cx, 0) && this.exitSide === 3)) {
        add(px, -this.half, CELL + WALL_T, WALL_T, { kind: 'boundary' });
      }
      if (!(this.exitIdx === this.idx(cx, grid - 1) && this.exitSide === 1)) {
        add(px, this.half, CELL + WALL_T, WALL_T, { kind: 'boundary' });
      }
    }
    for (let cz = 0; cz < grid; cz++) {
      const pz = this._cellZ(cz);
      if (!(this.exitIdx === this.idx(0, cz) && this.exitSide === 2)) {
        add(-this.half, pz, WALL_T, CELL + WALL_T, { kind: 'boundary' });
      }
      if (!(this.exitIdx === this.idx(grid - 1, cz) && this.exitSide === 0)) {
        add(this.half, pz, WALL_T, CELL + WALL_T, { kind: 'boundary' });
      }
    }

    const trims = [];
    // Each door occupies a real gap in the wall, flanked by masonry above and
    // to the side. The lintel is visible but never blocks a sight line at eye height.
    for (let k = 0; k < this.doors.length; k++) {
      const d = this.doors[k];
      const flank = (CELL - d.openingWidth) / 2;
      const lintelH = Math.max(0.42, WALL_H - d.doorHeight);
      if (flank > 0.15) {
        if (d.planeAxis === 'x') {
          add(d.x, d.z - (d.openingWidth / 2 + flank / 2), WALL_T, flank, { kind: 'door-jamb' });
          add(d.x, d.z + (d.openingWidth / 2 + flank / 2), WALL_T, flank, { kind: 'door-jamb' });
          add(d.x, d.z, WALL_T, d.openingWidth, {
            y: d.doorHeight + lintelH / 2, h: lintelH, collider: false,
            blocksSight: false, kind: 'lintel'
          });
          trims.push({ x: d.x, z: d.z - d.openingWidth / 2, sx: 0.2, sz: 0.14, y: d.doorHeight / 2, h: d.doorHeight });
          trims.push({ x: d.x, z: d.z + d.openingWidth / 2, sx: 0.2, sz: 0.14, y: d.doorHeight / 2, h: d.doorHeight });
          trims.push({ x: d.x, z: d.z, sx: 0.2, sz: d.openingWidth + 0.16, y: d.doorHeight, h: 0.14 });
        } else {
          add(d.x - (d.openingWidth / 2 + flank / 2), d.z, flank, WALL_T, { kind: 'door-jamb' });
          add(d.x + (d.openingWidth / 2 + flank / 2), d.z, flank, WALL_T, { kind: 'door-jamb' });
          add(d.x, d.z, d.openingWidth, WALL_T, {
            y: d.doorHeight + lintelH / 2, h: lintelH, collider: false,
            blocksSight: false, kind: 'lintel'
          });
          trims.push({ x: d.x - d.openingWidth / 2, z: d.z, sx: 0.14, sz: 0.2, y: d.doorHeight / 2, h: d.doorHeight });
          trims.push({ x: d.x + d.openingWidth / 2, z: d.z, sx: 0.14, sz: 0.2, y: d.doorHeight / 2, h: d.doorHeight });
          trims.push({ x: d.x, z: d.z, sx: d.openingWidth + 0.16, sz: 0.2, y: d.doorHeight, h: 0.14 });
        }
      }
    }

    this.wallSpecs = specs;
    this.trimSpecs = trims;
    for (let k = 0; k < specs.length; k++) {
      const s = specs[k];
      if (!s.collider) continue;
      const c = {
        minX: s.x - s.sx / 2, maxX: s.x + s.sx / 2,
        minZ: s.z - s.sz / 2, maxZ: s.z + s.sz / 2,
        height: s.y + s.h / 2, kind: s.kind, enabled: true, blocksSight: s.blocksSight
      };
      this.colliders.push(c);
      if (s.blocksSight) this.blockers.push(c);
    }
  };

  World.prototype._instanceMesh = function (geometry, material, transforms, options) {
    const o = options || {};
    if (!transforms.length) return null;
    const mesh = new THREE.InstancedMesh(geometry, material, transforms.length);
    const mat4 = new THREE.Matrix4();
    const quat = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3();
    const color = new THREE.Color();
    for (let i = 0; i < transforms.length; i++) {
      const t = transforms[i];
      pos.set(t.x || 0, t.y || 0, t.z || 0);
      quat.setFromEuler(new THREE.Euler(t.rx || 0, t.ry || 0, t.rz || 0));
      scl.set(t.sx == null ? 1 : t.sx, t.sy == null ? 1 : t.sy, t.sz == null ? 1 : t.sz);
      mat4.compose(pos, quat, scl);
      mesh.setMatrixAt(i, mat4);
      if (t.color) {
        color.set(t.color);
        mesh.setColorAt(i, color);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = o.castShadow !== false && this.quality === 'high';
    mesh.receiveShadow = o.receiveShadow !== false;
    mesh.frustumCulled = false;
    this.root.add(mesh);
    return mesh;
  };

  World.prototype._buildGeometry = function () {
    const T = this.tex;
    const size = this.grid * CELL;

    const floorTex = T.floor.clone();
    floorTex.needsUpdate = true;
    floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
    floorTex.repeat.set(this.grid * 0.9, this.grid * 0.9);
    if (THREE.SRGBColorSpace) floorTex.colorSpace = THREE.SRGBColorSpace;
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex, color: 0x8c8c88, roughness: 0.985, metalness: 0.0
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(size + CELL, size + CELL), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0;
    floor.receiveShadow = true;
    this.root.add(floor);
    this.floorMesh = floor;

    const ceilTex = T.ceiling.clone();
    ceilTex.needsUpdate = true;
    ceilTex.wrapS = ceilTex.wrapT = THREE.RepeatWrapping;
    ceilTex.repeat.set(this.grid, this.grid);
    if (THREE.SRGBColorSpace) ceilTex.colorSpace = THREE.SRGBColorSpace;
    const ceilMat = new THREE.MeshStandardMaterial({
      map: ceilTex, color: 0x55585a, roughness: 1, metalness: 0
    });
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(size + CELL, size + CELL), ceilMat);
    ceil.rotation.x = Math.PI / 2;
    ceil.position.y = WALL_H;
    ceil.receiveShadow = true;
    this.root.add(ceil);
    this.ceilingMesh = ceil;

    const wallMat = new THREE.MeshStandardMaterial({
      map: T.wall, color: 0xb8b4aa, roughness: 0.96, metalness: 0.0
    });
    const wallTransforms = this.wallSpecs.map(function (s, i) {
      const r = (i * 73 % 100) / 100;
      return {
        x: s.x, y: s.y, z: s.z, sx: s.sx, sy: s.h, sz: s.sz,
        color: new THREE.Color().setHSL(0.09, 0.035, 0.56 + r * 0.14).getStyle()
      };
    });
    this.walls = this._instanceMesh(new THREE.BoxGeometry(1, 1, 1), wallMat, wallTransforms, { castShadow: this.quality === 'high' });
    if (this.walls) {
      this.walls.receiveShadow = true;
      // InstancedMesh with a unit box has a predictable, tight bound.
      this.walls.frustumCulled = false;
    }

    if (this.trimSpecs.length) {
      const trimMat = new THREE.MeshStandardMaterial({ color: 0x231e19, roughness: 0.9, metalness: 0.05 });
      this.trimMesh = this._instanceMesh(new THREE.BoxGeometry(1, 1, 1), trimMat, this.trimSpecs, { castShadow: false });
    }
  };

  World.prototype._buildDoorGeometry = function () {
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x3a2a1d, roughness: 0.88, metalness: 0.03 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x43494b, roughness: 0.48, metalness: 0.7 });
    const exitMat = new THREE.MeshStandardMaterial({ color: 0x2f3a3c, roughness: 0.5, metalness: 0.72 });
    const lockMatOn = new THREE.MeshStandardMaterial({ color: 0xff4a35, emissive: 0x9c1208, emissiveIntensity: 1.5, roughness: 0.4 });
    const lockMatOff = new THREE.MeshStandardMaterial({ color: 0x36e388, emissive: 0x0c7a42, emissiveIntensity: 1.4, roughness: 0.4 });
    const handleMat = new THREE.MeshStandardMaterial({ color: 0x9b7b43, roughness: 0.37, metalness: 0.85 });
    this._doorMats = { woodMat: woodMat, metalMat: metalMat, exitMat: exitMat, lockMatOn: lockMatOn, lockMatOff: lockMatOff };

    for (let k = 0; k < this.doors.length; k++) {
      const d = this.doors[k];
      const width = d.openingWidth - 0.08;
      const height = d.doorHeight - 0.08;
      const thickness = 0.085;
      const mat = d.kind === 'regular' ? woodMat : (d.kind === 'exit' ? exitMat : metalMat);
      const group = new THREE.Group();
      group.position.set(d.hingeX, 0, d.hingeZ);
      group.rotation.y = d.baseYaw;
      const panel = new THREE.Mesh(new THREE.BoxGeometry(width, height, thickness), mat);
      panel.position.set(width / 2, height / 2, 0);
      panel.castShadow = true;
      panel.receiveShadow = true;
      group.add(panel);

      // simple inset panels give the door some weight when lit by a torch
      if (d.kind === 'regular') {
        for (let row = 0; row < 2; row++) {
          const inset = new THREE.Mesh(
            new THREE.BoxGeometry(width - 0.36, height * 0.33, 0.022),
            new THREE.MeshStandardMaterial({ color: row ? 0x2c2018 : 0x453122, roughness: 0.92 })
          );
          inset.position.set(width / 2, height * (0.29 + row * 0.42), thickness / 2 + 0.012);
          group.add(inset);
        }
      } else {
        for (let row = 0; row < 3; row++) {
          const seam = new THREE.Mesh(
            new THREE.BoxGeometry(width - 0.2, 0.028, 0.018),
            new THREE.MeshStandardMaterial({ color: 0x1e2426, roughness: 0.55, metalness: 0.6 })
          );
          seam.position.set(width / 2, height * (0.25 + row * 0.24), thickness / 2 + 0.01);
          group.add(seam);
        }
      }

      const handle = new THREE.Mesh(new THREE.SphereGeometry(0.072, 12, 8), handleMat);
      handle.position.set(width - 0.16, height * 0.48, thickness / 2 + 0.06);
      group.add(handle);

      if (d.kind !== 'regular') {
        const lock = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.26, 0.045), lockMatOn);
        lock.position.set(width - 0.36, height * 0.53, thickness / 2 + 0.045);
        group.add(lock);
        d.lockMesh = lock;
      }

      if (d.kind === 'exit') {
        const signMat = new THREE.MeshBasicMaterial({
          map: this.tex.exitSign, transparent: false, color: 0xff7064, depthWrite: true
        });
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 0.58), signMat);
        // place the sign above the doorway, facing into the basement
        const outward = this.exitOutward;
        let signYaw = 0;
        if (outward.x > 0.5) signYaw = -Math.PI / 2;
        else if (outward.x < -0.5) signYaw = Math.PI / 2;
        else if (outward.z > 0.5) signYaw = Math.PI;
        else signYaw = 0;
        const inwardX = -outward.dx * 0.32, inwardZ = -outward.dz * 0.32;
        sign.position.set(d.x + inwardX, d.doorHeight + 0.62, d.z + inwardZ);
        sign.rotation.y = signYaw;
        sign.renderOrder = 3;
        this.root.add(sign);
        d.sign = sign;
        d.signMat = signMat;
      }

      this.root.add(group);
      d.group = group;
      d.panel = panel;
      d.width = width;
      d.height = height;

      const hw = width / 2, hd = 0.24;
      const collider = {
        minX: d.x - (d.planeAxis === 'x' ? hd : d.openingWidth / 2),
        maxX: d.x + (d.planeAxis === 'x' ? hd : d.openingWidth / 2),
        minZ: d.z - (d.planeAxis === 'x' ? d.openingWidth / 2 : hd),
        maxZ: d.z + (d.planeAxis === 'x' ? d.openingWidth / 2 : hd),
        height: d.doorHeight, kind: 'door', enabled: true, blocksSight: true, door: d
      };
      d.collider = collider;
      this.colliders.push(collider);
      this.blockers.push(collider);
    }
  };

  World.prototype._buildProps = function () {
    const grid = this.grid, rng = this.rng;
    const shelfBoards = [], shelfPosts = [], carpetRolls = [], crates = [], debris = [];
    const rollColors = ['#ffffff', '#c4d3de', '#e8d0b7', '#a4b3a6', '#f2e2c4', '#c5a7a0'];

    for (let cz = 0; cz < grid; cz++) {
      for (let cx = 0; cx < grid; cx++) {
        const i = this.idx(cx, cz);
        const center = this.cellPoint(i);
        const roomId = this.cellRoom[i];
        const inRoom = roomId >= 0;
        const protectedHide = this.hideSpots.some(function (h) { return h.cell === i; });

        for (let dir = 0; dir < 4; dir++) {
          const nx = cx + DIRS[dir].dx, nz = cz + DIRS[dir].dz;
          let closed;
          if (nx < 0 || nz < 0 || nx >= grid || nz >= grid) closed = true;
          else closed = !this.isOpenEdge(i, this.idx(nx, nz));
          if (!closed) continue;
          if (i === this.exitIdx && dir === this.exitSide) continue;
          if (protectedHide && this.hideSpots.some(function (h) { return h.cell === i && h.dir === dir; })) continue;
          if (i === this.startIdx) continue;
          // no shelf in front of a door / stairwell
          if (this.doors.some(function (d) { return d.kind !== 'regular' && d.planeAxis === 'x' && dir % 2 === 0 && Math.abs(d.z - center.z) < 0.1 && Math.abs(d.x - (center.x + DIRS[dir].dx * CELL / 2)) < 0.8; })) continue;

          const chance = inRoom ? 0.43 : 0.14;
          if (rng() > chance) continue;
          // don't double up on the same cell/side with a crate or a note
          if (this.clueCells.indexOf(i) !== -1 && rng() < 0.4) continue;

          const d = DIRS[dir];
          const alongX = dir === 1 || dir === 3; // shelf length along x if wall faces z
          const length = 2.15, depth = 0.5, height = 2.18;
          const offset = CELL / 2 - depth / 2 - 0.12;
          const sx = alongX ? length : depth;
          const sz = alongX ? depth : length;
          const px = center.x + d.dx * offset;
          const pz = center.z + d.dz * offset;
          const spec = {
            x: px, z: pz, sx: sx, sz: sz, height: height,
            alongX: alongX, dir: dir, cell: i
          };
          this._shelfSpecs = this._shelfSpecs || [];
          this._shelfSpecs.push(spec);

          const collider = {
            minX: px - sx / 2, maxX: px + sx / 2,
            minZ: pz - sz / 2, maxZ: pz + sz / 2,
            height: height, kind: 'shelf', enabled: true, blocksSight: true
          };
          collider.blocksSight = height >= 1.2;
          this.colliders.push(collider);
          this.blockers.push(collider);

          for (let lv = 0; lv < 3; lv++) {
            const y = 0.38 + lv * 0.7;
            shelfBoards.push({
              x: px, y: y, z: pz, sx: alongX ? 2.12 : 0.54, sy: 0.075, sz: alongX ? 0.54 : 2.12
            });
            if (rng() < 0.67) {
              const rollY = y + 0.245;
              const rollRoll = rng() < 0.5 ? 1 : -1;
              carpetRolls.push({
                x: px, y: rollY, z: pz,
                sx: 1, sy: 1.65, sz: 1,
                rx: alongX ? 0 : Math.PI / 2,
                rz: alongX ? Math.PI / 2 : 0,
                ry: rollRoll > 0 ? 0 : Math.PI,
                color: rollColors[Math.floor(rng() * rollColors.length)]
              });
            }
          }
          if (alongX) {
            shelfPosts.push({ x: px - 1.02, y: 1.08, z: pz, sx: 0.09, sy: 2.15, sz: 0.46 });
            shelfPosts.push({ x: px + 1.02, y: 1.08, z: pz, sx: 0.09, sy: 2.15, sz: 0.46 });
          } else {
            shelfPosts.push({ x: px, y: 1.08, z: pz - 1.02, sx: 0.46, sy: 2.15, sz: 0.09 });
            shelfPosts.push({ x: px, y: 1.08, z: pz + 1.02, sx: 0.46, sy: 2.15, sz: 0.09 });
          }
        }

        // crates and broken remnants in rooms, clear of the centre line
        if (inRoom && !protectedHide && i !== this.startIdx && i !== this.exitIdx && rng() < 0.2) {
          const side = Math.floor(rng() * 4);
          const d = DIRS[side];
          const nx = cx + d.dx, nz = cz + d.dz;
          let isClosed = (nx < 0 || nz < 0 || nx >= grid || nz >= grid) || !this.isOpenEdge(i, this.idx(nx, nz));
          if (isClosed && !(i === this.exitIdx && side === this.exitSide)) {
            const s = 0.55 + rng() * 0.35;
            const offset = CELL / 2 - 0.75;
            const px = center.x + d.dx * offset + d.dz * (rng() - .5) * 1.4;
            const pz = center.z + d.dz * offset + d.dx * (rng() - .5) * 1.4;
            crates.push({ x: px, y: s / 2, z: pz, sx: s, sy: s, sz: s, ry: rng() * 1.4 });
            const collider = {
              minX: px - s / 2, maxX: px + s / 2,
              minZ: pz - s / 2, maxZ: pz + s / 2,
              height: s, kind: 'crate', enabled: true, blocksSight: false
            };
            this.colliders.push(collider);
          }
        }

        // small pieces of debris near walls, deliberately scattered
        if (rng() < 0.45) {
          const side = Math.floor(rng() * 4);
          const d = DIRS[side];
          const px = center.x + d.dx * (CELL / 2 - 0.55) + (rng() - .5) * 1.1;
          const pz = center.z + d.dz * (CELL / 2 - 0.55) + (rng() - .5) * 1.1;
          const count = 1 + Math.floor(rng() * 3);
          for (let q = 0; q < count; q++) {
            debris.push({
              x: px + (rng() - .5) * 0.55, y: 0.045 + rng() * 0.03, z: pz + (rng() - .5) * 0.55,
              sx: 0.15 + rng() * 0.48, sy: 0.025 + rng() * 0.08, sz: 0.15 + rng() * 0.48,
              ry: rng() * Math.PI,
              color: rng() < 0.36 ? '#4a3624' : (rng() < .5 ? '#27292a' : '#766b5b')
            });
          }
        }
      }
    }

    // a few loose carpet rolls leaning near walls, outside the walking line
    for (let k = 0; k < 18; k++) {
      const cx = Math.floor(rng() * grid), cz = Math.floor(rng() * grid);
      const i = this.idx(cx, cz);
      if (i === this.startIdx || i === this.exitIdx) continue;
      const cxw = this._cellX(cx), czw = this._cellZ(cz);
      const side = Math.floor(rng() * 4);
      const d = DIRS[side];
      const px = cxw + d.dx * (CELL / 2 - 0.5) + (rng() - .5) * 0.8;
      const pz = czw + d.dz * (CELL / 2 - 0.5) + (rng() - .5) * 0.8;
      carpetRolls.push({
        x: px, y: 0.19, z: pz, sx: 1, sy: 1.25, sz: 1,
        rx: d.dx !== 0 ? 0 : Math.PI / 2,
        rz: d.dz !== 0 ? 0 : Math.PI / 2,
        ry: 0, color: rollColors[Math.floor(rng() * rollColors.length)]
      });
    }

    const woodShelfMat = new THREE.MeshStandardMaterial({ color: 0x3a2b1d, roughness: 0.93, metalness: 0.02 });
    this.shelfBoardsMesh = this._instanceMesh(new THREE.BoxGeometry(1, 1, 1), woodShelfMat, shelfBoards, { castShadow: false });
    if (this.shelfBoardsMesh) this.shelfBoardsMesh.receiveShadow = true;
    this.shelfPostsMesh = this._instanceMesh(new THREE.BoxGeometry(1, 1, 1), woodShelfMat, shelfPosts, { castShadow: false });

    const carpetMat = new THREE.MeshStandardMaterial({
      map: this.tex.carpetA, color: 0xffffff, roughness: 1, metalness: 0
    });
    this.carpetRollsMesh = this._instanceMesh(new THREE.CylinderGeometry(0.19, 0.19, 1, 10, 1, false), carpetMat, carpetRolls, { castShadow: false });
    if (this.carpetRollsMesh) this.carpetRollsMesh.receiveShadow = true;

    const crateMat = new THREE.MeshStandardMaterial({ color: 0x5a4128, roughness: 0.94, metalness: 0.02 });
    this.cratesMesh = this._instanceMesh(new THREE.BoxGeometry(1, 1, 1), crateMat, crates, { castShadow: false });

    const debrisMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0.02 });
    this.debrisMesh = this._instanceMesh(new THREE.BoxGeometry(1, 1, 1), debrisMat, debris, { castShadow: false, receiveShadow: true });

    // dark wardrobes: the player can step inside and close the slatted doors
    const wardrobeMat = new THREE.MeshStandardMaterial({ color: 0x2d2118, roughness: 0.9, metalness: 0.02 });
    const wardrobeDark = new THREE.MeshStandardMaterial({ color: 0x120f0d, roughness: 0.95 });
    for (let k = 0; k < this.hideSpots.length; k++) {
      const h = this.hideSpots[k];
      const group = new THREE.Group();
      group.position.set(h.x, 0, h.z);
      const body = new THREE.Mesh(new THREE.BoxGeometry(h.sx, h.height, h.sz), wardrobeMat);
      body.position.y = h.height / 2;
      body.castShadow = false;
      body.receiveShadow = true;
      group.add(body);
      const frontD = DIRS[h.dir];
      const fx = -frontD.dx, fz = -frontD.dz;
      // two narrow slats in the middle give the hiding place a visible opening
      const facingX = Math.abs(fx) > 0.5;
      const gapW = 0.18;
      const sideW = (facingX ? h.sz : h.sx) * 0.38;
      for (let s = -1; s <= 1; s += 2) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(facingX ? 0.03 : sideW, h.height * 0.88, facingX ? sideW : 0.03), wardrobeDark);
        slat.position.set(
          h.x + fx * ((facingX ? h.sx : 0) / 2 + 0.03) + (facingX ? 0 : s * (sideW / 2 + gapW / 2)),
          1.08,
          h.z + fz * ((facingX ? 0 : h.sz) / 2 + 0.03) + (facingX ? s * (sideW / 2 + gapW / 2) : 0)
        );
        this.root.add(slat);
      }
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(facingX ? 0.07 : h.sx, 0.14, facingX ? h.sz : 0.07), wardrobeDark);
      lintel.position.set(
        h.x + fx * ((facingX ? h.sx : 0) / 2 + 0.04),
        h.height - 0.08,
        h.z + fz * ((facingX ? 0 : h.sz) / 2 + 0.04)
      );
      this.root.add(lintel);
      this.root.add(group);
      h.mesh = group;
    }
  };

  World.prototype._buildPickups = function () {
    const gold = new THREE.MeshStandardMaterial({
      color: 0xd6a64a, roughness: 0.25, metalness: 0.88,
      emissive: 0x4b2d07, emissiveIntensity: 0.55
    });
    const noteMats = this.tex.notes.map(function (map) {
      return new THREE.MeshStandardMaterial({
        map: map, color: 0xded2b3, roughness: 0.86, metalness: 0.0,
        emissive: 0x4b3c20, emissiveIntensity: 0.3, side: THREE.DoubleSide
      });
    });

    // clues: loose sheets on the floor, each with a readable note texture
    for (let k = 0; k < this.clues.length; k++) {
      const clue = this.clues[k];
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.82), noteMats[k % noteMats.length]);
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.z = (k % 2 ? 1 : -1) * (0.15 + k * 0.14);
      mesh.position.set(clue.pos.x, 0.045, clue.pos.z);
      mesh.receiveShadow = true;
      this.root.add(mesh);
      const pickup = {
        id: clue.id, kind: 'clue', idx: k, cellIdx: clue.cellIdx,
        pos: new THREE.Vector3(clue.pos.x, 0.2, clue.pos.z),
        mesh: mesh, collected: false, text: clue.text, baseY: 0.045, phase: k * 1.7
      };
      this.pickups.push(pickup);
      this.pickupsById.set(pickup.id, pickup);
      this.cluePickups = this.cluePickups || [];
      this.cluePickups.push(pickup);
    }

    // main key: a real metal key floating just above a dark patch of floor
    const keyGroup = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.045, 0.045), gold);
    shaft.position.x = 0.02;
    keyGroup.add(shaft);
    const bow = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.03, 8, 20), gold);
    bow.position.x = -0.15;
    keyGroup.add(bow);
    const tooth1 = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.09, 0.045), gold);
    tooth1.position.set(0.13, -0.065, 0);
    keyGroup.add(tooth1);
    const tooth2 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 0.045), gold);
    tooth2.position.set(0.04, -0.05, 0);
    keyGroup.add(tooth2);
    keyGroup.position.set(this.keyPos.x, 1.15, this.keyPos.z);
    keyGroup.scale.setScalar(1.15);
    this.root.add(keyGroup);
    const haloMat = new THREE.SpriteMaterial({
      map: this.tex.dust, color: 0xffc05d, transparent: true, opacity: 0.52,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
    const halo = new THREE.Sprite(haloMat);
    halo.position.set(this.keyPos.x, 1.2, this.keyPos.z);
    halo.scale.set(1.8, 1.8, 1);
    halo.visible = false;
    this.root.add(halo);
    this.keyHalo = halo;
    const kp = {
      id: 'main-key', kind: 'key', cellIdx: this.keyIdx,
      pos: new THREE.Vector3(this.keyPos.x, 1.15, this.keyPos.z),
      mesh: keyGroup, collected: false, baseY: 1.15, phase: 0
    };
    this.keyPickup = kp;
    this.pickups.push(kp);
    this.pickupsById.set(kp.id, kp);

    // batteries, including the supplies locked in the storage vaults
    const batteryMat = new THREE.MeshStandardMaterial({
      color: 0x2e8b86, roughness: 0.4, metalness: 0.45,
      emissive: 0x0e5250, emissiveIntensity: 0.8
    });
    const capMat = new THREE.MeshStandardMaterial({ color: 0xb8c5c3, roughness: 0.35, metalness: 0.8 });
    const batteryCells = [];
    const usedCells = new Set([this.startIdx, this.exitIdx, this.keyIdx]);
    for (let k = 0; k < this.clueCells.length; k++) usedCells.add(this.clueCells[k]);
    const vaultPickups = this._pendingVaultPickups || [];
    for (let k = 0; k < vaultPickups.length; k++) {
      batteryCells.push({ cell: vaultPickups[k].cell, vaultId: vaultPickups[k].vault });
      usedCells.add(vaultPickups[k].cell);
    }
    let guard = 0;
    while (batteryCells.length < this.cfg.batteries && guard < 400) {
      guard++;
      const cell = Math.floor(this.rng() * this.n);
      if (usedCells.has(cell)) continue;
      if (this._baseDist[cell] < 0) continue;
      usedCells.add(cell);
      batteryCells.push({ cell: cell, vaultId: null });
    }
    for (let k = 0; k < batteryCells.length; k++) {
      const cell = batteryCells[k].cell;
      const p = this.cellPoint(cell);
      const group = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.36, 12), batteryMat);
      body.position.y = 0.23;
      group.add(body);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.07, 0.06, 10), capMat);
      cap.position.y = 0.445;
      group.add(cap);
      group.position.set(p.x, 0, p.z);
      this.root.add(group);
      const pickup = {
        id: 'battery-' + k, kind: 'battery', cellIdx: cell, pos: new THREE.Vector3(p.x, 0.25, p.z),
        mesh: group, collected: false, vaultId: batteryCells[k].vaultId, phase: k * 1.3
      };
      this.pickups.push(pickup);
      this.pickupsById.set(pickup.id, pickup);
    }
  };

  World.prototype._buildLights = function () {
    const instanced = [];
    const fixtureGeo = new THREE.BoxGeometry(1, 1, 1);
    const fixtureMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const fixtures = [];
    const colorWarm = new THREE.Color(0xffd3a0);
    const colorCold = new THREE.Color(0xb8d2d8);
    for (let cz = 0; cz < this.grid; cz++) {
      for (let cx = 0; cx < this.grid; cx++) {
        const i = this.idx(cx, cz);
        if (this.rng() > (this.cellRoom[i] >= 0 ? 0.52 : 0.34)) continue;
        const x = this._cellX(cx), z = this._cellZ(cz);
        const working = this.rng() < this.cfg.workingLights;
        const flicker = this.rng() < 0.72;
        const fixture = {
          x: x, z: z, y: WALL_H - 0.09,
          working: working, flicker: flicker,
          phase: this.rng() * Math.PI * 2,
          speed: 1.3 + this.rng() * 5.2,
          color: (this.rng() < 0.17 ? colorCold : colorWarm).clone(),
          index: fixtures.length
        };
        fixtures.push(fixture);
        instanced.push({
          x: x, y: WALL_H - 0.07, z: z,
          sx: 1.16, sy: 0.055, sz: 0.22,
          ry: this.rng() < 0.5 ? 0 : Math.PI / 2,
          color: working ? 0xd6b17d : 0x151515
        });
      }
    }
    this.fixtures = fixtures;
    this.fixtureMesh = this._instanceMesh(fixtureGeo, fixtureMat, instanced, { castShadow: false, receiveShadow: false });
    if (this.fixtureMesh) {
      this.fixtureMesh.renderOrder = 2;
      this.fixtureMesh.material.toneMapped = false;
      // instance colours are used for the flicker; they need to exist from the start
      const c = new THREE.Color();
      for (let k = 0; k < instanced.length; k++) {
        c.set(instanced[k].color);
        this.fixtureMesh.setColorAt(k, c);
      }
      this.fixtureMesh.instanceColor.needsUpdate = true;
    }

    const count = this.quality === 'low' ? 3 : 4;
    for (let k = 0; k < count; k++) {
      const light = new THREE.PointLight(0xffd3a0, 0, 11.5, 1.8);
      light.position.set(0, WALL_H - 0.5, 0);
      light.castShadow = false;
      this.root.add(light);
      this.lightPool.push(light);
    }
  };

  World.prototype._buildAtmosphere = function () {
    // low, drifting mist around the player: a cheap volumetric suggestion
    const mistCount = this.quality === 'low' ? 12 : (this.quality === 'medium' ? 24 : 40);
    const mistMat = new THREE.SpriteMaterial({
      map: this.tex.mist, color: 0x85939a, transparent: true, opacity: 0.047,
      depthWrite: false, fog: true
    });
    for (let k = 0; k < mistCount; k++) {
      const s = new THREE.Sprite(mistMat.clone());
      s.material.opacity = 0.035 + this.rng() * 0.03;
      const angle = this.rng() * Math.PI * 2, radius = 6 + this.rng() * 22;
      s.position.set(Math.cos(angle) * radius, 0.7 + this.rng() * 1.1, Math.sin(angle) * radius);
      s.scale.set(5 + this.rng() * 5, 2.4 + this.rng() * 2.2, 1);
      s.userData = { angle: angle, radius: radius, speed: .02 + this.rng() * .06, phase: this.rng() * 6.28, baseY: s.position.y };
      s.renderOrder = 1;
      this.root.add(s);
      this.mistSprites.push(s);
    }

    // dust motes in the beam and in the air
    const dustCount = this.quality === 'high' ? 360 : (this.quality === 'medium' ? 170 : 70);
    const pos = new Float32Array(dustCount * 3);
    const velocities = new Float32Array(dustCount * 3);
    for (let k = 0; k < dustCount; k++) {
      pos[k * 3] = (this.rng() - .5) * 24;
      pos[k * 3 + 1] = 0.25 + this.rng() * (WALL_H - 0.5);
      pos[k * 3 + 2] = (this.rng() - .5) * 24;
      velocities[k * 3] = (this.rng() - .5) * 0.045;
      velocities[k * 3 + 1] = (this.rng() - .35) * 0.022;
      velocities[k * 3 + 2] = (this.rng() - .5) * 0.045;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      map: this.tex.dust, color: 0xd8cfb8, size: 0.06, transparent: true,
      opacity: 0.52, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true
    });
    this.dustPoints = new THREE.Points(geo, mat);
    this.dustPoints.frustumCulled = false;
    this.dustPoints.renderOrder = 2;
    this.dustVelocities = velocities;
    this.root.add(this.dustPoints);
  };

  World.prototype._buildExitGeometry = function () {
    const outward = this.exitOutward;
    const tangent = { x: -outward.dz, z: outward.dx };
    const cell = this.exitPos;
    const boundary = this.exitBoundary;

    // a small landing outside the doorway
    const landingMat = new THREE.MeshStandardMaterial({ color: 0x2c2d2b, roughness: 0.96 });
    const landing = new THREE.Mesh(new THREE.BoxGeometry(outward.dx !== 0 ? 4.3 : 2.8, 0.18, outward.dx !== 0 ? 2.8 : 4.3), landingMat);
    landing.position.set(boundary.x + outward.dx * 2.35, -0.10, boundary.z + outward.dz * 2.35);
    landing.receiveShadow = true;
    this.root.add(landing);

    // the exit stairs: solid steps climbing up toward the street
    const stepMat = new THREE.MeshStandardMaterial({ color: 0x363633, roughness: 0.95 });
    const stepCount = 8;
    for (let i = 0; i < stepCount; i++) {
      const top = (i + 1) * 0.18;
      const along = 0.6 + i * 0.47;
      const step = new THREE.Mesh(
        new THREE.BoxGeometry(outward.dx !== 0 ? 0.48 : 2.5, top, outward.dx !== 0 ? 2.5 : 0.48),
        stepMat
      );
      step.position.set(
        boundary.x + outward.dx * along,
        top / 2 - 0.01,
        boundary.z + outward.dz * along
      );
      step.castShadow = false;
      step.receiveShadow = true;
      this.root.add(step);
    }

    // a weak green emergency glow at the top of the stairwell
    const glowMat = new THREE.MeshBasicMaterial({ color: 0x55b58a, transparent: true, opacity: 0.72 });
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.4), glowMat);
    glow.position.set(
      boundary.x + outward.dx * 4.4,
      2.85,
      boundary.z + outward.dz * 4.4
    );
    if (outward.x !== 0) glow.rotation.y = outward.x > 0 ? -Math.PI / 2 : Math.PI / 2;
    this.root.add(glow);
    this.exitGlow = glow;

    // a dark wooden doorframe around the outside of the exit opening
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x151717, roughness: 0.8, metalness: 0.3 });
    const ext = CELL / 2;
    // door jambs sit slightly outside the opening; they are purely visual
    for (let s = -1; s <= 1; s += 2) {
      const jamb = new THREE.Mesh(new THREE.BoxGeometry(
        outward.dx !== 0 ? 0.24 : 0.16, 2.85, outward.dx !== 0 ? 0.16 : 0.24
      ), frameMat);
      jamb.position.set(
        boundary.x + tangent.x * (this.exitDoor.openingWidth / 2) * s - outward.dx * 0.08,
        1.42,
        boundary.z + tangent.z * (this.exitDoor.openingWidth / 2) * s - outward.dz * 0.08
      );
      jamb.castShadow = false;
      this.root.add(jamb);
    }
    const top = new THREE.Mesh(new THREE.BoxGeometry(
      outward.dx !== 0 ? 0.24 : this.exitDoor.openingWidth + 0.25, 0.2,
      outward.dx !== 0 ? this.exitDoor.openingWidth + 0.25 : 0.24
    ), frameMat);
    top.position.set(boundary.x - outward.dx * 0.08, 2.84, boundary.z - outward.dz * 0.08);
    this.root.add(top);
  };

  // ------------------------------------------------------------------ //
  //                         runtime & queries                           //
  // ------------------------------------------------------------------ //

  World.prototype.neighbors = function (idx, skipLocked) {
    const out = [];
    const cx = idx % this.grid, cz = Math.floor(idx / this.grid);
    for (let d = 0; d < 4; d++) {
      const nx = cx + DIRS[d].dx, nz = cz + DIRS[d].dz;
      if (nx < 0 || nz < 0 || nx >= this.grid || nz >= this.grid) continue;
      const ni = this.idx(nx, nz);
      const key = pairKey(idx, ni);
      if (!this.open.has(key)) continue;
      if (skipLocked) {
        const door = this.doorMap.get(key);
        if (door && door.locked && !door.unlocked) continue;
      }
      out.push(ni);
    }
    return out;
  };

  World.prototype.findPathCells = function (fromIdx, toIdx, skipLocked) {
    if (fromIdx === toIdx) return [fromIdx];
    const b = this._bfs(fromIdx, !!skipLocked);
    let target = toIdx;
    if (b.dist[target] < 0) {
      // If the target is inside a still-locked storeroom, walk to the closest
      // reachable cell outside it and wait there.
      let best = fromIdx, bestD = Infinity;
      const tx = this.cx(toIdx), tz = this.cz(toIdx);
      for (let i = 0; i < this.n; i++) {
        if (b.dist[i] < 0) continue;
        const dx = this.cx(i) - tx, dz = this.cz(i) - tz;
        const d = dx * dx + dz * dz;
        if (d < bestD) { bestD = d; best = i; }
      }
      target = best;
    }
    const out = [];
    let cur = target;
    let guard = 0;
    while (cur !== -1 && guard++ < this.n + 5) {
      out.push(cur);
      if (cur === fromIdx) break;
      cur = b.prev[cur];
    }
    out.reverse();
    if (out[0] !== fromIdx) out.unshift(fromIdx);
    return out;
  };

  World.prototype.findPathPoints = function (fromX, fromZ, toX, toZ, skipLocked) {
    const from = this.cellAt(fromX, fromZ).i;
    const to = this.cellAt(toX, toZ).i;
    const cells = this.findPathCells(from, to, skipLocked);
    const pts = [];
    for (let k = 0; k < cells.length; k++) pts.push(this.cellPoint(cells[k]));
    return { cells: cells, points: pts, targetCell: to };
  };

  World.prototype._segmentAABB = function (ax, az, bx, bz, minX, maxX, minZ, maxZ) {
    let tmin = 0, tmax = 1;
    const dx = bx - ax, dz = bz - az;
    if (Math.abs(dx) < 1e-8) {
      if (ax < minX || ax > maxX) return false;
    } else {
      let t1 = (minX - ax) / dx, t2 = (maxX - ax) / dx;
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return false;
    }
    if (Math.abs(dz) < 1e-8) {
      if (az < minZ || az > maxZ) return false;
    } else {
      let t1 = (minZ - az) / dz, t2 = (maxZ - az) / dz;
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return false;
    }
    return tmax >= 0 && tmin <= 1;
  };

  World.prototype.lineBlocked = function (ax, az, bx, bz) {
    const minX = Math.min(ax, bx) - 0.15, maxX = Math.max(ax, bx) + 0.15;
    const minZ = Math.min(az, bz) - 0.15, maxZ = Math.max(az, bz) + 0.15;
    const blockers = this.blockers;
    for (let i = 0; i < blockers.length; i++) {
      const b = blockers[i];
      if (b.enabled === false) continue;
      if ((b.height != null && b.height < 1.15) || b.blocksSight === false) continue;
      if (b.maxX < minX || b.minX > maxX || b.maxZ < minZ || b.minZ > maxZ) continue;
      if (this._segmentAABB(ax, az, bx, bz, b.minX, b.maxX, b.minZ, b.maxZ)) return true;
    }
    return false;
  };

  World.prototype.collidesAt = function (x, z, radius) {
    if (x < -this.half + radius || x > this.half - radius ||
      z < -this.half + radius || z > this.half - radius) return true;
    const r = radius;
    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      if (c.enabled === false) continue;
      if (x + r < c.minX || x - r > c.maxX || z + r < c.minZ || z - r > c.maxZ) continue;
      const px = Math.max(c.minX, Math.min(x, c.maxX));
      const pz = Math.max(c.minZ, Math.min(z, c.maxZ));
      const dx = x - px, dz = z - pz;
      if (dx * dx + dz * dz < r * r) return true;
    }
    return false;
  };

  World.prototype.moveWithCollision = function (pos, dx, dz, radius, forEnemy) {
    let movedX = false, movedZ = false;
    const nx = pos.x + dx;
    if (!this.collidesAt(nx, pos.z, radius)) { pos.x = nx; movedX = true; }
    const nz = pos.z + dz;
    if (!this.collidesAt(pos.x, nz, radius)) { pos.z = nz; movedZ = true; }
    return { movedX: movedX, movedZ: movedZ, dx: dx, dz: dz };
  };

  World.prototype.resolvePenetration = function (pos, radius) {
    if (!this.collidesAt(pos.x, pos.z, radius)) return false;
    // Spiral outward from the current point to find the nearest patch of free floor.
    for (let ring = 1; ring <= 10; ring++) {
      const n = 8 + ring * 4;
      for (let k = 0; k < n; k++) {
        const a = k / n * Math.PI * 2;
        const rr = radius + ring * 0.24;
        const x = pos.x + Math.cos(a) * rr, z = pos.z + Math.sin(a) * rr;
        if (!this.collidesAt(x, z, radius)) {
          // don't teleport across a wall: only accept a point within 1.4m
          if (rr <= 1.6) { pos.x = x; pos.z = z; return true; }
        }
      }
    }
    return false;
  };

  World.prototype.segmentClear = function (ax, az, bx, bz) {
    const dist = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(1, Math.ceil(dist / 0.32));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      if (this.collidesAt(ax + (bx - ax) * t, az + (bz - az) * t, 0.3)) return false;
    }
    return true;
  };

  World.prototype.setDoorOpen = function (door, open, byEnemy) {
    const wasOpen = door.isOpen;
    door.isOpen = !!open;
    door.target = open ? 1 : 0;
    if (door.collider) door.collider.enabled = !open;
    if (door.lockMesh) {
      door.lockMesh.material = (door.locked && !door.unlocked) ? this._doorMats.lockMatOn : this._doorMats.lockMatOff;
    }
    if (door.kind === 'exit' && door.signMat) {
      door.signMat.color.set(open || door.unlocked ? 0xffffff : 0xff7064);
    }
    if (door.kind === 'exit' && this.exitGlow) {
      this.exitGlow.material.color.set(open || door.unlocked ? 0x7dffc0 : 0x3f705d);
    }
    if (wasOpen !== !!open) {
      this.events.push({ type: 'door', door: door, byEnemy: !!byEnemy, opened: !!open });
    }
    return true;
  };

  World.prototype.toggleDoor = function (door, actor, hasKey, playerPos) {
    if (!door) return { type: 'none' };
    const byEnemy = actor === 'enemy';
    if (door.kind === 'exit') {
      if (!hasKey && !byEnemy) return { type: 'locked', door: door };
      door.unlocked = true;
      door.locked = false;
      this.setDoorOpen(door, true, byEnemy);
      return { type: 'exit-opened', door: door };
    }
    if (door.locked && !door.unlocked) {
      if (byEnemy) return { type: 'locked', door: door };
      if (!hasKey) return { type: 'locked', door: door };
      door.unlocked = true;
      door.locked = false;
      this.setDoorOpen(door, true, byEnemy);
      return { type: 'unlocked-opened', door: door };
    }
    if (door.isOpen) {
      // Do not let the door shut on the player's own feet.
      if (!byEnemy && playerPos) {
        const dx = playerPos.x - door.x, dz = playerPos.z - door.z;
        if (dx * dx + dz * dz < 0.95 * 0.95) {
          this.events.push({ type: 'door-blocked', door: door, byEnemy: false, opened: false });
          return { type: 'blocked', door: door };
        }
      }
      this.setDoorOpen(door, false, byEnemy);
      return { type: 'closed', door: door };
    }
    this.setDoorOpen(door, true, byEnemy);
    return { type: 'opened', door: door };
  };

  World.prototype.openDoorNear = function (x, z, radius, forEnemy) {
    let opened = false;
    for (let i = 0; i < this.doors.length; i++) {
      const d = this.doors[i];
      if (d.isOpen) continue;
      if (d.kind === 'exit') continue;
      if (d.locked && !d.unlocked) continue;
      const dx = x - d.x, dz = z - d.z;
      if (dx * dx + dz * dz < radius * radius) {
        this.toggleDoor(d, 'enemy', true, null);
        opened = true;
      }
    }
    return opened;
  };

  World.prototype.collectPickup = function (pickup) {
    if (!pickup || pickup.collected) return false;
    pickup.collected = true;
    if (pickup.mesh) pickup.mesh.visible = false;
    if (pickup.kind === 'key' && this.keyHalo) this.keyHalo.visible = false;
    this.events.push({ type: 'pickup', pickup: pickup });
    return true;
  };

  World.prototype.nearestInteraction = function (playerPos, hasKey, hidden) {
    if (hidden) {
      return { type: 'hide-exit', prompt: 'خروج از کمد', dist: 0 };
    }
    let best = null, bestScore = Infinity;
    const px = playerPos.x, pz = playerPos.z;

    for (let k = 0; k < this.pickups.length; k++) {
      const p = this.pickups[k];
      if (p.collected) continue;
      const dx = px - p.pos.x, dz = pz - p.pos.z;
      const d2 = dx * dx + dz * dz;
      const radius = p.kind === 'clue' ? 2.15 : 2.2;
      if (d2 > radius * radius) continue;
      const score = d2 - (p.kind === 'key' ? 0.4 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = {
          type: 'pickup', target: p, dist: Math.sqrt(d2),
          prompt: p.kind === 'clue' ? 'برداشتن سرنخ' :
            (p.kind === 'key' ? 'برداشتن کلید اصلی' : 'برداشتن باتری')
        };
      }
    }

    for (let k = 0; k < this.doors.length; k++) {
      const d = this.doors[k];
      const dx = px - d.x, dz = pz - d.z;
      const d2 = dx * dx + dz * dz;
      const radius = d.kind === 'exit' ? 3.25 : 2.15;
      if (d2 > radius * radius) continue;
      // A door is only relevant from its own cell side unless it is the exit.
      const score = d2 - (d.kind === 'exit' ? 0.3 : 0) - (d.kind === 'locked' && hasKey ? 0.2 : 0);
      if (score < bestScore) {
        let prompt;
        if (d.kind === 'exit') {
          prompt = hasKey ? 'باز کردن در خروج' : 'در خروج قفل است';
        } else if (d.locked && !d.unlocked) {
          prompt = hasKey ? 'باز کردن قفل با کلید اصلی' : 'در قفل است — کلید اصلی لازم است';
        } else {
          prompt = d.isOpen ? 'بستن در' : 'باز کردن در';
        }
        bestScore = score;
        best = { type: 'door', target: d, dist: Math.sqrt(d2), prompt: prompt };
      }
    }

    for (let k = 0; k < this.hideSpots.length; k++) {
      const h = this.hideSpots[k];
      const dx = px - h.point.x, dz = pz - h.point.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > 2.05 * 2.05) continue;
      if (d2 < bestScore) {
        bestScore = d2;
        best = { type: 'hide', target: h, dist: Math.sqrt(d2), prompt: 'پنهان شدن در کمد' };
      }
    }
    return best;
  };

  World.prototype.setKeyBeaconVisible = function (visible) {
    if (this.keyHalo) this.keyHalo.visible = !!visible && !this.keyPickup.collected;
  };

  World.prototype.getClueProgress = function () {
    let n = 0;
    for (let i = 0; i < this.cluePickups.length; i++) if (this.cluePickups[i].collected) n++;
    return n;
  };

  World.prototype.setExitUnlockedVisual = function () {
    if (this.exitDoor) {
      this.exitDoor.unlocked = true;
      this.exitDoor.locked = false;
      if (this.exitDoor.lockMesh) this.exitDoor.lockMesh.material = this._doorMats.lockMatOff;
      if (this.exitDoor.signMat) this.exitDoor.signMat.color.set(0xffffff);
      if (this.exitGlow) this.exitGlow.material.color.set(0x7dffc0);
    }
  };

  World.prototype.drainEvents = function () {
    if (!this.events.length) return [];
    const e = this.events;
    this.events = [];
    return e;
  };

  World.prototype.getSaveState = function () {
    const doors = [];
    for (let i = 0; i < this.doors.length; i++) {
      const d = this.doors[i];
      doors.push({ id: d.id, open: d.isOpen, unlocked: d.unlocked, locked: d.locked });
    }
    const pickups = {};
    for (let i = 0; i < this.pickups.length; i++) {
      const p = this.pickups[i];
      if (p.collected) pickups[p.id] = true;
    }
    return { doors: doors, pickups: pickups };
  };

  World.prototype.restoreState = function (state) {
    if (!state) return;
    if (state.doors && state.doors.length) {
      for (let i = 0; i < state.doors.length; i++) {
        const sd = state.doors[i];
        const d = this.doorsById.get(sd.id);
        if (!d) continue;
        d.unlocked = !!sd.unlocked;
        d.locked = !!sd.locked;
        const open = !!sd.open;
        d.isOpen = open;
        d.target = open ? 1 : 0;
        d.openAmount = open ? 1 : 0;
        if (d.collider) d.collider.enabled = !open;
        if (d.lockMesh) d.lockMesh.material = (d.locked && !d.unlocked) ? this._doorMats.lockMatOn : this._doorMats.lockMatOff;
        if (d.kind === 'exit' && d.signMat) d.signMat.color.set(open || d.unlocked ? 0xffffff : 0xff7064);
        if (d.kind === 'exit' && this.exitGlow) this.exitGlow.material.color.set(open || d.unlocked ? 0x7dffc0 : 0x3f705d);
      }
    }
    if (state.pickups) {
      for (const id in state.pickups) {
        if (!Object.prototype.hasOwnProperty.call(state.pickups, id)) continue;
        const p = this.pickupsById.get(id);
        if (!p) continue;
        p.collected = true;
        if (p.mesh) p.mesh.visible = false;
      }
    }
    if (this.keyPickup && this.keyPickup.collected && this.keyHalo) this.keyHalo.visible = false;
  };

  World.prototype.update = function (dt, playerPos) {
    this.time += dt;
    if (this.destroyed) return;

    // Doors: a critically damped, nearly physical swing. Open doors stay open
    // until someone closes them; the exit is never closed by the enemy.
    for (let i = 0; i < this.doors.length; i++) {
      const d = this.doors[i];
      if (!d.group) continue;
      const k = 1 - Math.exp(-dt * 11);
      d.openAmount += (d.target - d.openAmount) * k;
      if (Math.abs(d.target - d.openAmount) < 0.001) d.openAmount = d.target;
      d.group.rotation.y = d.baseYaw + d.openAmount * d.swing;
    }

    // Pickups: the key and batteries slowly turn; the notes just sit in the dark.
    if (this.keyPickup && !this.keyPickup.collected && this.keyPickup.mesh) {
      this.keyPickup.mesh.rotation.y += dt * 0.75;
      this.keyPickup.mesh.position.y = 1.15 + Math.sin(this.time * 1.7) * 0.06;
    }
    if (this.keyHalo && this.keyHalo.visible) {
      const s = 1.55 + Math.sin(this.time * 2.4) * 0.28;
      this.keyHalo.scale.set(s, s, 1);
      this.keyHalo.material.opacity = 0.38 + Math.sin(this.time * 3.1) * 0.12;
    }
    for (let i = 0; i < this.pickups.length; i++) {
      const p = this.pickups[i];
      if (p.collected || !p.mesh || p.kind !== 'battery') continue;
      p.mesh.rotation.y += dt * 0.5;
    }

    // Lights: the nearest working fixtures borrow a small pool of real lights.
    const step = Math.floor(this.time / 0.065) * 0.065;
    if (step !== this.lightStep) {
      this.lightStep = step;
      const pool = this.lightPool;
      const chosen = [];
      for (let i = 0; i < pool.length; i++) chosen.push({ f: null, d: Infinity });
      const fx = playerPos ? playerPos.x : 0, fz = playerPos ? playerPos.z : 0;
      for (let i = 0; i < this.fixtures.length; i++) {
        const f = this.fixtures[i];
        if (!f.working) continue;
        const dx = f.x - fx, dz = f.z - fz;
        const d2 = dx * dx + dz * dz;
        if (d2 > 17 * 17) continue;
        // insertion into a tiny sorted list
        for (let q = 0; q < chosen.length; q++) {
          if (d2 < chosen[q].d) {
            for (let w = chosen.length - 1; w > q; w--) chosen[w] = chosen[w - 1];
            chosen[q] = { f: f, d: d2 };
            break;
          }
        }
      }
      const darkFactor = this.blackout ? 0.34 : 1;
      const stageDim = Math.max(0.58, 1 - (this.threatStage || 0) * 0.085) * darkFactor;
      for (let i = 0; i < pool.length; i++) {
        const light = pool[i];
        const item = chosen[i] && chosen[i].f;
        if (!item || chosen[i].d > 16.5 * 16.5) {
          light.intensity = 0;
          continue;
        }
        let factor;
        const phase = item.phase;
        if (!item.working) {
          factor = 0.03 + (Math.sin(step * 0.37 + phase) > 0.986 ? 0.48 : 0);
        } else if (!item.flicker) {
          factor = 0.93 + Math.sin(step * 4.2 + phase) * 0.07;
        } else {
          const s1 = Math.sin(step * item.speed + phase);
          const s2 = Math.sin(step * item.speed * 0.371 + phase * 1.73);
          const v = s1 * s2;
          factor = v > -0.25 ? 0.83 + 0.16 * Math.sin(step * 11 + phase) : (v > -0.62 ? 0.16 : 0.035);
        }
        const distanceFade = 1 - Math.min(1, Math.sqrt(chosen[i].d) / 17) * 0.55;
        light.position.set(item.x, WALL_H - 0.42, item.z);
        light.color.copy(item.color);
        light.intensity = this.cfg.lightIntensity * stageDim * factor * distanceFade;
        light.distance = 11.5;
      }
      // Also update the glow on the fixture panels near the player so the
      // corridor really reads as broken and flickering.
      if (this.fixtureMesh && this.fixtureMesh.instanceColor) {
        const col = new THREE.Color();
        for (let i = 0; i < this.fixtures.length; i++) {
          const f = this.fixtures[i];
          const dx = f.x - fx, dz = f.z - fz;
          if (dx * dx + dz * dz > 28 * 28) continue;
          let b;
          if (!f.working) b = 0.015 + (Math.sin(step * 0.37 + f.phase) > 0.986 ? 0.38 : 0);
          else if (!f.flicker) b = 0.91 + Math.sin(step * 4.2 + f.phase) * 0.07;
          else {
            const s1 = Math.sin(step * f.speed + f.phase);
            const s2 = Math.sin(step * f.speed * 0.371 + f.phase * 1.73);
            const v = s1 * s2;
            b = v > -0.25 ? 0.78 + 0.16 * Math.sin(step * 11 + f.phase) : (v > -0.62 ? 0.14 : 0.03);
          }
          col.copy(f.color).multiplyScalar(Math.max(0.012, b * stageDim));
          this.fixtureMesh.setColorAt(f.index, col);
        }
        this.fixtureMesh.instanceColor.needsUpdate = true;
      }
    }

    // Drifting dust that stays around the player.
    if (this.dustPoints) {
      const pos = this.dustPoints.geometry.attributes.position.array;
      const vel = this.dustVelocities;
      const cx = playerPos ? playerPos.x : 0, cz = playerPos ? playerPos.z : 0;
      const wrap = 12.5;
      for (let i = 0; i < pos.length; i += 3) {
        pos[i] += vel[i] * dt;
        pos[i + 1] += vel[i + 1] * dt;
        pos[i + 2] += vel[i + 2] * dt;
        let dx = pos[i] - cx, dz = pos[i + 2] - cz;
        if (dx > wrap) pos[i] -= wrap * 2; else if (dx < -wrap) pos[i] += wrap * 2;
        if (dz > wrap) pos[i + 2] -= wrap * 2; else if (dz < -wrap) pos[i + 2] += wrap * 2;
        if (pos[i + 1] < 0.1) pos[i + 1] = WALL_H - 0.2;
        else if (pos[i + 1] > WALL_H - 0.08) pos[i + 1] = 0.2;
      }
      this.dustPoints.geometry.attributes.position.needsUpdate = true;
    }

    // Low mist sprites drift slowly; if one is left behind, wrap it back into
    // the dark space around the player so the small pool keeps working.
    for (let i = 0; i < this.mistSprites.length; i++) {
      const s = this.mistSprites[i];
      const u = s.userData;
      u.angle += u.speed * dt;
      s.position.x += Math.cos(u.angle + u.phase) * dt * 0.08;
      s.position.z += Math.sin(u.angle * 0.7 + u.phase) * dt * 0.08;
      s.position.y = u.baseY * (0.92 + Math.sin(this.time * 0.15 + u.phase) * 0.08);
      if (playerPos) {
        const dx = s.position.x - playerPos.x, dz = s.position.z - playerPos.z;
        if (dx * dx + dz * dz > 30 * 30) {
          const a = Math.random() * Math.PI * 2;
          const r = 14 + Math.random() * 14;
          s.position.x = Math.max(-this.half + 2, Math.min(this.half - 2, playerPos.x + Math.cos(a) * r));
          s.position.z = Math.max(-this.half + 2, Math.min(this.half - 2, playerPos.z + Math.sin(a) * r));
          u.baseY = 0.65 + Math.random() * 1.25;
        }
      }
    }
  };

  World.prototype.dispose = function () {
    this.destroyed = true;
    if (!this.root) return;
    this.scene.remove(this.root);
    this.root.traverse(function (obj) {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach(function (m) {
          // Maps are shared in the module cache; dispose only the material.
          if (m.dispose) m.dispose();
        });
      }
    });
    this.root = null;
  };

  World.DIFFICULTIES = DIFFICULTIES;
  World.hashSeed = hashSeed;
  World.CELL = CELL;
  World.DIRS = DIRS;
  window.HorrorWorld = World;
})();
