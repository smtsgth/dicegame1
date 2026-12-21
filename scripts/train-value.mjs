// 先読みの価値関数を、遊ばせて集めたデータで学習する（ブラウザを自動操作して、局面の特徴と、そのあとの得点の増え方を集めて回帰する）
// 使い方：node scripts/train-value.mjs [回数] [1回の試合数] [beta] [書き出す先]  （要：python3 -m http.server 8765 を、このフォルダで起動しておく）
import { createRequire } from 'module'; import fs from 'fs';
const { chromium } = createRequire(process.env.NODE_PATH ? process.env.NODE_PATH + '/' : '/usr/lib/node_modules/')('playwright');
const b=await chromium.launch(),p=await b.newPage();
p.on('pageerror',e=>console.log('ERR',e.message));p.on('console',m=>{const t=m.text();if(!t.includes('GL Driver'))console.log(t)});
await p.goto('http://localhost:8765/index.html');await p.waitForTimeout(2500);
const ROUNDS=Number(process.argv[2]||3),GAMES=Number(process.argv[3]||60),BETA=Number(process.argv[4]||1);
const r=await p.evaluate(async([ROUNDS,GAMES,BETA])=>{
  const W=await import('/src/app/weights.js');await W.loadDefault(true);
  const S=await import('/src/app/selfplay.js');const SE=await import('/src/game/nn-search.js');const V=await import('/src/game/nn-value.js');
  SE.searchCfg.beta=BETA;V.valueState.net=null;
  let X=[],Y=[];let seed=7000;
  const evalNet=(N,seed0,depth)=>{let nn=0;for(let i=0;i<N;i++){const r=S.playGame({kind:'eval',level:'normal',seed:seed0+i,depth});nn+=r.scores[0];}return Math.round(nn/N);};
  for(let round=0;round<ROUNDS;round++){
    const t0=performance.now();SE.searchCfg.beta=round===0?0:BETA;
    for(let g=0;g<GAMES;g++){const r=S.playGame({kind:'value',level:'normal',seed:++seed,depth:4});for(let k=0;k<r.vy.length;k++){X.push(r.vx[k]);Y.push(r.vy[k]);}}
    const n=Y.length,flat=new Float32Array(n*34);X.forEach((f,k)=>flat.set(f,k*34));
    const net=V.fitValue(flat,Float32Array.from(Y),{epochs:25,log:(e,l)=>{if(e%8===7)console.log('round',round,'epoch',e,'loss',l.toFixed(3));}});
    V.valueState.net=net;SE.searchCfg.beta=BETA;
    const sc=evalNet(24,9000,4);
    console.log('round',round,'samples',n,'eval(beta='+BETA+')',sc,'sec',Math.round((performance.now()-t0)/1000));
    window.__vnet=net.toJSON();
  }
  return window.__vnet;},[ROUNDS,GAMES,BETA]);
fs.writeFileSync(process.argv[5]||'assets/nn/value.json',JSON.stringify(r));await b.close();
