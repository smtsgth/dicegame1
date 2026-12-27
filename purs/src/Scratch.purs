-- 思考の作業用の配列を使い回す（大きな盤面で、考えるたびに大きな配列を作り直さないため）。
-- 中身は「印の番号」で見分けるので、使い回しても結果は作り直した時と同じになる。
-- 同時に2つの思考が使うことはない（思考は1つずつ順に走る）
module Scratch
  ( Scratch
  , Buf
  , take
  , lastStamp
  , setStamp
  , testSet
  , memoHas
  , memoRead
  , memoPut
  , cellHas
  , cellMark
  , bufFor
  , freshStamp
  , floodBegin
  , floodTestSet
  ) where

import Prelude

import Control.Monad.ST (ST)
import Data.Array.ST (STArray)
import Data.Function.Uncurried (Fn1, Fn2, Fn3, Fn4)

-- seen：場所・向きの印（マス数×36）、memo / memoV：評価の覚え書きの印と値（マス数×6）、cell：行けるマスの印（マス数）
type Scratch r =
  { seen :: STArray r Int
  , memo :: STArray r Int
  , memoV :: STArray r Number
  , cell :: STArray r Int
  }

foreign import data Buf :: Type

foreign import takeImpl :: forall r. Int -> ST r Buf
foreign import lastStamp :: forall r. Buf -> ST r Int
foreign import setStamp :: forall r. Buf -> Int -> ST r Unit

-- マスの数を渡して、作業用の配列と、そのまま続けて使える印の番号の始まりを受け取る
take :: forall r. Int -> ST r { buf :: Buf, scratch :: Scratch r, stamp0 :: Int }
take cells = do
  b <- takeImpl cells
  s <- lastStamp b
  pure { buf: b, scratch: coerce b, stamp0: s }

foreign import coerce :: forall r. Buf -> Scratch r

-- 次の4つは、思考の中の探索（AI.searchBest）が ST の外から速く呼ぶための入口。
-- 作業用の配列を書き換えるが、印の番号で見分けるので、探索の結果は書き換えの順番どおりに決まる
-- （同じ番号の印・覚え書きは、その探索の中だけで使う）。呼ぶ側は結果を必ず使うこと（使わない呼び出しは消されうる）

-- seen[i] が印 s なら true。違えば印 s を付けて false
foreign import testSetImpl :: Fn3 Buf Int Int Boolean

-- 印があれば true。無ければ付けて false
testSet :: Fn3 Buf Int Int Boolean
testSet = testSetImpl

-- 評価の覚え書き [i] が印 s の物か
foreign import memoHasImpl :: Fn3 Buf Int Int Boolean

-- 覚えた値があるか
memoHas :: Fn3 Buf Int Int Boolean
memoHas = memoHasImpl

foreign import memoReadImpl :: Fn2 Buf Int Number

-- 覚えた値を読む
memoRead :: Fn2 Buf Int Number
memoRead = memoReadImpl

-- 覚え書き [i] に印 s と値 v を書き、v を返す
foreign import memoPutImpl :: Fn4 Buf Int Int Number Number

-- 値を覚える
memoPut :: Fn4 Buf Int Int Number Number
memoPut = memoPutImpl

-- 行けるマスの印 cell[i] が s か
foreign import cellHasImpl :: Fn3 Buf Int Int Boolean

-- マスに印があるか
cellHas :: Fn3 Buf Int Int Boolean
cellHas = cellHasImpl

-- cell[i] に印 s を付けて、v をそのまま返す（結果を使わせるため）
foreign import cellMarkImpl :: forall a. Fn4 Buf Int Int a a

-- マスに印を付けて、値を返す
cellMark :: forall a. Fn4 Buf Int Int a a
cellMark = cellMarkImpl

-- 同じ目の塊を数え始める（マスの数を渡し、この回の印の番号を受け取る）
foreign import floodBeginImpl :: Fn1 Int Int

-- 塊をたどり始める
floodBegin :: Fn1 Int Int
floodBegin = floodBeginImpl

-- 塊を数えるときの印：マス i に印 s が付いていれば true、無ければ付けて false
foreign import floodTestSetImpl :: Fn2 Int Int Boolean

-- 塊をたどるときの印
floodTestSet :: Fn2 Int Int Boolean
floodTestSet = floodTestSetImpl

-- 作業用の配列（take と同じもの）を ST の外から受け取る
foreign import bufForImpl :: Fn1 Int Buf

-- 広さに合う置き場
bufFor :: Fn1 Int Buf
bufFor = bufForImpl

-- 新しい印の番号（番号を1つ進めて返す。前に使ったどの番号とも違う）
foreign import freshStampImpl :: Fn1 Buf Int

-- 新しい印の番号
freshStamp :: Fn1 Buf Int
freshStamp = freshStampImpl
