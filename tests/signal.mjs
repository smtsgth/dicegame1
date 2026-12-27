// シグナル（src/app/signal.js）の決まり：読んだ値が変わった時だけ動く・まとめて変えると1回・つながりの付け直し・止める。Node だけで動く
import { batch, effect, signal } from '../src/app/signal.js';
import { check, finish } from './check.mjs';

// a・b の合計を記録する。ただし useB が false の間は a だけを読む（読む値が途中で変わる場合を見るため）
const a = signal(1), b = signal(10), useB = signal(true);
const log = []; // effect が動くたびの結果
// stop()：この effect を止める
const stop = effect(() => { log.push(useB.get() ? a.get() + b.get() : a.get()); });
const took = () => log.splice(0).join(); // 前に見てから動いた分の結果
check('作るとすぐに1回動く', took() === '11');
// 値を変えた時に動くか・まとめて変えた時に1回だけ動くか・読む値が入れ替わった時に付いていくか
a.set(2); check('読んだ値が変わると動く', took() === '12');
a.set(2); check('同じ値なら動かない', took() === '');
batch(() => { a.set(3); b.set(20); batch(() => a.set(4)); }); check('まとめて変えると、最後に1回だけ動く', took() === '24');
useB.set(false); took(); b.set(30); check('もう読まなくなった値では動かない', took() === '');
useB.set(true); check('また読むようになれば、今の値で動く', took() === '34');
// 配列：中身だけ変えて、同じ配列をもう一度渡す
const list = signal([1]), seen = []; effect(() => { seen.push(list.get().length); });
const l = [1]; list.set(l); l.push(2); list.set(l); check('配列は、中身だけ変えて同じものを渡しても動く', seen.join() === '1,1,2');
// 値の計算を2段につなぐ：a → twice → shown
const twice = signal(0); effect(() => { twice.set(a.get() * 2); }); let shown = 0; effect(() => { shown = twice.get(); });
a.set(5); check('effect の中で変えた値も、それを読む effect に伝わる', shown === 10); took();
// a が 6 の時だけわざと失敗する effect
const bad = effect(() => { if (a.get() === 6) throw new Error('わざと'); });
let msg = ''; try { batch(() => { a.set(6); b.set(1); }); } catch (e) { msg = e.message; }
check('1つが失敗しても、ほかの effect は動く', msg === 'わざと' && took() === '7' && shown === 12); bad();
stop(); a.set(7); check('止めると動かない', took() === '');
finish('signal');
