// 書き方の検査（npm run lint）：動かす前に見つかる間違い（無い名前・使っていない物・重なったキーなど）を探す
import globals from 'globals';

export default [
  // 検査しない物：よそから持ってきた物・自動で作った物
  { ignores: ['vendor/', 'purs/output/', 'purs/node_modules/', 'purs/.spago/', 'purs/.deps/', 'src/ps.js', 'src/data/puzzles.js'] },
  {
    files: ['**/*.{js,mjs}'],
    // ブラウザ・Node・Web Worker のどれでも動くファイルがあるので、どの名前も使える物として扱う
    languageOptions: { sourceType: 'module', ecmaVersion: 2024, globals: { ...globals.browser, ...globals.node, ...globals.serviceworker } },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      'no-undef': 'error',
      'no-const-assign': 'error',
      'no-import-assign': 'error',
      'no-redeclare': 'error',
      'no-dupe-keys': 'error',
      'no-dupe-args': 'error',
      'no-dupe-class-members': 'error',
      'no-duplicate-case': 'error',
      'no-unreachable': 'error',
      'no-self-assign': 'error',
      'no-unsafe-negation': 'error',
      'valid-typeof': 'error',
      'prefer-const': ['error', { destructuring: 'all' }],
      // 受け取るだけの引数と、握りつぶす例外は、使っていなくてもよい
      'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }],
    },
  },
];
