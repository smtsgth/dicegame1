-- 小さな整数の配列の基本操作（読む・写して1〜2か所書き換える）。お題のシミュレーターがたくさん呼ぶので、
-- 引数をまとめて受け取る関数（Fn2 など）にして、呼び出しの手間を減らす。添字が範囲内なのは呼ぶ側が保証する
module FastArray
  ( ix
  , set1
  , set2
  , has
  ) where

import Data.Function.Uncurried (Fn2, Fn3, Fn5)

-- a[i]
foreign import ixImpl :: Fn2 (Array Int) Int Int

-- a を写して [i] = v
foreign import set1Impl :: Fn3 (Array Int) Int Int (Array Int)

-- a を写して [i] = v, [j] = w（j が後）
foreign import set2Impl :: Fn5 (Array Int) Int Int Int Int (Array Int)

ix :: Fn2 (Array Int) Int Int
ix = ixImpl

set1 :: Fn3 (Array Int) Int Int (Array Int)
set1 = set1Impl

set2 :: Fn5 (Array Int) Int Int Int Int (Array Int)
set2 = set2Impl

-- a に k があるか
foreign import hasImpl :: Fn2 (Array Int) Int Boolean

has :: Fn2 (Array Int) Int Boolean
has = hasImpl
