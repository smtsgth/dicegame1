// CPU の思考ルーチン
// 歩いて行けるサイコロを探し、そこから数手転がした結果を評価して最善手の「最初の1歩」を返す。

export const AI_LEVELS = {
  easy: { depth: 1, radius: 4, delay: 0.55, randomness: 0.3, maxNodes: 20 },
  normal: { depth: 2, radius: 8, delay: 0.3, randomness: 0.08, maxNodes: 45 },
  hard: { depth: 3, radius: 12, delay: 0.14, randomness: 0, maxNodes: 80 },
};

const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];

// 向き {t,b,n,s,e,w} を dir 方向へ転がす
function rollFaces(f, dir) {
  switch (dir) {
    case 0: return { t: f.s, n: f.t, b: f.n, s: f.b, e: f.e, w: f.w };
    case 2: return { t: f.n, s: f.t, b: f.s, n: f.b, e: f.e, w: f.w };
    case 1: return { t: f.w, e: f.t, b: f.e, w: f.b, n: f.n, s: f.s };
    default: return { t: f.e, w: f.t, b: f.w, e: f.b, n: f.n, s: f.s };
  }
}

// 位置 (x,z) に上面 top のサイコロが来たときの価値
function evaluate(G, die, x, z, top) {
  const at = (ax, az) => {
    if (ax === die.x && az === die.z) return null; // 元の位置は空いている
    if (ax === x && az === z) return null;
    return G.at(ax, az);
  };
  const ok = (d) => d && !d.anim && (d.state === 'normal' || d.state === 'sinking');
  if (top === 1) {
    for (const [dx, dz] of DIRS) { const n = at(x + dx, z + dz); if (n && n.state === 'sinking' && !n.anim) return 40; }
    return -1;
  }
  // 同じ目の連結成分を数える
  const seen = new Set([x + ',' + z]);
  const stack = [[x, z]];
  let count = 1, sinking = false;
  while (stack.length) {
    const [cx, cz] = stack.pop();
    for (const [dx, dz] of DIRS) {
      const nx = cx + dx, nz = cz + dz, key = nx + ',' + nz;
      if (seen.has(key)) continue;
      const n = at(nx, nz);
      if (ok(n) && n.top === top) {
        seen.add(key); stack.push([nx, nz]);
        if (n.state === 'sinking') sinking = true; else count++;
      }
    }
  }
  if (sinking) return 120 + top * 4 + count * 3;          // チェイン
  if (count >= top) return 70 + top * count * 2;          // 消える
  return (count - 1) / top * 18 + (count > 1 ? 2 : 0);    // 準備
}

export function think(G, c, level) {
  const L = AI_LEVELS[level] || AI_LEVELS.normal;
  const here = G.at(c.x, c.z);
  const blocked = (x, z) => !G.inBounds(x, z) || G.creatureAt(x, z, c);

  if (Math.random() < L.randomness) return randomMove(G, c);

  if (!here) return floorMove(G, c, blocked);

  // 歩いて移動できるサイコロを BFS で列挙
  const nodes = [{ x: c.x, z: c.z, dist: 0, first: -1 }];
  const seen = new Set([c.x + ',' + c.z]);
  for (let i = 0; i < nodes.length && nodes.length < L.maxNodes; i++) {
    const nd = nodes[i];
    if (nd.dist >= L.radius) continue;
    for (let dir = 0; dir < 4; dir++) {
      const nx = nd.x + DIRS[dir][0], nz = nd.z + DIRS[dir][1], key = nx + ',' + nz;
      if (seen.has(key) || blocked(nx, nz)) continue;
      const d = G.at(nx, nz);
      if (!d || d.h < 0.35) continue;
      seen.add(key);
      nodes.push({ x: nx, z: nz, dist: nd.dist + 1, first: nd.first < 0 ? dir : nd.first });
    }
  }

  let best = null, bestV = 0.5;
  for (const nd of nodes) {
    const die = G.at(nd.x, nd.z);
    if (!die || die.state !== 'normal' || die.anim) continue;
    const f0 = G.faces(die);
    // 深さ優先で転がし方を探索
    const search = (x, z, f, depth, firstRoll, path) => {
      for (let dir = 0; dir < 4; dir++) {
        const nx = x + DIRS[dir][0], nz = z + DIRS[dir][1];
        if (!G.inBounds(nx, nz)) continue;
        if (!(nx === die.x && nz === die.z) && G.at(nx, nz)) continue;
        if (G.creatureAt(nx, nz, c)) continue;
        if (path.has(nx + ',' + nz)) continue;
        const f2 = rollFaces(f, dir);
        const v = evaluate(G, die, nx, nz, f2.t);
        const fr = firstRoll < 0 ? dir : firstRoll;
        const total = v - (nd.dist + depth) * 2.2;
        if (v > 30) {
          if (total > bestV) { bestV = total; best = { walk: nd.first, roll: fr, dist: nd.dist }; }
          continue; // そこで消えるので先は読まない
        }
        if (total > bestV) { bestV = total; best = { walk: nd.first, roll: fr, dist: nd.dist }; }
        if (depth + 1 < L.depth) {
          path.add(nx + ',' + nz);
          search(nx, nz, f2, depth + 1, fr, path);
          path.delete(nx + ',' + nz);
        }
      }
    };
    search(die.x, die.z, f0, 0, -1, new Set([die.x + ',' + die.z]));
  }

  if (best) {
    if (best.dist > 0) return { dir: best.walk, mode: 'normal' };
    return { dir: best.roll, mode: 'normal' };
  }
  // 良い手がない：沈むサイコロからは降りる、それ以外はうろうろ
  if (here.state === 'sinking') {
    for (let dir = 0; dir < 4; dir++) {
      const nx = c.x + DIRS[dir][0], nz = c.z + DIRS[dir][1];
      if (!blocked(nx, nz) && G.at(nx, nz) && G.at(nx, nz).state !== 'sinking') return { dir, mode: 'normal' };
    }
  }
  return randomMove(G, c);
}

function randomMove(G, c) {
  const order = [0, 1, 2, 3].sort(() => Math.random() - 0.5);
  for (const dir of order) {
    const nx = c.x + DIRS[dir][0], nz = c.z + DIRS[dir][1];
    if (G.inBounds(nx, nz) && !G.creatureAt(nx, nz, c)) return { dir, mode: 'normal' };
  }
  return null;
}

// 床にいる：近くのサイコロまで歩いてよじ登る
function floorMove(G, c, blocked) {
  const nodes = [{ x: c.x, z: c.z, first: -1 }];
  const seen = new Set([c.x + ',' + c.z]);
  for (let i = 0; i < nodes.length && i < 400; i++) {
    const nd = nodes[i];
    for (let dir = 0; dir < 4; dir++) {
      const nx = nd.x + DIRS[dir][0], nz = nd.z + DIRS[dir][1], key = nx + ',' + nz;
      if (seen.has(key) || blocked(nx, nz)) continue;
      seen.add(key);
      const first = nd.first < 0 ? dir : nd.first;
      if (G.at(nx, nz)) return { dir: first, mode: 'normal' };
      nodes.push({ x: nx, z: nz, first });
    }
  }
  return randomMove(G, c);
}
