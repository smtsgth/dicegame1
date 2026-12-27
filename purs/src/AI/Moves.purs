-- できる手の一覧：押し飛ばし・サイコロごとジャンプ
module AI.Moves
  ( canPush
  , pushDirs
  , flipCands
  , slideMode
  ) where

import Prelude

import Data.Array as A
import Data.Function.Uncurried (runFn2)
import Data.Maybe (Maybe(..), isNothing)
import AI.Monad (AI, random)
import AI.Types (Creature, Die, Move, Params, World)
import AI.Util (dirs4, dx, dz, isNormal, maybeNormal)

-- (x,z) に立ったとき、その向きの列を押し飛ばせるか（押せる段数まで・後ろが空いている）
canPush :: World -> Int -> Int -> Int -> Boolean
canPush w px pz dir =
  let
    x = px + dx dir
    z = pz + dz dir
    h = runFn2 w.height x z
    bx = x + dx dir
    bz = z + dz dir
  in
    -- 列の段数（盤面の外は 0）で先に見て、列のサイコロを読むのは最後（JS から受け取るので手間がかかる）
    h > 0 && h <= w.pushMax && not (runFn2 w.creatureAt x z)
      && runFn2 w.inBounds bx bz && isNothing (runFn2 w.at bx bz) && not (runFn2 w.creatureAt bx bz)
      && A.all isNormal (runFn2 w.colAt x z)

-- 押せるサイコロのある向き
pushDirs :: World -> Int -> Int -> Array Int
pushDirs w px pz = A.filter (canPush w px pz) dirs4

-- 今乗っているサイコロごと跳べる手
flipCands :: World -> Creature -> Maybe Die -> Array Int -> Array Move
flipCands w c mhere dists = case mhere of
  Just here | isNormal here -> do
    dir <- A.range 0 3
    dist <- dists
    let
      tx = c.x + dx dir * dist
      tz = c.z + dz dir * dist
      th = runFn2 w.height tx tz
    if not (runFn2 w.inBounds tx tz) || runFn2 w.creatureAt tx tz then []
    else if th > 0 && (th >= w.maxStack || th > here.lv + 1 || not (maybeNormal (runFn2 w.at tx tz))) then []
    else [ { dir, mode: "flip", dist: Just dist } ]
  _ -> []

-- 端まで滑らせるか、1マスだけ押すか
slideMode :: Params -> AI String
slideMode p = (\r -> if r < p.pushSlide then "special" else "flip") <$> random
