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

import Control.Monad.State (State, get, modify_, runState)
import Data.Array as A
import Scratch as Scratch
import Data.Foldable (any, foldl)
import Data.Function.Uncurried (Fn2, mkFn2, runFn2)
import Data.Ord (abs)
import Data.Int (floor, toNumber)
import Control.Monad.ST as ST
import Control.Monad.ST.Ref as STRef
import Data.Array.ST as STA
import Data.Array.ST.Partial as STAP
import Data.Lazy (Lazy, defer, force)
import Data.List (List(..), (:))
import Data.List as L
import Data.Map as Map
import Data.Maybe (Maybe(..), fromMaybe, isJust, isNothing)
import Data.Nullable (Nullable, toMaybe, toNullable)
import Data.Set as Set
import Data.Tuple (Tuple(..))
import Partial.Unsafe (unsafePartial)
import Random (nextRandom)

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
  , sinkers :: Array Die -- 一番上が沈みかけ（lv 0・h > 0.3）のサイコロ（長連鎖狙いで近くを探す用）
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
  }

-- 考えている CPU
type Creature = { x :: Int, z :: Int, held :: Maybe Die }

-- CPU が覚えておくこと（JS 版の c.aiHist / aiTarget / aiPlanned / aiLastFlip / whimLeft / aiNext）
type Mind =
  { hist :: Array String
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
  , chainLove :: Number, setup :: Number, chainOne :: Number, oneLove :: Number, chainLong :: Number, bigLove :: Number
  , jump1 :: Number, flip1 :: Number, push1 :: Number, whimBurst :: Number
  , jumpFar :: Number, flipFar :: Number, flipWalk :: Number, flipChain :: Number, flipPrefer :: Number, flipShow :: Number
  , stackLove :: Number, towerLove :: Number, pushSeek :: Number, pushSlide :: Number
  , jump :: Boolean, push :: Boolean, flip :: Boolean, grab :: Boolean, grabRate :: Number
  , randWalk :: Boolean, randJump :: Boolean, randPush :: Boolean, randFlip :: Boolean
  }

emptyMind :: Mind
emptyMind = { hist: [], target: Nothing, planned: false, lastFlip: false, whimLeft: 0, next: Nothing }

emptyStats :: Stats
emptyStats = { think: 0, explore: 0, modes: Map.empty }

-- ---------------------------------------------------------------------------
-- 乱数と小道具
-- ---------------------------------------------------------------------------

-- xorshift32 の乱数は Random.purs（ゲームの進行と同じもの）

type AI = State Ctx

random :: AI Number
random = do
  ctx <- get
  let Tuple r s = nextRandom ctx.seed
  modify_ _ { seed = s }
  pure r

-- 0..n-1 のどれか
pickIndex :: Int -> AI Int
pickIndex n = (\r -> floor (r * toNumber n)) <$> random

-- 確率 p で true（p が 0 以下なら乱数を引かない。JS 版の「p > 0 && Math.random() < p」）
chance :: Number -> AI Boolean
chance p = if p > 0.0 then (_ < p) <$> random else pure false

getMind :: AI Mind
getMind = _.mind <$> get

modifyMind :: (Mind -> Mind) -> AI Unit
modifyMind f = modify_ \c -> c { mind = f c.mind }

dirs :: Array (Tuple Int Int)
dirs = [ Tuple 0 (-1), Tuple 1 0, Tuple 0 1, Tuple (-1) 0 ]

dx :: Int -> Int
dx d = case d of
  1 -> 1
  3 -> -1
  _ -> 0

dz :: Int -> Int
dz d = case d of
  0 -> -1
  2 -> 1
  _ -> 0

rollFaces :: Faces -> Int -> Faces
rollFaces f = case _ of
  0 -> { t: f.s, n: f.t, b: f.n, s: f.b, e: f.e, w: f.w }
  2 -> { t: f.n, s: f.t, b: f.s, n: f.b, e: f.e, w: f.w }
  1 -> { t: f.w, e: f.t, b: f.e, w: f.b, n: f.n, s: f.s }
  _ -> { t: f.e, w: f.t, b: f.w, e: f.b, n: f.n, s: f.s }

-- 転がした後の上の目・奥の目だけ（rollFaces の t・n と同じ。記録を作らない）
rollTop :: Faces -> Int -> Int
rollTop f = case _ of
  0 -> f.s
  2 -> f.n
  1 -> f.w
  _ -> f.e

rollNorth :: Faces -> Int -> Int
rollNorth f = case _ of
  0 -> f.t
  2 -> f.b
  _ -> f.n

isNormal :: Die -> Boolean
isNormal d = d.state == "normal" && not d.anim

chainOr1 :: Die -> Int
chainOr1 d = if d.chain == 0 then 1 else d.chain

-- マスを1つの整数にする（Set の比較を速くするため。盤面は ±500 マスに収まる）
cellK :: Int -> Int -> Int
cellK x z = (x + 512) * 1024 + (z + 512)

-- 調べたマスの集まり。少ないうちはリスト（速い）、増えたら Set（大きな塊でも遅くならない）
data Seen = Small (List Int) Int | Big (Set.Set Int)

seenHas :: Int -> Seen -> Boolean
seenHas k = case _ of
  Small l _ -> hasK k l
  Big st -> Set.member k st

hasK :: Int -> List Int -> Boolean
hasK k = case _ of
  Nil -> false
  h : t -> if h == k then true else hasK k t

seenAdd :: Int -> Seen -> Seen
seenAdd k = case _ of
  Small l n | n < 8 -> Small (k : l) (n + 1)
  Small l _ -> Big (Set.fromFoldable (k : l))
  Big st -> Big (Set.insert k st)

-- 距離 2〜3 のマス
nearOffsets :: Array { ddx :: Int, ddz :: Int }
nearOffsets = A.filter (\o -> abs o.ddx + abs o.ddz >= 2 && abs o.ddx + abs o.ddz <= 3) do
  ddz <- A.range (-3) 3
  ddx <- A.range (-3) 3
  pure { ddx, ddz }

-- 周り 9×9 マス
around4 :: Array (Tuple Int Int)
around4 = do
  ddz <- A.range (-4) 4
  ddx <- A.range (-4) 4
  pure (Tuple ddx ddz)

-- 周り 7×7 マス
around3 :: Array (Tuple Int Int)
around3 = do
  ddz <- A.range (-3) 3
  ddx <- A.range (-3) 3
  pure (Tuple ddx ddz)

-- 4方向 × 1〜2マス
dirSteps1 :: Array (Tuple Int Int)
dirSteps1 = do
  dir <- A.range 0 3
  pure (Tuple dir 1)

dirSteps12 :: Array (Tuple Int Int)
dirSteps12 = do
  dir <- A.range 0 3
  step <- [ 1, 2 ]
  pure (Tuple dir step)

flipSteps :: Array (Tuple Int Int)
flipSteps = do
  dist <- [ 2, 1 ]
  dir <- A.range 0 3
  pure (Tuple dist dir)

posKey :: Int -> Int -> String
posKey x z = show x <> "," <> show z

-- 最近いたマスを何回訪れたか（同じ所を行ったり来たりしないように）
visits :: Mind -> Int -> Int -> Int
visits m x z = let k = posKey x z in foldl (\n h -> if h == k then n + 1 else n) 0 m.hist

backPenalty :: Mind -> Int -> Int -> Number
backPenalty m x z = toNumber (visits m x z * 7)

remember :: Int -> Int -> Mind -> Mind
remember x z m =
  let h = A.snoc m.hist (posKey x z)
  in m { hist = if A.length h > 10 then A.drop 1 h else h }

blocked :: World -> Int -> Int -> Boolean
blocked w x z = not (runFn2 w.inBounds x z) || runFn2 w.creatureAt x z

-- ---------------------------------------------------------------------------
-- 評価
-- ---------------------------------------------------------------------------

-- 位置 (x,z) に上面 top のサイコロ（元は (ex,ez) の位置）が来たときの価値と、沈んでいる所へ繋ぐ（連鎖）手か
-- landLv：着地する段（1以上＝積んだサイコロは消えないので価値なし）
evaluate :: World -> Params -> Int -> Int -> Int -> Int -> Int -> Int -> { v :: Number, sinking :: Boolean }
evaluate w p ex ez x z top landLv = result
  where
  result
    | landLv > 0 = { v: -1.0, sinking: false }
    | top == 1 =
        -- 1の目を沈んでいる所へ繋ぐ（ワンボーナス）
        let
          hit = p.oneLove > 0.0 && any (\(Tuple ddx ddz) -> maybe false (\n -> n.lv == 0 && n.state == "sinking" && not n.anim) (at' (x + ddx) (z + ddz))) dirs
        in if hit then { v: 40.0 * p.oneLove, sinking: true } else { v: -1.0, sinking: false }
    | otherwise =
        let
          flood = go (Small (cellK x z : Nil) 1) Nil x z 0 1 false 0
          count = toNumber flood.count
          topN = toNumber top
        in
          if flood.sinking then
            let
              v0 = 60.0 + (60.0 + topN * 4.0 + count * 3.0) * p.chainLove
              one = p.chainOne
              v1 = if one > 0.0 then max 61.0 (v0 + (if flood.count == 1 then 40.0 else -15.0 * (count - 1.0)) * one + toNumber flood.chain * 8.0 * one) else v0
              lng = p.chainLong
              v2 = if lng > 0.0 then v1 + (toNumber flood.chain * 12.0 + (if flood.count == 1 then 20.0 else 0.0)) * lng else v1
              big = p.bigLove
              v3 = if big > 0.0 then max (v2 + (topN - 3.5) * (16.0 + count * 2.0) * big) (min v2 61.0) else v2
            in { v: v3, sinking: true }
          else if flood.count >= top then
            let big = p.bigLove
            in { v: 70.0 + topN * count * 2.0 + (if big > 0.0 then (topN - 3.5) * 6.0 * big else 0.0), sinking: false }
          else
            let
              prep0 = ((count - 1.0) / topN * 18.0 + (if flood.count > 1 then 2.0 else 0.0)) * p.setup
              lng = p.chainLong
              prep = if lng > 0.0 then prep0 + nearSinking unit * lng else prep0
            in { v: min 65.0 prep, sinking: false }
  at' ax az = if (ax == ex && az == ez) || (ax == x && az == z) then Nothing else runFn2 w.at ax az
  ok d = not d.anim && d.lv == 0 && (d.state == "normal" || d.state == "sinking")
  -- 同じ目でつながった塊を数える（沈んでいるものがあれば連鎖）
  -- (cx,cz) の4方向を dir の順に見て、同じ目なら stack に積む。見終えたら stack の上から次のマスへ
  go seen stack cx cz dir count sinking chain
    | dir > 3 = case stack of
        Nil -> { count, sinking, chain }
        Tuple ax az : rest -> go seen rest ax az 0 count sinking chain
    | otherwise =
        let
          nx = cx + dx dir
          nz = cz + dz dir
        in
          -- 先に同じ目のサイコロか見て、そうなら調べ済みか見る（順番を変えても結果は同じで速い）
          case at' nx nz of
            Just n | ok n && n.top == top && not (seenHas (cellK nx nz) seen) ->
              let
                seen' = seenAdd (cellK nx nz) seen
                stack' = Tuple nx nz : stack
              in
                if n.state == "sinking" then go seen' stack' cx cz (dir + 1) count true (max chain (chainOr1 n))
                else go seen' stack' cx cz (dir + 1) (count + 1) sinking chain
            _ -> go seen stack cx cz (dir + 1) count sinking chain
  -- 長連鎖狙い：同じ目で沈んでいる所（連鎖中）の近くへ寄せておく
  -- 沈みかけのサイコロが少ないときはそれだけを、多いときは周りの距離 2〜3 のマス（24マス）を見る（結果は同じ）
  nearSinking _ =
    if A.length w.sinkers <= 24 then foldl best 0.0 w.sinkers
    else foldl (\b o -> case at' (x + o.ddx) (z + o.ddz) of
      Just n | n.lv == 0 && n.state == "sinking" && n.h > 0.3 -> best b n
      _ -> b) 0.0 nearOffsets
  best b n =
    let
      dist = abs (n.x - x) + abs (n.z - z)
    in
      if dist < 2 || dist > 3 || n.top /= top || (n.x == ex && n.z == ez) then b
      else max b ((10.0 + toNumber (chainOr1 n) * 3.0) / toNumber (dist - 1))

evalV :: World -> Params -> Int -> Int -> Int -> Int -> Int -> Int -> Number
evalV w p ex ez x z top landLv = (evaluate w p ex ez x z top landLv).v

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
          let v = evalV w p n.x n.z ox oz (rollFaces n.faces ((dir + 2) `mod` 4)).t 0
          in if v > 30.0 then v else 0.0
        _ -> 0.0

-- vacateVals の結果から、(tx,tz)（サイコロが動いた先）以外の方向で一番良い価値
vacatePick :: Array Number -> Int -> Int -> Int -> Int -> Number
vacatePick vals ox oz tx tz = go 0 0.0
  where
  go dir b
    | dir > 3 = b
    | otherwise =
        let v = fromMaybe 0.0 (A.index vals dir)
        in go (dir + 1) (if v > b && not (ox + dx dir == tx && oz + dz dir == tz) then v else b)

-- ---------------------------------------------------------------------------
-- 考える
-- ---------------------------------------------------------------------------

think :: World -> Creature -> Params -> AI (Maybe Move)
think w c p = do
  modify_ \ctx -> ctx { stats = ctx.stats { think = ctx.stats.think + 1 } }
  -- サイコロを持っていたら投げる（投げる所が無ければ、持ったまま歩いて場所を変える）
  early <- case c.held of
    Just held -> map Just <$> throwMove w c p held
    Nothing ->
      if p.grab && p.grabRate > 0.0 then
        case grabMove w c p of
          Just g -> do
            r <- random
            if r < (if g.score >= 15.0 then min 1.0 (p.grabRate * 3.0) else p.grabRate * 0.25) then do
              when (g.score >= 15.0) (modifyMind _ { planned = true })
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
  Just t | t.lv <= 0 -> foldl (\s top -> s + max 0.0 (evalV w p (-99) (-99) t.x t.z top 0)) 0.0 (A.range 1 6) / 6.0
  _ -> 0.0

-- 置いたときの価値：置くと上の目は変わらないので、そのまま見積もれる
placeValue :: World -> Params -> Maybe Target -> Int -> Number
placeValue w p mt top = case mt of
  Just t | t.lv <= 0 -> max 0.0 (evalV w p (-99) (-99) t.x t.z top 0)
  _ -> 0.0

-- 持っているサイコロを投げるか置くか（見込みを比べて良い方。どちらも点にならないときは、たいてい投げて時々置く）
throwMove :: World -> Creature -> Params -> Die -> AI (Maybe Move)
throwMove w _ p held = do
  r1 <- loop throwOne { best: Nothing, bv: -1.0 } 0
  r2 <- loop placeOne r1 0
  pure r2.best
  where
  loop f acc dir = if dir > 3 then pure acc else f acc dir >>= \a -> loop f a (dir + 1)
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
grabMove w _ p = foldl pick Nothing (A.range 0 3)
  where
  pick best dir = case w.grabbable dir of
    Nothing -> best
    Just d ->
      let
        under =
          if d.lv > 0 then case A.index (runFn2 w.colAt d.x d.z) (d.lv - 1) of
            Just lower | lower.lv == 0 && isNormal lower -> max 0.0 (evalV w p lower.x lower.z lower.x lower.z lower.top 0) * 0.8
            _ -> 0.0
          else 0.0
        tv = foldl (\acc td ->
          let
            a1 = case w.throwTarget td of
              Just t | not (t.x == d.x && t.z == d.z) -> max acc (throwValue w p (Just t))
              _ -> acc
          in case w.placeTarget td of
              Just q | not (q.x == d.x && q.z == d.z) -> max a1 (placeValue w p (Just q) d.top)
              _ -> a1) 0.0 (A.range 0 3)
        score = under + tv
      in
        -- 消えそうな手を自分で崩さない
        if d.lv == 0 && evalV w p d.x d.z d.x d.z d.top 0 > 30.0 then best
        else case best of
          Just b | not (score > b.score) -> best
          _ -> Just { dir, score }

finish :: World -> Creature -> Maybe Move -> AI (Maybe Move)
finish w c mmv = do
  m <- getMind
  let onDie = isJust (runFn2 w.at c.x c.z)
  case mmv of
    Just mv -> do
      let
        key = (if onDie then "die_" else "floor_") <> mv.mode <> (if mv.mode == "flip" then show (fromMaybe 2 mv.dist) else "") <> (if m.planned then "" else "_wander")
        k = if (mv.mode == "jump" || mv.mode == "flip") && onDie then fromMaybe 2 mv.dist else 1
      modify_ \ctx -> ctx { stats = ctx.stats { modes = Map.insertWith (+) key 1 ctx.stats.modes } }
      modifyMind \mm -> (remember c.x c.z mm) { lastFlip = mv.mode == "flip" && onDie, next = Just [ c.x + dx mv.dir * k, c.z + dz mv.dir * k ] }
    Nothing -> modifyMind _ { lastFlip = false }
  pure mmv

-- ---------------------------------------------------------------------------
-- 手を決める
-- ---------------------------------------------------------------------------

type First = { dir :: Int, mode :: String, dist :: Maybe Int, x :: Int, z :: Int }
type Node = { x :: Int, z :: Int, dist :: Int, first :: Maybe First }
type Cand = { dir :: Int, mode :: String, dist :: Maybe Int, x :: Int, z :: Int, target :: Int }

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
      modifyMind _ { whimLeft = max 0 (floor p.whimBurst - 1) }
      whim w c here p
    else case here of
      Nothing -> floorMove w c p
      Just hd -> onDice m hd
  where
  here = runFn2 w.at c.x c.z
  onDice m hd = do
    let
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
      holeNext x z = runFn2 w.height x z == 1 && any (\d -> freeCell (x + dx d) (z + dz d)) (A.range 0 3)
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
                                 in not (blocked w nx nz) && maybe false (\t -> t.state /= "sinking") (runFn2 w.at nx nz)) (A.range 0 3) of
                Just d -> pure (Just { dir: d, mode: "normal", dist: Nothing })
                Nothing -> explore w c here
            else explore w c here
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

maybe :: forall a b. b -> (a -> b) -> Maybe a -> b
maybe d f = case _ of
  Just a -> f a
  Nothing -> d

maybeNormal :: Maybe Die -> Boolean
maybeNormal = maybe false isNormal

infinity :: Number
infinity = 1.0e308 * 10.0

-- 自分の周りが混んでいるか（混んでいるときだけ2手先まで読む）
isDense :: World -> Creature -> Boolean
isDense w c =
  let
    r = foldl (\acc (Tuple ddx ddz) ->
      if runFn2 w.inBounds (c.x + ddx) (c.z + ddz) then { cells: acc.cells + 1, near: acc.near + (if isJust (runFn2 w.at (c.x + ddx) (c.z + ddz)) then 1 else 0) } else acc)
      { cells: 0, near: 0 } around4
  in toNumber r.near >= toNumber r.cells * 0.6

-- 歩いて（跳んで）行けるサイコロを幅優先で列挙
reachable :: World -> Creature -> Params -> Array Node
reachable w c p = ST.run do
  -- 行ったマスの印（作業用の配列を使い回す。印の番号は思考の印と共通で増やす）
  sc <- Scratch.take (max 1 (w.size * w.size))
  let
    stamp = sc.stamp0 + 1
    cell = sc.scratch.cell
    ix x z = z * w.size + x
  Scratch.setStamp sc.buf stamp
  when (runFn2 w.inBounds c.x c.z) (void (unsafePartial (STAP.poke (ix c.x c.z) stamp cell)))
  -- front / back：待ち行列（back は逆順）。all：見つけた順の逆
  frontR <- STRef.new (start : Nil)
  backR <- STRef.new Nil
  allR <- STRef.new (start : Nil)
  nR <- STRef.new 1
  let
    more = do
      n <- STRef.read nR
      front <- STRef.read frontR
      back <- STRef.read backR
      pure (toNumber n < maxNodes && not (L.null front && L.null back))
  ST.while more do
    front <- STRef.read frontR
    case front of
      Nil -> do
        back <- STRef.read backR
        void (STRef.write (L.reverse back) frontR)
        void (STRef.write Nil backR)
      nd : rest -> do
        -- 次へ進めるのは調べ終わってから（先に書き換えると nd を読み直してしまう）
        when (toNumber nd.dist < p.radius) $ ST.foreach steps \(Tuple dir step) -> do
          let
            nx = nd.x + dx dir * step
            nz = nd.z + dz dir * step
          if blocked w nx nz then pure unit
          else do
            sv <- unsafePartial (STAP.peek (ix nx nz) cell)
            if sv == stamp then pure unit
            else case runFn2 w.at nx nz of
              Just d | not (d.h < 0.35 || (d.state == "rising" && d.h < 0.85)) ->
                let
                  rise = runFn2 w.surface nx nz - runFn2 w.surface nd.x nd.z
                  hi = step == 1 && rise > w.climbH
                in
                  if rise > w.climbH && not (hi && p.jump && rise <= w.jumpH) then pure unit
                  else if step == 2 && isJust (runFn2 w.at (nd.x + dx dir) (nd.z + dz dir)) then pure unit
                  else do
                    let
                      down = step == 1 && runFn2 w.height nx nz < runFn2 w.height nd.x nd.z
                      first = case nd.first of
                        Just f -> f
                        Nothing -> { dir, mode: if step == 2 || hi then "jump" else if down then "special" else "normal", dist: Just (if hi then 1 else 2), x: nx, z: nz }
                      nn = { x: nx, z: nz, dist: nd.dist + step, first: Just first }
                    void (STRef.modify (nn : _) backR)
                    void (STRef.modify (nn : _) allR)
                    void (STRef.modify (_ + 1) nR)
                    unsafePartial (STAP.poke (ix nx nz) stamp cell)
              _ -> pure unit
        void (STRef.write rest frontR)
  all <- STRef.read allR
  pure (A.reverse (A.fromFoldable all))
  where
  start = { x: c.x, z: c.z, dist: 0, first: Nothing }
  maxNodes = 10.0 + min p.radius 240.0 * 6.0
  steps = if p.jump then dirSteps12 else dirSteps1

type Search = { best :: Maybe Cand, bestV :: Number, budget :: Int, stopped :: Boolean }

-- 行けるサイコロそれぞれから、転がし方（とサイコロごとジャンプ）を調べて一番良い手を探す（乱数を使わない）
searchBest :: World -> Params -> Mind -> Array Node -> Boolean -> Maybe Cand
searchBest w p m nodes dense = ST.run do
  -- 調べた「場所・向き」の印（seen）。サイコロごとに印の番号（stamp）を変えるので、中身を消さずに使える
  -- 評価の覚え書き（memo / memoV）：同じサイコロについて、同じマス・同じ上の目の評価は同じなので1回だけ計算する（印は seen と同じ stamp）
  -- 配列は思考のたびに作らず使い回す（Scratch。印の番号は前の思考の続きから）
  sc <- Scratch.take (max 1 (w.size * w.size))
  let
    seen = sc.scratch.seen
    memo = sc.scratch.memo
    memoV = sc.scratch.memoV
  stampRef <- STRef.new sc.stamp0
  accRef <- STRef.new { best: Nothing, bestV: 0.5, budget: 6000 + extra * 200, stopped: false }
  ST.foreach nodes \nd -> do
    acc <- STRef.read accRef
    acc' <- node seen memo memoV stampRef acc nd
    void (STRef.write acc' accRef)
  STRef.read stampRef >>= Scratch.setStamp sc.buf
  _.best <$> STRef.read accRef
  where
  extra = max 0 (floor p.depth - 20)
  offer total first target acc = if total > acc.bestV then acc { bestV = total, best = Just { dir: first.dir, mode: first.mode, dist: first.dist, x: first.x, z: first.z, target } } else acc
  node :: forall r. STA.STArray r Int -> STA.STArray r Int -> STA.STArray r Number -> STRef.STRef r Int -> Search -> Node -> ST.ST r Search
  node seen memo memoV stampRef acc nd
    | acc.stopped = pure acc
    | otherwise = case runFn2 w.at nd.x nd.z of
        Just die | isNormal die ->
          let
            under =
              if die.lv > 0 then
                let u0 = min 60.0 (4.0 * p.setup)
                in case A.index (runFn2 w.colAt die.x die.z) (die.lv - 1) of
                  Just lower | lower.lv == 0 && isNormal lower -> u0 + max 0.0 (evalV w p lower.x lower.z lower.x lower.z lower.top 0) * 0.8
                  _ -> u0
              else 0.0
            keep = (if Just die.id == m.target then 5.0 else 0.0) + under
          in
            if acc.budget <= 0 then pure (acc { stopped = true })
            else do
              let vac = defer \_ -> vacateVals w p die.x die.z
              stamp <- STRef.modify (_ + 1) stampRef
              rolled <- rolls seen memo memoV stamp nd die keep vac acc
              let acc2 = rolled.acc { budget = rolled.acc.budget - rolled.used }
              pure (if p.flip then flips nd die keep vac acc2 else acc2)
        _ -> pure acc
  -- 転がし方を幅優先で調べる。同じ場所・同じ向きは一度だけ
  rolls :: forall r. STA.STArray r Int -> STA.STArray r Int -> STA.STArray r Number -> Int -> Node -> Die -> Number -> Lazy (Array Number) -> Search -> ST.ST r { acc :: Search, used :: Int }
  rolls seen memo memoV stamp nd die keep vac acc0 = do
    let
      -- 戻りの罰（最初の1歩の先で決まる）は、最初の1歩が決まっていればその1つ、無ければ向き4つだけなので先に求める
      given = nd.dist > 0 && isJust nd.first
      bpGiven = case nd.first of
        Just f | given -> backPenalty m f.x f.z
        _ -> 0.0
      bpDirs = map (\fr -> backPenalty m (die.x + dx fr) (die.z + dz fr)) [ 0, 1, 2, 3 ]
      bpOf fr = if given then bpGiven else unsafePartial (A.unsafeIndex bpDirs fr)
      cap = min acc0.budget (1500 + extra * 50)
      colH x z = runFn2 w.height x z - (if x == die.x && z == die.z then 1 else 0)
      seenIx x z f = seenIx' x z f.t f.n
      seenIx' x z t n = (z * w.size + x) * 36 + (t - 1) * 6 + (n - 1)
      mark i = unsafePartial (STAP.poke i stamp seen)
    mark (seenIx die.x die.z die.faces)
    accRef <- STRef.new acc0
    usedRef <- STRef.new 0
    layerRef <- STRef.new [ { x: die.x, z: die.z, f: die.faces, lv: die.lv, fr: -1 } ]
    depthRef <- STRef.new 0
    let
      more = do
        layer <- STRef.read layerRef
        depth <- STRef.read depthRef
        used <- STRef.read usedRef
        pure (toNumber depth < p.depth && not (A.null layer) && used < cap)
    ST.while more do
      layer <- STRef.read layerRef
      depth <- STRef.read depthRef
      nextRef <- STRef.new Nil
      ST.foreach layer \s -> ST.for 0 4 \dir -> do
        used <- STRef.read usedRef
        let
          nx = s.x + dx dir
          nz = s.z + dz dir
          hn = colH nx nz
          blockedHere = hn > 0 && not (nx == die.x && nz == die.z) && not (maybeNormal (runFn2 w.at nx nz))
        if used >= cap || not (runFn2 w.inBounds nx nz) || hn > s.lv || blockedHere || runFn2 w.creatureAt nx nz then pure unit
        else do
          -- 調べ済みかは上と奥の目だけで分かるので、6面の記録を作るのは調べ済みでない時だけ（速さのため）
          let i = seenIx' nx nz (rollTop s.f dir) (rollNorth s.f dir)
          sv <- unsafePartial (STAP.peek i seen)
          if sv == stamp then pure unit
          else do
            mark i
            let
              f2 = rollFaces s.f dir
              ei = (nz * w.size + nx) * 6 + (f2.t - 1)
            ms <- unsafePartial (STAP.peek ei memo)
            v <-
              if ms == stamp then unsafePartial (STAP.peek ei memoV)
              else do
                let v0 = evalV w p die.x die.z nx nz f2.t hn
                unsafePartial (STAP.poke ei v0 memoV)
                unsafePartial (STAP.poke ei stamp memo)
                pure v0
            let
              fr = if s.fr < 0 then dir else s.fr
              -- 最初の1歩（記録を作るのは一番良い手が変わる時だけ）
              fx = case nd.first of
                Just f | given -> f.x
                _ -> die.x + dx fr
              fz = case nd.first of
                Just f | given -> f.z
                _ -> die.z + dz fr
              total0 = v - toNumber (nd.dist + depth) * 2.2 + keep
              total =
                if v < 30.0 then
                  let
                    bp = bpOf fr
                    t1 = total0 - bp
                    wv = if depth == 0 && dense && nd.dist <= 8 then vacatePick (force vac) die.x die.z nx nz else 0.0
                  in if wv > 0.0 then max t1 (wv * 0.5 - toNumber (nd.dist + 1) * 2.2 - bp + keep) else t1
                else total0
            void (STRef.write (used + 1) usedRef)
            acc <- STRef.read accRef
            if total > acc.bestV then do
              let
                first = case nd.first of
                  Just f | given -> f
                  _ -> { dir: fr, mode: "normal", dist: Nothing, x: fx, z: fz }
              void (STRef.write (offer total first die.id acc) accRef)
            else pure unit
            if v > 30.0 then pure unit
            else void (STRef.modify ({ x: nx, z: nz, f: f2, lv: hn, fr } : _) nextRef)
      nxt <- STRef.read nextRef
      void (STRef.write (A.reverse (A.fromFoldable nxt)) layerRef)
      void (STRef.write (depth + 1) depthRef)
    acc <- STRef.read accRef
    used <- STRef.read usedRef
    pure { acc, used }
  -- サイコロごとジャンプ（2マス先と、1マス隣）
  flips nd die keep vac acc0 = foldl one acc0 flipSteps
    where
    f0 = die.faces
    one acc (Tuple dist dir) =
      let
        tx = die.x + dx dir * dist
        tz = die.z + dz dir * dist
        th = runFn2 w.height tx tz
        mtop =
          if th == 0 then Just (if dist == 2 then (rollFaces (rollFaces f0 dir) dir).t else (rollFaces f0 dir).t)
          else if th >= w.maxStack || th > die.lv + 1 || not (maybeNormal (runFn2 w.at tx tz)) then Nothing
          else Just (rollFaces f0 dir).t
      in
        if not (runFn2 w.inBounds tx tz) || runFn2 w.creatureAt tx tz then acc
        else case mtop of
          Nothing -> acc
          Just top ->
            let
              ev = evaluate w p die.x die.z tx tz top th
              v = ev.v
              first = case nd.first of
                Just f | nd.dist > 0 -> f
                _ -> { dir, mode: "flip", dist: Just dist, x: tx, z: tz }
              bp = backPenalty m first.x first.z
              same1 = dist == 1 && th == 0
              t0 = if same1 then v - toNumber nd.dist * 2.2 + keep - 0.01 else v - toNumber (nd.dist + 1) * 2.2 - 1.5 + keep
              t1 = if v < 30.0 then t0 - (bp + (if same1 then 0.0 else 3.0)) else t0
              t2 = if th > 0 then t1 + (p.stackLove * 12.0 + p.towerLove * toNumber (th + 1) * 6.0) else t1
              t3 = if v > 30.0 then t2 + p.flipPrefer * 4.0 else t2
              t4 = if ev.sinking then t3 + p.flipShow * 6.0 else t3
              t5 =
                if v < 30.0 && dense && nd.dist <= 8 && die.lv == 0 && runFn2 w.height die.x die.z == 1 then
                  let wv = vacatePick (force vac) die.x die.z tx tz
                  in if wv > 0.0 then max t4 (wv * 0.5 - toNumber (nd.dist + 1) * 2.2 - 2.0 - bp + keep) else t4
                else t4
            in offer t5 first die.id acc

-- (x,z) に立ったとき、その向きの列を押し飛ばせるか（押せる段数まで・後ろが空いている）
canPush :: World -> Int -> Int -> Int -> Boolean
canPush w px pz dir =
  let
    x = px + dx dir
    z = pz + dz dir
    col = if runFn2 w.inBounds x z then runFn2 w.colAt x z else []
    bx = x + dx dir
    bz = z + dz dir
  in
    not (A.null col || A.length col > w.pushMax || runFn2 w.creatureAt x z || any (not <<< isNormal) col)
      && runFn2 w.inBounds bx bz && isNothing (runFn2 w.at bx bz) && not (runFn2 w.creatureAt bx bz)

pushDirs :: World -> Int -> Int -> Array Int
pushDirs w px pz = A.filter (canPush w px pz) (A.range 0 3)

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

slideMode :: Params -> AI String
slideMode p = (\r -> if r < p.pushSlide then "special" else "flip") <$> random

-- 気まぐれ：設定で選んだ動きの中から、でたらめに1つ選ぶ
whim :: World -> Creature -> Maybe Die -> Params -> AI (Maybe Move)
whim w c here p = do
  g1 <- if p.randWalk then (\mv -> maybe [] (\x -> [ [ x ] ]) mv) <$> explore w c here else pure []
  let
    sc = runFn2 w.surface c.x c.z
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
    pushes = if isNothing here then A.concatMap (\dir -> [ { dir, mode: "special", dist: Nothing }, { dir, mode: "flip", dist: Just 1 } ]) (pushDirs w c.x c.z) else []
    fl = flipCands w c here [ 1, 2 ]
    groups = g1 <> nonEmpty p.randJump jumps <> nonEmpty p.randPush pushes <> nonEmpty p.randFlip fl
  if A.null groups then explore w c here
  else do
    gi <- pickIndex (A.length groups)
    let g = fromMaybe [] (A.index groups gi)
    i <- pickIndex (A.length g)
    pure (A.index g i)
  where
  nonEmpty on a = if on && not (A.null a) then [ a ] else []

-- 良い手がないとき：まだ行っていない方へ。サイコロが多い方へ転がしたり歩いたりして状況を変える
explore :: World -> Creature -> Maybe Die -> AI (Maybe Move)
explore w c here = do
  modify_ \ctx -> ctx { stats = ctx.stats { explore = ctx.stats.explore + 1 } }
  m <- getMind
  let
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
  r1 <- if seek then seekPush else pure Nothing
  case r1 of
    Just mv -> pure (Just mv)
    Nothing -> do
      r2 <- if p.push then pushNow m else pure Nothing
      case r2 of
        Just mv -> pure (Just mv)
        Nothing -> case climb of
          Just mv -> pure (Just mv)
          Nothing -> explore w c Nothing
  where
  -- 押せるサイコロを探しに行く：横に押せる列があれば押し、無ければ近くの押せる場所まで歩く
  seekPush =
    let now = pushDirs w c.x c.z
    in
      if not (A.null now) then do
        i <- pickIndex (A.length now)
        mode <- slideMode p
        pure (Just { dir: fromMaybe 0 (A.index now i), mode, dist: Just 1 })
      else pure (bfs (\nx nz _ -> not (blocked w nx nz) && isNothing (runFn2 w.at nx nz)) (\nx nz -> not (A.null (pushDirs w nx nz))) (\first _ -> { dir: first, mode: "normal", dist: Nothing }) (\_ _ -> true))
  -- 押し飛ばしで消せるなら押す・登れない高い列はどかす
  pushNow m =
    case A.findMap tryPush (A.range 0 3) of
      Just mv -> pure (Just mv)
      Nothing -> do
        let
          opts = A.mapMaybe (\dir ->
            let
              x = c.x + dx dir
              z = c.z + dz dir
              h = runFn2 w.height x z
              bx = x + dx dir
              bz = z + dz dir
              allOk = A.all isNormal (A.take h (runFn2 w.colAt x z))
            in
              if h < 2 || h > w.pushMax || runFn2 w.surface x z <= w.climbH || runFn2 w.creatureAt x z || not allOk then Nothing
              else if not (runFn2 w.inBounds bx bz) || isJust (runFn2 w.at bx bz) || runFn2 w.creatureAt bx bz then Nothing
              else Just { dir, back: backPenalty m x z }) (A.range 0 3)
        if A.null opts then pure Nothing
        else do
          r <- random
          if r < 0.6 then do
            mode <- slideMode p
            let o = fromMaybe { dir: 0, back: 0.0 } (A.head (A.sortBy (comparing _.back) opts))
            pure (Just { dir: o.dir, mode, dist: Nothing })
          else pure Nothing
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
        else if evalV w p die.x die.z (die.x + dx dir * dist) (die.z + dz dir * dist) die.top 0 > 30.0 then Just { dir, mode: "special", dist: Nothing }
        else if dist > 1 && evalV w p die.x die.z (die.x + dx dir) (die.z + dz dir) die.top 0 > 30.0 then Just { dir, mode: "flip", dist: Nothing }
        else Nothing
    _ -> Nothing
  -- 近くのサイコロまで歩いてよじ登る（1マスジャンプで跳び乗ることも）
  climb = bfsClimb
  bfsClimb = goC 0 ({ x: c.x, z: c.z, first: -1 } : Nil) Nil (Set.singleton (cellK c.x c.z))
    where
    -- q：待ち行列の前、qb：後ろ（逆順）。i：取り出した数
    goC i q qb seen =
      if i >= 400 then Nothing
      else case q of
        Nil -> case qb of
          Nil -> Nothing
          _ -> goC i (L.reverse qb) Nil seen
        nd : rest -> dirC nd 0 rest qb seen i
    dirC nd dir q qb seen i
      | dir > 3 = goC (i + 1) q qb seen
      | otherwise =
          let
            nx = nd.x + dx dir
            nz = nd.z + dz dir
            k = cellK nx nz
          in
            if Set.member k seen || blocked w nx nz then dirC nd (dir + 1) q qb seen i
            else
              let
                seen' = Set.insert k seen
                first = if nd.first < 0 then dir else nd.first
                d = runFn2 w.at nx nz
                usable = case d of
                  Just dd -> dd.state /= "sinking" && not (dd.state == "rising" && dd.h < 0.85)
                  Nothing -> false
              in
                if usable && runFn2 w.surface nx nz <= w.climbH then Just { dir: first, mode: "normal", dist: Nothing }
                else if p.jump && nd.first < 0 && usable && maybe false (\dd -> dd.h > 0.35) d && runFn2 w.surface nx nz <= w.jumpH then Just { dir: first, mode: "jump", dist: Just 1 }
                else if isJust d then dirC nd (dir + 1) q qb seen' i
                else dirC nd (dir + 1) q ({ x: nx, z: nz, first } : qb) seen' i
  -- 幅優先：通れるマスをたどって、goal なマスへの最初の一歩
  bfs pass goal mk _ = goB 0 ({ x: c.x, z: c.z, first: -1 } : Nil) Nil (Set.singleton (cellK c.x c.z))
    where
    -- q：待ち行列の前、qb：後ろ（逆順）。i：取り出した数
    goB i q qb seen =
      if i >= 400 then Nothing
      else case q of
        Nil -> case qb of
          Nil -> Nothing
          _ -> goB i (L.reverse qb) Nil seen
        nd : rest -> dirB nd 0 rest qb seen i
    dirB nd dir q qb seen i
      | dir > 3 = goB (i + 1) q qb seen
      | otherwise =
          let
            nx = nd.x + dx dir
            nz = nd.z + dz dir
            k = cellK nx nz
          in
            if Set.member k seen || not (pass nx nz unit) then dirB nd (dir + 1) q qb seen i
            else
              let first = if nd.first < 0 then dir else nd.first
              in
                if goal nx nz then Just (mk first unit)
                else dirB nd (dir + 1) q ({ x: nx, z: nz, first } : qb) (Set.insert k seen) i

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
  , surface :: Int -> Int -> Number
  , colAt :: Int -> Int -> Array Die
  , grabbable :: Int -> Nullable Die
  , throwTarget :: Int -> Nullable Target
  , placeTarget :: Int -> Nullable Target
  , climbH :: Number
  , jumpH :: Number
  , pushMax :: Int
  , maxStack :: Int
  }

type JsCreature = { x :: Int, z :: Int, held :: Nullable Die }

worldFromJs :: JsWorld -> World
worldFromJs j =
  { at: mkFn2 \x z -> if inB x z then unsafePartial (A.unsafeIndex cells (z * n + x)) else Nothing
  , size: n
  , sinkers: A.mapMaybe (\c -> case c of
      Just d | d.lv == 0 && d.state == "sinking" && d.h > 0.3 -> Just d
      _ -> Nothing) cells
  , inBounds: mkFn2 inB
  , height: mkFn2 \x z -> if inB x z then unsafePartial (A.unsafeIndex heights (z * n + x)) else 0
  , surface: mkFn2 j.surface
  , colAt: mkFn2 j.colAt
  , creatureAt: mkFn2 \x z -> inB x z && unsafePartial (A.unsafeIndex creatures (z * n + x))
  , grabbable: \d -> toMaybe (j.grabbable d)
  , throwTarget: \d -> toMaybe (j.throwTarget d)
  , placeTarget: \d -> toMaybe (j.placeTarget d)
  , climbH: j.climbH
  , jumpH: j.jumpH
  , pushMax: j.pushMax
  , maxStack: j.maxStack
  }
  where
  -- 考えている間は盤面が変わらないので、JS が考え始めに全部のマスをまとめて渡す（毎回 JS を呼ぶより速い）
  n = max 0 j.size
  inB x z = x >= 0 && z >= 0 && x < n && z < n
  cells = map toMaybe j.cells
  heights = j.heights
  creatures = j.occupied

-- 考えて { move, ctx } を返す（move は無ければ null、dist は無ければ null）
thinkJs :: JsWorld -> JsCreature -> Params -> Ctx -> { move :: Nullable JsMove, ctx :: Ctx }
thinkJs jw jc p ctx =
  let Tuple mv ctx' = runState (think (worldFromJs jw) { x: jc.x, z: jc.z, held: toMaybe jc.held } p) ctx
  in { move: toNullable (map (\m -> { dir: m.dir, mode: m.mode, dist: toNullable m.dist }) mv), ctx: ctx' }

-- 覚えていること（null を使う版）
mindJs :: Ctx -> { hist :: Array String, target :: Nullable Int, planned :: Boolean, lastFlip :: Boolean, whimLeft :: Int, next :: Nullable (Array Int) }
mindJs ctx = ctx.mind { target = toNullable ctx.mind.target, next = toNullable ctx.mind.next }

-- どの動きを何回選んだか
modesJs :: Ctx -> Array { key :: String, n :: Int }
modesJs ctx = map (\(Tuple key n) -> { key, n }) (Map.toUnfoldable ctx.stats.modes)
