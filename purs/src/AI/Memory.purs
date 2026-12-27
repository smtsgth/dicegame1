-- 最近いたマスの覚え方と、行ったり来たりを防ぐ減点
module AI.Memory
  ( posKey
  , visits
  , backPenalty
  , histKeys
  , xzKey
  , backPenaltyK
  , remember
  ) where

import Prelude

import Data.Array as A
import FastArray as F
import Data.Function.Uncurried (runFn2)
import Data.Int (toNumber)
import AI.Types (Mind)

-- マスを覚えるときの名前
posKey :: Int -> Int -> String
posKey x z = show x <> "," <> show z

-- 最近いたマスを何回訪れたか（同じ所を行ったり来たりしないように）
visits :: Mind -> Int -> Int -> Int
visits m x z = countKey m.hist (xzKey x z) 0 0

-- 最近何度も通ったマスほど大きい減点（行ったり来たりを防ぐ）
backPenalty :: Mind -> Int -> Int -> Number
backPenalty m x z = toNumber (visits m x z * 7)

-- 最近いたマス（整数）
histKeys :: Mind -> Array Int
histKeys m = m.hist

-- マスを1つの整数に（盤面は ±500 マスに収まる。-1 にはならない）
xzKey :: Int -> Int -> Int
xzKey x z = (x + 512) * 1024 + (z + 512)

-- backPenalty と同じ（履歴を先に取り出しておく版）
backPenaltyK :: Array Int -> Int -> Int -> Number
backPenaltyK hk x z = toNumber (countKey hk (xzKey x z) 0 0 * 7)

-- 覚えの中に、そのマスが何回あるか
countKey :: Array Int -> Int -> Int -> Int -> Int
countKey hk k i n
  | i >= A.length hk = n
  | runFn2 F.ix hk i == k = countKey hk k (i + 1) (n + 1)
  | otherwise = countKey hk k (i + 1) n

-- 通ったマスを覚える（古いものから忘れる）
remember :: Int -> Int -> Mind -> Mind
remember x z m =
  let h = A.snoc m.hist (xzKey x z)
  in m { hist = if A.length h > 10 then A.drop 1 h else h }
