-- ゲームの乱数（xorshift32）。src/game/rng.js の rand と同じ数を同じ順に出す
-- 種（Int）を受け取り、0 以上 1 未満の数と次の種を返す（書き換えない）
module Random
  ( nextRandom
  ) where

import Prelude

import Data.Int (toNumber)
import Data.Int.Bits (shl, xor, zshr)
import Data.Tuple (Tuple(..))

-- xorshift32：0 以上 1 未満の数と次の種
nextRandom :: Int -> Tuple Number Int
nextRandom s0 =
  let
    s1 = s0 `xor` (s0 `shl` 13)
    s2 = s1 `xor` (s1 `zshr` 17)
    s3 = s2 `xor` (s2 `shl` 5)
    -- 符号なしの 32 ビットとして読む（zshr は Int に戻るので符号付きになってしまう）
    u = if s3 < 0 then toNumber s3 + 4294967296.0 else toNumber s3
  in
    Tuple (u / 4294967296.0) s3
