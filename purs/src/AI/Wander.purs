-- 狙いの無い手：気まぐれと、うろつき
module AI.Wander
  ( whim
  , explore
  ) where

import Prelude

import Data.Array as A
import Data.Function.Uncurried (runFn2)
import Data.Int (toNumber)
import Data.Maybe (Maybe(..), fromMaybe, isJust, isNothing, maybe)
import Data.Tuple (Tuple(..))
import AI.Memory (backPenalty)
import AI.Monad (AI, getMind, modifyStats, pickIndex, random)
import AI.Moves (flipCands, pushDirs)
import AI.Types (Creature, Die, Move, Params, World)
import AI.Util (around3, blocked, dx, dz, infinity, isNormal)

-- 気まぐれ：設定で選んだ動きの中から、でたらめに1つ選ぶ
whim :: World -> Creature -> Maybe Die -> Params -> AI (Maybe Move)
whim w c here p = do
  g1 <- if p.randWalk then (\mv -> maybe [] (\x -> [ [ x ] ]) mv) <$> explore w c here else pure []
  let
    sc = runFn2 w.surface c.x c.z
    -- 1マスジャンプ（a）と、サイコロの上からの2マスジャンプ（b）のうち、届く高さのもの
    jumps = do
      dir <- A.range 0 3
      let
        x1 = c.x + dx dir
        z1 = c.z + dz dir
        x2 = c.x + dx dir * 2
        z2 = c.z + dz dir * 2
        a = if not (blocked w x1 z1) && runFn2 w.surface x1 z1 - sc <= w.jumpH then [ { dir, mode: "jump", dist: Just 1 } ] else []
        b = if isJust here && not (blocked w x2 z2) && runFn2 w.surface x2 z2 - sc <= w.climbH then [ { dir, mode: "jump", dist: Just 2 } ] else []
      a <> b
    -- 床にいる時だけ：端まで滑らせる／1マスだけ押す
    pushes = if isNothing here then A.concatMap (\dir -> [ { dir, mode: "special", dist: Nothing }, { dir, mode: "flip", dist: Just 1 } ]) (pushDirs w c.x c.z) else []
    fl = flipCands w c here [ 1, 2 ]
    groups = g1 <> nonEmpty p.randJump jumps <> nonEmpty p.randPush pushes <> nonEmpty p.randFlip fl
  if A.null groups then explore w c here
  else do
    -- 動きの種類を1つ選び、その中から手を1つ選ぶ（手の多い種類にかたよらない）
    gi <- pickIndex (A.length groups)
    let g = fromMaybe [] (A.index groups gi)
    i <- pickIndex (A.length g)
    pure (A.index g i)
  where
  -- 許されていて、できる手がある種類だけを残す
  nonEmpty on a = if on && not (A.null a) then [ a ] else []

-- 良い手がないとき：まだ行っていない方へ。サイコロが多い方へ転がしたり歩いたりして状況を変える
explore :: World -> Creature -> Maybe Die -> AI (Maybe Move)
explore w c here = do
  modifyStats \st -> st { explore = st.explore + 1 }
  m <- getMind
  let
    -- まわりのサイコロの数
    density x z = A.length (A.filter (\(Tuple ddx ddz) -> isJust (runFn2 w.at (x + ddx) (z + ddz))) around3)
    go dir acc
      | dir > 3 = pure acc.best
      | otherwise =
          let
            nx = c.x + dx dir
            nz = c.z + dz dir
            there = runFn2 w.at nx nz
          in
            if blocked w nx nz || (isJust there && runFn2 w.surface nx nz - runFn2 w.surface c.x c.z > w.climbH) then go (dir + 1) acc
            else do
              -- 点を付ける：乱数を元に、通ったばかりのマスは減点し、サイコロの多い所・動ける所を加点する
              r <- random
              let s0 = r * 4.0 - backPenalty m nx nz * 1.5
              let
                res = case here, there of
                  Just hd, Nothing ->
                    if hd.state == "sinking" || hd.state == "rising" then Just { s: s0 - 1.0, mode: "special" }
                    else if not (isNormal hd) then Nothing
                    else Just { s: s0 + (2.0 + toNumber (density nx nz) * 0.15), mode: "normal" }
                  -- そのほか（床を歩く・サイコロへ乗る・登る）
                  _, _ ->
                    let s1 = s0 + toNumber (density nx nz) * 0.2
                    in Just { s: if maybe false (\t -> t.state == "rising" && t.h < 0.85) there then s1 - 6.0 else s1, mode: "normal" }
              case res of
                Just o | o.s > acc.bestS -> go (dir + 1) { bestS: o.s, best: Just { dir, mode: o.mode, dist: Nothing } }
                _ -> go (dir + 1) acc
  go 0 { bestS: -infinity, best: Nothing }
