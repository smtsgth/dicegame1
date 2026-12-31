-- CPU の思考を JavaScript から使う入口（無いことを Maybe でなく null で表す）
module AI.Js
  ( JsMove
  , JsWorld
  , JsCreature
  , thinkJs
  , mindJs
  , modesJs
  ) where

import Prelude

import FastArray as F
import Data.Function.Uncurried (Fn2, mkFn2, runFn2, runFn4)
import Data.Lazy (defer)
import Data.Map as Map
import Data.Maybe (Maybe(..))
import Data.Nullable (Nullable, toMaybe, toNullable)
import Data.Tuple (Tuple(..))
import AI (think)
import AI.Memory (posKey)
import AI.Monad (runState)
import AI.Types (Ctx, Die, Params, Target, World)
import AI.Util (imax, surfaceOf)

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
  -- 以下は盤面の調べ方。盤の外は「無い・高さ 0」を返す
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
