-- 歩いて（跳んで）行けるサイコロを探す・周りが混んでいるかを見る
module AI.Reach
  ( First
  , Node
  , isDense
  , reachable
  ) where

import Prelude

import Scratch as Scratch
import FastArray as F
import Data.Function.Uncurried (runFn2, runFn3, runFn4)
import Data.Int (toNumber)
import Control.Monad.ST as ST
import Data.List (List(..), (:))
import Data.List as L
import Data.Maybe (Maybe(..))
import AI.Types (Creature, Params, World)
import AI.Util (dx, dz, fmin, imax, surfaceOf)

type First = { dir :: Int, mode :: String, dist :: Maybe Int, x :: Int, z :: Int }

type Node = { x :: Int, z :: Int, dist :: Int, first :: Maybe First }

-- 自分の周りが混んでいるか（混んでいるときだけ2手先まで読む）
isDense :: World -> Creature -> Boolean
isDense w c = denseGo w c (-4) (-4) 0 0

-- 周り 9×9 マス（ddz ごとに ddx を -4〜4）の、盤面内のマスの数と、サイコロがあるマスの数
denseGo :: World -> Creature -> Int -> Int -> Int -> Int -> Boolean
denseGo w c ddx ddz cells near
  | ddz > 4 = toNumber near >= toNumber cells * 0.6
  | ddx > 4 = denseGo w c (-4) (ddz + 1) cells near
  | runFn2 w.inBounds (c.x + ddx) (c.z + ddz) = denseGo w c (ddx + 1) ddz (cells + 1) (if F.nonNull (runFn2 F.ixAny w.cellsA ((c.z + ddz) * w.size + c.x + ddx)) then near + 1 else near)
  | otherwise = denseGo w c (ddx + 1) ddz cells near

-- 歩いて（跳んで）行けるサイコロを幅優先で列挙
reachable :: World -> Creature -> Params -> List Node
reachable w c p = ST.run do
  -- 行ったマスの印（作業用の配列を使い回す。印の番号は思考の印と共通で増やす）
  sc <- Scratch.take (imax 1 (w.size * w.size))
  let stamp = sc.stamp0 + 1
  Scratch.setStamp sc.buf stamp
  let
    start = { x: c.x, z: c.z, dist: 0, first: Nothing }
    e = { w, p, buf: sc.buf, stamp, kmax: if p.jump then 8 else 4, maxNodes: 10.0 + fmin p.radius 240.0 * 6.0 }
    -- 始めのマスに印を付けてから探す（引数は呼ぶ前に計算されるので、印が先に付く）
    n0 = if runFn2 w.inBounds c.x c.z then runFn4 Scratch.cellMark sc.buf (c.z * w.size + c.x) stamp 1 else 1
    all = reachGo e start e.kmax (start : Nil) Nil (start : Nil) n0
  -- 見つけた順に（配列にせず、リストのまま使う）
  pure (L.reverse all)

-- 跳べるときの動き方 k（0〜7）の向きと歩数
jumpDir :: Array Int
jumpDir = [ 0, 0, 1, 1, 2, 2, 3, 3 ]

-- 調べる動き 0〜7 の歩幅（歩く 1・跳ぶ 2）
jumpStep :: Array Int
jumpStep = [ 1, 2, 1, 2, 1, 2, 1, 2 ]

type ReachEnv = { w :: World, p :: Params, buf :: Scratch.Buf, stamp :: Int, kmax :: Int, maxNodes :: Number }

-- nd を k 番目の動き方から広げる（k が kmax なら次のマスへ）。front / back：待ち行列（back は逆順）。all：見つけた順の逆。n：見つけた数
-- 動き方 k：跳べるときは 向き k/2・k が偶数なら1マス、奇数なら2マス。跳べないときは 向き k・1マス
-- 行ける所を近い順に調べる。front がこれから見る所、back が次に見る所（後で裏返して使う）
reachGo :: ReachEnv -> Node -> Int -> List Node -> List Node -> List Node -> Int -> List Node
reachGo e nd k front back all n
  | k >= e.kmax =
      if toNumber n >= e.maxNodes then all
      else case front of
        next : rest ->
          -- 歩数 radius より先へは広げない
          if toNumber next.dist < e.p.radius then reachGo e next 0 rest back all n
          else reachGo e next e.kmax rest back all n
        Nil -> case back of
          Nil -> all
          _ -> reachGo e nd e.kmax (L.reverse back) Nil all n
  | otherwise =
      let
        -- kmax が 8 の時は跳ぶ手も含む（jumpDir・jumpStep で向きと歩数を引く）。4 の時は隣へ歩くだけ
        w = e.w
        dir = if e.kmax == 8 then runFn2 F.ix jumpDir k else k
        step = if e.kmax == 8 then runFn2 F.ix jumpStep k else 1
        nx = nd.x + dx dir * step
        nz = nd.z + dz dir * step
        i = nz * w.size + nx
      in
        if not (nx >= 0 && nz >= 0 && nx < w.size && nz < w.size) || runFn2 F.ixAny w.occA i || runFn3 Scratch.cellHas e.buf i e.stamp then reachGo e nd (k + 1) front back all n
        else
          let
            md = runFn2 F.ixAny w.cellsA i
          in
            -- 湧き始め・沈みかけのサイコロには乗らない
            if not (F.nonNull md && (let d = F.unNull md in not (d.h < 0.35 || (d.state == "rising" && d.h < 0.85)))) then reachGo e nd (k + 1) front back all n
            else
            let
              rise = surfaceOf md - runFn2 w.surface nd.x nd.z
              hi = step == 1 && rise > w.climbH
            in
              if rise > w.climbH && not (hi && e.p.jump && rise <= w.jumpH) then reachGo e nd (k + 1) front back all n
              -- 跳び越すマス（nd と行き先の間なので盤面の中）
              else if step == 2 && F.nonNull (runFn2 F.ixAny w.cellsA ((nd.z + dz dir) * w.size + nd.x + dx dir)) then reachGo e nd (k + 1) front back all n
              else
                let
                  down = step == 1 && runFn2 F.ixAny w.heightsA i < runFn2 w.height nd.x nd.z
                  -- 最初の1歩（決まっていればそのまま使う。Just を作り直さない）
                  first = case nd.first of
                    Just _ -> nd.first
                    Nothing -> Just { dir, mode: if step == 2 || hi then "jump" else if down then "special" else "normal", dist: Just (if hi then 1 else 2), x: nx, z: nz }
                  nn = { x: nx, z: nz, dist: nd.dist + step, first }
                in
                  reachGo e nd (k + 1) front (nn : back) (nn : all) (runFn4 Scratch.cellMark e.buf i e.stamp (n + 1))
