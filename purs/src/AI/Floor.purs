-- 床の上にいる時の手：押し飛ばす・近くのサイコロへ歩いてよじ登る
module AI.Floor
  ( floorMove
  ) where

import Prelude

import Data.Array as A
import Scratch as Scratch
import Data.Function.Uncurried (Fn4, mkFn4, runFn1, runFn2, runFn3, runFn4, runFn8)
import Data.List (List(..), (:))
import Data.List as L
import Data.Maybe (Maybe(..), fromMaybe, isJust, isNothing, maybe)
import AI.Evaluate (evalV)
import AI.Memory (backPenalty)
import AI.Monad (AI, chance, getMind, pickIndex, random)
import AI.Moves (pushDirs, slideMode)
import AI.Types (Creature, Move, Params, World)
import AI.Util (blocked, dirs4, dx, dz, imax, isNormal)
import AI.Wander (explore)

-- 床にいる：押し飛ばしでそろうなら押す。そうでなければ近くのサイコロまで歩いてよじ登る
floorMove :: World -> Creature -> Params -> AI (Maybe Move)
floorMove w c p = do
  -- 順に試して、最初に決まった手を使う：押せる場所を探しに行く → 押し飛ばす → よじ登る → うろつく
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
          -- 押せる条件：列が2段以上で押せる段数まで・高くて登れない・後ろが空いていて生き物がいない・列が全部止まっている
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
          -- いつも押すとくどいので6割の確率で。通ったばかりの方向（back が大きい）は後回し
          r <- random
          if r < 0.6 then do
            mode <- slideMode p
            let o = fromMaybe { dir: 0, back: 0.0 } (A.head (A.sortBy (comparing _.back) opts))
            pure (Just { dir: o.dir, mode, dist: Nothing })
          else pure Nothing
  -- 押し飛ばした先・1マス押した先で消えるか
  tryPush dir = case runFn2 w.at (c.x + dx dir) (c.z + dz dir) of
    Just die | isNormal die && not (runFn2 w.creatureAt die.x die.z) && runFn2 w.height die.x die.z == 1 ->
      -- free k：k 個先の次も空いているか。slide：滑って行ける最も遠いマス数。価値が 30 を超える（消せる）押し方だけを選ぶ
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
  -- 調べたマスが上限（400）に達したら打ち切り。q は今の歩数の残り、qb は次の歩数（逆順に積む）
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
        -- first は、ここへ来る道の最初の1歩の向き（見つかったら、その向きへ歩けばよい）
        ix = nz * w.size + nx
        first = if nd.first < 0 then dir else nd.first
      in
        if blocked w nx nz || runFn3 Scratch.cellHas e.buf ix e.st then bfsGo e nd (dir + 1) q qb i
        else case runFn4 e.step nx nz first nd.first of
          Found mv -> Just mv
          Skip -> bfsGo e nd (dir + 1) q qb i
          MarkOnly -> bfsGo e nd (runFn4 Scratch.cellMark e.buf ix e.st (dir + 1)) q qb i
          MarkPush -> bfsGo e nd (runFn4 Scratch.cellMark e.buf ix e.st (dir + 1)) q ({ x: nx, z: nz, first } : qb) i
