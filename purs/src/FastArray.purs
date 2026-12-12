-- 小さな整数の配列の基本操作（読む・写して1〜2か所書き換える）。お題のシミュレーターがたくさん呼ぶので、
-- 引数をまとめて受け取る関数（Fn2 など）にして、呼び出しの手間を減らす。添字が範囲内なのは呼ぶ側が保証する
module FastArray
  ( ix
  , set1
  , set2
  , has
  , ixAny
  , filterNonNull
  , memoMaybe
  , toMaybes
  ) where

import Data.Function.Uncurried (Fn1, Fn2, Fn3, Fn5, runFn3)
import Data.Maybe (Maybe(..))
import Data.Nullable (Nullable)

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

-- a[i]（中身の型を問わない版。添字が範囲内なのは呼ぶ側が保証する）
foreign import ixAnyImpl :: forall a. Fn2 (Array a) Int a

ixAny :: forall a. Fn2 (Array a) Int a
ixAny = ixAnyImpl

-- null でなく、f が true のものだけ
foreign import filterNonNullImpl :: forall a. Fn2 (a -> Boolean) (Array (Nullable a)) (Array a)

filterNonNull :: forall a. Fn2 (a -> Boolean) (Array (Nullable a)) (Array a)
filterNonNull = filterNonNullImpl

-- a[i] を Maybe で読む関数（toMaybe と同じ結果。読んだ時に1度だけ作って覚えておくので、全部を先に変換しなくてよい）
foreign import memoMaybeImpl :: forall a. Fn3 (a -> Maybe a) (Maybe a) (Array (Nullable a)) (Fn1 Int (Maybe a))

memoMaybe :: forall a. Array (Nullable a) -> Fn1 Int (Maybe a)
memoMaybe src = runFn3 memoMaybeImpl Just Nothing src

-- null を含む配列を Maybe の配列に（map toMaybe と同じ結果）
foreign import toMaybesImpl :: forall a. Fn3 (a -> Maybe a) (Maybe a) (Array (Nullable a)) (Array (Maybe a))

toMaybes :: forall a. Array (Nullable a) -> Array (Maybe a)
toMaybes src = runFn3 toMaybesImpl Just Nothing src
