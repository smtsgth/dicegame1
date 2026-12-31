-- CPU の設定画面用のデータ（src/ai.js の AI_PARAM_DEFS・AI_LEVELS・resolveAuto・aiTipText などを PureScript に移したもの）
-- 設定データのもとはこのファイル。src/ai.js はここから JavaScript の形に直して使う（もとは src/ai.js から作っていた）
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
  , tatsujinLevel
  , aiLevels
  , aiLevelNames
  , lookupLevel
  , levelName
  , setZero
  , getNum
  , getBool
  , resolveAuto
  , aiTipText
  -- JavaScript（src/ai.js）から使うための形
  , paramDefsJs
  , levelsJs
  , levelNamesJs
  , tipTextJs
  ) where

import Prelude

import Data.Array as A
import Data.Foldable (foldl, lookup)
import Data.Int (round)
import Data.Maybe (Maybe(..), fromMaybe)
import Data.Nullable (Nullable, toNullable)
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
  -- 読み：depth 先読みの回数／radius 見る範囲（マス）／delay 考える時間（秒）／randomness 気まぐれの割合
  { depth :: Number
  , radius :: Number
  , delay :: Number
  , randomness :: Number
  -- 好み（1.0 がふつう）：chainLove チェイン／setup 準備／oneLove 1の目／chainLong 長い連鎖／bigLove 大きい目
  , chainLove :: Number
  , setup :: Number
  , oneLove :: Number
  , chainLong :: Number
  , bigLove :: Number
  -- よく使う動きの頻度（0〜1）：jump1 1マスジャンプ／flip1 サイコロごとジャンプ／push1 押し飛ばし
  , jump1 :: Number
  , flip1 :: Number
  , push1 :: Number
  -- 速さの倍率と、気まぐれが続く手数 whimBurst
  , walkSpeed :: Number
  , rollSpeed :: Number
  , jumpSpeed :: Number
  , whimBurst :: Number
  -- 場面ごとの跳び方の頻度と好み：2マス（jumpFar・flipFar）・歩く代わり（flipWalk）・続けて（flipChain）・消す時（flipPrefer）・連鎖（flipShow）
  , jumpFar :: Number
  , flipFar :: Number
  , flipWalk :: Number
  , flipChain :: Number
  , flipPrefer :: Number
  , flipShow :: Number
  -- 積む好み（stackLove・towerLove）と、押し飛ばし（pushSeek 探しに行く・pushSlide 端まで滑らせる）
  , stackLove :: Number
  , towerLove :: Number
  , pushSeek :: Number
  , pushSlide :: Number
  -- 跳ぶ高さ（見た目だけの倍率）
  , jumpArc :: Number
  , flipArc :: Number
  -- 使う動き（オン/オフ）と、持ち上げて投げる頻度 grabRate、消した後の空中技（trickRate 頻度・trickLv 難しさ）
  , jump :: Boolean
  , push :: Boolean
  , flip :: Boolean
  , grab :: Boolean
  , grabRate :: Number
  , trick :: Boolean
  , trickRate :: Number
  , trickLv :: Number
  -- 気まぐれの時にする動き
  , randWalk :: Boolean
  , randJump :: Boolean
  , randPush :: Boolean
  , randFlip :: Boolean
  }

-- 「自動」の計算に使うゲームの設定
type Settings = { dens :: Number, spawn :: Number, size :: Number, jump1H :: Number, maxStack :: Number, pushMax :: Number }

-- JavaScript の String(数) と同じ書き方
jsNum :: Number -> String
jsNum = toString

-- 設定の値を、画面に出す文字に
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

-- パラメータ
--  depth      先読み：何回先の転がしまで考えるか (1〜100)
--  radius     見る範囲：何マス先のサイコロまで探しに行くか (2〜240。120で60×60の盤面の端から端まで届き、それ以上は調べるマスの数が増える)
--  delay      考える時間（秒、0〜20）。小さいほど素早く動く。0 なら動き終わったらすぐ次の手
--  randomness 気まぐれ：でたらめに動く確率 (0〜1)
--  chainLove  チェイン好き：チェインを狙う度合い (0〜10)
--  setup      準備上手：同じ目を寄せ集める度合い (0〜20)
--  oneLove    1の目を沈んでいる所へ繋ぐ（ワンボーナス）手を狙う度合い (0〜20)
--  chainLong  長連鎖狙い：今の連鎖数が大きい所ほど繋ぎたがり、連鎖を長く伸ばそうとする度合い (0〜30)
--  bigLove    大きい目の連鎖好き：大きい目（4〜6）の連鎖を好み、小さい目の連鎖を後回しにする度合い (0〜20)
--  jump1      1マスジャンプの頻度：歩いて移る所を1マスジャンプで跳んで行く割合 (0〜1)
--  flip1      サイコロごとジャンプの頻度：転がす所を1マス隣への跳び転がしで行う割合 (0〜1)
--  push1      押し飛ばしの頻度：床の上で隣のサイコロ（列）を押せるとき、点にならなくても押す割合 (0〜1)
--  walkSpeed  歩く速さの倍率 (0.5〜30)
--  rollSpeed  転がす速さの倍率 (0.5〜30)
--  jumpSpeed  ジャンプ（跳ぶ・飛び降りる・サイコロごとジャンプ）の速さの倍率 (0.5〜30)
--  jump       ジャンプを使うか
--  push       床の上でサイコロを押し飛ばすか
--  flip       サイコロごとジャンプ（2マス先か1マス隣へ。サイコロがあれば積む）を使うか
--  whimBurst  気まぐれが続く手数：気まぐれが出たら何手続けてでたらめに動くか (0〜20、0なら気まぐれで動かない)
--  jumpFar    2マス跳び越しの頻度：サイコロの上を歩いて移る所を、2マス先へ跳び越して行く割合 (0〜1)
--  flipFar    2マス先への跳び転がしの頻度：転がす所を、2マス先へのサイコロごとジャンプにする割合 (0〜1。出る目は変わる)
--  flipWalk   歩く代わりにサイコロごと跳ぶ頻度：隣の列へ歩いて移る所を、乗っているサイコロごと跳んで積む割合 (0〜1)
--  flipChain  続けてサイコロごとジャンプする頻度：サイコロごとジャンプの直後に、もう一度続けて跳ぶ割合 (0〜1)
--  flipPrefer 消す手でサイコロごとジャンプを選ぶ度合い (0〜5)
--  flipShow   連鎖を繋ぐ手でサイコロごとジャンプを選ぶ度合い (0〜5)
--  stackLove  積みたがる：点にならなくても、隣のサイコロへ積む手を選ぶ度合い (0〜20)
--  towerLove  高く積みたがる：高い列ほど積みたがる度合い (0〜20)
--  pushSeek   押せるサイコロを探しに行く頻度：床の上で、押せるサイコロの横まで歩いて行って押す割合 (0〜1)
--  pushSlide  押し飛ばしで端まで滑らせる割合（残りは1マスだけ押す） (0〜1)
--  jumpArc / flipArc  ジャンプ・サイコロごとジャンプの跳ぶ高さ（見た目だけ） (×0.5〜×5)
--  grab       サイコロを持ち上げて投げるを使うか
--  grabRate   持ち上げて投げる頻度：隣のサイコロを持ち上げて投げる（または隣へ置く）割合 (0〜1。狙いのある投げ（消せそう・下のサイコロが消せる）はこの3倍の割合で選ぶ)
--  trick      消した後に空中技をするか
--  trickRate  空中技をする割合：消したときに空中技を決める割合 (0〜1)
--  trickLv    空中技の難しさ (1〜10。大きな連鎖・たくさん消したときはさらに難しい技に。同じ設定でも少しずつ変わる)
--  randWalk / randJump / randPush / randFlip  気まぐれで動くときに使う動き（歩く・転がす／ジャンプ／押し飛ばし／サイコロごとジャンプ）
aiParamDefs :: Array ParamDef
aiParamDefs =
  [ { key: "depth", label: "先読み（サイコロ1個を転がす回数）", kind: RangeItem, min: 1.0, max: 100.0, step: 1.0, fmt: Just (Plain "" "回"), tip: Nothing, off: false }
  , { key: "radius", label: "見る範囲", kind: RangeItem, min: 2.0, max: 240.0, step: 1.0, fmt: Just (Plain "" "マス"), tip: Nothing, off: false }
  , { key: "delay", label: "考える時間", kind: RangeItem, min: 0.0, max: 2.0, step: 0.05, fmt: Just (Fixed 2 "" "秒"), tip: Nothing, off: false }
  , { key: "randomness", label: "気まぐれ", kind: RangeItem, min: 0.0, max: 1.0, step: 0.02, fmt: Just (Percent), tip: Nothing, off: true }
  , { key: "whimBurst", label: "気まぐれが続く手数", kind: RangeItem, min: 0.0, max: 20.0, step: 1.0, fmt: Just (Plain "" "手"), tip: Nothing, off: false }
  -- ---- 何を好むか（手の点数に掛ける重み）
  , { key: "chainLove", label: "チェイン好き", kind: RangeItem, min: 0.0, max: 10.0, step: 0.1, fmt: Just (Percent), tip: Just "沈んでいるサイコロに同じ目を繋げて消す（チェイン）手をどれだけ好むか", off: true }
  , { key: "setup", label: "準備上手", kind: RangeItem, min: 0.0, max: 20.0, step: 0.1, fmt: Just (Percent), tip: Just "同じ目を寄せ集めて、あとで消せるように準備する手をどれだけ好むか", off: true }
  , { key: "oneLove", label: "1の目を連鎖に繋ぐ", kind: RangeItem, min: 0.0, max: 20.0, step: 0.1, fmt: Just (Percent), tip: Just "1の目を連鎖に巻き込んで一緒に消す手をどれだけ好むか", off: true }
  , { key: "bigLove", label: "大きい目の連鎖好き", kind: RangeItem, min: 0.0, max: 20.0, step: 0.1, fmt: Just (Percent), tip: Just "大きい目（5・6）で消す・連鎖する手をどれだけ好むか（小さい目の手は控えめに）", off: true }
  , { key: "chainLong", label: "長連鎖狙い", kind: RangeItem, min: 0.0, max: 30.0, step: 0.1, fmt: Just (Percent), tip: Just "今続いている連鎖を切らさず、長い連鎖を狙う手をどれだけ好むか", off: true }
  -- ---- どの動きをどのくらい使うか
  , { key: "jump1", label: "1マスジャンプの頻度", kind: RangeItem, min: 0.0, max: 1.0, step: 0.05, fmt: Just (Percent), tip: Nothing, off: true }
  , { key: "jumpFar", label: "2マス跳び越しの頻度", kind: RangeItem, min: 0.0, max: 1.0, step: 0.05, fmt: Just (Percent), tip: Nothing, off: true }
  , { key: "flip1", label: "サイコロごとジャンプの頻度", kind: RangeItem, min: 0.0, max: 1.0, step: 0.05, fmt: Just (Percent), tip: Nothing, off: true }
  , { key: "flipFar", label: "2マス先への跳び転がしの頻度", kind: RangeItem, min: 0.0, max: 1.0, step: 0.05, fmt: Just (Percent), tip: Nothing, off: true }
  , { key: "flipWalk", label: "歩く代わりにサイコロごと跳ぶ頻度", kind: RangeItem, min: 0.0, max: 1.0, step: 0.05, fmt: Just (Percent), tip: Nothing, off: true }
  , { key: "flipChain", label: "続けてサイコロごとジャンプする頻度", kind: RangeItem, min: 0.0, max: 1.0, step: 0.05, fmt: Just (Percent), tip: Nothing, off: true }
  , { key: "flipPrefer", label: "消す手にサイコロごとジャンプ", kind: RangeItem, min: 0.0, max: 5.0, step: 0.1, fmt: Just (Percent), tip: Just "消す手をサイコロごとジャンプで作ることをどれだけ好むか", off: true }
  , { key: "flipShow", label: "連鎖にサイコロごとジャンプ", kind: RangeItem, min: 0.0, max: 5.0, step: 0.1, fmt: Just (Percent), tip: Just "沈んでいるサイコロへの連鎖をサイコロごとジャンプで繋ぐことをどれだけ好むか", off: true }
  , { key: "stackLove", label: "積みたがる", kind: RangeItem, min: 0.0, max: 20.0, step: 0.1, fmt: Just (Percent), tip: Just "サイコロを積み上げる手をどれだけ好むか", off: true }
  , { key: "towerLove", label: "高く積みたがる", kind: RangeItem, min: 0.0, max: 20.0, step: 0.1, fmt: Just (Percent), tip: Just "サイコロをより高く積む手をどれだけ好むか（高いほど好む）", off: true }
  , { key: "push1", label: "押し飛ばしの頻度", kind: RangeItem, min: 0.0, max: 1.0, step: 0.05, fmt: Just (Percent), tip: Nothing, off: true }
  , { key: "pushSeek", label: "押せるサイコロを探しに行く頻度", kind: RangeItem, min: 0.0, max: 1.0, step: 0.05, fmt: Just (Percent), tip: Nothing, off: true }
  , { key: "pushSlide", label: "押し飛ばしで端まで滑らせる割合", kind: RangeItem, min: 0.0, max: 1.0, step: 0.05, fmt: Just (Percent), tip: Nothing, off: true }
  , { key: "grabRate", label: "持ち上げて投げる頻度", kind: RangeItem, min: 0.0, max: 1.0, step: 0.05, fmt: Just (Percent), tip: Nothing, off: true }
  -- ---- 消した後の空中技
  , { key: "trickRate", label: "空中技の頻度", kind: RangeItem, min: 0.0, max: 1.0, step: 0.05, fmt: Just (Percent), tip: Nothing, off: true }
  , { key: "trickLv", label: "空中技の難しさ", kind: RangeItem, min: 1.0, max: 10.0, step: 1.0, fmt: Just (Plain "Lv." ""), tip: Nothing, off: false }
  -- ---- 動く速さと、跳ぶ高さ
  , { key: "walkSpeed", label: "歩く速さ", kind: RangeItem, min: 0.5, max: 30.0, step: 0.1, fmt: Just (Fixed 1 "×" ""), tip: Nothing, off: false }
  , { key: "rollSpeed", label: "転がす速さ", kind: RangeItem, min: 0.5, max: 30.0, step: 0.1, fmt: Just (Fixed 1 "×" ""), tip: Nothing, off: false }
  , { key: "jumpSpeed", label: "ジャンプの速さ", kind: RangeItem, min: 0.5, max: 30.0, step: 0.1, fmt: Just (Fixed 1 "×" ""), tip: Nothing, off: false }
  , { key: "jumpArc", label: "ジャンプの高さ（見た目）", kind: RangeItem, min: 0.5, max: 5.0, step: 0.1, fmt: Just (Fixed 1 "×" ""), tip: Nothing, off: false }
  , { key: "flipArc", label: "サイコロごと跳ぶ高さ（見た目）", kind: RangeItem, min: 0.5, max: 5.0, step: 0.1, fmt: Just (Fixed 1 "×" ""), tip: Nothing, off: false }
  -- ---- 使う・使わないの切り替え
  , { key: "jump", label: "ジャンプを使う", kind: BoolItem, min: 0.0, max: 0.0, step: 0.0, fmt: Nothing, tip: Nothing, off: false }
  , { key: "push", label: "押し飛ばしを使う", kind: BoolItem, min: 0.0, max: 0.0, step: 0.0, fmt: Nothing, tip: Nothing, off: false }
  , { key: "flip", label: "サイコロごとジャンプを使う", kind: BoolItem, min: 0.0, max: 0.0, step: 0.0, fmt: Nothing, tip: Nothing, off: false }
  , { key: "grab", label: "持ち上げて投げるを使う", kind: BoolItem, min: 0.0, max: 0.0, step: 0.0, fmt: Nothing, tip: Nothing, off: false }
  , { key: "trick", label: "消した後に空中技をする", kind: BoolItem, min: 0.0, max: 0.0, step: 0.0, fmt: Nothing, tip: Nothing, off: false }
  , { key: "randWalk", label: "気まぐれで歩く・転がす", kind: BoolItem, min: 0.0, max: 0.0, step: 0.0, fmt: Nothing, tip: Nothing, off: false }
  , { key: "randJump", label: "気まぐれでジャンプ", kind: BoolItem, min: 0.0, max: 0.0, step: 0.0, fmt: Nothing, tip: Nothing, off: false }
  , { key: "randPush", label: "気まぐれで押し飛ばし", kind: BoolItem, min: 0.0, max: 0.0, step: 0.0, fmt: Nothing, tip: Nothing, off: false }
  , { key: "randFlip", label: "気まぐれでサイコロごとジャンプ", kind: BoolItem, min: 0.0, max: 0.0, step: 0.0, fmt: Nothing, tip: Nothing, off: false }
  ]

-- 「自動」の機能を使うか（JS 版と同じく使わない）
autoEnabled :: Boolean
autoEnabled = false

-- 初期値で「自動」にする項目
autoDefault :: Array String
autoDefault = []

-- 初期値で「無効」にしない割合・頻度の項目
offKeep :: Array String
offKeep = [ "setup", "chainLove", "chainLong", "bigLove", "grabRate" ]

-- 初期値で「無効」にする項目
offDefault :: Array String
offDefault = map _.key (A.filter (\d -> d.off && not (A.elem d.key offKeep)) aiParamDefs)

-- よわい
easyLevel :: Level
easyLevel =
  { depth: 1.0, radius: 4.0, delay: 0.55, randomness: 0.3, chainLove: 0.5, setup: 0.5, oneLove: 0.5, chainLong: 0.0, bigLove: 0.0, jump1: 0.0, flip1: 0.0, push1: 0.0, walkSpeed: 1.0, rollSpeed: 1.0, jumpSpeed: 1.0, whimBurst: 1.0, jumpFar: 0.0, flipFar: 0.0, flipWalk: 0.0, flipChain: 0.0, flipPrefer: 0.0, flipShow: 0.0, stackLove: 0.0, towerLove: 0.0, pushSeek: 0.0, pushSlide: 0.5, jumpArc: 1.0, flipArc: 1.0, jump: false, push: false, flip: false, grab: true, grabRate: 0.1, trick: true, trickRate: 0.5, trickLv: 1.0, randWalk: true, randJump: false, randPush: false, randFlip: false }

-- ふつう
normalLevel :: Level
normalLevel =
  { depth: 2.0, radius: 100.0, delay: 0.3, randomness: 0.08, chainLove: 1.0, setup: 1.0, oneLove: 1.0, chainLong: 0.5, bigLove: 0.3, jump1: 0.1, flip1: 0.1, push1: 0.05, walkSpeed: 1.0, rollSpeed: 1.0, jumpSpeed: 1.0, whimBurst: 1.0, jumpFar: 0.0, flipFar: 0.0, flipWalk: 0.0, flipChain: 0.0, flipPrefer: 0.0, flipShow: 0.0, stackLove: 0.0, towerLove: 0.0, pushSeek: 0.0, pushSlide: 0.5, jumpArc: 1.0, flipArc: 1.0, jump: true, push: false, flip: false, grab: true, grabRate: 0.2, trick: true, trickRate: 0.5, trickLv: 3.0, randWalk: true, randJump: false, randPush: false, randFlip: false }

-- つよい
hardLevel :: Level
hardLevel =
  { depth: 3.0, radius: 12.0, delay: 0.14, randomness: 0.0, chainLove: 1.4, setup: 1.3, oneLove: 1.2, chainLong: 1.5, bigLove: 0.6, jump1: 0.2, flip1: 0.25, push1: 0.15, walkSpeed: 1.0, rollSpeed: 1.0, jumpSpeed: 1.0, whimBurst: 1.0, jumpFar: 0.0, flipFar: 0.0, flipWalk: 0.0, flipChain: 0.0, flipPrefer: 0.0, flipShow: 0.0, stackLove: 0.0, towerLove: 0.0, pushSeek: 0.0, pushSlide: 0.5, jumpArc: 1.0, flipArc: 1.0, jump: true, push: true, flip: true, grab: true, grabRate: 0.3, trick: true, trickRate: 0.5, trickLv: 5.0, randWalk: true, randJump: false, randPush: false, randFlip: false }

-- おに
oniLevel :: Level
oniLevel =
  { depth: 20.0, radius: 64.0, delay: 0.12, randomness: 0.0, chainLove: 1.5, setup: 1.4, oneLove: 1.5, chainLong: 3.0, bigLove: 0.8, jump1: 0.25, flip1: 0.2, push1: 0.1, walkSpeed: 1.0, rollSpeed: 1.0, jumpSpeed: 1.0, whimBurst: 1.0, jumpFar: 0.0, flipFar: 0.0, flipWalk: 0.0, flipChain: 0.0, flipPrefer: 0.0, flipShow: 0.0, stackLove: 0.0, towerLove: 0.0, pushSeek: 0.0, pushSlide: 0.5, jumpArc: 1.0, flipArc: 1.0, jump: true, push: true, flip: true, grab: true, grabRate: 0.3, trick: true, trickRate: 0.5, trickLv: 7.0, randWalk: true, randJump: false, randPush: false, randFlip: false }

-- たつじん：「おに」の先読みと見る範囲を最大にし、考える時間を 0（動き終わったらすぐ次の手）にして、空中技をしない。
-- 連鎖の好み・できる動き・速さは「おに」と同じ。性格の割合・頻度のうち、プリセットで「無効」にする項目はここでも無効
tatsujinLevel :: Level
tatsujinLevel = oniLevel { depth = 100.0, radius = 240.0, delay = 0.0, trick = false }

-- 段階の名前（id）と設定
aiLevels :: Array (Tuple String Level)
aiLevels = [ Tuple "easy" easyLevel, Tuple "normal" normalLevel, Tuple "hard" hardLevel, Tuple "oni" oniLevel, Tuple "tatsujin" tatsujinLevel ]

-- 段階の名前（id）と、画面に出す名前
aiLevelNames :: Array (Tuple String String)
aiLevelNames = [ Tuple "easy" "よわい", Tuple "normal" "ふつう", Tuple "hard" "つよい", Tuple "oni" "おに", Tuple "tatsujin" "たつじん", Tuple "custom" "カスタム" ]

-- id から設定を探す
lookupLevel :: String -> Maybe Level
lookupLevel k = lookup k aiLevels

-- id から、画面に出す名前を探す
levelName :: String -> Maybe String
levelName k = lookup k aiLevelNames

-- 名前で項目を 0 にする（「無効」の項目）
setZero :: String -> Level -> Level
setZero k l = case k of
  "depth" -> l { depth = 0.0 }
  "radius" -> l { radius = 0.0 }
  "delay" -> l { delay = 0.0 }
  "randomness" -> l { randomness = 0.0 }
  "chainLove" -> l { chainLove = 0.0 }
  "setup" -> l { setup = 0.0 }
  "oneLove" -> l { oneLove = 0.0 }
  "chainLong" -> l { chainLong = 0.0 }
  "bigLove" -> l { bigLove = 0.0 }
  "jump1" -> l { jump1 = 0.0 }
  "flip1" -> l { flip1 = 0.0 }
  "push1" -> l { push1 = 0.0 }
  "walkSpeed" -> l { walkSpeed = 0.0 }
  "rollSpeed" -> l { rollSpeed = 0.0 }
  "jumpSpeed" -> l { jumpSpeed = 0.0 }
  "whimBurst" -> l { whimBurst = 0.0 }
  "jumpFar" -> l { jumpFar = 0.0 }
  "flipFar" -> l { flipFar = 0.0 }
  "flipWalk" -> l { flipWalk = 0.0 }
  "flipChain" -> l { flipChain = 0.0 }
  "flipPrefer" -> l { flipPrefer = 0.0 }
  "flipShow" -> l { flipShow = 0.0 }
  "stackLove" -> l { stackLove = 0.0 }
  "towerLove" -> l { towerLove = 0.0 }
  "pushSeek" -> l { pushSeek = 0.0 }
  "pushSlide" -> l { pushSlide = 0.0 }
  "jumpArc" -> l { jumpArc = 0.0 }
  "flipArc" -> l { flipArc = 0.0 }
  "grabRate" -> l { grabRate = 0.0 }
  "trickRate" -> l { trickRate = 0.0 }
  "trickLv" -> l { trickLv = 0.0 }
  _ -> l

-- 名前で数の項目を読む
getNum :: String -> Level -> Maybe Number
getNum k l = case k of
  "depth" -> Just l.depth
  "radius" -> Just l.radius
  "delay" -> Just l.delay
  "randomness" -> Just l.randomness
  "chainLove" -> Just l.chainLove
  "setup" -> Just l.setup
  "oneLove" -> Just l.oneLove
  "chainLong" -> Just l.chainLong
  "bigLove" -> Just l.bigLove
  "jump1" -> Just l.jump1
  "flip1" -> Just l.flip1
  "push1" -> Just l.push1
  "walkSpeed" -> Just l.walkSpeed
  "rollSpeed" -> Just l.rollSpeed
  "jumpSpeed" -> Just l.jumpSpeed
  "whimBurst" -> Just l.whimBurst
  "jumpFar" -> Just l.jumpFar
  "flipFar" -> Just l.flipFar
  "flipWalk" -> Just l.flipWalk
  "flipChain" -> Just l.flipChain
  "flipPrefer" -> Just l.flipPrefer
  "flipShow" -> Just l.flipShow
  "stackLove" -> Just l.stackLove
  "towerLove" -> Just l.towerLove
  "pushSeek" -> Just l.pushSeek
  "pushSlide" -> Just l.pushSlide
  "jumpArc" -> Just l.jumpArc
  "flipArc" -> Just l.flipArc
  "grabRate" -> Just l.grabRate
  "trickRate" -> Just l.trickRate
  "trickLv" -> Just l.trickLv
  _ -> Nothing

-- 名前でオン/オフの項目を読む
getBool :: String -> Level -> Maybe Boolean
getBool k l = case k of
  "jump" -> Just l.jump
  "push" -> Just l.push
  "flip" -> Just l.flip
  "grab" -> Just l.grab
  "trick" -> Just l.trick
  "randWalk" -> Just l.randWalk
  "randJump" -> Just l.randJump
  "randPush" -> Just l.randPush
  "randFlip" -> Just l.randFlip
  _ -> Nothing

-- 0〜1 に収める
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
        -- crowd 混み具合、big 盤の広さ、jumpVs… 跳ぶ速さと歩く・転がす速さの比
        crowd = clamp01 ((s.dens - 25.0) / 75.0 + (s.spawn - 100.0) / 900.0)
        big = clamp01 ((s.size - 24.0) / 40.0)
        jumpVsWalk = max 0.5 (min 2.0 (p0.jumpSpeed / p0.walkSpeed))
        jumpVsRoll = max 0.5 (min 2.0 (p0.jumpSpeed / p0.rollSpeed))
        -- 小数2けたに丸める
        r2 v = Number.round (clamp01 v * 100.0) / 100.0
        -- 「自動」の項目 k だけを、盤の混み具合とできる動きから計算し直す（使えない動きの頻度は 0）
        step p k =
          if not (A.elem k autoKeys) then p
          else case k of
            -- 先読みが深いほど気まぐれを減らす。ジャンプは盤が混むほど・高く跳べるほど多く、サイコロごとジャンプは積めるほど多く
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

-- ---- JavaScript から使うための形 ----

-- 設定の項目（isBool はオン/オフの項目、fmt は値の表示）
paramDefsJs :: Array { key :: String, label :: String, isBool :: Boolean, min :: Number, max :: Number, step :: Number, tip :: Nullable String, off :: Boolean, fmt :: Nullable (Number -> String) }
paramDefsJs = map (\d -> { key: d.key, label: d.label, isBool: d.kind == BoolItem, min: d.min, max: d.max, step: d.step, tip: toNullable d.tip, off: d.off, fmt: toNullable (map formatValue d.fmt) }) aiParamDefs

-- プリセット（並び順どおり）
levelsJs :: Array { key :: String, level :: Level }
levelsJs = map (\(Tuple key level) -> { key, level }) aiLevels

-- プリセットの名前
levelNamesJs :: Array { key :: String, name :: String }
levelNamesJs = map (\(Tuple key name) -> { key, name }) aiLevelNames

-- 項目の名前で吹き出しの文
tipTextJs :: String -> Number -> String
tipTextJs k v = case A.find (\d -> d.key == k) aiParamDefs of
  Just d -> aiTipText d v
  Nothing -> ""
