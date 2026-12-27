-- CPU の思考の小道具：向き・サイコロの転がし方・マスの見方・数の比べ方
module AI.Util
  ( dx
  , dz
  , rollFaces
  , isNormal
  , maybeNormal
  , chainOr1
  , dirs4
  , nearOffsets
  , around3
  , surfaceOf
  , blocked
  , fmax
  , fmin
  , imax
  , imin
  , iabs
  , infinity
  ) where

import Prelude

import Data.Array as A
import FastArray as F
import Data.Function.Uncurried (Fn2, mkFn2, runFn2)
import Data.Int (toNumber)
import Data.Maybe (Maybe, maybe)
import Data.Nullable (Nullable)
import Data.Tuple (Tuple(..))
import AI.Types (Die, Faces, World)

-- 向き → x の増分（1 右、3 左）
dx :: Int -> Int
dx d = case d of
  1 -> 1
  3 -> -1
  _ -> 0

-- 向き → z の増分（0 奥、2 手前）
dz :: Int -> Int
dz d = case d of
  0 -> -1
  2 -> 1
  _ -> 0

-- 転がした後の6面（記録の項目の並びをそろえて、どの向きでも同じ形の記録にする）
rollFaces :: Fn2 Faces Int Faces
rollFaces = mkFn2 \f d -> case d of
  0 -> { t: f.s, n: f.t, e: f.e, s: f.b, w: f.w, b: f.n }
  2 -> { t: f.n, n: f.b, e: f.e, s: f.t, w: f.w, b: f.s }
  1 -> { t: f.w, n: f.n, e: f.t, s: f.s, w: f.b, b: f.e }
  _ -> { t: f.e, n: f.n, e: f.b, s: f.s, w: f.t, b: f.w }

-- 止まっている、ふつうのサイコロか
isNormal :: Die -> Boolean
isNormal d = d.state == "normal" && not d.anim

-- 止まっている、ふつうのサイコロがあるか
maybeNormal :: Maybe Die -> Boolean
maybeNormal = maybe false isNormal

-- 連鎖の数（まだなら 1）
chainOr1 :: Die -> Int
chainOr1 d = if d.chain == 0 then 1 else d.chain

-- 4つの向き（呼ぶたびに配列を作らないように）
dirs4 :: Array Int
dirs4 = [ 0, 1, 2, 3 ]

-- 距離 2〜3 のマス
nearOffsets :: Array { ddx :: Int, ddz :: Int }
nearOffsets = A.filter (\o -> iabs o.ddx + iabs o.ddz >= 2 && iabs o.ddx + iabs o.ddz <= 3) do
  ddz <- A.range (-3) 3
  ddx <- A.range (-3) 3
  pure { ddx, ddz }

-- 周り 7×7 マス
around3 :: Array (Tuple Int Int)
around3 = do
  ddz <- A.range (-3) 3
  ddx <- A.range (-3) 3
  pure (Tuple ddx ddz)

-- 一番上のサイコロ（無ければ null）の列の上の高さ（ゲームの surfaceY と同じ式）
surfaceOf :: Nullable Die -> Number
surfaceOf m = if F.nonNull m then (let d = F.unNull m in toNumber d.lv + fmax 0.0 d.h) else 0.0

-- 歩いて入れないマスか
blocked :: World -> Int -> Int -> Boolean
blocked w x z = not (runFn2 w.inBounds x z) || runFn2 w.creatureAt x z

-- 数を比べる（Data.Ord の max / min と同じ結果。比べ方の辞書を通さないので速い）
fmax :: Number -> Number -> Number
fmax a b = if a < b then b else a

-- 数の小さい方
fmin :: Number -> Number -> Number
fmin a b = if a <= b then a else b

-- 整数の大きい方
imax :: Int -> Int -> Int
imax a b = if a < b then b else a

-- 整数の小さい方
imin :: Int -> Int -> Int
imin a b = if a <= b then a else b

-- 整数の絶対値
iabs :: Int -> Int
iabs a = if a >= 0 then a else -a

-- どんな数よりも大きい値
infinity :: Number
infinity = 1.0e308 * 10.0
