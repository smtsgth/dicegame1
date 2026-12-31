-- ゲームの進行：時計とレベル・サイコロが湧き上がる速さと場所・沈む/湧き上がるサイコロの進み・
-- 盤面の埋まり具合・終わる条件・始まる前のカウントダウン・CPU の考える間隔
-- （src/main.js の update・spawnDie から移したもの）。
-- 盤面は読むだけ。乱数はゲームと同じ xorshift32 で、種を受け取って新しい種を返す（種は JavaScript 側の rng.js が持つ）。
module Progress
  ( Clock
  , ClockIn
  , tick
  , levelSec
  , Spot
  , Walker
  , SpawnView
  , spawnSpot
  , SinkIn
  , sinkStep
  , riseStep
  , boardFill
  , endReason
  , countdown
  , thinkTimer
  ) where

import Prelude

import Data.Array as A
import Data.Foldable (any)
import Data.Int (ceil, floor, toNumber)
import Data.Maybe (Maybe(..))
import Data.Nullable (Nullable, toNullable)
import Data.Tuple (Tuple(..))
import Random (nextRandom)

-- ---------------------------------------------------------------------------
-- 時計・レベル・湧き上がる速さ
-- ---------------------------------------------------------------------------

-- 時計：経った秒数・レベル・湧き上がりの貯まり（1 貯まるごとに 1個湧く）
type Clock = { elapsed :: Number, level :: Int, spawnTimer :: Number }

-- 湧く速さに関わること：盤面の一辺・生き物の数・設定の湧き上がり（% ）
type ClockIn = { size :: Int, players :: Int, spawn :: Number }

-- この秒数ごとにレベルが上がる
levelSec :: Number
levelSec = 45.0

-- dt 秒進める。湧かせる数（spawns）も返す
-- 湧く速さ：レベル・盤面の広さ・生き物の数で増え、設定の湧き上がり（%）を掛ける
tick :: ClockIn -> Number -> Clock -> { clock :: Clock, spawns :: Int }
tick k dt c =
  let
    elapsed = c.elapsed + dt
    level = 1 + floor (elapsed / levelSec)
    n = toNumber (k.size * k.size)
    rate = (0.25 + toNumber (level - 1) * 0.08 + n * 0.00012 + toNumber (k.players - 1) * 0.08) * (k.spawn / 100.0)
    -- 1 ずつ引く（割り算にすると小数の誤差でもとの JavaScript とずれる）
    drain t s = if t >= 1.0 then drain (t - 1.0) (s + 1) else { t, s }
    r = drain (c.spawnTimer + dt * rate) 0
  in
    { clock: { elapsed, level, spawnTimer: r.t }, spawns: r.s }

-- ---------------------------------------------------------------------------
-- 湧き上がる場所
-- ---------------------------------------------------------------------------

type Spot = { x :: Int, z :: Int }

-- 生き物：いるマスと、歩いている途中なら離れたばかりのマス
type Walker = { x :: Int, z :: Int, moving :: Boolean, fx :: Int, fz :: Int }

type SpawnView =
  { size :: Int
  , occupied :: Int -> Int -> Boolean -- サイコロがあるか
  , walkers :: Array Walker
  }

-- 空いたマスを 40回まで選び直して探す。生き物のすぐ隣にも湧く（生き物がいるマスと、移動中に離れたばかりのマスだけは避ける）
-- 乱数は 1回ごとに x, z の 2つ引く（見つからなかった時も引いた分は進む）
spawnSpot :: SpawnView -> Int -> { spot :: Nullable Spot, seed :: Int }
spawnSpot w = go 0
  where
  n = toNumber w.size
  go tries seed
    | tries >= 40 = { spot: toNullable Nothing, seed }
    | otherwise =
        let
          -- x・z を1つずつ引く。塞がっている（サイコロがある・生き物がいる・移動元）なら選び直す
          Tuple rx s1 = nextRandom seed
          Tuple rz s2 = nextRandom s1
          x = floor (rx * n)
          z = floor (rz * n)
          blocked = w.occupied x z || any (\c -> (c.x == x && c.z == z) || (c.moving && c.fx == x && c.fz == z)) w.walkers
        in
          if blocked then go (tries + 1) s2 else { spot: toNullable (Just { x, z }), seed: s2 }

-- ---------------------------------------------------------------------------
-- 沈む・湧き上がるサイコロ
-- ---------------------------------------------------------------------------

-- 沈む速さに関わること
-- puzzle：お題（次にサイコロを動かす手が終わるまで、半分ほど沈んだところで残る）
-- vanish：お題で盤面から外したサイコロ（最後まで沈む）
type SinkIn = { puzzle :: Boolean, vanish :: Boolean, sinkTime :: Number, puzzleVanish :: Number }

-- 沈むサイコロの高さを dt 秒進める。gone = 沈み切った（盤面から消す）
sinkStep :: SinkIn -> Number -> Number -> { h :: Number, gone :: Boolean }
sinkStep k dt h0 =
  let
    h =
      if k.puzzle && not k.vanish then max 0.55 (h0 - dt / 0.8)
      else h0 - dt / (if k.puzzle then k.puzzleVanish else max 0.01 k.sinkTime)
  in
    { h, gone: h <= 0.0 }

-- 湧き上がるサイコロの高さを dt 秒進める。done = 湧き切った（普通のサイコロになる）
riseStep :: Number -> Number -> Number -> { h :: Number, done :: Boolean }
riseStep riseTime dt h0 =
  let
    h = h0 + dt / max 0.001 riseTime
  in
    if h >= 1.0 then { h: 1.0, done: true } else { h, done: false }

-- ---------------------------------------------------------------------------
-- 埋まり具合・終わる条件
-- ---------------------------------------------------------------------------

-- 盤面の埋まり具合（0〜1）：沈んでいないサイコロが1つでもあるマスの割合。grid はマスごとの列
-- 毎フレーム全部のマスを見るので、マスごとに関数を作らないよう「A.any standing」を先に1つだけ作って使い回す
boardFill :: Array (Array { state :: String }) -> Number
boardFill grid = toNumber (A.length (A.filter hasStanding grid)) / toNumber (A.length grid)

-- 止まっているサイコロがあるか
hasStanding :: Array { state :: String } -> Boolean
hasStanding = A.any \d -> d.state /= "sinking"

-- 終わる条件："fill"（盤面が埋まった）・"time"（時間切れ。time が 0 なら時間切れなし）・""（続く）
endReason :: { fill :: Number, endFill :: Number, time :: Number, elapsed :: Number } -> String
endReason k
  | k.fill >= k.endFill = "fill"
  | k.time > 0.0 && k.elapsed >= k.time = "time"
  | otherwise = ""

-- ---------------------------------------------------------------------------
-- カウントダウン・CPU の考える間隔
-- ---------------------------------------------------------------------------

-- 始まる前のカウントダウンを dt 秒進める（step = 1カウントの長さ）
-- go = 始まる、show = 新しく見せる数（0 = 変わらない）
countdown :: Number -> Number -> Number -> { readyT :: Number, go :: Boolean, show :: Int }
countdown step dt t0 =
  let
    before = ceil (t0 / step)
    readyT = t0 - dt
    now = ceil (readyT / step)
  in
    if readyT <= 0.0 then { readyT, go: true, show: 0 }
    else { readyT, go: false, show: if now /= before then now else 0 }

-- CPU の考える間隔を dt 秒進める。think = 今考える（次までの間隔は delay の 0.7〜1.3倍。その時だけ乱数を引く）
thinkTimer :: Number -> Number -> Number -> Int -> { t :: Number, think :: Boolean, seed :: Int }
thinkTimer delay dt t0 seed =
  let
    t = t0 - dt
  in
    if t <= 0.0 then
      let
        Tuple r s = nextRandom seed
      in
        { t: delay * (0.7 + r * 0.6), think: true, seed: s }
    else { t, think: false, seed }
