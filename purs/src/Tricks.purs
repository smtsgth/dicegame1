-- 空中技：生き物ごとの得意な回り方から、難しさ L の技を作る（名前・回転・高さ・時間）
-- もとは src/game/tricks.js。乱数は種を受け取って新しい種を返す（ゲームの乱数と同じ数を同じ順に引く）
module Tricks
  ( Trick
  , Style
  , tau
  , trickStyle
  , makeTrick
  , startTricks
  , tricksTotal
  , trickTick
  ) where

import Prelude

import Data.Array as A
import Data.Int (floor, round, toNumber)
import Data.Maybe (Maybe(..), fromMaybe)
import Data.Nullable (Nullable, toMaybe)
import Data.Number as Number
import Data.Tuple (Tuple(..))
import Random (nextRandom)

-- rx：宙返り（＋前・−後ろ）、ry：ひねり（縦の軸で回る）、rz：側宙（横へ回る）。h：跳ぶ高さ、dur：秒
type Trick = { name :: String, rx :: Number, ry :: Number, rz :: Number, dur :: Number, h :: Number }

-- 得意な回り方（axes：前方 front／後方 back／側方 side／その場で回る spin／きりもみ barrel／側転 cart）と、ひねりの好き具合 tw（0〜1）
type Style = { axes :: Array String, tw :: Number }

-- 一周（2π）
tau :: Number
tau = Number.pi * 2.0

-- キャラクター（creatures.js の SPECIES の id）ごとの得意な回り方。知らない id は前方・後方・側方
trickStyle :: String -> Style
trickStyle = case _ of
  -- axes：回る向き（front 前・back 後ろ・side 横・spin 水平・cart 側転・barrel きりもみ）、tw：ひねりの入りやすさ
  "mofu" -> { axes: [ "front", "side", "spin" ], tw: 0.5 }
  "pyon" -> { axes: [ "back", "front", "spin" ], tw: 0.6 }
  "nyamo" -> { axes: [ "back", "front", "side" ], tw: 0.9 }
  "penta" -> { axes: [ "spin", "side", "cart" ], tw: 0.3 }
  "piyo" -> { axes: [ "front", "side", "spin" ], tw: 0.3 }
  "kero" -> { axes: [ "back", "front" ], tw: 0.4 }
  "kuma" -> { axes: [ "back", "spin", "cart" ], tw: 0.2 }
  "mochi" -> { axes: [ "spin", "front", "barrel" ], tw: 0.5 }
  "tanu" -> { axes: [ "side", "back", "barrel" ], tw: 0.6 }
  "dora" -> { axes: [ "back", "barrel", "side" ], tw: 1.0 }
  "hari" -> { axes: [ "front", "cart" ], tw: 0.2 }
  _ -> { axes: [ "front", "back", "side" ], tw: 0.5 }

-- 配列から1つ選ぶ（空なら Nothing。乱数は空でも1つ引く：JS 版と同じ）
pick :: Array String -> Int -> Tuple (Maybe String) Int
pick a s0 =
  let Tuple r s1 = nextRandom s0
  in Tuple (A.index a (floor (r * toNumber (A.length a)))) s1

-- 回数の文字（2回・3回…。1回は付けない）
times :: Int -> String
times n = if n > 1 then show n <> "回" else ""

-- v を lo〜hi に収める
clampI :: Int -> Int -> Int -> Int
clampI lo hi v = max lo (min hi v)

-- 難しさ L（1〜10）の技を1つ作る。L が上がるほど回る数（宙返り＋ひねり）が増え、同じ L でも毎回少し変わる
makeTrick :: Style -> Number -> Int -> Tuple Trick Int
makeTrick style lv s0 =
  let
    Tuple a0 s1 = pick style.axes s0
    Tuple axis s2 =
      if a0 == Just "cart" && lv > 3.0 then
        let Tuple a1 s' = pick (A.filter (_ /= "cart") style.axes) s1
        in Tuple (fromMaybe "front" a1) s'
      else Tuple (fromMaybe "front" a0) s1
    Tuple r0 s3 = nextRandom s2
    -- 回る数の目安：L1 で 0.8〜1.6（ほぼ1回）、L10 で 4.85〜5.65
    rr = 0.8 + (lv - 1.0) * 0.45 + r0 * 0.8
    body = case axis of
      "cart" -> { flips: 1, tw: 0, name: "側転", low: true, s: s3 }
      "spin" -> let tw = clampI 1 5 (round rr) in { flips: 0, tw, name: show tw <> "回転ジャンプ", low: false, s: s3 }
      "barrel" -> let f = clampI 1 3 (round (rr / 2.0)) in { flips: f, tw: f, name: times f <> "きりもみ", low: false, s: s3 }
      _ ->
        let
          -- ひねりの割合（簡単な所ではひねらない）
          Tuple share s4 =
            if lv >= 3.0 then let Tuple r s' = nextRandom s3 in Tuple (style.tw * (0.2 + r * 0.5)) s'
            else Tuple 0.0 s3
          -- flips 宙返りの数、tw ひねりの数。難しさを2つに割り振る
          flips = clampI 1 4 (round (rr * (1.0 - share)))
          tw0 = clampI 0 3 (round (rr - toNumber flips))
          tw = if lv <= 2.0 then 0 else tw0
          -- 技の名前：1回ならよく知られた名前、それ以外は「前方2回宙返り1回ひねり」のように組み立てる
          dir = if axis == "front" then "前方" else if axis == "back" then "後方" else "側方"
          name =
            if flips == 1 && tw == 0 then (if axis == "front" then "前宙" else if axis == "back" then "バク宙" else "側宙")
            else if flips == 1 && tw == 1 then (if axis == "back" then "コークスクリュー" else if axis == "front" then "ひねり前宙" else "ひねり側宙")
            else dir <> times flips <> "宙返り" <> (if tw > 0 then times tw <> "ひねり" else "")
        in { flips, tw, name, low: false, s: s4 }
    fl = toNumber body.flips
    twN = toNumber body.tw
    -- 回る角度。向きは型で決まるか、くじで決める
    sx = if axis == "back" then -1.0 else 1.0
    rx = if axis == "front" || axis == "back" then sx * fl * tau else 0.0
    Tuple rz s5 =
      if axis == "side" || axis == "cart" || axis == "barrel" then
        let Tuple r s' = nextRandom body.s in Tuple ((if r < 0.5 then -1.0 else 1.0) * fl * tau) s'
      else Tuple 0.0 body.s
    Tuple r2 s6 = nextRandom s5
    ry = (if r2 < 0.5 then -1.0 else 1.0) * twN * tau
    -- 回る数が多いほど、長く高く跳ぶ
    dur = if body.low then 0.7 else 0.55 + 0.17 * fl + 0.12 * twN
    h = if body.low then 0.6 else min 3.2 (0.9 + 0.42 * fl + 0.12 * twN)
  in
    Tuple { name: body.name, rx, ry, rz, dur, h } s6

-- 決め終わるまでの秒数（技と技の間 0.12 秒・最初の溜め 0.15 秒を含む）
tricksTotal :: Array Trick -> Number
tricksTotal = A.foldl (\a t -> a + t.dur + 0.12) 0.15

-- 難しさ L で技を続けて決める。n（続ける数）が null なら L に合わせて決める。同じ技は続けない（5回まで作り直す）
startTricks :: { species :: String, lv :: Number, n :: Nullable Int } -> Int -> { tricks :: Array Trick, total :: Number, seed :: Int }
startTricks o s0 =
  let
    style = trickStyle o.species
    lv = max 1.0 (min 10.0 o.lv)
    -- 続ける技の数：難しいほど多い
    Tuple n s1 = case toMaybe o.n of
      Just k -> Tuple k s0
      Nothing ->
        if lv <= 3.0 then let Tuple r s' = nextRandom s0 in Tuple (if r < lv / 4.0 then 2 else 1) s'
        else if lv <= 7.0 then Tuple 2 s0
        else let Tuple r s' = nextRandom s0 in Tuple (if r < 0.5 then 3 else 2) s'
    -- 前と同じ技が続かないよう、5回まで選び直す
    one seq s k =
      let
        Tuple t s' = makeTrick style lv s
        same = case A.last seq of
          Just p -> t.name == p.name
          Nothing -> false
      in
        if same && k < 5 then one seq s' (k + 1) else Tuple t s'
    go i seq s =
      if i >= n then { seq, s }
      else
        let Tuple t s' = one seq s 0
        in go (i + 1) (A.snoc seq t) s'
    r = go 0 [] s1
  in
    { tricks: r.seq, total: tricksTotal r.seq, seed: r.s }

-- 技の時間を dt 秒進める。決め終えたら done（技を外す）
trickTick :: Array Trick -> Number -> Number -> { t :: Number, done :: Boolean }
trickTick tricks t0 dt =
  let t = t0 + dt
  in { t, done: t >= A.foldl (\a tr -> a + tr.dur + 0.12) 0.0 tricks }
