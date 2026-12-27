-- 小さな整数の配列の基本操作（読む・写して1〜2か所書き換える）。お題のシミュレーターがたくさん呼ぶので、
-- 引数をまとめて受け取る関数（Fn2 など）にして、呼び出しの手間を減らす。添字が範囲内なのは呼ぶ側が保証する
-- 思考ルーチン（AI）が盤面を読むための、null を含む配列の小道具もここに置く
module FastArray
  ( ix
  , set1
  , set2
  , has
  , ixAny
  , memoMaybe
  , memoIx
  , MemoMaybe
  , nonNull
  , bucketNonNull
  , unNull
  ) where

import Data.Function.Uncurried (Fn2, Fn3, Fn4, Fn5, runFn3)
import Data.Maybe (Maybe(..))
import Data.Nullable (Nullable)

-- a[i]
foreign import ixImpl :: Fn2 (Array Int) Int Int

-- a を写して [i] = v
foreign import set1Impl :: Fn3 (Array Int) Int Int (Array Int)

-- a を写して [i] = v, [j] = w（j が後）
foreign import set2Impl :: Fn5 (Array Int) Int Int Int Int (Array Int)

-- 範囲を確かめずに読む（整数）
ix :: Fn2 (Array Int) Int Int
ix = ixImpl

-- 写しを作って1か所を書き換える
set1 :: Fn3 (Array Int) Int Int (Array Int)
set1 = set1Impl

-- 写しを作って2か所を書き換える
set2 :: Fn5 (Array Int) Int Int Int Int (Array Int)
set2 = set2Impl

-- a に k があるか
foreign import hasImpl :: Fn2 (Array Int) Int Boolean

-- 含んでいるか
has :: Fn2 (Array Int) Int Boolean
has = hasImpl

-- a[i]（中身の型を問わない版。添字が範囲内なのは呼ぶ側が保証する）
foreign import ixAnyImpl :: forall a. Fn2 (Array a) Int a

-- 範囲を確かめずに読む
ixAny :: forall a. Fn2 (Array a) Int a
ixAny = ixAnyImpl

-- a[i] を Maybe で読む関数（toMaybe と同じ結果。読んだ時に1度だけ作って覚えておくので、全部を先に変換しなくてよい）
foreign import data MemoMaybe :: Type -> Type

foreign import memoMaybeImpl :: forall a. Fn3 (a -> Maybe a) (Maybe a) (Array (Nullable a)) (MemoMaybe a)

foreign import memoIxImpl :: forall a. Fn2 (MemoMaybe a) Int (Maybe a)

-- 覚えながら読む
memoIx :: forall a. Fn2 (MemoMaybe a) Int (Maybe a)
memoIx = memoIxImpl

-- 読んだ所だけ Maybe に直して覚える入れ物
memoMaybe :: forall a. Array (Nullable a) -> MemoMaybe a
memoMaybe src = runFn3 memoMaybeImpl Just Nothing src

-- null でないか（toMaybe して isJust と同じ）
foreign import nonNull :: forall a. Nullable a -> Boolean

-- null でないと分かっている値を取り出す（nonNull で確かめてから使う）
foreign import unNull :: forall a. Nullable a -> a

-- null でなく f が true のものを、key（0〜n-1）ごとの配列に分ける（[k] が key k のもの。並びは元の順。範囲外の key のものは入れない）
-- （null と f が false のものを除いてから、key ごとに filter したのと同じ結果。1回で分ける）
foreign import bucketNonNullImpl :: forall a. Fn4 Int (a -> Int) (a -> Boolean) (Array (Nullable a)) (Array (Array a))

-- 中身のあるものを、番号ごとの組に分ける
bucketNonNull :: forall a. Fn4 Int (a -> Int) (a -> Boolean) (Array (Nullable a)) (Array (Array a))
bucketNonNull = bucketNonNullImpl
