-- 思考の手順（AI）：乱数・覚えていること・計測を持ち回る。入れ物の中身は Monad.js
module AI.Monad
  ( AI
  , modifyStats
  , runState
  , random
  , pickIndex
  , chance
  , getMind
  , modifyMind
  ) where

import Prelude

import Data.Function.Uncurried (Fn2, runFn2)
import Data.Int (floor, toNumber)
import Data.Tuple (Tuple(..))
import AI.Types (Ctx, Mind, Stats)

-- 思考の手順：Ctx の中身を入れた箱（Box）を受け取り、結果を返す（State Ctx と同じ働き）。
-- 乱数の種・覚えること・計測は箱の中で書きかえる（結果と Ctx の組を毎回作らない分速い）。
-- 箱は考え始めに作り、考え終わりに新しい Ctx として取り出すので、外から見ると Ctx は書き換わらない
foreign import data Box :: Type

foreign import newBox :: Ctx -> Box

foreign import boxCtx :: Box -> Ctx

foreign import getMindImpl :: Box -> Mind

foreign import setMindImpl :: Fn2 Box Mind Mind

foreign import getStatsImpl :: Box -> Stats

foreign import setStatsImpl :: Fn2 Box Stats Stats

foreign import randomImpl :: Box -> Number

newtype AI a = AI (Box -> a)

instance Functor AI where
  map f (AI g) = AI \s -> f (g s)

instance Apply AI where
  apply = ap

instance Applicative AI where
  pure a = AI \_ -> a

-- g s を先に計算してから f に渡す（引数は呼ぶ前に計算される）ので、手順の順番が保たれる
instance Bind AI where
  bind (AI g) f = AI \s -> case f (g s) of
    AI h -> h s

instance Monad AI

-- 計測を書き換える
modifyStats :: (Stats -> Stats) -> AI Unit
modifyStats f = AI \s -> case runFn2 setStatsImpl s (f (getStatsImpl s)) of
  _ -> unit

-- 思考を動かし、答えと、その後の状態（乱数・覚えていること）を返す
runState :: forall a. AI a -> Ctx -> Tuple a Ctx
runState (AI g) ctx =
  let
    b = newBox ctx
    a = g b
  in
    Tuple a (boxCtx b)

-- 0 以上 1 未満の乱数。引くたびに乱数の状態が進む
random :: AI Number
random = AI randomImpl

-- 0..n-1 のどれか
pickIndex :: Int -> AI Int
pickIndex n = (\r -> floor (r * toNumber n)) <$> random

-- 確率 p で true（p が 0 以下なら乱数を引かない。JS 版の「p > 0 && Math.random() < p」）
chance :: Number -> AI Boolean
chance p = if p > 0.0 then (_ < p) <$> random else pure false

-- 覚えていることを読む
getMind :: AI Mind
getMind = AI getMindImpl

-- 覚えていることを書き換える
modifyMind :: (Mind -> Mind) -> AI Unit
modifyMind f = AI \s -> case runFn2 setMindImpl s (f (getMindImpl s)) of
  _ -> unit
