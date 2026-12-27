-- CPU の思考ルーチン（もとは src/ai.js の think とその下の関数。JavaScript 版は削除し、ゲームはこれで考える）
-- 歩いて（または跳んで）行けるサイコロを探し、そこから数手転がした結果を評価して、最善手の「最初の1歩」を返す。
--
-- 盤面（World）は読むだけ。CPU ごとの覚えておくこと（Mind）・計測（Stats）・乱数の種は Ctx にまとめ、
-- think は「新しい Ctx」を返す（生き物や aiStats を書き換えない）。
-- 乱数は xorshift32。もとの JS 版の Math.random を同じ乱数にすると、引く順番まで同じで結果も同じだった
-- （その答えを purs/test/ai-golden.json に記録し、purs/test/check-ai.mjs で確かめる）。
--
-- 部品は AI/ の下：
--   Types     CPU の思考で使う型：盤面の見方・考えている CPU・覚えておくこと・手・性格の設定
--   Monad     思考の手順（乱数・覚えていること・計測を持ち回る。中身は Monad.js）
--   Util      CPU の思考の小道具：向き・サイコロの転がし方・マスの見方・数の比べ方
--   Memory    最近いたマスの覚え方と、行ったり来たりを防ぐ減点
--   Evaluate  着いた所の良さの評価：そろうか・連鎖が繋がるか・動いた後の空きへ転がし込めるか
--   Hand      サイコロを持ち上げる・投げる・置く手
--   Reach     歩いて（跳んで）行けるサイコロを探す・周りが混んでいるかを見る
--   Search    行けるサイコロそれぞれの転がし方と跳び方を調べ、一番良い手を探す
--   Moves     できる手の一覧：押し飛ばし・サイコロごとジャンプ
--   Wander    狙いの無い手：気まぐれと、うろつき
--   Floor     床の上にいる時の手：押し飛ばす・近くのサイコロへ歩いてよじ登る
--   Decide    手を決める：気まぐれ → 乗っているサイコロを動かす → 床の上の手
--   Vary      決めた手の言い替え：跳ぶ・押す・サイコロごとジャンプを、性格の頻度で混ぜる
--   Js        CPU の思考を JavaScript から使う入口
module AI
  ( think
  ) where

import Prelude

import Data.Array as A
import Data.Function.Uncurried (runFn2)
import Data.Map as Map
import Data.Maybe (Maybe(..), fromMaybe, isJust)
import AI.Decide (decide)
import AI.Hand (liftUp, throwMove)
import AI.Memory (remember)
import AI.Monad (AI, chance, getMind, modifyMind, modifyStats, pickIndex)
import AI.Moves (flipCands)
import AI.Types (Creature, Die, Move, Params, World)
import AI.Util (dx, dz)
import AI.Vary (vary)

-- 1回の思考：持っていれば投げる手、持ち上げる手を先に調べる。どちらも無ければ手を決めて、好みに合わせて言い替える
think :: World -> Creature -> Params -> AI (Maybe Move)
think w c p = do
  modifyStats \st -> st { think = st.think + 1 }
  -- サイコロを持っていたら投げる（投げる所が無ければ、持ったまま歩いて場所を変える）
  hand <- case c.held of
    Just held -> throwMove w c p held
    Nothing -> liftUp w c p
  mv <- orElse hand do
    again <- flipAgain w c p here
    orElse again (decide w c p >>= varyMaybe)
  finish w c mv
  where
  here = runFn2 w.at c.x c.z
  varyMaybe = case _ of
    Just mv -> Just <$> vary w c p here mv
    Nothing -> pure Nothing

-- 手がもう決まっていればそれを、無ければ next で考えた手を使う（決まっていれば next は動かさず、乱数も引かない）
orElse :: Maybe Move -> AI (Maybe Move) -> AI (Maybe Move)
orElse mv next = if isJust mv then pure mv else next

-- 続けてサイコロごとジャンプ：前の手もそうだった時に、設定の頻度で
flipAgain :: World -> Creature -> Params -> Maybe Die -> AI (Maybe Move)
flipAgain w c p here = do
  m <- getMind
  go <- if m.lastFlip then chance p.flipChain else pure false
  let a = if go then flipCands w c here [ 1, 2 ] else []
  if A.null a then pure Nothing else A.index a <$> pickIndex (A.length a)

-- 決めた手を覚え、計測に数えてから返す
finish :: World -> Creature -> Maybe Move -> AI (Maybe Move)
finish w c mmv = do
  m <- getMind
  let onDie = isJust (runFn2 w.at c.x c.z)
  case mmv of
    Just mv -> do
      let
        key = (if onDie then "die_" else "floor_") <> mv.mode <> (if mv.mode == "flip" then show (fromMaybe 2 mv.dist) else "") <> (if m.planned then "" else "_wander")
        k = if (mv.mode == "jump" || mv.mode == "flip") && onDie then fromMaybe 2 mv.dist else 1
      modifyStats \st -> st { modes = Map.insertWith (+) key 1 st.modes }
      modifyMind \mm -> (remember c.x c.z mm) { lastFlip = mv.mode == "flip" && onDie, next = Just [ c.x + dx mv.dir * k, c.z + dz mv.dir * k ] }
    Nothing -> modifyMind _ { lastFlip = false }
  pure mmv
