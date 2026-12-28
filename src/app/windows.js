// 画面をおおう窓（設定・一覧・一時停止・結果など）の様子
const OPEN = '.overlay:not(.hidden):not(#title)'; // 開いている窓（タイトルは窓ではなく盤面なので除く）
// 窓が1つでも開いているか
export const windowOpen = () => !!document.querySelector(OPEN);
