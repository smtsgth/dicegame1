-- 手を決める：気まぐれ → 乗っているサイコロを動かす → 床の上の手
module AI.Decide
  ( decide
  ) where

import Prelude

import Data.Array as A
import Data.Foldable (any, foldl)
import Data.Function.Uncurried (runFn2)
import Data.Int (floor, toNumber)
import Data.List (List)
import Data.Maybe (Maybe(..), isNothing, maybe)
import AI.Floor (floorMove)
import AI.Memory (backPenalty, visits)
import AI.Monad (AI, getMind, modifyMind, random)
import AI.Reach (Node, isDense, reachable)
import AI.Search (searchBest)
import AI.Types (Creature, Die, Mind, Move, Params, World)
import AI.Util (blocked, dirs4, dx, dz, imax, infinity, maybeNormal)
import AI.Wander (explore, whim)

-- 手を決める：気まぐれ → 乗っているサイコロを動かす → 床の上の手
decide :: World -> Creature -> Params -> AI (Maybe Move)
decide w c p = do
  modifyMind _ { planned = false }
  m <- getMind
  -- 気まぐれ：一度出ると「気まぐれが続く手数」だけ続けてでたらめに動く
  if m.whimLeft > 0 then do
    modifyMind _ { whimLeft = m.whimLeft - 1 }
    whim w c here p
  else do
    -- 割合 randomness で気まぐれが始まる。そうでなければ、床の上か、サイコロの上かで考え方を分ける
    wh <- if p.whimBurst > 0.0 then (_ < p.randomness) <$> random else pure false
    if wh then do
      modifyMind _ { whimLeft = imax 0 (floor p.whimBurst - 1) }
      whim w c here p
    else case here of
      Nothing -> floorMove w c p
      Just hd -> onDice m hd
  where
  here = runFn2 w.at c.x c.z
  onDice m hd = do
    let
      -- 歩いて行けるサイコロを近い順に並べたもの
      nodes = reachable w c p
      -- いちばん価値の高い手を探す。見つからなければ stuck（手詰まりの時の動き）
      dense = isDense w c
      found = searchBest w p m nodes dense
    case found of
      Just best -> do
        modifyMind _ { target = Just best.target, planned = true }
        pure (Just { dir: best.dir, mode: best.mode, dist: best.dist })
      Nothing -> do
        modifyMind _ { target = Nothing }
        stuck w c p m hd nodes dense

-- 役に立つ手が無いとき：空いたマスの近くへ行く → サイコロごと跳んでマスを空ける → 沈むサイコロから逃げる → うろつく
-- hd：乗っているサイコロ、nodes：歩いて行けるサイコロ、dense：周りが混んでいるか
stuck :: World -> Creature -> Params -> Mind -> Die -> List Node -> Boolean -> AI (Maybe Move)
stuck w c p m hd nodes dense = do
  let
    -- holeNext：隣に空きマスがある1段のサイコロか。混んでいる時は、そういう場所のうち近くて通っていない所へ向かう
    holeNext x z = runFn2 w.height x z == 1 && any (\d -> freeCell (x + dx d) (z + dz d)) dirs4
    freeCell nx nz = runFn2 w.inBounds nx nz && isNothing (runFn2 w.at nx nz) && not (runFn2 w.creatureAt nx nz)
    goal =
      if dense && hd.state == "normal" then
        (foldl (\acc nd -> case nd.first of
          Just f | nd.dist /= 0 && holeNext nd.x nd.z && maybeNormal (runFn2 w.at nd.x nd.z) ->
            let s = toNumber nd.dist + toNumber (visits m nd.x nd.z * 3) + backPenalty m f.x f.z * 0.3
            in if s < acc.gs then { gs: s, goal: Just f } else acc
          _ -> acc) { gs: infinity, goal: Nothing } nodes).goal
      else Nothing
  case goal of
    Just f -> pure (Just { dir: f.dir, mode: f.mode, dist: f.dist })
    Nothing -> do
      -- 近くに空いたマスが無い：サイコロごと隣へ跳んで積み、マスを空ける
      fb <-
        -- サイコロごと跳ぶのは、混んでいて・床の1段目にいて・近くに空きが無い時だけ
        if dense && hd.state == "normal" && p.flip && hd.lv == 0 && runFn2 w.height c.x c.z == 1 && not (any (\nd -> holeNext nd.x nd.z) nodes) then
          flipToFree w c m
        else pure Nothing
      case fb of
        Just mv -> pure (Just mv)
        Nothing ->
          if hd.state == "sinking" then
            case A.find (\d -> let nx = c.x + dx d
                                   nz = c.z + dz d
                               in not (blocked w nx nz) && maybe false (\t -> t.state /= "sinking") (runFn2 w.at nx nz)) dirs4 of
              Just d -> pure (Just { dir: d, mode: "normal", dist: Nothing })
              Nothing -> explore w c (Just hd)
          else explore w c (Just hd)

-- 隣の1段のサイコロの上へ、サイコロごと跳んで積み、今のマスを空ける
flipToFree :: World -> Creature -> Mind -> AI (Maybe Move)
flipToFree w c m = go 0 { fs: infinity, fb: Nothing }
  where
  go dir acc
    | dir > 3 = pure acc.fb
    | otherwise =
        let
          tx = c.x + dx dir
          tz = c.z + dz dir
          th = runFn2 w.height tx tz
        in
          if not (runFn2 w.inBounds tx tz) || runFn2 w.creatureAt tx tz || th /= 1 || th >= w.maxStack || not (maybeNormal (runFn2 w.at tx tz)) then go (dir + 1) acc
          else do
            r <- random
            let s = r + toNumber (visits m tx tz)
            go (dir + 1) (if s < acc.fs then { fs: s, fb: Just { dir, mode: "flip", dist: Just 1 } } else acc)
