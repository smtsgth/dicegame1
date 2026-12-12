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
  ) where

import Prelude

import Data.Array as A
import Data.Char (fromCharCode)
import Data.Foldable (all, foldl, maximum)
import Data.List (List(..), (:))
import Data.Map as Map
import Data.Maybe (Maybe(..), fromMaybe, maybe)
import Data.Nullable (Nullable, toNullable)
import Data.Set as Set
import Data.String.CodeUnits as SCU
import Data.Tuple (Tuple(..))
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

dirAt :: Int -> Tuple Int Int
dirAt d = fromMaybe (Tuple 0 0) (dirs A.!! d)

-- 添字が範囲内なのが分かっている所で使う
ix :: Array Int -> Int -> Int
ix a i = unsafePartial (A.unsafeIndex a i)

setAt :: Int -> Int -> Array Int -> Array Int
setAt i v a = fromMaybe a (A.updateAt i v a)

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
rollTo o d = unsafePartial (A.unsafeIndex (A.unsafeIndex roll o) d)

topFace :: Array Int
topFace = map _.t orient

topOf :: State -> Int -> Int
topOf st i = ix topFace (ix st.o i)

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
    in st { cell = setAt (dz * size + dx) (i + 1) st.cell, x = setAt i dx st.x, z = setAt i dz st.z, o = setAt i (ix d 2) st.o }

-- 手を打つ前の写し（moved は打つたびに false から）
fresh :: State -> State
fresh st = st { moved = false }

inB :: State -> Int -> Int -> Boolean
inB st x z = x >= 0 && z >= 0 && x < st.size && z < st.size

dieAt :: State -> Int -> Int -> Int
dieAt st x z = if inB st x z then ix st.cell (z * st.size + x) - 1 else -1

moveDie :: Int -> Int -> Int -> State -> State
moveDie i x z st =
  st
    { cell = setAt (z * st.size + x) (i + 1) (setAt (ix st.z i * st.size + ix st.x i) 0 st.cell)
    , x = setAt i x st.x
    , z = setAt i z st.z
    , moved = true
    }

-- 上下左右の隣にあるサイコロ（↑→↓← の順）
neighbors :: State -> Int -> Array Int
neighbors st i = A.filter (_ >= 0) (map (\(Tuple dx dz) -> dieAt st (ix st.x i + dx) (ix st.z i + dz)) dirs)

-- list のサイコロを沈める。1の目でない消え方なら、area の隣の1の目（とそれに繋がる1の目）も一緒に沈める
sink :: Array Int -> Int -> Boolean -> Array Int -> State -> State
sink list chain isOne area st0
  | A.null list = st0
  | otherwise =
      let
        marked = foldl (\st i -> st { s = setAt i 1 st.s, ch = setAt i chain st.ch }) st0 list
        st1 = marked { sunk = marked.sunk + A.length list, maxChain = max marked.maxChain chain }
      in
        if isOne then st1 { ones = st1.ones + A.length list }
        else
          let
            isOneDie seen n = ix st1.s n == 0 && topOf st1 n == 1 && not (Set.member n seen)
            grow seen frontier = case A.uncons frontier of
              Nothing -> seen
              Just { head: c, tail: rest } ->
                let new = A.nub (A.filter (isOneDie seen) (neighbors st1 c))
                in grow (foldl (flip Set.insert) seen new) (rest <> new)
            firsts = A.nub (A.filter (isOneDie Set.empty) (A.concatMap (neighbors st1) area))
            found = A.fromFoldable (grow (Set.fromFoldable firsts) firsts)
          in
            if A.null found then st1 else sink found chain true found st1

-- 同じ目でつながった塊（沈んでいるサイコロも含む）
groupOf :: State -> Int -> Int -> Array Int
groupOf st v i = A.fromFoldable (go (Set.singleton i) (i : Nil))
  where
  -- 待ち行列はリスト（配列の先頭を取り出すと毎回写しを作って遅い）
  go seen = case _ of
    Nil -> seen
    c : rest ->
      let new = A.nub (A.filter (\n -> not (Set.member n seen) && topOf st n == v) (neighbors st c))
      in go (foldl (flip Set.insert) seen new) (A.foldr (:) rest new)

checkMatch :: Int -> State -> State
checkMatch i st
  | ix st.s i /= 0 = st
  | topOf st i == 1 =
      case A.find (\n -> ix st.s n == 1) (neighbors st i) of
        Just sk -> sink [ i ] (max 1 (ix st.ch sk)) true [ i ] st
        Nothing -> st
  | otherwise =
      let
        v = topOf st i
        group = groupOf st v i
        sinking = A.filter (\g -> ix st.s g == 1) group
        normals = A.filter (\g -> ix st.s g == 0) group
      in
        if not (A.null sinking) then
          let
            chain = fromMaybe 0 (maximum (map (ix st.ch) sinking)) + 1
            st' = foldl (\a g -> a { ch = setAt g chain a.ch }) st sinking
          in sink normals chain false group st'
        else if A.length normals >= v then sink normals 1 false group st
        else st

-- 操作。成功したら新しい盤面（moved = サイコロが動いた）、だめなら Nothing
-- サイコロが動いた手が終わったら、その手より前から沈んでいたサイコロは消える
act :: State -> Int -> Mode -> Int -> Maybe State
act s0 dir mode dist = map finish (act0 s0 dir mode dist)
  where
  -- 手の前から沈んでいたサイコロ（s = 1）は、手が終わると消し切る（s = 2・マスを空ける）
  finish t
    | not t.moved || not (A.any (_ == 1) s0.s) = t
    | otherwise =
        t
          { s = A.mapWithIndex (\i v -> if ix s0.s i == 1 then 2 else v) t.s
          , cell = A.mapWithIndex (\k c -> if c > 0 && ix s0.s (c - 1) == 1 && ix t.z (c - 1) * t.size + ix t.x (c - 1) == k then 0 else c) t.cell
          }

actJs :: State -> Int -> String -> Int -> Nullable State
actJs s0 dir mode dist = toNullable (act s0 dir (parseMode mode) dist)

walkTo :: Int -> Int -> State -> State
walkTo x z st = (fresh st) { cx = x, cz = z }

act0 :: State -> Int -> Mode -> Int -> Maybe State
act0 s0 dir mode dist =
  let
    Tuple dx dz = dirAt dir
    here = dieAt s0 s0.cx s0.cz
    nx = s0.cx + dx
    nz = s0.cz + dz
  in
    case mode of
      Flip
        | here < 0 -> push s0 dir true
        | ix s0.s here /= 0 -> Nothing
        | otherwise ->
            let
              tx = s0.cx + dx * dist
              tz = s0.cz + dz * dist
            in
              if not (inB s0 tx tz) || dieAt s0 tx tz >= 0 then Nothing
              else
                let o' = foldl (\o _ -> rollTo o dir) (ix s0.o here) (A.replicate dist unit)
                in Just (checkMatch here ((moveDie here tx tz (fresh s0) { o = setAt here o' s0.o }) { cx = tx, cz = tz }))
      Jump
        | dist == 1 -> if inB s0 nx nz then Just (walkTo nx nz s0) else Nothing
        | here < 0 -> act s0 dir Normal dist
        | otherwise ->
            let
              jx = s0.cx + dx * 2
              jz = s0.cz + dz * 2
            in if inB s0 jx jz then Just (walkTo jx jz s0) else Nothing
      _
        | not (inB s0 nx nz) -> Nothing
        | otherwise ->
            let there = dieAt s0 nx nz
            in
              if here >= 0 then
                -- 飛び降りる / 隣のサイコロへ乗り移る / サイコロを転がす
                if mode == Special || there >= 0 then Just (walkTo nx nz s0)
                else if ix s0.s here == 0 then
                  let st = (fresh s0) { o = setAt here (rollTo (ix s0.o here) dir) s0.o }
                  in Just (checkMatch here ((moveDie here nx nz st) { cx = nx, cz = nz }))
                else Nothing
              else if there < 0 then Just (walkTo nx nz s0)
              else if mode == Special then push s0 dir false
              else Just (walkTo nx nz s0) -- 登る

-- 床の上から隣のサイコロを押す。one なら1マスだけ、そうでなければ何かに当たるまで
push :: State -> Int -> Boolean -> Maybe State
push s0 dir one =
  let
    Tuple dx dz = dirAt dir
    nx = s0.cx + dx
    nz = s0.cz + dz
    d = dieAt s0 nx nz
    free k = let bx = nx + dx * (k + 1)
                 bz = nz + dz * (k + 1)
             in inB s0 bx bz && dieAt s0 bx bz < 0
    slide k = if free k then slide (k + 1) else k
    far = slide 0
  in
    if d < 0 || ix s0.s d /= 0 || far == 0 then Nothing
    else
      let dist = if one then 1 else far
      in Just (checkMatch d ((moveDie d (nx + dx * dist) (nz + dz * dist) (fresh s0)) { cx = nx, cz = nz }))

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
