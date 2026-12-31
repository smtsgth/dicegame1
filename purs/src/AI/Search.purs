-- 行けるサイコロそれぞれの転がし方と跳び方を調べ、一番良い手を探す（思考の時間の大半はここと Evaluate）
module AI.Search
  ( searchBest
  ) where

import Prelude

import Data.Array as A
import Scratch as Scratch
import FastArray as F
import Data.Foldable (foldl)
import Data.Function.Uncurried (Fn2, Fn3, Fn4, Fn7, mkFn2, mkFn3, mkFn4, mkFn7, runFn2, runFn3, runFn4, runFn5, runFn7, runFn8, runFn9)
import Data.Int (floor, toNumber)
import Data.Int.Bits (shr, (.&.))
import Control.Monad.ST as ST
import Data.Lazy (Lazy, defer, force)
import Data.List (List(..), (:))
import Data.List as L
import Data.Maybe (Maybe(..), fromMaybe)
import AI.Evaluate (evalV, evaluateS, vacatePick, vacateVals)
import AI.Memory (backPenaltyK, histKeys, xzKey)
import AI.Reach (First, Node)
import AI.Types (Die, Faces, Mind, Params, World)
import AI.Util (dx, dz, fmax, fmin, imax, imin, isNormal, maybeNormal)

type Cand = { dir :: Int, mode :: String, dist :: Maybe Int, x :: Int, z :: Int, target :: Int }

type Search = { best :: Maybe Cand, bestV :: Number, budget :: Int, stopped :: Boolean }

-- 記録はいつもこの関数で作る（項目の並びがそろい、同じ形の記録になるので速い）
mkSearch :: Maybe Cand -> Number -> Int -> Boolean -> Search
mkSearch best bestV budget stopped = { best, bestV, budget, stopped }

-- 探索の途中の状態（同じく、いつもこの関数で作る）
type SearchSt = { acc :: Search, stamp :: Int }

-- 探し始めの状態
mkSt :: Search -> Int -> SearchSt
mkSt acc stamp = { acc, stamp }

-- 行けるサイコロそれぞれから、転がし方（とサイコロごとジャンプ）を調べて一番良い手を探す（乱数を使わない）
searchBest :: World -> Params -> Mind -> List Node -> Boolean -> Maybe Cand
searchBest w p m nodes dense = ST.run do
  -- 調べた「場所・向き」の印（seen）。サイコロごとに印の番号（stamp）を変えるので、中身を消さずに使える
  -- 評価の覚え書き（memo / memoV）：同じサイコロについて、同じマス・同じ上の目の評価は同じなので1回だけ計算する（印は seen と同じ stamp）
  -- 配列は思考のたびに作らず使い回す（Scratch。印の番号は前の思考の続きから）
  sc <- Scratch.take (imax 1 (w.size * w.size))
  let
    extra = imax 0 (floor p.depth - 20)
    env = { w, p, m, hk: histKeys m, dense, buf: sc.buf, extra, prev: fromMaybe (-1) (A.last m.hist) }
    r = foldl (\st nd -> runFn3 searchNode env st nd) (mkSt (mkSearch Nothing 0.5 (6000 + extra * 200) false) sc.stamp0) nodes
  Scratch.setStamp sc.buf r.stamp
  pure r.acc.best

-- prev：1つ前にいたマス（xzKey。無ければ -1）。そこへすぐ戻る手は、行ったり来たりになるので控える
type SearchEnv = { w :: World, p :: Params, m :: Mind, hk :: Array Int, dense :: Boolean, buf :: Scratch.Buf, extra :: Int, prev :: Int }

-- 1つ前にいたマスへすぐ戻る手の罰
turnBack :: Int -> Int -> Int -> Number
turnBack prev x z = if prev >= 0 && xzKey x z == prev then 15.0 else 0.0

-- 今までの一番より点が高ければ入れ替える
offer :: Fn4 Number First Int Search Search
offer = mkFn4 \total first target acc -> if total > acc.bestV then mkSearch (Just { dir: first.dir, mode: first.mode, dist: first.dist, x: first.x, z: first.z, target }) total acc.budget acc.stopped else acc

-- 1つの行き先（nd）のサイコロについて調べる
searchNode :: Fn3 SearchEnv SearchSt Node SearchSt
searchNode = mkFn3 \env st nd -> if st.acc.stopped then st else case runFn2 env.w.at nd.x nd.z of
      Just die | isNormal die ->
        let
          w = env.w
          p = env.p
          acc = st.acc
          -- どけると出てくる下のサイコロの点
          under =
            if die.lv > 0 then
              let u0 = fmin 60.0 (4.0 * p.setup)
              in case A.index (runFn2 w.colAt die.x die.z) (die.lv - 1) of
                Just lower | lower.lv == 0 && isNormal lower -> u0 + fmax 0.0 (runFn8 evalV w p lower.x lower.z lower.x lower.z lower.top 0) * 0.8
                _ -> u0
            else 0.0
          isTarget = case env.m.target of
            Just tg -> tg == die.id
            Nothing -> false
          -- 狙っていたサイコロは続けて狙う（手ごとに狙いが変わって行ったり来たりしないように）
          keep = (if isTarget then 30.0 else 0.0) + under
        in
          if acc.budget <= 0 then mkSt (mkSearch acc.best acc.bestV acc.budget true) st.stamp
          else
            let
              vac = defer \_ -> vacateVals w p die.x die.z
              stamp = st.stamp + 1
              rolled = runFn7 rollSearch env stamp nd die keep vac acc
              acc2 = mkSearch rolled.acc.best rolled.acc.bestV (rolled.acc.budget - rolled.used) rolled.acc.stopped
            in mkSt (if p.flip then flips env nd die keep vac acc2 else acc2) stamp
      _ -> st

-- 転がし方を調べるときに変わらないもの
type RollEnv =
  { w :: World, p :: Params, buf :: Scratch.Buf, stamp :: Int, die :: Die, nd :: Node, keep :: Number
  , vac :: Lazy (Array Number), gFirst :: Maybe First, bp0 :: Number, bp1 :: Number, bp2 :: Number, bp3 :: Number
  , cap :: Int, dense :: Boolean, tb0 :: Number, tb1 :: Number, tb2 :: Number, tb3 :: Number }

-- 転がした途中の状態（場所・向き・段・最初の1歩の向き）
type RollS = { x :: Int, z :: Int, o :: Int, lv :: Int, fr :: Int }

-- サイコロの向き o：上・奥・右の目を1つの整数にしたもの（上 * 64 + 奥 * 8 + 右）。サイコロの向かい合う目の和は 7 なので、
-- 残りの3面（下・手前・左）はこの3つから決まる。6面の記録を作らずに転がせる
faceCode :: Faces -> Int
faceCode f = f.t * 64 + f.n * 8 + f.e

-- 向きをまとめた整数から、上の目を取り出す
codeTop :: Int -> Int
codeTop o = o `shr` 6

-- 調べ済みの印の場所（上と奥の目、0〜35）
codeTN :: Int -> Int
codeTN o = ((o `shr` 6) - 1) * 6 + ((o `shr` 3) .&. 7) - 1

-- 向き dir へ転がした後の向き（rollFaces と同じ）
rollCode :: Fn2 Int Int Int
rollCode = mkFn2 \o d ->
  let
    t = o `shr` 6
    n = (o `shr` 3) .&. 7
    e = o .&. 7
  in case d of
    0 -> (7 - n) * 64 + t * 8 + e
    2 -> n * 64 + (7 - t) * 8 + e
    1 -> (7 - e) * 64 + n * 8 + t
    _ -> e * 64 + n * 8 + (7 - t)

-- 転がし方を幅優先で調べる。同じ場所・同じ向きは一度だけ
rollSearch :: Fn7 SearchEnv Int Node Die Number (Lazy (Array Number)) Search { acc :: Search, used :: Int }
rollSearch = mkFn7 \env stamp nd die keep vac acc0 ->
  let
    gFirst = case nd.first of
      Just f | nd.dist > 0 -> Just f
      _ -> Nothing
    -- 戻りの罰（最初の1歩の先で決まる）は、最初の1歩が決まっていればその1つ、無ければ向き4つだけなので先に求める
    bpG = case gFirst of
      Just f -> backPenaltyK env.hk f.x f.z
      Nothing -> 0.0
    tbD fr = case gFirst of
      Just f -> turnBack env.prev f.x f.z
      Nothing -> turnBack env.prev (die.x + dx fr) (die.z + dz fr)
    bpD fr = case gFirst of
      -- tb・bp は向きごとの罰（引き返す・通ったばかり）。調べる前に4方向ぶんを求めておく
      Just _ -> bpG
      Nothing -> backPenaltyK env.hk (die.x + dx fr) (die.z + dz fr)
    e =
      { w: env.w, p: env.p, buf: env.buf, stamp, die, nd, keep, vac, gFirst
      , bp0: bpD 0, bp1: bpD 1, bp2: bpD 2, bp3: bpD 3
      -- cap：このサイコロで調べる状態の数の上限（大きい盤ほど増やすが、残りの予算まで）
      , cap: imin acc0.budget (1500 + env.extra * 50), dense: env.dense
      , tb0: tbD 0, tb1: tbD 1, tb2: tbD 2, tb3: tbD 3 }
    -- 始めの場所・向きに印を付けてから調べる（印を付ける呼び出しの結果を使うため if にしている）
    start = { x: die.x, z: die.z, o: faceCode die.faces, lv: die.lv, fr: -1 } : Nil
    layer0 = if runFn3 Scratch.testSet env.buf ((die.z * env.w.size + die.x) * 36 + (die.faces.t - 1) * 6 + (die.faces.n - 1)) stamp then start else start
  in
    if toNumber 0 < env.p.depth && 0 < e.cap then rollLoop e layer0 0 Nil 0 0 acc0
    else { acc: acc0, used: 0 }

-- layer：今の段で残っている状態（前から順に）、dir：次に見る向き、next：次の段（逆順）
rollLoop :: RollEnv -> List RollS -> Int -> List RollS -> Int -> Int -> Search -> { acc :: Search, used :: Int }
rollLoop e layer dir next depth used acc = case layer of
  Nil ->
    let depth' = depth + 1
    in
      -- 次の手へ進む（深さの設定まで）
      if toNumber depth' < e.p.depth && not (L.null next) && used < e.cap then rollLoop e (L.reverse next) 0 Nil depth' used acc
      else { acc, used }
  s : rest
    | dir > 3 -> rollLoop e rest 0 next depth used acc
    | used >= e.cap -> { acc, used }
    | otherwise ->
        let
          w = e.w
          die = e.die
          nx = s.x + dx dir
          nz = s.z + dz dir
          self = nx == die.x && nz == die.z
          sz = w.size
          ci = nz * sz + nx
        in
          -- 盤面の外・ほかの生き物がいる所へは転がせない（World の配列を直接読む。範囲内か先に見る）
          if not (nx >= 0 && nz >= 0 && nx < sz && nz < sz) || runFn2 F.ixAny w.occA ci then rollLoop e layer (dir + 1) next depth used acc
          else
            let
              hn = runFn2 F.ixAny w.heightsA ci - (if self then 1 else 0)
            in
              if hn > s.lv || (hn > 0 && not self && not (let m = runFn2 F.ixAny w.cellsA ci in F.nonNull m && isNormal (F.unNull m))) then rollLoop e layer (dir + 1) next depth used acc
              else
                let
                  o2 = runFn2 rollCode s.o dir
                  t2 = codeTop o2
                in
                  -- 調べ済みかは上と奥の目だけで分かる
                  if runFn3 Scratch.testSet e.buf (ci * 36 + codeTN o2) e.stamp then rollLoop e layer (dir + 1) next depth used acc
                  else
                    let
                      ei = ci * 6 + (t2 - 1)
                      v =
                        if runFn3 Scratch.memoHas e.buf ei e.stamp then runFn2 Scratch.memoRead e.buf ei
                        -- 手数は 歩く手数 + 転がす回数（覚え書きは初めて着いた時＝いちばん少ない手数の評価）
                        else runFn4 Scratch.memoPut e.buf ei e.stamp (runFn9 evaluateS w e.p die.x die.z nx nz t2 hn (e.nd.dist + depth + 1)).v
                      fr = if s.fr < 0 then dir else s.fr
                      nd = e.nd
                      -- 遠い所の手ほど価値を割り引く（着く前にほかの生き物に取られたり、沈みきったりして無駄足になりやすいので）
                      -- 向きごとに決まる「好みの点」は、先に計算してある
                      tb = case fr of
                        0 -> e.tb0
                        1 -> e.tb1
                        2 -> e.tb2
                        _ -> e.tb3
                      -- 遠い所・手数のかかる所ほど点を下げる
                      total0 = (if v > 0.0 then v / (1.0 + 0.2 * toNumber (nd.dist + depth)) else v) - toNumber (nd.dist + depth) * 2.2 + e.keep - tb
                      total =
                        -- 消えない手は、最近通った所を減らし、混んだ盤では空きを作る手を足す
                        if v < 30.0 then
                          let
                            bp = case fr of
                              0 -> e.bp0
                              1 -> e.bp1
                              2 -> e.bp2
                              _ -> e.bp3
                            t1 = total0 - bp
                            wv = if depth == 0 && e.dense && nd.dist <= 8 then runFn5 vacatePick (force e.vac) die.x die.z nx nz else 0.0
                          in if wv > 0.0 then fmax t1 (wv * 0.5 - toNumber (nd.dist + 1) * 2.2 - bp + e.keep) else t1
                        else total0
                      -- 最初の1歩（記録を作るのは一番良い手が変わる時だけ）
                      acc' =
                        if total > acc.bestV then
                          runFn4 offer total (case e.gFirst of
                            Just f -> f
                            Nothing -> { dir: fr, mode: "normal", dist: Nothing, x: die.x + dx fr, z: die.z + dz fr }) die.id acc
                        else acc
                      next' = if v > 30.0 then next else { x: nx, z: nz, o: o2, lv: hn, fr } : next
                    in
                      rollLoop e layer (dir + 1) next' depth (used + 1) acc'

-- サイコロごとジャンプ（2マス先と、1マス隣）
flips :: SearchEnv -> Node -> Die -> Number -> Lazy (Array Number) -> Search -> Search
flips env nd die keep vac acc0 = flipGo env nd die keep vac (faceCode die.faces) 0 acc0

-- i 番目の跳び方（0〜3：2マス先・向き i、4〜7：1マス隣・向き i - 4）
flipGo :: SearchEnv -> Node -> Die -> Number -> Lazy (Array Number) -> Int -> Int -> Search -> Search
flipGo env nd die keep vac o0 i acc
  | i > 7 = acc
  | otherwise =
      let
        -- 着地点が空（th = 0）なら床へ、そうでなければ積む。2マス跳びは2回転がった向きになる
        w = env.w
        dist = if i < 4 then 2 else 1
        dir = i .&. 3
        tx = die.x + dx dir * dist
        tz = die.z + dz dir * dist
      in
        if not (runFn2 w.inBounds tx tz) || runFn2 w.creatureAt tx tz then flipGo env nd die keep vac o0 (i + 1) acc
        else
          let
            th = runFn2 w.height tx tz
            o1 = runFn2 rollCode o0 dir
          in
            if th == 0 then flipGo env nd die keep vac o0 (i + 1) (runFn7 flipOne env nd die keep vac (codeTop (if dist == 2 then runFn2 rollCode o1 dir else o1)) (mkFlipAt dist dir tx tz th acc))
            -- 積めない高さや、動いているサイコロの上は試さない
            else if th >= w.maxStack || th > die.lv + 1 || not (maybeNormal (runFn2 w.at tx tz)) then flipGo env nd die keep vac o0 (i + 1) acc
            else flipGo env nd die keep vac o0 (i + 1) (runFn7 flipOne env nd die keep vac (codeTop o1) (mkFlipAt dist dir tx tz th acc))

type FlipAt = { dist :: Int, dir :: Int, tx :: Int, tz :: Int, th :: Int, acc :: Search }

-- 跳ぶ先の情報をまとめる
mkFlipAt :: Int -> Int -> Int -> Int -> Int -> Search -> FlipAt
mkFlipAt dist dir tx tz th acc = { dist, dir, tx, tz, th, acc }

-- 跳んだ先 (tx,tz) に上の目 top で着いたときの価値で、一番良い手を更新する
flipOne :: Fn7 SearchEnv Node Die Number (Lazy (Array Number)) Int FlipAt Search
flipOne = mkFn7 \env nd die keep vac top a ->
  let
    w = env.w
    p = env.p
    dist = a.dist
    dir = a.dir
    tx = a.tx
    tz = a.tz
    th = a.th
    ev = runFn9 evaluateS w p die.x die.z tx tz top th (nd.dist + 1)
    v = ev.v
    first = case nd.first of
      Just f | nd.dist > 0 -> f
      _ -> { dir, mode: "flip", dist: Just dist, x: tx, z: tz }
    -- 戻りの罰は、まだ消えない手（v < 30）の時だけ使うので、その時だけ求める
    bp = if v < 30.0 then backPenaltyK env.hk first.x first.z else 0.0
    same1 = dist == 1 && th == 0
    t0 = (if same1 then v - toNumber nd.dist * 2.2 + keep - 0.01 else v - toNumber (nd.dist + 1) * 2.2 - 1.5 + keep) - turnBack env.prev first.x first.z
    t1 = if v < 30.0 then t0 - (bp + (if same1 then 0.0 else 3.0)) else t0
    t2 = if th > 0 then t1 + (p.stackLove * 12.0 + p.towerLove * toNumber (th + 1) * 6.0) else t1
    t3 = if v > 30.0 then t2 + p.flipPrefer * 4.0 else t2
    t4 = if ev.sinking then t3 + p.flipShow * 6.0 else t3
    t5 =
      if v < 30.0 && env.dense && nd.dist <= 8 && die.lv == 0 && runFn2 w.height die.x die.z == 1 then
        let wv = runFn5 vacatePick (force vac) die.x die.z tx tz
        in if wv > 0.0 then fmax t4 (wv * 0.5 - toNumber (nd.dist + 1) * 2.2 - 2.0 - bp + keep) else t4
      else t4
  in runFn4 offer t5 first die.id a.acc
