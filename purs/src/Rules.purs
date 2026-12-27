-- ゲームのルール：そろった目を沈める判定・連鎖・得点
-- （src/main.js の checkMatch / startSinking から移したもの）
-- 盤面は書き換えない。「どのサイコロを・何連鎖で・誰の得点で沈めるか」を起きる順に返し、
-- 盤面の書き換え・演出・音は JavaScript 側（main.js の applyMatch）が受け取った順に行う。
module Rules
  ( Die
  , View
  , Sink
  , Match
  , chainMul
  , points
  , checkMatch
  ) where

import Prelude

import Data.Array as A
import Data.Foldable (foldl)
import Data.Int as Int
import Data.List (List(..), (:))
import Data.Maybe (Maybe(..))
import Data.Nullable (Nullable, toMaybe, toNullable)
import Data.Set as Set

-- サイコロ（JavaScript のサイコロをそのまま読む。ここで使う所だけ）
type Die =
  { id :: Int
  , x :: Int
  , z :: Int
  , lv :: Int -- 何段目か（0 = 床）
  , top :: Int -- 上の目
  , state :: String -- normal | sinking | rising …
  , chain :: Int
  , owner :: Nullable Int -- 最後に動かした生き物
  }

-- 盤面の見え方（JavaScript から渡す。読むだけ）
type View =
  { at :: Int -> Int -> Nullable Die -- そのマスの一番上のサイコロ
  , busy :: Die -> Boolean -- 動いている途中か
  , allDice :: Unit -> Array Die -- 盤面のサイコロ全部（作った順）
  , oneRangeAll :: Boolean -- 1の目は盤面全部が一緒に沈む（false = 繋がった1の目だけ）
  , chainRate :: Number -- 連鎖倍率の増え方
  }

-- 沈めるひとまとまり：この順に沈め始め、得点を足し、演出する
type Sink =
  { dice :: Array Die
  , chain :: Int
  , isOne :: Boolean -- 1の目のおまけ
  , owner :: Nullable Int
  , v :: Int -- 目
  , pts :: Int -- 得点
  }

-- 判定の結果：先に rechain（もう沈んでいるサイコロ）の連鎖数を chain にしてから、sinks を順に沈める
type Match =
  { rechain :: Array Die
  , chain :: Int
  , sinks :: Array Sink
  }

-- 連鎖倍率：2連鎖目から1連鎖ごとに chainRate ずつ増える（1なら 2連鎖×2, 3連鎖×3 …）
chainMul :: Number -> Int -> Number
chainMul rate chain = 1.0 + Int.toNumber (chain - 1) * rate

-- 得点：目 × 個数 × 10 × 連鎖倍率（1の目のおまけは2倍）
points :: Number -> Int -> Int -> Int -> Boolean -> Int
points rate v n chain isOne =
  Int.round (Int.toNumber (v * n * 10) * chainMul rate chain * (if isOne then 2.0 else 1.0))

-- 上下左右（奥・右・手前・左）の隣のマスへの増分
dirs :: Array { dx :: Int, dz :: Int }
dirs = [ { dx: 0, dz: -1 }, { dx: 1, dz: 0 }, { dx: 0, dz: 1 }, { dx: -1, dz: 0 } ]

-- そのマスの一番上のサイコロ（無ければ Nothing）。JavaScript の null を Maybe に直す
atM :: View -> Int -> Int -> Maybe Die
atM w x z = toMaybe (w.at x z)

-- d はそのマスの一番上か（下に埋まっているサイコロは判定に加われない）
isTop :: View -> Die -> Boolean
isTop w d = case atM w d.x d.z of
  Just t -> t.id == d.id
  Nothing -> false

-- 上下左右の隣のマスの一番上のサイコロ（あるものだけ）
neighborsOf :: View -> Die -> Array Die
neighborsOf w d = A.mapMaybe (\{ dx, dz } -> atM w (d.x + dx) (d.z + dz)) dirs

-- 消える判定に加われるサイコロ：床の1段目・止まっている・普通か沈み中・一番上
matchable :: View -> Die -> Boolean
matchable w d = not (w.busy d) && d.lv == 0 && (d.state == "normal" || d.state == "sinking") && isTop w d

-- 同じ上の目で繋がったサイコロ（見つけた順）
floodSameTop :: View -> Die -> Int -> Array Die
floodSameTop w start v = go (Set.singleton start.id) [ start ] (start : Nil)
  where
  go seen found = case _ of
    Nil -> found
    d : rest ->
      let
        step acc n =
          if not (Set.member n.id acc.seen) && matchable w n && n.top == v then { seen: Set.insert n.id acc.seen, found: A.snoc acc.found n, stack: n : acc.stack }
          else acc
        r = foldl step { seen, found, stack: rest } (neighborsOf w d)
      in
        go r.seen r.found r.stack

-- サイコロ d が止まった・顔を出した時の判定。場合分け：
--   1. 判定に加われない（動いている・床の1段目でない・一番上でない）→ 何も起きない
--   2. 1の目 → 隣に沈み中のサイコロがあれば、それと同じ連鎖でいっしょに沈む（連鎖を引き継ぐ）
--   3. それ以外 → 同じ目でつながった塊を調べる。塊に沈み中のものがあれば連鎖が1つ増える（rechain）。
--      なければ、止まっている数が目の数以上でそろって沈む（連鎖 1）
checkMatch :: View -> Die -> Match
checkMatch w d
  | d.state /= "normal" || w.busy d || d.lv /= 0 || not (isTop w d) = none
  -- 1の目：隣で沈んでいるものがあれば、その連鎖に加わって一緒に沈む
  | d.top == 1 =
      case A.find (\n -> n.state == "sinking" && not (w.busy n)) (neighborsOf w d) of
        Just s ->
          let
            ch = max 1 s.chain
            owner = case toMaybe d.owner of
              Just o -> Just o
              Nothing -> toMaybe s.owner
          in
            { rechain: [], chain: ch, sinks: sinkAll w [ d ] ch true [ d ] owner }
        Nothing -> none
  -- 2〜6の目：同じ目でつながった組を、沈み中とふつうに分ける
  | otherwise =
      let
        v = d.top
        group = floodSameTop w d v
        sinking = A.filter (\g -> g.state == "sinking") group
        normals = A.filter (\g -> g.state == "normal") group
        owner = toMaybe d.owner
      in
        -- 沈み中のものにつながった → 連鎖が1つ増える
        if not (A.null sinking) then
          let ch = foldl (\m s -> max m s.chain) 0 sinking + 1
          in { rechain: sinking, chain: ch, sinks: sinkAll w normals ch false group owner }
        -- 目の数だけ集まった → 新しく沈む
        else if A.length normals >= v then { rechain: [], chain: 1, sinks: sinkAll w normals 1 false group owner }
        else none

-- 何も起きない時の結果
none :: Match
none = { rechain: [], chain: 0, sinks: [] }

-- list を沈める。1の目でなければ、続けて巻き込む1の目も沈める
sinkAll :: View -> Array Die -> Int -> Boolean -> Array Die -> Maybe Int -> Array Sink
sinkAll w list chain isOne area owner = case A.head list of
  Nothing -> []
  Just d0 ->
    let
      n = A.length list
      first = { dice: list, chain, isOne, owner: toNullable owner, v: d0.top, pts: points w.chainRate d0.top n chain isOne }
      sunk = Set.fromFoldable (map _.id list)
      ones = if isOne then [] else onesFor w sunk area
    in
      if A.null ones then [ first ]
      else [ first, { dice: ones, chain, isOne: true, owner: toNullable owner, v: 1, pts: points w.chainRate 1 (A.length ones) chain true } ]

-- 一緒に沈む1の目（見つけた順）。sunk は今沈め始めたサイコロ
onesFor :: View -> Set.Set Int -> Array Die -> Array Die
onesFor w sunk area =
  if w.oneRangeAll then (foldl add start (A.filter (isTop w) (w.allDice unit))).found
  else drain (foldl add start (A.concatMap (neighborsOf w) area))
  where
  start = { seen: Set.empty, found: [], stack: Nil }
  normal n = n.state == "normal" && not (Set.member n.id sunk)
  add acc n =
    if normal n && not (w.busy n) && n.lv == 0 && n.top == 1 && not (Set.member n.id acc.seen) then { seen: Set.insert n.id acc.seen, found: A.snoc acc.found n, stack: n : acc.stack }
    else acc
  drain acc = case acc.stack of
    Nil -> acc.found
    d : rest -> drain (foldl add (acc { stack = rest }) (neighborsOf w d))
