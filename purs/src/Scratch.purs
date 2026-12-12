-- 思考の作業用の配列を使い回す（大きな盤面で、考えるたびに大きな配列を作り直さないため）。
-- 中身は「印の番号」で見分けるので、使い回しても結果は作り直した時と同じになる。
-- 同時に2つの思考が使うことはない（思考は1つずつ順に走る）
module Scratch
  ( Scratch
  , Buf
  , take
  , lastStamp
  , setStamp
  ) where

import Prelude

import Control.Monad.ST (ST)
import Data.Array.ST (STArray)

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
