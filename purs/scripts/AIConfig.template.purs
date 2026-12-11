-- CPU の設定画面用のデータ（src/ai.js の AI_PARAM_DEFS・AI_LEVELS・resolveAuto・aiTipText などを PureScript に移したもの）
-- このファイルは purs/scripts/gen-aiconfig.mjs で src/ai.js のデータから作る。手で書き換えるのはひな形（purs/scripts/AIConfig.template.purs）の方
module AIConfig
  ( FmtKind(..)
  , ItemKind(..)
  , ParamDef
  , Level
  , Settings
  , aiParamDefs
  , formatValue
  , formatDef
  , jsNum
  , autoEnabled
  , autoDefault
  , offKeep
  , offDefault
  , easyLevel
  , normalLevel
  , hardLevel
  , oniLevel
  , aiLevels
  , aiLevelNames
  , lookupLevel
  , levelName
  , setZero
  , getNum
  , resolveAuto
  , aiTipText
  ) where

import Prelude

import Data.Array as A
import Data.Foldable (foldl, lookup)
import Data.Int (round)
import Data.Maybe (Maybe(..), fromMaybe)
import Data.Number as Number
import Data.Number.Format (fixed, toString, toStringWith)
import Data.Tuple (Tuple(..))

-- 値の表示の仕方：そのまま（前後に文字）・小数 k 桁・百分率
data FmtKind = Plain String String | Fixed Int String String | Percent

data ItemKind = RangeItem | BoolItem

derive instance eqItemKind :: Eq ItemKind

-- 設定の項目：off は「無効」にできる（割合・頻度の項目）
type ParamDef =
  { key :: String, label :: String, kind :: ItemKind
  , min :: Number, max :: Number, step :: Number
  , fmt :: Maybe FmtKind, tip :: Maybe String, off :: Boolean }

-- CPU の性格（プリセットの値）
type Level =
{{LEVEL_TYPE}}

-- 「自動」の計算に使うゲームの設定
type Settings = { dens :: Number, spawn :: Number, size :: Number, jump1H :: Number, maxStack :: Number, pushMax :: Number }

-- JavaScript の String(数) と同じ書き方
jsNum :: Number -> String
jsNum = toString

formatValue :: FmtKind -> Number -> String
formatValue k v = case k of
  Plain pre post -> pre <> jsNum v <> post
  Fixed d pre post -> pre <> toStringWith (fixed d) v <> post
  Percent -> show (round (v * 100.0)) <> "%"

-- 項目の値の表示（書式の無い項目は値そのまま）
formatDef :: ParamDef -> Number -> String
formatDef d v = case d.fmt of
  Just k -> formatValue k v
  Nothing -> jsNum v

aiParamDefs :: Array ParamDef
aiParamDefs =
  {{DEFS}}

-- 「自動」の機能を使うか（JS 版と同じく使わない）
autoEnabled :: Boolean
autoEnabled = false

-- 初期値で「自動」にする項目
autoDefault :: Array String
autoDefault = []

-- 初期値で「無効」にしない割合・頻度の項目
offKeep :: Array String
offKeep = [ "setup", "chainLove", "chainLong", "bigLove", "grabRate", "trickRate" ]

-- 初期値で「無効」にする項目
offDefault :: Array String
offDefault = map _.key (A.filter (\d -> d.off && not (A.elem d.key offKeep)) aiParamDefs)

{{LEVELS}}

aiLevels :: Array (Tuple String Level)
aiLevels = {{LEVEL_LIST}}

aiLevelNames :: Array (Tuple String String)
aiLevelNames = {{LEVEL_NAMES}}

lookupLevel :: String -> Maybe Level
lookupLevel k = lookup k aiLevels

levelName :: String -> Maybe String
levelName k = lookup k aiLevelNames

-- 名前で項目を 0 にする（「無効」の項目）
setZero :: String -> Level -> Level
setZero k l = case k of
{{SET_ZERO}}
  _ -> l

-- 名前で数の項目を読む
getNum :: String -> Level -> Maybe Number
getNum k l = case k of
{{GET_NUM}}
  _ -> Nothing

clamp01 :: Number -> Number
clamp01 v = max 0.0 (min 1.0 v)

-- 「無効」にした項目を 0 にし、「自動」にした項目の値を計算して返す（自動は JS 版と同じく使わない設定）
resolveAuto :: Level -> Array String -> Array String -> Settings -> Level
resolveAuto slot off auto s =
  let
    p0 = foldl (flip setZero) slot off
    autoKeys = if autoEnabled then auto else []
  in
    if A.null autoKeys then p0
    else
      let
        crowd = clamp01 ((s.dens - 25.0) / 75.0 + (s.spawn - 100.0) / 900.0)
        big = clamp01 ((s.size - 24.0) / 40.0)
        jumpVsWalk = max 0.5 (min 2.0 (p0.jumpSpeed / p0.walkSpeed))
        jumpVsRoll = max 0.5 (min 2.0 (p0.jumpSpeed / p0.rollSpeed))
        r2 v = Number.round (clamp01 v * 100.0) / 100.0
        step p k =
          if not (A.elem k autoKeys) then p
          else case k of
            "randomness" -> p { randomness = r2 (0.3 / (p.depth * p.depth)) }
            "jump1" -> p { jump1 = r2 (if not p.jump then 0.0 else (0.08 + 0.04 * min (s.jump1H - 1.0) 5.0 + 0.25 * crowd) * jumpVsWalk) }
            "jumpFar" -> p { jumpFar = r2 (if not p.jump then 0.0 else (0.05 + 0.15 * crowd + 0.1 * big) * jumpVsWalk) }
            "flip1" -> p { flip1 = r2 (if not p.flip then 0.0 else (0.08 + 0.04 * min (s.maxStack - 1.0) 5.0) * jumpVsRoll) }
            "flipFar" -> p { flipFar = r2 (if not p.flip then 0.0 else 0.5 * p.flip1) }
            "flipWalk" -> p { flipWalk = r2 (if not p.flip || s.maxStack <= 1.0 then 0.0 else 0.03 * min (s.maxStack - 1.0) 10.0 + 0.03 * (p.stackLove + p.towerLove)) }
            "flipChain" -> p { flipChain = r2 (if not p.flip || s.maxStack <= 1.0 then 0.0 else 0.05 * min (s.maxStack - 1.0) 10.0 + 0.05 * p.towerLove) }
            "push1" -> p { push1 = r2 (if not p.push then 0.0 else 0.05 + 0.03 * min (s.pushMax - 1.0) 10.0 + 0.2 * crowd) }
            "pushSeek" -> p { pushSeek = r2 (if not p.push then 0.0 else 0.5 * p.push1) }
            "pushSlide" -> p { pushSlide = r2 (max 0.2 (min 0.8 (0.8 - (s.size - 8.0) / 120.0))) }
            _ -> p
      in
        foldl step p0 [ "randomness", "jump1", "jumpFar", "flip1", "flipFar", "flipWalk", "flipChain", "push1", "pushSeek", "pushSlide" ]

-- 100% を超えられる項目のスライダーを動かす時の吹き出し：何を好むかと、いまの値の強さを説明する
aiTipText :: ParamDef -> Number -> String
aiTipText d v =
  let
    pct = round (v * 100.0)
    n k = jsNum (fromMaybe 0.0 (Number.fromString (toStringWith (fixed k) v)))
    how
      | v <= 0.0 = "この手を特に好まない"
      | v < 1.0 = "ふつう（100%）より弱め（" <> n 2 <> "倍）"
      | v == 1.0 = "ふつうの強さ"
      | v < 5.0 = "ふつうの" <> n 1 <> "倍の強さ。ほかの手より選びやすくなる"
      | otherwise = "ふつうの" <> n 1 <> "倍のとても強い好み。ほかの良い手をあきらめてでも、この手を選ぶことが増える"
  in
    "<b>" <> d.label <> "</b>：" <> fromMaybe "undefined" d.tip <> "<br><span class=\"tipv\">" <> show pct <> "%</span> → " <> how
      <> "<br><small>100%がふつう。" <> show (round (d.max * 100.0)) <> "%まで上げられます</small>"
