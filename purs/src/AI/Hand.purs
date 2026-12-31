-- サイコロを持ち上げる・投げる・置く手
module AI.Hand
  ( throwMove
  , liftUp
  ) where

import Prelude

import Data.Array as A
import Data.Foldable (foldl)
import Data.Function.Uncurried (runFn2, runFn8)
import Data.Maybe (Maybe(..))
import AI.Evaluate (evalV)
import AI.Monad (AI, modifyMind, random)
import AI.Types (Creature, Die, Move, Params, Target, World)
import AI.Util (dirs4, fmax, fmin, isNormal)

-- 投げたサイコロが (x,z) に落ちたときの価値の見込み（出る目は運なので、6つの目の平均）
throwValue :: World -> Params -> Maybe Target -> Number
throwValue w p = case _ of
  Just t | t.lv <= 0 ->
    let ev top = fmax 0.0 (runFn8 evalV w p (-99) (-99) t.x t.z top 0)
    in (((((0.0 + ev 1) + ev 2) + ev 3) + ev 4) + ev 5 + ev 6) / 6.0
  _ -> 0.0

-- 置いたときの価値：置くと上の目は変わらないので、そのまま見積もれる
placeValue :: World -> Params -> Maybe Target -> Int -> Number
placeValue w p mt top = case mt of
  Just t | t.lv <= 0 -> fmax 0.0 (runFn8 evalV w p (-99) (-99) t.x t.z top 0)
  _ -> 0.0

-- 持っているサイコロを投げるか置くか（見込みを比べて良い方。どちらも点にならないときは、たいてい投げて時々置く）
throwMove :: World -> Creature -> Params -> Die -> AI (Maybe Move)
throwMove w _ p held = do
  r1 <- loop throwOne { best: Nothing, bv: -1.0 } 0
  r2 <- loop placeOne r1 0
  pure r2.best
  where
  -- 4つの向きを順に試す
  loop f acc dir = if dir > 3 then pure acc else f acc dir >>= \a -> loop f a (dir + 1)
  -- 高く積む所は少し減点
  lvPen t = if t.lv > 0 then 1.0 else 0.0
  throwOne acc dir = case w.throwTarget dir of
    Nothing -> pure acc
    Just t -> do
      r <- random
      -- 同じ価値の向きが偏らないように乱数を少し足し、高く積む向きは減点する
      let v = throwValue w p (Just t) + r * 0.5 - lvPen t
      pure if v > acc.bv then { best: Just { dir, mode: "grab", dist: Just 1 }, bv: v } else acc
  placeOne acc dir = case w.placeTarget dir of
    Nothing -> pure acc
    Just t -> do
      let pv = placeValue w p (Just t) held.top
      bonus <-
        if pv > 0.0 then pure 0.6
        else (\r -> if r < 0.3 then 0.8 else -1.0) <$> random
      r <- random
      let v = pv + bonus + r * 0.5 - lvPen t
      pure if v > acc.bv then { best: Just { dir, mode: "place", dist: Just 1 }, bv: v } else acc

-- 隣のサイコロを持ち上げるか。持ち上げるのは、消せる見込みが高いとき（下のサイコロが顔を出して消せる・置いて消せる・
-- 投げると半分ほどの目で消せる）だけ。狙いの無い持ち上げや、運まかせで1つの目だけが消せる投げは、無駄な手になりやすいのでしない
liftUp :: World -> Creature -> Params -> AI (Maybe Move)
liftUp w c p = case if p.grab && p.grabRate > 0.0 then grabMove w c p else Nothing of
  Just g | g.score >= 40.0 -> do
    r <- random
    if r < fmin 1.0 (p.grabRate * 3.0) then do
      modifyMind _ { planned = true }
      pure (Just { dir: g.dir, mode: "grab", dist: Just 1 })
    else pure Nothing
  _ -> pure Nothing

-- 持ち上げる候補：下のサイコロが顔を出して消せる・消せそうな所へ投げられるものほど高い
grabMove :: World -> Creature -> Params -> Maybe { dir :: Int, score :: Number }
grabMove w _ p = foldl pick Nothing dirs4
  where
  pick best dir = case w.grabbable dir of
    Nothing -> best
    Just d ->
      let
        -- どけると出てくる、床の段のサイコロの点
        under =
          if d.lv > 0 then case A.index (runFn2 w.colAt d.x d.z) (d.lv - 1) of
            Just lower | lower.lv == 0 && isNormal lower -> fmax 0.0 (runFn8 evalV w p lower.x lower.z lower.x lower.z lower.top 0) * 0.8
            _ -> 0.0
          else 0.0
        -- 投げる・置く先の、いちばんよい点
        tv = foldl (\acc td ->
          let
            a1 = case w.throwTarget td of
              Just t | not (t.x == d.x && t.z == d.z) -> fmax acc (throwValue w p (Just t))
              _ -> acc
          in case w.placeTarget td of
              Just q | not (q.x == d.x && q.z == d.z) -> fmax a1 (placeValue w p (Just q) d.top)
              _ -> a1) 0.0 dirs4
        score = under + tv
      in
        -- 消えそうな手を自分で崩さない
        if d.lv == 0 && runFn8 evalV w p d.x d.z d.x d.z d.top 0 > 30.0 then best
        else case best of
          Just b | not (score > b.score) -> best
          _ -> Just { dir, score }
