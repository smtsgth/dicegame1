-- 設定（タイトル画面・一時停止の設定）の初期値と、前の版の保存値からの移行・範囲のそろえ方
-- もとは src/game/settings.js。localStorage への読み書きと、オブジェクトの書き換えは JavaScript（settings.js）がする
module Settings
  ( defaultSettings
  , snap
  , MigrateIn
  , MigrateOut
  , migrate
  , SlotJs
  , defaultSlot
  , slotMissing
  ) where

import Prelude

import AIConfig (aiParamDefs, autoDefault, getBool, getNum, lookupLevel, normalLevel, offDefault, Level, ItemKind(..))
import Data.Array as A
import Data.Maybe (Maybe(..), fromMaybe)
import Data.Nullable (Nullable, toMaybe, toNullable)
import Data.Number as Number
import Data.Tuple (Tuple(..))

-- 設定の初期値（保存値はこの上に重ねる）
defaultSettings ::
  { size :: Number, dens :: Number, players :: Number, control :: String, ai :: String, time :: Number
  , bgm :: String, bgmVol :: Number, seVol :: Number
  , partVol :: { melody :: Number, piano :: Number, chords :: Number, bass :: Number, drums :: Number }
  , species :: Number, color :: Number, aiSlots :: Nullable (Array SlotJs), quality :: String, shadows :: String, fxLevel :: String, dieShape :: String, titleDemo :: String
  , jump1H :: Number, throwMax :: Number, maxStack :: Number, climb :: Number, pushMax :: Number, countdown :: Number
  , chainRate :: Number, oneRange :: String, spawn :: Number, riseTime :: Number, sinkTime :: Number
  , camFix :: Boolean, camLimit :: Boolean, map :: String, endFill :: Number }
defaultSettings =
  -- 上から：盤と人数と CPU ／ 音 ／ 見た目と CPU の枠 ／ 動きの高さと開始の秒読み ／ 連鎖と速さ ／ 視点と終わりの条件
  { size: 24.0, dens: 25.0, players: 4.0, control: "human", ai: "normal", time: 180.0
  , bgm: "auto", bgmVol: 50.0, seVol: 80.0
  , partVol: { melody: 100.0, piano: 100.0, chords: 100.0, bass: 100.0, drums: 100.0 }
  , species: 0.0, color: 0.0, aiSlots: toNullable Nothing, quality: "auto", shadows: "on", fxLevel: "full", dieShape: "square", titleDemo: "on"
  , jump1H: 3.0, throwMax: 3.0, maxStack: 3.0, climb: 3.0, pushMax: 3.0, countdown: 3.0
  , chainRate: 1.0, oneRange: "link", spawn: 2000.0, riseTime: 0.875, sinkTime: 1.0
  , camFix: false, camLimit: true, map: "small", endFill: 80.0 }

-- JavaScript の Math.min / Math.max と同じ（NaN はそのまま NaN）
jsMin :: Number -> Number -> Number
jsMin a b = if Number.isNaN a || Number.isNaN b then Number.nan else if a < b then a else b

-- JavaScript の Math.max と同じ
jsMax :: Number -> Number -> Number
jsMax a b = if Number.isNaN a || Number.isNaN b then Number.nan else if a > b then a else b

-- 範囲に収める
clampN :: Number -> Number -> Number -> Number
clampN lo hi v = jsMax lo (jsMin hi v)

-- unit きざみにそろえて lo〜hi に収める
snap :: Number -> Number -> Number -> Number -> Number
snap v unit lo hi = clampN lo hi (Number.round (v / unit) * unit)

-- 移行に使う保存値（無い・null の項目は null）。riseTime などの初期値も受け取る（constants.js）
type MigrateIn =
  { riseSpeed :: Nullable Number, sinkSpeed :: Nullable Number
  , riseTime :: Nullable Number, sinkTime :: Nullable Number, chainRate :: Nullable Number
  , maxStack :: Nullable Number, climb :: Nullable Number, pushMax :: Nullable Number, jump1H :: Nullable Number, throwMax :: Nullable Number
  , players :: Number, spawn :: Number, defV2 :: Boolean
  , riseDefault :: Number, sinkDefault :: Number, maxPlayers :: Number }

type MigrateOut =
  { riseTime :: Number, sinkTime :: Number, chainRate :: Number
  , maxStack :: Number, climb :: Number, pushMax :: Number, jump1H :: Number, throwMax :: Number
  , players :: Number, spawn :: Number }

-- 旧％設定（riseSpeed / sinkSpeed）から秒へ・初期値の見直しを一度だけ当てる（defV2）・段数などを範囲に収める
migrate :: MigrateIn -> MigrateOut
migrate i =
  let
    truthy = case _ of
      Just v | v /= 0.0 && not (Number.isNaN v) -> Just v
      _ -> Nothing
    rise1 = case truthy (toMaybe i.riseSpeed) of
      Just sp -> Just (jsMin 86400.0 (Number.round (2.0 * 1000.0 / sp) / 10.0))
      Nothing -> toMaybe i.riseTime
    sink1 = case truthy (toMaybe i.sinkSpeed) of
      Just sp -> Just (jsMax 0.1 (jsMin 86400.0 (Number.round (5.0 * 1000.0 / sp) / 10.0)))
      Nothing -> toMaybe i.sinkTime
    -- 初期値の見直し（積める段数3・人数4・湧く速さ2000%・湧き上がり0.875秒・消える速さ1秒）
    fresh = not i.defV2
    maxStack0 = if fresh then Just 3.0 else toMaybe i.maxStack
    players0 = if fresh then 4.0 else i.players
    spawn = if fresh then 2000.0 else i.spawn
    rise2 = if fresh then Just i.riseDefault else rise1
    sink2 = if fresh then Just i.sinkDefault else sink1
    -- 積める・歩いて登れる・押し飛ばせる・1マスジャンプの段数は 10 段まで、投げて届くのは 20 マスまで
    steps hi d v = clampN 1.0 hi (Number.round (fromMaybe d v))
  in
    { maxStack: steps 10.0 3.0 maxStack0
    , climb: steps 10.0 3.0 (toMaybe i.climb)
    , pushMax: steps 10.0 3.0 (toMaybe i.pushMax)
    , jump1H: steps 10.0 3.0 (toMaybe i.jump1H)
    , throwMax: steps 20.0 3.0 (toMaybe i.throwMax)
    -- 湧き上がる・消える速さは 60 秒まで 1/8 秒きざみ、連鎖倍率は 1/32 きざみ
    , riseTime: snap (fromMaybe i.riseDefault rise2) 0.125 0.0 60.0
    , sinkTime: snap (fromMaybe i.sinkDefault sink2) 0.125 0.125 60.0
    , chainRate: snap (fromMaybe 1.0 (toMaybe i.chainRate)) 0.25 0.0 50.0
    , players: jsMin i.maxPlayers players0
    , spawn
    }

-- CPU の枠の初期値：設定の強さ（知らない名前なら「ふつう」）のプリセットの値と、「自動」「無効」の初期値
type SlotJs = { preset :: String, level :: Level, auto :: Array String, off :: Array String }

-- CPU 1匹ぶんの初期の設定
defaultSlot :: String -> SlotJs
defaultSlot ai =
  let
    Tuple preset level = case lookupLevel ai of
      Just l -> Tuple ai l
      Nothing -> Tuple "normal" normalLevel
  in
    { preset, level, auto: autoDefault, off: offDefault }

-- 保存した CPU の枠に無い項目（新しく増えた項目）を、その枠のプリセット（知らなければ「ふつう」）の値で補う
-- present：枠にある項目の名前。数の項目と、オン/オフの項目に分けて返す
slotMissing :: Nullable String -> Array String -> { nums :: Array { key :: String, v :: Number }, bools :: Array { key :: String, v :: Boolean } }
slotMissing preset present =
  let
    level = fromMaybe normalLevel (toMaybe preset >>= lookupLevel)
    missing = A.filter (\d -> not (A.elem d.key present)) aiParamDefs
  in
    { nums: A.mapMaybe (\d -> if d.kind == RangeItem then map (\v -> { key: d.key, v }) (getNum d.key level) else Nothing) missing
    , bools: A.mapMaybe (\d -> if d.kind == BoolItem then map (\v -> { key: d.key, v }) (getBool d.key level) else Nothing) missing
    }
