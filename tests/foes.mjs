// 学習の対戦相手（数・CPU・重み）の試合の決まり（Node だけで動く）：node tests/foes.mjs
import { brain } from '../src/game/nn.js';
import { Net } from '../src/game/nn-net.js';
import { playGame } from '../src/app/selfplay.js';
import { check, finish } from './check.mjs';

const net = new Net(); brain.net = net;
const who = (r) => [...new Set(r.WHO)].sort().join();
const cpu = { level: 'normal', cfg: null, p: null, cur: false };
const base = playGame({ kind: 'cpu', seed: 7 });
check('指定が無ければ、今までと同じ4体', base.scores.length === 4 && who(base) === '0');
const same = playGame({ kind: 'cpu', seed: 7, players: 4, foes: [cpu, cpu, cpu] });
check('全員「同じCPU」を選んでも、同じ展開', JSON.stringify(same.scores) === JSON.stringify(base.scores));
const mixed = playGame({ kind: 'cpu', seed: 7, players: 3, foes: [{ ...cpu, cur: true }, { ...cpu, p: net.p.slice() }] });
check('相手の数を変えられる', mixed.scores.length === 3);
check('重みを持つ相手の動きは、学習の記録に入れない', who(mixed) === '0');
check('相手が7体でも回る', playGame({ kind: 'eval', seed: 7, players: 8, foes: Array(7).fill(cpu) }).scores.length === 8);
check('自己対戦は、選んだ数の全員が学ぶ', who(playGame({ kind: 'self', seed: 7, players: 2 })) === '0,1');
finish('foes');
