// 同期の画面：設定の窓の「同期」の欄（アクセストークンでつなぐ）と、重みの欄（設定の窓と学習の窓）。通信は gist-api.js・gist-weights.js
import { $ } from './core.js';
import { connect, disconnect, readLogin } from './gist-api.js';
import { syncNow } from './gist-auto.js';
import { mountWeights } from './gist-weights-ui.js';

// 「同期」の欄のお知らせ
const status = (text) => { $('giststatus').textContent = text; };
let inSettings, inTrain; // 重みの欄

// つないでいるかに合わせて、見せる部分を切り替える
function showLogin() {
  const on = !!readLogin(localStorage);
  $('gistlogin').hidden = on; $('gistmain').hidden = !on;
  $('trainsyncbody').hidden = !on; $('trainsyncnote').hidden = on;
}
// 「接続する」：トークンを確かめて残し、重みの一覧を読んで、同期を始める
async function doConnect() {
  const token = $('gisttoken').value.trim();
  if (!token) { status('アクセストークンを入れてください。'); return; }
  $('gistconnect').disabled = true; status('確かめています…');
  try {
    await connect(localStorage, token);
    $('gisttoken').value = ''; showLogin(); status('つながりました。設定と成績は自動で同期します。');
    inSettings.refresh();
    syncNow(); // 受け取る分は、設定の窓を閉じると反映する
  } catch (e) { status(e.message); }
  $('gistconnect').disabled = false;
}

// Claude のアーティファクトの中からは GitHub へ通信できないので、使えないことを示す
if (window.claude?.use) {
  $('gisthint').textContent = '同期は、このページでは使えません（公開版のページで使えます）';
  $('gistlogin').hidden = $('gistmain').hidden = $('trainsync').hidden = true;
} else {
  inSettings = mountWeights($('gistweights')); inTrain = mountWeights($('trainsyncbody'));
  // 窓を開いた時：つないでいれば、重みの一覧を読み直す
  $('setbtn').addEventListener('click', () => { status(''); showLogin(); inSettings.refresh(); });
  $('trainbtn').addEventListener('click', () => { showLogin(); inTrain.refresh(); });
  // 学習の窓で重みを保存・削除・読み込んだら、この端末の一覧も作り直す
  $('trainsaves').addEventListener('click', () => inTrain.renderLocal());
  $('wfile').addEventListener('change', () => setTimeout(() => inTrain.renderLocal(), 500));
  $('gistconnect').addEventListener('click', doConnect);
  $('gistdisconnect').addEventListener('click', () => { disconnect(localStorage); showLogin(); status('接続を解除して、この端末のトークンを消しました。'); $('syncstatus').textContent = ''; });
}
