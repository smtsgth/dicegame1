-- CPU の思考ルーチン（もとは src/ai.js の think とその下の関数。JavaScript 版は削除し、ゲームはこれで考える）
-- 歩いて（または跳んで）行けるサイコロを探し、そこから数手転がした結果を評価して、最善手の「最初の1歩」を返す。
--
-- 盤面（World）は読むだけ。CPU ごとの覚えておくこと（Mind）・計測（Stats）・乱数の種は Ctx にまとめ、
-- think は「新しい Ctx」を返す（生き物や aiStats を書き換えない）。
-- 乱数は xorshift32。もとの JS 版の Math.random を同じ乱数にすると、引く順番まで同じで結果も同じだった
-- （その答えを purs/test/ai-golden.json に記録し、purs/test/check-ai.mjs で確かめる）。
module AI
  ( Faces
  , Die
  , Target
  , World
  , Creature
  , Mind
  , Stats
  , Ctx
  , Move
  , Params
  , AI
  , emptyMind
  , emptyStats
  , think
  , evaluate
  -- JavaScript から使うための入口（null を使う版）
  , JsWorld
  , JsCreature
  , worldFromJs
  , thinkJs
  , mindJs
  , modesJs
  ) where

import Prelude

import Data.Array as A
import Scratch as Scratch
import FastArray as F
import Data.Foldable (any, foldl)
import Data.Function.Uncurried (Fn2, Fn3, Fn4, Fn5, Fn7, Fn8, Fn9, mkFn2, mkFn3, mkFn4, mkFn5, mkFn7, mkFn8, mkFn9, runFn1, runFn2, runFn3, runFn4, runFn5, runFn7, runFn8, runFn9)
import Data.Int (floor, toNumber)
import Data.Int.Bits (shr, (.&.))
import Control.Monad.ST as ST
import Data.Lazy (Lazy, defer, force)
import Data.List (List(..), (:))
import Data.List as L
import Data.Map as Map
import Data.Maybe (Maybe(..), fromMaybe, isJust, isNothing)
import Data.Nullable (Nullable, null, toMaybe, toNullable)
import Data.Tuple (Tuple(..))

-- ---------------------------------------------------------------------------
-- 型
-- ---------------------------------------------------------------------------

-- サイコロの6面：上・奥(↑)・右・手前・左・下
type Faces = { t :: Int, n :: Int, e :: Int, s :: Int, w :: Int, b :: Int }

-- 盤面のサイコロ（読むだけ）。state：normal / sinking / rising など。chain は無ければ 0
type Die =
  { id :: Int, x :: Int, z :: Int, lv :: Int, state :: String, anim :: Boolean
  , top :: Int, h :: Number, chain :: Int, faces :: Faces }

-- 投げた・置いたサイコロが落ちる所
type Target = { x :: Int, z :: Int, lv :: Int }

-- 盤面を読む関数（考えている CPU 自身から見たもの。creatureAt は自分以外の生き物がいるか）
-- マスを見る関数は2つの引数を一度に受け取る形（Fn2。runFn2 で呼ぶ）。
-- 1つずつ受け取る形だと呼ぶたびに途中の関数が作られ、何百万回も呼ぶ所で遅くなるため
type World =
  { at :: Fn2 Int Int (Maybe Die)
  , size :: Int -- 盤面の一辺（マスは 0〜size-1）
  -- 一番上が沈みかけ（lv 0・h > 0.3）のサイコロを上の目ごとに（[t] が上の目 t のもの。t は 0〜6）（長連鎖狙いで近くを探す用）
  , sinkers :: Lazy (Array (Array Die))
  , inBounds :: Fn2 Int Int Boolean
  , height :: Fn2 Int Int Int
  , surface :: Fn2 Int Int Number
  , colAt :: Fn2 Int Int (Array Die)
  , creatureAt :: Fn2 Int Int Boolean
  , grabbable :: Int -> Maybe Die
  , throwTarget :: Int -> Maybe Target
  , placeTarget :: Int -> Maybe Target
  , climbH :: Number
  , jumpH :: Number
  , pushMax :: Int
  , maxStack :: Int
  -- この CPU が1手動くあいだに、沈んでいるサイコロがどれだけ沈むか（高さ 1 が沈みきるまで）。0 なら沈みきる前に必ず間に合うものとして見る
  , sinkPerMove :: Number
  -- at・height・creatureAt の中身（マス z * size + x ごと）。範囲内か確かめてから直接読む（何度も読む探索で、関数を呼ばずに済むように）
  , cellsA :: Array (Nullable Die)
  , heightsA :: Array Int
  , occA :: Array Boolean
  }

-- 考えている CPU
type Creature = { x :: Int, z :: Int, held :: Maybe Die }

-- CPU が覚えておくこと（JS 版の c.aiHist / aiTarget / aiPlanned / aiLastFlip / whimLeft / aiNext）
-- hist：最近いたマス（xzKey で1つの整数にしたもの。古い順に10個まで）
type Mind =
  { hist :: Array Int
  , target :: Maybe Int
  , planned :: Boolean
  , lastFlip :: Boolean
  , whimLeft :: Int
  , next :: Maybe (Array Int)
  }

-- 計測（JS 版の aiStats）
type Stats = { think :: Int, explore :: Int, modes :: Map.Map String Int }

type Ctx = { seed :: Int, mind :: Mind, stats :: Stats }

-- 手：向き・動き方（normal / special / jump / flip / grab / place）・距離（無ければ既定）
type Move = { dir :: Int, mode :: String, dist :: Maybe Int }

-- 性格の設定（JS 版の P。値はすべてそろえて渡す）
type Params =
  { depth :: Number, radius :: Number, randomness :: Number
  , chainLove :: Number, setup :: Number, oneLove :: Number, chainLong :: Number, bigLove :: Number
  , jump1 :: Number, flip1 :: Number, push1 :: Number, whimBurst :: Number
  , jumpFar :: Number, flipFar :: Number, flipWalk :: Number, flipChain :: Number, flipPrefer :: Number, flipShow :: Number
  , stackLove :: Number, towerLove :: Number, pushSeek :: Number, pushSlide :: Number
  , jump :: Boolean, push :: Boolean, flip :: Boolean, grab :: Boolean, grabRate :: Number
  , randWalk :: Boolean, randJump :: Boolean, randPush :: Boolean, randFlip :: Boolean
  }

-- まだ何も覚えていない
emptyMind :: Mind
emptyMind = { hist: [], target: Nothing, planned: false, lastFlip: false, whimLeft: 0, next: Nothing }

-- 計測の始まり（全部 0）
emptyStats :: Stats
emptyStats = { think: 0, explore: 0, modes: Map.empty }

-- ---------------------------------------------------------------------------
-- 乱数と小道具
-- ---------------------------------------------------------------------------

-- xorshift32 の乱数は Random.purs（ゲームの進行と同じもの）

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

-- 向き → x の増分（1 右、3 左）
dx :: Int -> Int
dx d = case d of
  1 -> 1
  3 -> -1
  _ -> 0

-- 向き → z の増分（0 奥、2 手前）
dz :: Int -> Int
dz d = case d of
  0 -> -1
  2 -> 1
  _ -> 0

-- 転がした後の6面（記録の項目の並びをそろえて、どの向きでも同じ形の記録にする）
rollFaces :: Fn2 Faces Int Faces
rollFaces = mkFn2 \f d -> case d of
  0 -> { t: f.s, n: f.t, e: f.e, s: f.b, w: f.w, b: f.n }
  2 -> { t: f.n, n: f.b, e: f.e, s: f.t, w: f.w, b: f.s }
  1 -> { t: f.w, n: f.n, e: f.t, s: f.s, w: f.b, b: f.e }
  _ -> { t: f.e, n: f.n, e: f.b, s: f.s, w: f.t, b: f.w }

-- 止まっている、ふつうのサイコロか
isNormal :: Die -> Boolean
isNormal d = d.state == "normal" && not d.anim

-- 連鎖の数（まだなら 1）
chainOr1 :: Die -> Int
chainOr1 d = if d.chain == 0 then 1 else d.chain

-- 4つの向き（呼ぶたびに配列を作らないように）
dirs4 :: Array Int
dirs4 = [ 0, 1, 2, 3 ]

-- 距離 2〜3 のマス
nearOffsets :: Array { ddx :: Int, ddz :: Int }
nearOffsets = A.filter (\o -> iabs o.ddx + iabs o.ddz >= 2 && iabs o.ddx + iabs o.ddz <= 3) do
  ddz <- A.range (-3) 3
  ddx <- A.range (-3) 3
  pure { ddx, ddz }

-- 周り 7×7 マス
around3 :: Array (Tuple Int Int)
around3 = do
  ddz <- A.range (-3) 3
  ddx <- A.range (-3) 3
  pure (Tuple ddx ddz)

-- マスを覚えるときの名前
posKey :: Int -> Int -> String
posKey x z = show x <> "," <> show z

-- 最近いたマスを何回訪れたか（同じ所を行ったり来たりしないように）
visits :: Mind -> Int -> Int -> Int
visits m x z = countKey m.hist (xzKey x z) 0 0

-- 最近何度も通ったマスほど大きい減点（行ったり来たりを防ぐ）
backPenalty :: Mind -> Int -> Int -> Number
backPenalty m x z = toNumber (visits m x z * 7)

-- 最近いたマス（整数）
histKeys :: Mind -> Array Int
histKeys m = m.hist

-- マスを1つの整数に（盤面は ±500 マスに収まる。-1 にはならない）
xzKey :: Int -> Int -> Int
xzKey x z = (x + 512) * 1024 + (z + 512)

-- backPenalty と同じ（履歴を先に取り出しておく版）
backPenaltyK :: Array Int -> Int -> Int -> Number
backPenaltyK hk x z = toNumber (countKey hk (xzKey x z) 0 0 * 7)

-- 覚えの中に、そのマスが何回あるか
countKey :: Array Int -> Int -> Int -> Int -> Int
countKey hk k i n
  | i >= A.length hk = n
  | runFn2 F.ix hk i == k = countKey hk k (i + 1) (n + 1)
  | otherwise = countKey hk k (i + 1) n

-- 通ったマスを覚える（古いものから忘れる）
remember :: Int -> Int -> Mind -> Mind
remember x z m =
  let h = A.snoc m.hist (xzKey x z)
  in m { hist = if A.length h > 10 then A.drop 1 h else h }

-- 一番上のサイコロ（無ければ null）の列の上の高さ（ゲームの surfaceY と同じ式）
surfaceOf :: Nullable Die -> Number
surfaceOf m = if F.nonNull m then (let d = F.unNull m in toNumber d.lv + fmax 0.0 d.h) else 0.0

-- 歩いて入れないマスか
blocked :: World -> Int -> Int -> Boolean
blocked w x z = not (runFn2 w.inBounds x z) || runFn2 w.creatureAt x z

-- ---------------------------------------------------------------------------
-- 評価
-- ---------------------------------------------------------------------------

-- 位置 (x,z) に上面 top のサイコロ（元は (ex,ez) の位置）が来たときの価値と、沈んでいる所へ繋ぐ（連鎖）手か
-- landLv：着地する段（1以上＝積んだサイコロは消えないので価値なし）
evaluate :: World -> Params -> Int -> Int -> Int -> Int -> Int -> Int -> { v :: Number, sinking :: Boolean }
evaluate w p ex ez x z top landLv = runFn8 evaluateF w p ex ez x z top landLv

-- 今すぐ（1手目に）そこへ着くときの評価
evaluateF :: Fn8 World Params Int Int Int Int Int Int { v :: Number, sinking :: Boolean }
evaluateF = mkFn8 \w p ex ez x z top landLv -> runFn9 evaluateS w p ex ez x z top landLv 1

-- 価値だけ（引数をまとめて受け取る形。runFn8 で呼ぶ）
evalV :: Fn8 World Params Int Int Int Int Int Int Number
evalV = mkFn8 \w p ex ez x z top landLv -> (runFn9 evaluateS w p ex ez x z top landLv 1).v

-- evalV の手数つき
evalVS :: Fn9 World Params Int Int Int Int Int Int Int Number
evalVS = mkFn9 \w p ex ez x z top landLv steps -> (runFn9 evaluateS w p ex ez x z top landLv steps).v

-- 数を比べる（Data.Ord の max / min と同じ結果。比べ方の辞書を通さないので速い）
fmax :: Number -> Number -> Number
fmax a b = if a < b then b else a

-- 数の小さい方
fmin :: Number -> Number -> Number
fmin a b = if a <= b then a else b

-- 整数の大きい方
imax :: Int -> Int -> Int
imax a b = if a < b then b else a

-- 整数の小さい方
imin :: Int -> Int -> Int
imin a b = if a <= b then a else b

-- 整数の絶対値
iabs :: Int -> Int
iabs a = if a >= 0 then a else -a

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

-- 今から steps 手目にそこへ着くときの評価（着く前に沈みきってしまうサイコロには繋がらないものとして見る）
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

-- ---------------------------------------------------------------------------
-- 考える
-- ---------------------------------------------------------------------------

-- 1回の思考：持っていれば投げる手、持ち上げる手を先に調べる。どちらも無ければ手を決めて、好みに合わせて言い替える
think :: World -> Creature -> Params -> AI (Maybe Move)
think w c p = do
  modifyStats \st -> st { think = st.think + 1 }
  -- サイコロを持っていたら投げる（投げる所が無ければ、持ったまま歩いて場所を変える）
  early <- case c.held of
    Just held -> map Just <$> throwMove w c p held
    Nothing ->
      if p.grab && p.grabRate > 0.0 then
        case grabMove w c p of
          Just g -> do
            -- 持ち上げるのは、消せる見込みが高いとき（下のサイコロが顔を出して消せる・置いて消せる・投げると半分ほどの目で消せる）だけ。
            -- 狙いの無い持ち上げや、運まかせで1つの目だけが消せる投げは、無駄な手になりやすいのでしない
            if g.score < 40.0 then pure Nothing
            else do
              r <- random
              if r < fmin 1.0 (p.grabRate * 3.0) then do
                modifyMind _ { planned = true }
                pure (Just (Just { dir: g.dir, mode: "grab", dist: Just 1 }))
              else pure Nothing
          Nothing -> pure Nothing
      else pure Nothing
  case early of
    Just (Just mv) -> finish w c (Just mv)
    _ -> afterGrab
  where
  here0 = runFn2 w.at c.x c.z
  afterGrab = do
    m <- getMind
    -- 続けてサイコロごとジャンプ
    chained <-
      if m.lastFlip then do
        go <- chance p.flipChain
        if go then do
          let a = flipCands w c here0 [ 1, 2 ]
          if A.null a then pure Nothing
          else do
            i <- pickIndex (A.length a)
            pure (A.index a i)
        else pure Nothing
      else pure Nothing
    case chained of
      Just mv -> finish w c (Just mv)
      Nothing -> do
        -- 決めた手を順に言い替える：向きや種類を変える → 跳ぶ → 押す → サイコロごと
        mv0 <- decide w c p
        mv1 <- traverseMaybe vary mv0
        mv2 <- traverseMaybe jumpInstead mv1
        mv3 <- traverseMaybe pushInstead mv2
        mv4 <- traverseMaybe flipInstead mv3
        -- サイコロを持っている間は、サイコロごとジャンプ・押し飛ばしはできないので歩く
        let
          mv5 = map (\mv -> if isJust c.held && (mv.mode == "flip" || (mv.mode == "special" && isNothing here0)) then mv { mode = "normal", dist = Just 2 } else mv) mv4
        finish w c mv5
  traverseMaybe :: (Move -> AI Move) -> Maybe Move -> AI (Maybe Move)
  traverseMaybe f = case _ of
    Just mv -> Just <$> f mv
    Nothing -> pure Nothing
  -- 2マス跳び越し・歩く代わりにサイコロごと跳ぶ・2マス先への跳び転がし
  vary mv = case here0 of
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
  jumpInstead mv = do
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
  pushInstead mv =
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
  flipInstead mv = do
    m <- getMind
    go <- if mv.mode == "normal" && not m.planned then chance p.flip1 else pure false
    if not go then pure mv
    else case here0 of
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

-- 決めた手を覚え、計測に数えてから返す
finish :: World -> Creature -> Maybe Move -> AI (Maybe Move)
finish w c mmv = do
  m <- getMind
  let onDie = isJust (runFn2 w.at c.x c.z)
  case mmv of
    Just mv -> do
      let
        key = (if onDie then "die_" else "floor_") <> mv.mode <> (if mv.mode == "flip" then show (fromMaybe 2 mv.dist) else "") <> (if m.planned then "" else "_wander")
        k = if (mv.mode == "jump" || mv.mode == "flip") && onDie then fromMaybe 2 mv.dist else 1
      modifyStats \st -> st { modes = Map.insertWith (+) key 1 st.modes }
      modifyMind \mm -> (remember c.x c.z mm) { lastFlip = mv.mode == "flip" && onDie, next = Just [ c.x + dx mv.dir * k, c.z + dz mv.dir * k ] }
    Nothing -> modifyMind _ { lastFlip = false }
  pure mmv

-- ---------------------------------------------------------------------------
-- 手を決める
-- ---------------------------------------------------------------------------

type First = { dir :: Int, mode :: String, dist :: Maybe Int, x :: Int, z :: Int }
type Node = { x :: Int, z :: Int, dist :: Int, first :: Maybe First }
type Cand = { dir :: Int, mode :: String, dist :: Maybe Int, x :: Int, z :: Int, target :: Int }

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
      dense = isDense w c
      found = searchBest w p m nodes dense
    case found of
      Just best -> do
        modifyMind _ { target = Just best.target, planned = true }
        pure (Just { dir: best.dir, mode: best.mode, dist: best.dist })
      Nothing -> do
        modifyMind _ { target = Nothing }
        stuck m hd nodes dense
  -- 役に立つ手が無いとき
  stuck m hd nodes dense = do
    let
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
          if dense && hd.state == "normal" && p.flip && hd.lv == 0 && runFn2 w.height c.x c.z == 1 && not (any (\nd -> holeNext nd.x nd.z) nodes) then
            flipToFree m
          else pure Nothing
        case fb of
          Just mv -> pure (Just mv)
          Nothing ->
            if hd.state == "sinking" then
              case A.find (\d -> let nx = c.x + dx d
                                     nz = c.z + dz d
                                 in not (blocked w nx nz) && maybe false (\t -> t.state /= "sinking") (runFn2 w.at nx nz)) dirs4 of
                Just d -> pure (Just { dir: d, mode: "normal", dist: Nothing })
                Nothing -> explore w c here
            else explore w c here
  -- 隣の1段のサイコロの上へ、サイコロごと跳んで積み、今のマスを空ける
  flipToFree m = go 0 { fs: infinity, fb: Nothing }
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

-- Maybe の中身に f を使う。無ければ d
maybe :: forall a b. b -> (a -> b) -> Maybe a -> b
maybe d f = case _ of
  Just a -> f a
  Nothing -> d

-- 止まっている、ふつうのサイコロがあるか
maybeNormal :: Maybe Die -> Boolean
maybeNormal = maybe false isNormal

-- どんな数よりも大きい値
infinity :: Number
infinity = 1.0e308 * 10.0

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
      Just _ -> bpG
      Nothing -> backPenaltyK env.hk (die.x + dx fr) (die.z + dz fr)
    e =
      { w: env.w, p: env.p, buf: env.buf, stamp, die, nd, keep, vac, gFirst
      , bp0: bpD 0, bp1: bpD 1, bp2: bpD 2, bp3: bpD 3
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

-- 床にいる：押し飛ばしでそろうなら押す。そうでなければ近くのサイコロまで歩いてよじ登る
floorMove :: World -> Creature -> Params -> AI (Maybe Move)
floorMove w c p = do
  m <- getMind
  seek <- chance p.pushSeek
  r1 <- if seek then seekPush unit else pure Nothing
  case r1 of
    Just mv -> pure (Just mv)
    Nothing -> do
      r2 <- if p.push then pushNow m else pure Nothing
      case r2 of
        Just mv -> pure (Just mv)
        Nothing -> case climb unit of
          Just mv -> pure (Just mv)
          Nothing -> explore w c Nothing
  where
  -- 押せるサイコロを探しに行く：横に押せる列があれば押し、無ければ近くの押せる場所まで歩く
  -- （関数にして、使う時だけ探す。値にすると floorMove のたびに先に探してしまう）
  seekPush _ =
    let now = pushDirs w c.x c.z
    in
      if not (A.null now) then do
        i <- pickIndex (A.length now)
        mode <- slideMode p
        pure (Just { dir: fromMaybe 0 (A.index now i), mode, dist: Just 1 })
      else pure (bfsTo (\nx nz -> not (blocked w nx nz) && isNothing (runFn2 w.at nx nz)) (\nx nz -> not (A.null (pushDirs w nx nz))) (\first -> { dir: first, mode: "normal", dist: Nothing }))
  -- 押し飛ばしで消せるなら押す・登れない高い列はどかす
  pushNow m =
    case A.findMap tryPush dirs4 of
      Just mv -> pure (Just mv)
      Nothing -> do
        let
          -- 2段以上で、後ろが空いている積み
          opts = A.mapMaybe (\dir ->
            let
              x = c.x + dx dir
              z = c.z + dz dir
              h = runFn2 w.height x z
              bx = x + dx dir
              bz = z + dz dir
            in
              if h < 2 || h > w.pushMax || runFn2 w.surface x z <= w.climbH || runFn2 w.creatureAt x z then Nothing
              else if not (runFn2 w.inBounds bx bz) || isJust (runFn2 w.at bx bz) || runFn2 w.creatureAt bx bz then Nothing
              else if not (A.all isNormal (A.take h (runFn2 w.colAt x z))) then Nothing
              else Just { dir, back: backPenalty m x z }) dirs4
        if A.null opts then pure Nothing
        else do
          r <- random
          if r < 0.6 then do
            mode <- slideMode p
            let o = fromMaybe { dir: 0, back: 0.0 } (A.head (A.sortBy (comparing _.back) opts))
            pure (Just { dir: o.dir, mode, dist: Nothing })
          else pure Nothing
  -- 押し飛ばした先・1マス押した先で消えるか
  tryPush dir = case runFn2 w.at (c.x + dx dir) (c.z + dz dir) of
    Just die | isNormal die && not (runFn2 w.creatureAt die.x die.z) && runFn2 w.height die.x die.z == 1 ->
      let
        free k = let bx = die.x + dx dir * (k + 1)
                     bz = die.z + dz dir * (k + 1)
                 in runFn2 w.inBounds bx bz && isNothing (runFn2 w.at bx bz) && not (runFn2 w.creatureAt bx bz)
        slide k = if free k then slide (k + 1) else k
        dist = slide 0
      in
        if dist == 0 then Nothing
        else if runFn8 evalV w p die.x die.z (die.x + dx dir * dist) (die.z + dz dir * dist) die.top 0 > 30.0 then Just { dir, mode: "special", dist: Nothing }
        else if dist > 1 && runFn8 evalV w p die.x die.z (die.x + dx dir) (die.z + dz dir) die.top 0 > 30.0 then Just { dir, mode: "flip", dist: Nothing }
        else Nothing
    _ -> Nothing
  -- 近くのサイコロまで歩いてよじ登る（1マスジャンプで跳び乗ることも）
  climb _ = bfs \nx nz first ndFirst ->
    let
      d = runFn2 w.at nx nz
      usable = case d of
        Just dd -> dd.state /= "sinking" && not (dd.state == "rising" && dd.h < 0.85)
        Nothing -> false
    in
      if usable && runFn2 w.surface nx nz <= w.climbH then Found { dir: first, mode: "normal", dist: Nothing }
      else if p.jump && ndFirst < 0 && usable && maybe false (\dd -> dd.h > 0.35) d && runFn2 w.surface nx nz <= w.jumpH then Found { dir: first, mode: "jump", dist: Just 1 }
      else if isJust d then MarkOnly
      else MarkPush
  -- 幅優先：通れるマスをたどって、goal なマスへの最初の一歩
  bfsTo pass goal mk = bfs \nx nz first _ ->
    if not (pass nx nz) then Skip
    else if goal nx nz then Found (mk first)
    else MarkPush
  bfs step =
    let
      buf = runFn1 Scratch.bufFor (imax 1 (w.size * w.size))
      st = runFn1 Scratch.freshStamp buf
      start = { x: c.x, z: c.z, first: -1 }
      -- 始めのマスに印を付けてから探す（引数は呼ぶ前に計算されるので、印が先に付く）
      i0 = if runFn2 w.inBounds c.x c.z then runFn4 Scratch.cellMark buf (c.z * w.size + c.x) st 0 else 0
    in bfsGo { w, buf, st, step: mkFn4 step } start 5 (start : Nil) Nil i0

-- 床を歩く幅優先で、隣のマスをどうするか
data Step = Found Move | Skip | MarkOnly | MarkPush

type BfsEnv = { w :: World, buf :: Scratch.Buf, st :: Int, step :: Fn4 Int Int Int Int Step }

-- nd の向き dir から広げる。dir が 4：nd を調べ終えた（i を1つ増やす）、5：待ち行列から次を取り出す
-- q：待ち行列の前、qb：後ろ（逆順）。i：取り出して調べ終えた数（400 まで）
-- 調べたマスの印は作業用の配列（Scratch）に、この探索の印の番号で付ける
-- 床の上を近い順に調べ、step が「見つけた」と言うまで広げる（400 回まで）
bfsGo :: BfsEnv -> { x :: Int, z :: Int, first :: Int } -> Int -> List { x :: Int, z :: Int, first :: Int } -> List { x :: Int, z :: Int, first :: Int } -> Int -> Maybe Move
bfsGo e nd dir q qb i
  -- dir 4・5 は「このマスは調べ終わった」
  | dir == 4 = bfsGo e nd 5 q qb (i + 1)
  | dir == 5 =
      if i >= 400 then Nothing
      else case q of
        next : rest -> bfsGo e next 0 rest qb i
        Nil -> case qb of
          Nil -> Nothing
          _ -> bfsGo e nd 5 (L.reverse qb) Nil i
  | otherwise =
      let
        w = e.w
        nx = nd.x + dx dir
        nz = nd.z + dz dir
        ix = nz * w.size + nx
        first = if nd.first < 0 then dir else nd.first
      in
        if blocked w nx nz || runFn3 Scratch.cellHas e.buf ix e.st then bfsGo e nd (dir + 1) q qb i
        else case runFn4 e.step nx nz first nd.first of
          Found mv -> Just mv
          Skip -> bfsGo e nd (dir + 1) q qb i
          MarkOnly -> bfsGo e nd (runFn4 Scratch.cellMark e.buf ix e.st (dir + 1)) q qb i
          MarkPush -> bfsGo e nd (runFn4 Scratch.cellMark e.buf ix e.st (dir + 1)) q ({ x: nx, z: nz, first } : qb) i

-- ---------------------------------------------------------------------------
-- JavaScript から使う入口
-- ---------------------------------------------------------------------------

type JsMove = { dir :: Int, mode :: String, dist :: Nullable Int }

-- 盤面を読む関数（無いときは null を返す版）
type JsWorld =
  { size :: Int -- 盤面の一辺（マスは 0〜size-1）
  -- マスごと（番号 z * size + x）の一番上のサイコロ・段数・ほかの生き物がいるか。考え始めに JS がまとめて渡す
  , cells :: Array (Nullable Die)
  , heights :: Array Int
  , occupied :: Array Boolean
  -- 列のサイコロ（下から）。2つの引数を一度に受け取る JS の関数 (x, z) => ...
  , colAt :: Fn2 Int Int (Array Die)
  , grabbable :: Int -> Nullable Die
  , throwTarget :: Int -> Nullable Target
  , placeTarget :: Int -> Nullable Target
  , climbH :: Number
  , jumpH :: Number
  , pushMax :: Int
  , maxStack :: Int
  , sinkPerMove :: Number
  }

type JsCreature = { x :: Int, z :: Int, held :: Nullable Die }

-- JavaScript から渡された盤面を、思考の中で使う形に
worldFromJs :: JsWorld -> World
worldFromJs j =
  { at: mkFn2 \x z -> if x >= 0 && z >= 0 && x < n && z < n then runFn2 F.memoIx cellsM (z * n + x) else Nothing
  , size: n
  -- 長連鎖狙いの評価で初めて使う時に作る
  , sinkers: defer \_ -> runFn4 F.bucketNonNull 7 _.top (\d -> d.lv == 0 && d.state == "sinking" && d.h > 0.3) j.cells
  , inBounds: mkFn2 \x z -> x >= 0 && z >= 0 && x < n && z < n
  , height: mkFn2 \x z -> if x >= 0 && z >= 0 && x < n && z < n then runFn2 F.ixAny heights (z * n + x) else 0
  -- 列の上の高さ（一番上のサイコロの段 + 高さ。無ければ 0。ゲームの surfaceY と同じ式）
  , surface: mkFn2 \x z -> if x >= 0 && z >= 0 && x < n && z < n then surfaceAt (z * n + x) else 0.0
  , colAt: j.colAt
  , creatureAt: mkFn2 \x z -> x >= 0 && z >= 0 && x < n && z < n && runFn2 F.ixAny creatures (z * n + x)
  , grabbable: \d -> toMaybe (j.grabbable d)
  , throwTarget: \d -> toMaybe (j.throwTarget d)
  , placeTarget: \d -> toMaybe (j.placeTarget d)
  , climbH: j.climbH
  , jumpH: j.jumpH
  , pushMax: j.pushMax
  , maxStack: j.maxStack
  , sinkPerMove: j.sinkPerMove
  , cellsA: cells
  , heightsA: heights
  , occA: creatures
  }
  where
  -- 考えている間は盤面が変わらないので、JS が考え始めに全部のマスをまとめて渡す（毎回 JS を呼ぶより速い）
  -- 範囲内か見てから読むので、添字は必ず範囲内
  n = imax 0 j.size
  cells = j.cells
  surfaceAt i = surfaceOf (runFn2 F.ixAny cells i)
  -- at で読むときの Maybe（読んだマスだけ作って覚えておく）
  cellsM = F.memoMaybe cells
  heights = j.heights
  creatures = j.occupied

-- 考えて { move, ctx } を返す（move は無ければ null、dist は無ければ null）
thinkJs :: JsWorld -> JsCreature -> Params -> Ctx -> { move :: Nullable JsMove, ctx :: Ctx }
thinkJs jw jc p ctx =
  let Tuple mv ctx' = runState (think (worldFromJs jw) { x: jc.x, z: jc.z, held: toMaybe jc.held } p) ctx
  in { move: toNullable (map (\m -> { dir: m.dir, mode: m.mode, dist: toNullable m.dist }) mv), ctx: ctx' }

-- 覚えていること（null を使う版）
mindJs :: Ctx -> { hist :: Array String, target :: Nullable Int, planned :: Boolean, lastFlip :: Boolean, whimLeft :: Int, next :: Nullable (Array Int) }
mindJs ctx = ctx.mind { hist = map keyStr ctx.mind.hist, target = toNullable ctx.mind.target, next = toNullable ctx.mind.next }
  where
  -- xzKey の逆（"x,z"）
  keyStr k = posKey (k / 1024 - 512) (k `mod` 1024 - 512)

-- どの動きを何回選んだか
modesJs :: Ctx -> Array { key :: String, n :: Int }
modesJs ctx = map (\(Tuple key n) -> { key, n }) (Map.toUnfoldable ctx.stats.modes)
