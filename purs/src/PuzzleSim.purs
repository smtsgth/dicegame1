-- お題解き用の小さなルールシミュレーター（src/puzzle-sim.js を PureScript に移したもの）
-- ゲーム本体と同じ動きを、お題の条件（沈み始めたサイコロは、次にサイコロを動かす手のあいだだけ残り
-- （チェインを繋げられる）、その手が終わると最後まで沈んで消える・湧かない・歩いて登れる1段・1マスジャンプ2段・押せる1段）で再現する。
-- 盤面はすべて書き換えない値として扱い、手を打つたびに新しい盤面を返す。
module PuzzleSim
  ( Faces
  , State
  , Mode(..)
  , Move
  , dirs
  , orient
  , orientOf
  , makeState
  , act
  , movesets
  , diceKey
  , allSunk
  , parseMode
  -- JavaScript から使うための入口（null を返す版）
  , orientOfJs
  , actJs
  , actAtJs
  ) where

import Prelude

import Data.Array as A
import Data.Char (fromCharCode)
import Data.Foldable (all, foldl)
import Data.List (List(..), (:))
import Data.Map as Map
import Data.Maybe (Maybe(..), fromMaybe, maybe)
import Data.Nullable (Nullable, toNullable)
import Data.Set as Set
import Data.String.CodeUnits as SCU
import Data.Tuple (Tuple(..))
import Data.Function.Uncurried (Fn2, Fn3, Fn4, Fn7, mkFn2, mkFn3, mkFn4, mkFn7, runFn2, runFn3, runFn4, runFn5, runFn7)
import FastArray as F
import Partial.Unsafe (unsafePartial)

-- サイコロの6面：上・奥(↑)・右・手前・左・下
type Faces = { t :: Int, n :: Int, e :: Int, s :: Int, w :: Int, b :: Int }

-- 盤面：cell は「サイコロ番号+1（0 = 空き）」、x/z/o/s/ch はサイコロごと
-- s：0 = ふつう、1 = 沈んでいる、2 = 消えた
type State =
  { size :: Int
  , cx :: Int
  , cz :: Int
  , cell :: Array Int
  , x :: Array Int
  , z :: Array Int
  , o :: Array Int
  , s :: Array Int
  , ch :: Array Int
  , sunk :: Int
  , maxChain :: Int
  , ones :: Int
  , moved :: Boolean
  }

-- 操作：ふつう・Shift・ジャンプ・サイコロごとジャンプ
data Mode = Normal | Special | Jump | Flip

derive instance eqMode :: Eq Mode

type Move = { mode :: String, dist :: Int }

parseMode :: String -> Mode
parseMode = case _ of
  "special" -> Special
  "jump" -> Jump
  "flip" -> Flip
  _ -> Normal

-- ↑ → ↓ ←
dirs :: Array (Tuple Int Int)
dirs = [ Tuple 0 (-1), Tuple 1 0, Tuple 0 1, Tuple (-1) 0 ]

dxOf :: Int -> Int
dxOf = case _ of
  1 -> 1
  3 -> -1
  _ -> 0

dzOf :: Int -> Int
dzOf = case _ of
  0 -> -1
  2 -> 1
  _ -> 0

-- 添字が範囲内なのが分かっている所で使う（FastArray.ix をそのまま呼ぶ形）
ix :: Array Int -> Int -> Int
ix a i = runFn2 F.ix a i

rollFaces :: Faces -> Int -> Faces
rollFaces f = case _ of
  0 -> { t: f.s, n: f.t, b: f.n, s: f.b, e: f.e, w: f.w }
  2 -> { t: f.n, s: f.t, b: f.s, n: f.b, e: f.e, w: f.w }
  1 -> { t: f.w, e: f.t, b: f.e, w: f.b, n: f.n, s: f.s }
  _ -> { t: f.e, w: f.t, b: f.w, e: f.b, n: f.n, s: f.s }

keyOf :: Faces -> Int
keyOf f = f.t * 10 + f.n

-- 24通りの向き（上の目と奥の目で決まる）。基本の向きから転がして見つけた順に番号を付ける
orient :: Array Faces
orient = go [ base ] (Set.singleton (keyOf base)) [ base ]
  where
  base = { t: 1, b: 6, s: 2, n: 5, e: 3, w: 4 }
  go acc seen queue = case A.uncons queue of
    Nothing -> acc
    Just { head: f, tail: rest } ->
      let
        step st d =
          let g = rollFaces f d
          in if Set.member (keyOf g) st.seen then st
             else { acc: A.snoc st.acc g, seen: Set.insert (keyOf g) st.seen, q: A.snoc st.q g }
        r = foldl step { acc, seen, q: rest } [ 0, 1, 2, 3 ]
      in go r.acc r.seen r.q

orientIdx :: Map.Map Int Int
orientIdx = Map.fromFoldable (A.mapWithIndex (\i f -> Tuple (keyOf f) i) orient)

orientOf :: Int -> Int -> Maybe Int
orientOf t n = Map.lookup (t * 10 + n) orientIdx

orientOfJs :: Int -> Int -> Nullable Int
orientOfJs t n = toNullable (orientOf t n)

-- roll !! 向き !! 方向 = 転がした後の向き
roll :: Array (Array Int)
roll = map (\f -> map (\d -> fromMaybe 0 (Map.lookup (keyOf (rollFaces f d)) orientIdx)) [ 0, 1, 2, 3 ]) orient

rollTo :: Int -> Int -> Int
rollTo o d = runFn2 F.ix (unsafePartial (A.unsafeIndex roll o)) d

topFace :: Array Int
topFace = map _.t orient

topOf :: Fn2 State Int Int
topOf = mkFn2 \st i -> runFn2 F.ix topFace (runFn2 F.ix st.o i)

makeState :: Int -> Array Int -> Array (Array Int) -> State
makeState size start dice =
  foldl place empty (A.mapWithIndex Tuple dice)
  where
  cnt = A.length dice
  zeros = A.replicate cnt 0
  empty =
    { size
    , cx: fromMaybe 0 (start A.!! 0)
    , cz: fromMaybe 0 (start A.!! 1)
    , cell: A.replicate (size * size) 0
    , x: zeros, z: zeros, o: zeros, s: zeros, ch: zeros
    , sunk: 0, maxChain: 0, ones: 0, moved: false
    }
  place st (Tuple i d) =
    let
      dx = ix d 0
      dz = ix d 1
    in st { cell = runFn3 F.set1 st.cell (dz * size + dx) (i + 1), x = runFn3 F.set1 st.x i dx, z = runFn3 F.set1 st.z i dz, o = runFn3 F.set1 st.o i (ix d 2) }

inB :: Fn3 State Int Int Boolean
inB = mkFn3 \st x z -> x >= 0 && z >= 0 && x < st.size && z < st.size

dieAt :: Fn3 State Int Int Int
dieAt = mkFn3 \st x z -> if x >= 0 && z >= 0 && x < st.size && z < st.size then runFn2 F.ix st.cell (z * st.size + x) - 1 else -1

-- 上下左右の隣にあるサイコロ（↑→↓← の順）
neighbors :: Fn2 State Int (Array Int)
neighbors = mkFn2 \st i ->
  let
    x = runFn2 F.ix st.x i
    z = runFn2 F.ix st.z i
  in
    A.filter (_ >= 0) [ runFn3 dieAt st x (z - 1), runFn3 dieAt st (x + 1) z, runFn3 dieAt st x (z + 1), runFn3 dieAt st (x - 1) z ]

-- 隣のサイコロ（↑→↓← の順）それぞれで f を畳み込む（配列を作らない）
foldNb :: forall a. Fn4 State Int (a -> Int -> a) a a
foldNb = mkFn4 \st i f acc ->
  let
    x = runFn2 F.ix st.x i
    z = runFn2 F.ix st.z i
    g a k = if k >= 0 then f a k else a
  in
    g (g (g (g acc (runFn3 dieAt st x (z - 1))) (runFn3 dieAt st (x + 1) z)) (runFn3 dieAt st x (z + 1))) (runFn3 dieAt st (x - 1) z)

-- list のサイコロを沈める。1の目でない消え方なら、area の隣の1の目（とそれに繋がる1の目）も一緒に沈める
sink :: Array Int -> Int -> Boolean -> Array Int -> State -> State
sink list chain isOne area st0
  | A.null list = st0
  | otherwise =
      let
        n = A.length list
        st1 = st0
          { s = foldl (\a i -> runFn3 F.set1 a i 1) st0.s list
          , ch = foldl (\a i -> runFn3 F.set1 a i chain) st0.ch list
          , sunk = st0.sunk + n
          , maxChain = max st0.maxChain chain
          , ones = if isOne then st0.ones + n else st0.ones
          }
      in
        if isOne then st1
        else
          let
            -- 隣の1の目と、それに繋がる1の目（集めた順は結果に関係しない）
            add acc k = if runFn2 F.ix st1.s k == 0 && runFn2 topOf st1 k == 1 && not (A.elem k acc.seen) then { seen: A.snoc acc.seen k, q: k : acc.q } else acc
            grow acc = case acc.q of
              Nil -> acc.seen
              c : rest -> grow (runFn4 foldNb st1 c add (acc { q = rest }))
            firsts = foldl (\acc d -> runFn4 foldNb st1 d add acc) { seen: [], q: Nil } area
            found = grow firsts
          in
            if A.null found then st1 else sink found chain true found st1

-- 同じ目でつながった塊（沈んでいるサイコロも含む）。サイコロは少ないので、調べたものは配列で持つ
groupOf :: State -> Int -> Int -> Array Int
groupOf st v i = go [ i ] (i : Nil)
  where
  -- 待ち行列はリスト（配列の先頭を取り出すと毎回写しを作って遅い）
  go seen = case _ of
    Nil -> seen
    c : rest ->
      let
        step acc k = if runFn2 topOf st k == v && not (A.elem k acc.seen) then { seen: A.snoc acc.seen k, q: k : acc.q } else acc
        r = runFn4 foldNb st c step { seen, q: rest }
      in go r.seen r.q

checkMatch :: Int -> State -> State
checkMatch i st
  | runFn2 F.ix st.s i /= 0 = st
  | runFn2 topOf st i == 1 =
      case A.find (\k -> runFn2 F.ix st.s k == 1) (runFn2 neighbors st i) of
        Just sk -> sink [ i ] (max 1 (runFn2 F.ix st.ch sk)) true [ i ] st
        Nothing -> st
  | otherwise =
      let
        v = runFn2 topOf st i
        group = groupOf st v i
        sinking = A.filter (\g -> runFn2 F.ix st.s g == 1) group
        normals = A.filter (\g -> runFn2 F.ix st.s g == 0) group
      in
        if not (A.null sinking) then
          let
            chain = foldl (\m g -> max m (runFn2 F.ix st.ch g)) 0 sinking + 1
            st' = st { ch = foldl (\a g -> runFn3 F.set1 a g chain) st.ch sinking }
          in sink normals chain false group st'
        else if A.length normals >= v then sink normals 1 false group st
        else st

-- 操作。成功したら新しい盤面（moved = サイコロが動いた）、だめなら Nothing
-- サイコロが動いた手が終わったら、その手より前から沈んでいたサイコロは消える
act :: State -> Int -> Mode -> Int -> Maybe State
act s0 = actAt s0 s0.cx s0.cz

-- 生き物が (cx,cz) にいるとして手を打つ（盤面の生き物の位置は使わない。探索で位置だけ変えた写しを作らずに済む）
actAt :: State -> Int -> Int -> Int -> Mode -> Int -> Maybe State
actAt s0 cx cz dir mode dist = map finish (act0 s0 cx cz dir mode dist)
  where
  -- 手の前から沈んでいたサイコロ（s = 1）は、手が終わると消し切る（s = 2・マスを空ける）
  finish t
    | not t.moved || not (A.any (_ == 1) s0.s) = t
    | otherwise =
        t
          { s = A.mapWithIndex (\i v -> if runFn2 F.ix s0.s i == 1 then 2 else v) t.s
          , cell = A.mapWithIndex (\k c -> if c > 0 && runFn2 F.ix s0.s (c - 1) == 1 && runFn2 F.ix t.z (c - 1) * t.size + runFn2 F.ix t.x (c - 1) == k then 0 else c) t.cell
          }

actJs :: State -> Int -> String -> Int -> Nullable State
actJs s0 dir mode dist = toNullable (act s0 dir (parseMode mode) dist)

actAtJs :: State -> Int -> Int -> Int -> String -> Int -> Nullable State
actAtJs s0 cx cz dir mode dist = toNullable (actAt s0 cx cz dir (parseMode mode) dist)

-- k 回続けて dir へ転がした向き
rollN :: Int -> Int -> Int -> Int
rollN o dir k = if k <= 0 then o else rollN (rollTo o dir) dir (k - 1)

walkTo :: Int -> Int -> State -> State
walkTo x z st = st { cx = x, cz = z, moved = false }

-- サイコロ i を向き o にして (tx,tz) へ動かし、生き物は (cx,cz) へ（盤面の写しは1回だけ作る）
moveTo :: Fn7 Int Int Int Int Int Int State State
moveTo = mkFn7 \i o tx tz cx cz st ->
  st
    { cell = runFn5 F.set2 st.cell (runFn2 F.ix st.z i * st.size + runFn2 F.ix st.x i) 0 (tz * st.size + tx) (i + 1)
    , x = runFn3 F.set1 st.x i tx
    , z = runFn3 F.set1 st.z i tz
    , o = if runFn2 F.ix st.o i == o then st.o else runFn3 F.set1 st.o i o
    , cx = cx
    , cz = cz
    , moved = true
    }

act0 :: State -> Int -> Int -> Int -> Mode -> Int -> Maybe State
act0 s0 cx cz dir mode dist =
  let
    dx = dxOf dir
    dz = dzOf dir
    here = runFn3 dieAt s0 cx cz
    nx = cx + dx
    nz = cz + dz
  in
    case mode of
      Flip
        | here < 0 -> push s0 cx cz dir true
        | runFn2 F.ix s0.s here /= 0 -> Nothing
        | otherwise ->
            let
              tx = cx + dx * dist
              tz = cz + dz * dist
            in
              if not (runFn3 inB s0 tx tz) || runFn3 dieAt s0 tx tz >= 0 then Nothing
              else
                let o' = rollN (runFn2 F.ix s0.o here) dir dist
                in Just (checkMatch here (runFn7 moveTo here o' tx tz tx tz s0))
      Jump
        | dist == 1 -> if runFn3 inB s0 nx nz then Just (walkTo nx nz s0) else Nothing
        | here < 0 -> actAt s0 cx cz dir Normal dist
        | otherwise ->
            let
              jx = cx + dx * 2
              jz = cz + dz * 2
            in if runFn3 inB s0 jx jz then Just (walkTo jx jz s0) else Nothing
      _
        | not (runFn3 inB s0 nx nz) -> Nothing
        | otherwise ->
            let there = runFn3 dieAt s0 nx nz
            in
              if here >= 0 then
                -- 飛び降りる / 隣のサイコロへ乗り移る / サイコロを転がす
                if mode == Special || there >= 0 then Just (walkTo nx nz s0)
                else if runFn2 F.ix s0.s here == 0 then
                  Just (checkMatch here (runFn7 moveTo here (rollTo (runFn2 F.ix s0.o here) dir) nx nz nx nz s0))
                else Nothing
              else if there < 0 then Just (walkTo nx nz s0)
              else if mode == Special then push s0 cx cz dir false
              else Just (walkTo nx nz s0) -- 登る

-- 床の上から隣のサイコロを押す。one なら1マスだけ、そうでなければ何かに当たるまで
push :: State -> Int -> Int -> Int -> Boolean -> Maybe State
push s0 cx cz dir one =
  let
    dx = dxOf dir
    dz = dzOf dir
    nx = cx + dx
    nz = cz + dz
    d = runFn3 dieAt s0 nx nz
    free k = let bx = nx + dx * (k + 1)
                 bz = nz + dz * (k + 1)
             in runFn3 inB s0 bx bz && runFn3 dieAt s0 bx bz < 0
    slide k = if free k then slide (k + 1) else k
    far = slide 0
  in
    if d < 0 || runFn2 F.ix s0.s d /= 0 || far == 0 then Nothing
    else
      let dist = if one then 1 else far
      in Just (checkMatch d (runFn7 moveTo d (runFn2 F.ix s0.o d) (nx + dx * dist) (nz + dz * dist) nx nz s0))

movesets :: { basic :: Array Move, hop :: Array Move, jump :: Array Move, all :: Array Move }
movesets =
  { basic: [ m "normal" 2 ]
  , hop: [ m "normal" 2, m "special" 2 ]
  , jump: [ m "normal" 2, m "special" 2, m "jump" 2, m "jump" 1 ]
  , all: [ m "normal" 2, m "special" 2, m "jump" 2, m "jump" 1, m "flip" 2, m "flip" 1 ]
  }
  where
  m mode dist = { mode, dist }

-- サイコロの並びだけのキー（生き物の位置は含まない）
diceKey :: State -> String
diceKey st = foldl (\acc c -> acc <> cellKey c) "" st.cell
  where
  cellKey c
    | c == 0 = "."
    | otherwise =
        let
          d = c - 1
          sv = ix st.s d
          letter = maybe "?" SCU.singleton (fromCharCode (65 + ix st.o d + sv * 24))
        in letter <> (if sv /= 0 then show (ix st.ch d) else "")

allSunk :: State -> Boolean
allSunk st = all (_ /= 0) st.s
