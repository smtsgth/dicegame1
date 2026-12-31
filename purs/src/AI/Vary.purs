-- 決めた手の言い替え：跳ぶ・押す・サイコロごとジャンプを、性格の頻度で混ぜる
module AI.Vary
  ( vary
  ) where

import Prelude

import Data.Array as A
import Data.Foldable (any)
import Data.Function.Uncurried (runFn2)
import Data.Maybe (Maybe(..), isJust, isNothing)
import AI.Monad (AI, chance, getMind)
import AI.Moves (canPush, flipCands, slideMode)
import AI.Types (Creature, Die, Move, Params, World)
import AI.Util (dx, dz, isNormal)

-- 決めた手 mv を、好みの頻度で順に言い替える：2マス先へ跳ぶ → 1マス跳ぶ → 押す → サイコロごと。here0：いま乗っているサイコロ
vary :: World -> Creature -> Params -> Maybe Die -> Move -> AI Move
vary w c p here0 mv0 = do
  mv1 <- jumpOrFlip w c p here0 mv0
  mv2 <- jumpInstead w c p here0 mv1
  mv3 <- pushInstead w c p here0 mv2
  mv <- flipInstead w c p here0 mv3
  -- サイコロを持っている間は、サイコロごとジャンプ・押し飛ばしはできないので歩く
  pure if isJust c.held && (mv.mode == "flip" || (mv.mode == "special" && isNothing here0)) then mv { mode = "normal", dist = Just 2 } else mv

-- 2マス跳び越し・歩く代わりにサイコロごと跳ぶ・2マス先への跳び転がし
jumpOrFlip :: World -> Creature -> Params -> Maybe Die -> Move -> AI Move
jumpOrFlip w c p here0 mv = case here0 of
  Nothing -> pure mv
  Just here -> do
    m <- getMind
    let
      tx = c.x + dx mv.dir
      tz = c.z + dz mv.dir
      -- 歩いてほかのサイコロへ移る手か／転がす手か
      walkOnDice = mv.mode == "normal" && runFn2 w.inBounds tx tz && runFn2 w.height tx tz > here.lv
      rolls = mv.mode == "normal" && runFn2 w.inBounds tx tz && runFn2 w.height tx tz <= here.lv
    a <- if walkOnDice || mv.mode == "special" then chance p.jumpFar else pure false
    if a then do
      -- 2マス先に降りられる（生き物がいない・登れる高さ）時だけ、2マス跳びに置きかえる
      let
        jx = c.x + dx mv.dir * 2
        jz = c.z + dz mv.dir * 2
      pure if runFn2 w.inBounds jx jz && not (runFn2 w.creatureAt jx jz) && runFn2 w.surface jx jz - runFn2 w.surface c.x c.z <= w.climbH then mv { mode = "jump", dist = Just 2 } else mv
    else do
      b <- if walkOnDice then chance p.flipWalk else pure false
      if b then pure if any (\f -> f.dir == mv.dir) (flipCands w c here0 [ 1 ]) then mv { mode = "flip", dist = Just 1 } else mv
      else do
        d <- if rolls && not m.planned then chance p.flipFar else pure false
        pure if d && any (\f -> f.dir == mv.dir) (flipCands w c here0 [ 2 ]) then mv { mode = "flip", dist = Just 2 } else mv

-- 歩いて移る手を、設定の頻度で1マスジャンプに置きかえる
jumpInstead :: World -> Creature -> Params -> Maybe Die -> Move -> AI Move
jumpInstead w c p here0 mv = do
  go <- chance p.jump1
  if not go then pure mv
  else do
    let
      tx = c.x + dx mv.dir
      tz = c.z + dz mv.dir
      walking = case here0 of
        Just here -> mv.mode == "special" || (mv.mode == "normal" && runFn2 w.height tx tz > here.lv)
        Nothing -> mv.mode == "normal"
    pure if walking && runFn2 w.inBounds tx tz && runFn2 w.surface tx tz - runFn2 w.surface c.x c.z <= w.jumpH then mv { mode = "jump", dist = Just 1 } else mv

-- 床の上では、設定の頻度で隣のサイコロ（押せる段数までの列）を押し飛ばす
pushInstead :: World -> Creature -> Params -> Maybe Die -> Move -> AI Move
pushInstead w c p here0 mv =
  if isJust here0 then pure mv
  else do
    go <- chance p.push1
    if not go then pure mv
    else case A.find (canPush w c.x c.z) [ mv.dir, 0, 1, 2, 3 ] of
      Just dir -> do
        mode <- slideMode p
        pure mv { dir = dir, mode = mode, dist = Just 1 }
      Nothing -> pure mv

-- 転がす手を、設定の頻度でサイコロごとジャンプ（1マス隣）に置きかえる
flipInstead :: World -> Creature -> Params -> Maybe Die -> Move -> AI Move
flipInstead w c p here0 mv = do
  m <- getMind
  go <- if mv.mode == "normal" && not m.planned then chance p.flip1 else pure false
  if not go then pure mv
  else case here0 of
    -- 隣が空か止まったサイコロで、今より高くならず積める段数の内の時だけ、置きかえる
    Just here | isNormal here ->
      let
        tx = c.x + dx mv.dir
        tz = c.z + dz mv.dir
        th = runFn2 w.height tx tz
        okT = case runFn2 w.at tx tz of
          Nothing -> true
          Just tt -> isNormal tt
      in pure if runFn2 w.inBounds tx tz && not (runFn2 w.creatureAt tx tz) && th <= here.lv && th < w.maxStack && okT then mv { mode = "flip", dist = Just 1 } else mv
    _ -> pure mv
