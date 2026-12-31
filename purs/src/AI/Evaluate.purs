-- 着いた所の良さの評価：そろうか・連鎖が繋がるか・動いた後の空きへ転がし込めるか
module AI.Evaluate
  ( evalV
  , evaluateS
  , vacateVals
  , vacatePick
  ) where

import Prelude

import Data.Array as A
import Scratch as Scratch
import FastArray as F
import Data.Function.Uncurried (Fn3, Fn5, Fn8, Fn9, mkFn3, mkFn5, mkFn8, mkFn9, runFn1, runFn2, runFn3, runFn9)
import Data.Int (toNumber)
import Data.Int.Bits (shr, (.&.))
import Data.Lazy (force)
import Data.List (List(..), (:))
import Data.Maybe (Maybe(..))
import Data.Nullable (Nullable, null)
import AI.Types (Die, Params, World)
import AI.Util (chainOr1, dx, dz, fmax, fmin, iabs, imax, nearOffsets, rollFaces)

-- 価値だけ（引数をまとめて受け取る形。runFn8 で呼ぶ）
evalV :: Fn8 World Params Int Int Int Int Int Int Number
evalV = mkFn8 \w p ex ez x z top landLv -> (runFn9 evaluateS w p ex ez x z top landLv 1).v

-- evalV の手数つき
evalVS :: Fn9 World Params Int Int Int Int Int Int Int Number
evalVS = mkFn9 \w p ex ez x z top landLv steps -> (runFn9 evaluateS w p ex ez x z top landLv steps).v

-- 評価で使う盤面の見方（元の位置 (ex,ez) と行き先 (x,z) は空いているものとして見る）
-- fs：塊を数えるときの印の番号（Scratch.floodBegin）
-- need：着くまでに沈む分。沈んでいるサイコロは、高さ（残り）がこれより大きいものだけ繋がる（着く前に沈みきるものは追いかけない）
type EvEnv = { w :: World, ex :: Int, ez :: Int, x :: Int, z :: Int, top :: Int, fs :: Int, need :: Number }

-- 無ければ null（Maybe を作らない。F.nonNull で確かめてから F.unNull で取り出す）
atE :: Fn3 EvEnv Int Int (Nullable Die)
atE = mkFn3 \e ax az ->
  if (ax == e.ex && az == e.ez) || (ax == e.x && az == e.z) then null
  else
    let n = e.w.size
    in if ax >= 0 && az >= 0 && ax < n && az < n then runFn2 F.ixAny e.w.cellsA (az * n + ax) else null

-- 沈んでいる所（動いていない・一番下）
sinkingAt :: Fn3 EvEnv Int Int Boolean
sinkingAt = mkFn3 \e ax az ->
  let m = runFn3 atE e ax az
  in F.nonNull m && (let n = F.unNull m in n.lv == 0 && n.state == "sinking" && not n.anim && n.h > e.need)

-- 位置 (x,z) に上面 top のサイコロ（元は (ex,ez) の位置）が来たときの価値 v と、沈んでいる所へ繋ぐ（連鎖）手か sinking。
-- landLv：着地する段（1以上＝積んだサイコロは消えないので価値なし）
-- steps：今から何手目にそこへ着くか（着く前に沈みきってしまうサイコロには繋がらないものとして見る）
evaluateS :: Fn9 World Params Int Int Int Int Int Int Int { v :: Number, sinking :: Boolean }
evaluateS = mkFn9 \w p ex ez x z top landLv steps ->
  if landLv > 0 then { v: -1.0, sinking: false }
  else
    let e = { w, ex, ez, x, z, top, fs: runFn1 Scratch.floodBegin (w.size * w.size), need: toNumber steps * w.sinkPerMove }
    in
      if top == 1 then
        -- 1の目を沈んでいる所へ繋ぐ（ワンボーナス）
        let
          hit = p.oneLove > 0.0 && (runFn3 sinkingAt e x (z - 1) || runFn3 sinkingAt e (x + 1) z || runFn3 sinkingAt e x (z + 1) || runFn3 sinkingAt e (x - 1) z)
        in if hit then { v: 40.0 * p.oneLove, sinking: true } else { v: -1.0, sinking: false }
      else
        -- 2〜6の目：つながる組を調べ、連鎖 → そろう → まだ足りない、の順に点を付ける
        let
          flood = floodGo e Nil x z 0 1 false 0
          count = toNumber flood.count
          topN = toNumber top
        in
          if flood.sinking then
            -- 連鎖につながる（いちばん高い点）
            let
              v0 = 60.0 + (60.0 + topN * 4.0 + count * 3.0) * p.chainLove
              lng = p.chainLong
              v2 = if lng > 0.0 then v0 + (toNumber flood.chain * 12.0 + (if flood.count == 1 then 20.0 else 0.0)) * lng else v0
              big = p.bigLove
              v3 = if big > 0.0 then fmax (v2 + (topN - 3.5) * (16.0 + count * 2.0) * big) (fmin v2 61.0) else v2
            in { v: v3, sinking: true }
          -- 目の数だけそろって消える
          else if flood.count >= top then
            let big = p.bigLove
            in { v: 70.0 + topN * count * 2.0 + (if big > 0.0 then (topN - 3.5) * 6.0 * big else 0.0), sinking: false }
          else
            -- まだ足りない：そろい具合だけの点。65 点を上限にして、消える手より下にする
            let
              prep0 = ((count - 1.0) / topN * 18.0 + (if flood.count > 1 then 2.0 else 0.0)) * p.setup
              lng = p.chainLong
              prep = if lng > 0.0 then prep0 + nearSinking e * lng else prep0
            in { v: fmin 65.0 prep, sinking: false }

-- そろい判定の対象か（床の段で、止まっているか沈んでいる途中）
evOk :: Die -> Boolean
evOk d = not d.anim && d.lv == 0 && (d.state == "normal" || d.state == "sinking")

-- 同じ目でつながった塊を数える（沈んでいるものがあれば連鎖）
-- (cx,cz) の4方向を dir の順に見て、同じ目なら stack に積む。見終えたら stack の上から次のマスへ
-- stack のマスは x * 1024 + z の1つの整数（盤面の中のマスだけ積むので、どちらも 0 以上 1024 未満）
floodGo :: EvEnv -> List Int -> Int -> Int -> Int -> Int -> Boolean -> Int -> { count :: Int, sinking :: Boolean, chain :: Int }
floodGo e stack cx cz dir count sinking chain
  | dir > 3 = case stack of
      Nil -> { count, sinking, chain }
      a : rest -> floodGo e rest (a `shr` 10) (a .&. 1023) 0 count sinking chain
  | otherwise =
      let
        nx = cx + dx dir
        nz = cz + dz dir
      in
        -- 先に同じ目のサイコロか見て、そうなら調べ済みか見る（調べ済みでなければ印を付ける）
        -- 始めのマス (x,z) は atE が空きとして見るので、印が無くても数え直さない
        let
          m = runFn3 atE e nx nz
        in
          if F.nonNull m && (let n = F.unNull m in evOk n && n.top == e.top && (n.state /= "sinking" || n.h > e.need)) && not (runFn2 Scratch.floodTestSet (nz * e.w.size + nx) e.fs) then
            let
              n = F.unNull m
              stack' = (nx * 1024 + nz) : stack
            in
              if n.state == "sinking" then floodGo e stack' cx cz (dir + 1) count true (imax chain (chainOr1 n))
              else floodGo e stack' cx cz (dir + 1) (count + 1) sinking chain
          else floodGo e stack cx cz (dir + 1) count sinking chain

-- 長連鎖狙い：同じ目で沈んでいる所（連鎖中）の近くへ寄せておく
-- 同じ目で沈みかけのサイコロが少ないときはそれだけを、多いときは周りの距離 2〜3 のマス（24マス）を見る（結果は同じ）
nearSinking :: EvEnv -> Number
nearSinking e =
  if e.top < 0 || e.top > 6 then nearCells e 0 0.0
  else
    -- 沈んでいるものが少なければその一覧を、多ければまわりのマスを見る（速い方を選ぶ）
    let ss = runFn2 F.ixAny (force e.w.sinkers) e.top
    in if A.length ss <= 24 then nearSinkers e ss 0 0.0 else nearCells e 0 0.0

-- 一覧から、いちばんよいもの
nearSinkers :: EvEnv -> Array Die -> Int -> Number -> Number
nearSinkers e ss i b =
  if i >= A.length ss then b
  else nearSinkers e ss (i + 1) (runFn3 nearBest e b (runFn2 F.ixAny ss i))

-- まわりのマスから、いちばんよいもの
nearCells :: EvEnv -> Int -> Number -> Number
nearCells e i b =
  if i >= A.length nearOffsets then b
  else
    let
      o = runFn2 F.ixAny nearOffsets i
      m = runFn3 atE e (e.x + o.ddx) (e.z + o.ddz)
    in nearCells e (i + 1) if F.nonNull m && (let n = F.unNull m in n.lv == 0 && n.state == "sinking" && n.h > 0.3 && n.h > e.need) then runFn3 nearBest e b (F.unNull m) else b

-- 沈んでいる n までの距離が 2〜3 マスで、着くまで残っていれば点を付ける
nearBest :: Fn3 EvEnv Number Die Number
nearBest = mkFn3 \e b n ->
  let
    dist = iabs (n.x - e.x) + iabs (n.z - e.z)
  in
    if dist < 2 || dist > 3 || n.top /= e.top || (n.x == e.ex && n.z == e.ez) || n.h <= e.need then b
    else fmax b ((10.0 + toNumber (chainOr1 n) * 3.0) / toNumber (dist - 1))

-- サイコロが (ox,oz) から (tx,tz) へ動いて空いたマスへ、隣のサイコロを転がし込むと消せるか（2手先の読み）
-- 4方向それぞれの価値を先にまとめて調べておく（同じサイコロについては1回だけ。JS 版の memo と同じ）
vacateVals :: World -> Params -> Int -> Int -> Array Number
vacateVals w p ox oz = map val [ 0, 1, 2, 3 ]
  where
  val dir =
    let
      nx = ox + dx dir
      nz = oz + dz dir
    in
      if not (runFn2 w.inBounds nx nz) || runFn2 w.height nx nz /= 1 then 0.0
      else case runFn2 w.at nx nz of
        Just n | n.state == "normal" && not n.anim && n.h >= 1.0 ->
          -- 向きごと：隣が止まった1段のサイコロなら、空いたマスへ転がした時の上の目で価値を求め、30 を超える（消せる）時だけ残す
          let v = runFn9 evalVS w p n.x n.z ox oz (runFn2 rollFaces n.faces ((dir + 2) `mod` 4)).t 0 2
          in if v > 30.0 then v else 0.0
        _ -> 0.0

-- vacateVals の結果から、(tx,tz)（サイコロが動いた先）以外の方向で一番良い価値
vacatePick :: Fn5 (Array Number) Int Int Int Int Number
vacatePick = mkFn5 \vals ox oz tx tz -> vacateGo vals (tx - ox) (tz - oz) 0 0.0

-- (ddx,ddz)：動いた先の向き（その向きは選ばない）
vacateGo :: Array Number -> Int -> Int -> Int -> Number -> Number
vacateGo vals ddx ddz dir b
  | dir > 3 = b
  | otherwise =
      let v = runFn2 F.ixAny vals dir
      in vacateGo vals ddx ddz (dir + 1) (if v > b && not (dx dir == ddx && dz dir == ddz) then v else b)
