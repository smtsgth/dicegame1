-- CPU の思考で使う型：盤面の見方・考えている CPU・覚えておくこと・手・性格の設定
module AI.Types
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
  ) where

import Data.Function.Uncurried (Fn2)
import Data.Lazy (Lazy)
import Data.Map as Map
import Data.Maybe (Maybe(..))
import Data.Nullable (Nullable)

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
