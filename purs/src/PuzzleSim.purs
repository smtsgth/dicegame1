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
  , actAtFnJs
  , actAtModeFnJs
  ) where

import Prelude

import Data.Array as A
import Data.Char (fromCharCode)
import Data.Foldable (all, foldl)
import Data.List (List(..), (:))
import Data.Map as Map
import Data.Maybe (Maybe(..), fromMaybe, maybe)
import Data.Nullable (Nullable, notNull, null, toNullable)
import Data.Set as Set
import Data.String.CodeUnits as SCU
import Data.Tuple (Tuple(..))
import Data.Function.Uncurried (Fn2, Fn3, Fn4, Fn5, Fn6, Fn7, mkFn2, mkFn3, mkFn4, mkFn5, mkFn6, mkFn7, runFn2, runFn3, runFn4, runFn5, runFn6, runFn7)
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

-- やり方の名前 → 種類
parseMode :: String -> Mode
parseMode = case _ of
  "special" -> Special
  "jump" -> Jump
  "flip" -> Flip
  _ -> Normal

-- ↑ → ↓ ←
dirs :: Array (Tuple Int Int)
dirs = [ Tuple 0 (-1), Tuple 1 0, Tuple 0 1, Tuple (-1) 0 ]

-- 向き → x の増分
dxOf :: Int -> Int
dxOf = case _ of
  1 -> 1
  3 -> -1
  _ -> 0

-- 向き → z の増分
dzOf :: Int -> Int
dzOf = case _ of
  0 -> -1
  2 -> 1
  _ -> 0

-- 添字が範囲内なのが分かっている所で使う（FastArray.ix をそのまま呼ぶ形）
ix :: Array Int -> Int -> Int
ix a i = runFn2 F.ix a i

-- 向き d へ転がした後の6面
rollFaces :: Faces -> Int -> Faces
rollFaces f = case _ of
  0 -> { t: f.s, n: f.t, b: f.n, s: f.b, e: f.e, w: f.w }
  2 -> { t: f.n, s: f.t, b: f.s, n: f.b, e: f.e, w: f.w }
  1 -> { t: f.w, e: f.t, b: f.e, w: f.b, n: f.n, s: f.s }
  _ -> { t: f.e, w: f.t, b: f.w, e: f.b, n: f.n, s: f.s }

-- 上の目と奥の目だけで、向きは1つに決まる
keyOf :: Faces -> Int
keyOf f = f.t * 10 + f.n

-- 24通りの向き（上の目と奥の目で決まる）。基本の向きから転がして見つけた順に番号を付ける
orient :: Array Faces
orient = go [ base ] (Set.singleton (keyOf base)) [ base ]
  where
  base = { t: 1, b: 6, s: 2, n: 5, e: 3, w: 4 }
  -- 1つの向きから四方へ転がして、まだ無い向きを足していく。全部で 24 通りになる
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

-- 向き → 番号
orientIdx :: Map.Map Int Int
orientIdx = Map.fromFoldable (A.mapWithIndex (\i f -> Tuple (keyOf f) i) orient)

-- 上の目 t・奥の目 n の向きの番号
orientOf :: Int -> Int -> Maybe Int
orientOf t n = Map.lookup (t * 10 + n) orientIdx

-- JavaScript 用（無ければ null）
orientOfJs :: Int -> Int -> Nullable Int
orientOfJs t n = toNullable (orientOf t n)

-- roll !! 向き !! 方向 = 転がした後の向き
roll :: Array (Array Int)
roll = map (\f -> map (\d -> fromMaybe 0 (Map.lookup (keyOf (rollFaces f d)) orientIdx)) [ 0, 1, 2, 3 ]) orient

-- rollFlat !! (向き * 4 + 方向) = 転がした後の向き（roll を平らにしたもの）
rollFlat :: Array Int
rollFlat = A.concat roll

-- 向き o を d へ転がした後
rollTo :: Int -> Int -> Int
rollTo o d = runFn2 F.ix rollFlat (o * 4 + d)

-- 向き → 上の目
topFace :: Array Int
topFace = map _.t orient

-- サイコロ i の上の目
topOf :: Fn2 State Int Int
topOf = mkFn2 \st i -> runFn2 F.ix topFace (runFn2 F.ix st.o i)

-- 盤の広さ・始まりの場所・サイコロ [x, z, 向き] から、始まりの状態を作る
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
  -- cell には「サイコロの番号＋1」を入れる（0 は空き）
  place st (Tuple i d) =
    let
      dx = ix d 0
      dz = ix d 1
    in st { cell = runFn3 F.set1 st.cell (dz * size + dx) (i + 1), x = runFn3 F.set1 st.x i dx, z = runFn3 F.set1 st.z i dz, o = runFn3 F.set1 st.o i (ix d 2) }

-- 盤の中か
inB :: Fn3 State Int Int Boolean
inB = mkFn3 \st x z -> x >= 0 && z >= 0 && x < st.size && z < st.size

-- マスのサイコロの番号（無ければ -1）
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
sink :: Fn5 (Array Int) Int Boolean (Array Int) State State
sink = mkFn5 sink'

-- サイコロを沈み中（s = 1）にして連鎖の数 ch を付け、沈めた数 sunk・最大の連鎖 maxChain・1の目で沈んだ数 ones を足す
sink' :: Array Int -> Int -> Boolean -> Array Int -> State -> State
sink' list chain isOne area st0
  | A.null list = st0
  | otherwise =
      let
        -- 状態 s を 1（沈み中）にし、連鎖の数と集計を足す
        n = A.length list
        st1 = st0
          { s = foldl (\a i -> runFn3 F.set1 a i 1) st0.s list
          , ch = foldl (\a i -> runFn3 F.set1 a i chain) st0.ch list
          , sunk = st0.sunk + n
          , maxChain = imax st0.maxChain chain
          , ones = if isOne then st0.ones + n else st0.ones
          }
      in
        if isOne then st1
        else
          let
            -- 隣の1の目と、それに繋がる1の目（集めた順は結果に関係しない）
            add acc k = if runFn2 F.ix st1.s k == 0 && runFn2 topOf st1 k == 1 && not (runFn2 F.has acc.seen k) then { seen: A.snoc acc.seen k, q: k : acc.q } else acc
            grow acc = case acc.q of
              Nil -> acc.seen
              c : rest -> grow (runFn4 foldNb st1 c add (acc { q = rest }))
            firsts = foldl (\acc d -> runFn4 foldNb st1 d add acc) { seen: [], q: Nil } area
            found = grow firsts
          in
            if A.null found then st1 else sink' found chain true found st1

-- 同じ目でつながった塊（沈んでいるサイコロも含む）。サイコロは少ないので、調べたものは配列で持つ
groupOf :: Fn3 State Int Int (Array Int)
groupOf = mkFn3 \st v i ->
  let
    -- 待ち行列はリスト（配列の先頭を取り出すと毎回写しを作って遅い）
    step acc k = if runFn2 topOf st k == v && not (runFn2 F.has acc.seen k) then { seen: A.snoc acc.seen k, q: k : acc.q } else acc
    go seen = case _ of
      Nil -> seen
      c : rest ->
        let r = runFn4 foldNb st c step { seen, q: rest }
        in go r.seen r.q
  in go [ i ] (i : Nil)

-- サイコロ i が動いた後の、そろい判定
checkMatch :: Fn2 Int State State
checkMatch = mkFn2 \i st ->
  if runFn2 F.ix st.s i /= 0 then st
  else
    let
      v = runFn2 topOf st i
    in
      if v == 1 then
        -- 1の目：隣に沈んでいるサイコロがあれば、その連鎖で一緒に沈む
        case A.find (\k -> runFn2 F.ix st.s k == 1) (runFn2 neighbors st i) of
          Just sk -> runFn5 sink [ i ] (imax 1 (runFn2 F.ix st.ch sk)) true [ i ] st
          Nothing -> st
      -- 隣に同じ目が1つも無ければ、塊はこのサイコロだけ（2以上の目は1つでは消えない）
      else if not (runFn3 sameNb st i v) then st
      else
        let
          -- 塊の中に沈み中のサイコロがあれば連鎖（今の最大＋1）。無ければ、目の数以上そろった時だけ沈む
          group = runFn3 groupOf st v i
          sinking = A.filter (\g -> runFn2 F.ix st.s g == 1) group
          normals = A.filter (\g -> runFn2 F.ix st.s g == 0) group
        in
          if not (A.null sinking) then
            let
              chain = A.foldl (\m g -> imax m (runFn2 F.ix st.ch g)) 0 sinking + 1
              st' = st { ch = A.foldl (\c g -> runFn3 F.set1 c g chain) st.ch sinking }
            in runFn5 sink normals chain false group st'
          else if A.length normals >= v then runFn5 sink normals 1 false group st
          else st

-- 隣（上下左右）に上の目が v のサイコロがあるか
sameNb :: Fn3 State Int Int Boolean
sameNb = mkFn3 \st i v ->
  let
    x = runFn2 F.ix st.x i
    z = runFn2 F.ix st.z i
    is k = k >= 0 && runFn2 topOf st k == v
  in
    is (runFn3 dieAt st x (z - 1)) || is (runFn3 dieAt st (x + 1) z) || is (runFn3 dieAt st x (z + 1)) || is (runFn3 dieAt st (x - 1) z)

-- 整数の大きい方（Ord を通さない）
imax :: Int -> Int -> Int
imax a b = if a > b then a else b

-- 操作。成功したら新しい盤面（moved = サイコロが動いた）、だめなら Nothing
-- サイコロが動いた手が終わったら、その手より前から沈んでいたサイコロは消える
act :: State -> Int -> Mode -> Int -> Maybe State
act s0 = actAt s0 s0.cx s0.cz

-- 生き物が (cx,cz) にいるとして手を打つ（盤面の生き物の位置は使わない。探索で位置だけ変えた写しを作らずに済む）
actAt :: State -> Int -> Int -> Int -> Mode -> Int -> Maybe State
actAt s0 cx cz dir mode dist = runFn6 actAtF s0 cx cz dir mode dist

-- 1手打つ。沈みかけは、次にサイコロを動かした時に消える
actAtF :: Fn6 State Int Int Int Mode Int (Maybe State)
actAtF = mkFn6 \s0 cx cz dir mode dist ->
  case runFn6 act0 s0 cx cz dir mode dist of
    Just t -> Just (runFn2 finish s0 t)
    Nothing -> Nothing

-- 手の前（s0）から沈んでいたサイコロ（s = 1）は、サイコロが動いた手が終わると消し切る（s = 2・マスを空ける）
finish :: Fn2 State State State
finish = mkFn2 \s0 t ->
  if not t.moved || not (anyOne s0.s) then t
  else vanishFrom s0.s t 0

-- 前から沈んでいたサイコロ（s0s で 1）を k 番から順に消し切る
vanishFrom :: Array Int -> State -> Int -> State
vanishFrom s0s acc k =
  if k >= A.length s0s then acc
  else if runFn2 F.ix s0s k == 1 then
    let
      c = runFn2 F.ix acc.z k * acc.size + runFn2 F.ix acc.x k
      vanished = acc { s = runFn3 F.set1 acc.s k 2, cell = if runFn2 F.ix acc.cell c == k + 1 then runFn3 F.set1 acc.cell c 0 else acc.cell }
    in
      vanishFrom s0s vanished (k + 1)
  else vanishFrom s0s acc (k + 1)

-- 沈み中のものがあるか
anyOne :: Array Int -> Boolean
anyOne = A.any (_ == 1)

-- JavaScript 用：やり方を名前で渡す
actJs :: State -> Int -> String -> Int -> Nullable State
actJs s0 dir mode dist = toNullable (act s0 dir (parseMode mode) dist)

-- JavaScript 用：立っている場所も渡す
actAtJs :: State -> Int -> Int -> Int -> String -> Int -> Nullable State
actAtJs s0 cx cz dir mode dist = runFn6 actAtFnJs s0 cx cz dir mode dist

-- JavaScript から引数をまとめて呼ぶ形（お題の生成でたくさん呼ぶので）
actAtFnJs :: Fn6 State Int Int Int String Int (Nullable State)
actAtFnJs = mkFn6 \s0 cx cz dir mode dist -> runFn6 actAtModeFnJs s0 cx cz dir (parseMode mode) dist

-- やり方を Mode で受け取る形（JavaScript 側で文字から Mode へ一度だけ直しておく）
actAtModeFnJs :: Fn6 State Int Int Int Mode Int (Nullable State)
actAtModeFnJs = mkFn6 \s0 cx cz dir mode dist -> case runFn6 act0 s0 cx cz dir mode dist of
  Just t -> notNull (runFn2 finish s0 t)
  Nothing -> null

-- 「降りる・押す」か
isSpecial :: Mode -> Boolean
isSpecial = case _ of
  Special -> true
  _ -> false

-- k 回続けて dir へ転がした向き
rollN :: Int -> Int -> Int -> Int
rollN o dir k = if k <= 0 then o else rollN (rollTo o dir) dir (k - 1)

-- 生き物だけが動く
walkTo :: Fn3 Int Int State State
walkTo = mkFn3 \x z st -> st { cx = x, cz = z, moved = false }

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

-- 消える前の1手。できなければ Nothing
act0 :: Fn6 State Int Int Int Mode Int (Maybe State)
act0 = mkFn6 \s0 cx cz dir mode dist ->
  let
    dx = dxOf dir
    dz = dzOf dir
    here = runFn3 dieAt s0 cx cz
    nx = cx + dx
    nz = cz + dz
  in
    case mode of
      Flip
        -- サイコロの上にいない → 1マス押す／沈み中 → できない／そのほか → サイコロごと跳ぶ
        | here < 0 -> runFn5 push s0 cx cz dir true
        | runFn2 F.ix s0.s here /= 0 -> Nothing
        | otherwise ->
            let
              tx = cx + dx * dist
              tz = cz + dz * dist
            in
              if not (runFn3 inB s0 tx tz) || runFn3 dieAt s0 tx tz >= 0 then Nothing
              else
                let o' = rollN (runFn2 F.ix s0.o here) dir dist
                in Just (runFn2 checkMatch here (runFn7 moveTo here o' tx tz tx tz s0))
      Jump
        | dist == 1 -> if runFn3 inB s0 nx nz then Just (runFn3 walkTo nx nz s0) else Nothing
        -- 床の上からのジャンプは、ふつうに1歩動くのと同じ（床へ歩く・サイコロへ登る）
        | here < 0 -> if runFn3 inB s0 nx nz then Just (runFn3 walkTo nx nz s0) else Nothing
        | otherwise ->
            let
              jx = cx + dx * 2
              jz = cz + dz * 2
            in if runFn3 inB s0 jx jz then Just (runFn3 walkTo jx jz s0) else Nothing
      _
        | not (runFn3 inB s0 nx nz) -> Nothing
        | otherwise ->
            let there = runFn3 dieAt s0 nx nz
            in
              if here >= 0 then
                -- 飛び降りる / 隣のサイコロへ乗り移る / サイコロを転がす
                if isSpecial mode || there >= 0 then Just (runFn3 walkTo nx nz s0)
                else if runFn2 F.ix s0.s here == 0 then
                  Just (runFn2 checkMatch here (runFn7 moveTo here (rollTo (runFn2 F.ix s0.o here) dir) nx nz nx nz s0))
                else Nothing
              else if there < 0 then Just (runFn3 walkTo nx nz s0)
              else if isSpecial mode then runFn5 push s0 cx cz dir false
              else Just (runFn3 walkTo nx nz s0) -- 登る

-- 床の上から隣のサイコロを押す。one なら1マスだけ、そうでなければ何かに当たるまで
push :: Fn5 State Int Int Int Boolean (Maybe State)
push = mkFn5 \s0 cx cz dir one ->
  let
    dx = dxOf dir
    dz = dzOf dir
    nx = cx + dx
    nz = cz + dz
    d = runFn3 dieAt s0 nx nz
  in
    if d < 0 || runFn2 F.ix s0.s d /= 0 then Nothing
    else
      -- far は滑れる最大のマス数。0 なら押せない。押した後は、止まった所でそろうかを調べる
      let far = slideLen s0 nx nz dx dz 0
      in
        if far == 0 then Nothing
        else
          let dist = if one then 1 else far
          in Just (runFn2 checkMatch d (runFn7 moveTo d (runFn2 F.ix s0.o d) (nx + dx * dist) (nz + dz * dist) nx nz s0))

-- (x,z) のサイコロを (dx,dz) へ押すと、何マス滑れるか（k マスは空いていると分かっている）
slideLen :: State -> Int -> Int -> Int -> Int -> Int -> Int
slideLen s0 x z dx dz k =
  let
    bx = x + dx * (k + 1)
    bz = z + dz * (k + 1)
  in
    if runFn3 inB s0 bx bz && runFn3 dieAt s0 bx bz < 0 then slideLen s0 x z dx dz (k + 1) else k

-- 難しさごとに使える動き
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
diceKey st = go "" 0
  where
  n = A.length st.cell
  go acc k = if k >= n then acc else go (acc <> runFn2 cellKey st (runFn2 F.ix st.cell k)) (k + 1)

-- 向き o・状態 s（0〜2）の文字（"A"〜）
letters :: Array String
letters = map (\k -> maybe "?" SCU.singleton (fromCharCode (65 + k))) (A.range 0 71)

-- サイコロの並びを表す文字（同じ盤面を見分ける）
cellKey :: Fn2 State Int String
cellKey = mkFn2 \st c ->
  if c == 0 then "."
  else
    let
      d = c - 1
      sv = runFn2 F.ix st.s d
      letter = unsafePartial (A.unsafeIndex letters (runFn2 F.ix st.o d + sv * 24))
    in
      if sv /= 0 then letter <> show (runFn2 F.ix st.ch d) else letter

-- 全部沈んだか
allSunk :: State -> Boolean
allSunk st = all (_ /= 0) st.s
