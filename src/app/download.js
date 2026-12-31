// ファイルを端末に保存させる（ブラウザのダウンロード）。重みの書き出し（saves-ui.js）と復元保存（transfer-ui.js）で使う

// data（文字列かバイト列）を、name という名前のファイルとして保存させる。type は中身の種類（MIME）
export function download(name, data, type = 'application/octet-stream') {
  // 中身を指す一時的な URL を作り、見えないリンクを押したことにする
  const a = document.createElement('a'), url = URL.createObjectURL(new Blob([data], { type }));
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000); // すぐに消すと保存が始まらないブラウザがあるので、少し待つ
}
