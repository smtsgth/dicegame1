-- ゲームのルール：生き物の行動（転がす・歩く・登る・降りる・跳ぶ・サイコロごと跳ぶ・押す・持つ・投げる・置く）が
-- できるか、できるなら何をするか（src/main.js の actRaw・grabbable・throwTarget・placeTarget から移したもの）。
-- 盤面は読むだけ。決めた行動（Action）を返し、盤面の書き換え・動き・音は JavaScript 側（main.js の actRaw）が行う。
module Act
  ( Die
  , View
  , Actor
  , Action
  , Target
  , decide
  , grabbable
  , throwTarget
  , placeTarget
  , climbH
  , jumpH
  ) where

import Prelude

import Data.Array as A
import Data.Foldable (any)
import Data.Int as Int
import Data.Maybe (Maybe(..), isJust)
import Data.Nullable (Nullable, toMaybe, toNullable)
import Data.Number (abs)

-- サイコロ（JavaScript のサイコロをそのまま読む。ここで使う所だけ）
type Die = { id :: Int, lv :: Int, state :: String, h :: Number }

-- 盤面の見え方（JavaScript から渡す。読むだけ）。creatureAt は行動する生き物自身を数えない
type View =
  { at :: Int -> Int -> Nullable Die -- そのマスの一番上のサイコロ
  , colAt :: Int -> Int -> Array Die -- そのマスの列（下から）
  , height :: Int -> Int -> Int
  , surface :: Int -> Int -> Number -- 足元の高さ（沈み・湧きの途中も含む）
  , inBounds :: Int -> Int -> Boolean
  , creatureAt :: Int -> Int -> Boolean
  , busy :: Die -> Boolean -- 動いている途中か
  -- 設定
  , climb :: Number -- 歩いて登れる段数
  , jump1H :: Number -- 1マスジャンプで跳び乗れる段数
  , pushMax :: Int -- まとめて押せる段数
  , maxStack :: Int -- 積める段数
  , throwMax :: Int -- 投げられる遠さ
  }

-- 行動する生き物
type Actor = { x :: Int, z :: Int, held :: Boolean }

-- 決めた行動。kind:
--   none（何もしない）・bump（ぶつかる）・grab / throw / place（持つ・投げる・置く）
--   flip（サイコロごと x,z へ跳び、rolls 回転がる）・roll（乗っているサイコロを転がす）
--   jump1 / jump（1マス・2マス跳ぶ）・hop（飛び降りる）・walk（歩く。音なし）・step（歩く。足音）・climb（よじ登る）
--   push（隣の列を dist マス押して、そのマスへ歩く）
type Action = { kind :: String, x :: Int, z :: Int, rolls :: Int, dist :: Int }

-- 投げたサイコロが落ちる所（k = 何マス先か、top = 間で越える高さ）
type Target = { x :: Int, z :: Int, lv :: Int, k :: Int, top :: Number }

-- 向き → x と z の増分
dirXZ :: Int -> { dx :: Int, dz :: Int }
dirXZ = case _ of
  0 -> { dx: 0, dz: -1 }
  1 -> { dx: 1, dz: 0 }
  2 -> { dx: 0, dz: 1 }
  _ -> { dx: -1, dz: 0 }

-- 一度に登れる高さ（サイコロ1個分）
climbUnit :: Number
climbUnit = 1.05

-- 歩いて登れる高さ（設定の段数）
climbH :: View -> Number
climbH w = w.climb * climbUnit

-- 跳び乗れる高さ（CPU の思考が使う）
jumpH :: View -> Number
jumpH w = max w.jump1H w.climb * climbUnit

-- 頭の上に持つ高さ（足元から）
holdY :: Number
holdY = 1.25

-- 生き物の背の高さ（投げたサイコロが越える）
creatureH :: Number
creatureH = 0.95

-- 行動1つ。くわしい値は、作った後で書き換える
act :: String -> Int -> Int -> Action
act kind x z = { kind, x, z, rolls: 0, dist: 0 }

-- 何もしない
none :: Action
none = act "none" 0 0

-- ぶつかった（音だけ）
bump :: Action
bump = act "bump" 0 0

-- マスのいちばん上のサイコロ
atM :: View -> Int -> Int -> Maybe Die
atM w x z = toMaybe (w.at x z)

-- 止まっている普通のサイコロか
still :: View -> Die -> Boolean
still w d = d.state == "normal" && not (w.busy d)

-- 行動を決める（mode: normal | special | jump | flip | push1 | grab | place、dist: 跳ぶマス数）
decide :: View -> Actor -> Int -> String -> Int -> Action
decide w c dir mode dist
  | mode == "grab" = act (if c.held then "throw" else "grab") 0 0
  | mode == "place" = act (if c.held then "place" else "grab") 0 0
  | otherwise =
      let
        { dx, dz } = dirXZ dir
        here = atM w c.x c.z
        sc = w.surface c.x c.z
      in
        -- サイコロを持っている間は、サイコロごとジャンプ・押し飛ばしはできない
        if c.held && (mode == "flip" || ((mode == "special" || mode == "push1") && not (isJust here))) then bump
        else if mode == "flip" then case here of
          -- 床の上では サイコロを1マスだけ押す
          Nothing -> decide w c dir "push1" dist
          Just h
            | not (still w h) -> bump
            | otherwise ->
                -- サイコロごとジャンプ：床なら距離ぶん回り、サイコロの上なら1回転して積む
                let
                  tx = c.x + dx * dist
                  tz = c.z + dz * dist
                  th = w.height tx tz
                in
                  if not (w.inBounds tx tz) || w.creatureAt tx tz then bump
                  else if th > 0 then case atM w tx tz of
                    Just t | th < w.maxStack && th <= h.lv + 1 && still w t -> (act "flip" tx tz) { rolls = 1 }
                    _ -> bump
                  else (act "flip" tx tz) { rolls = dist }
        else if mode == "jump" then
          if dist == 1 then
            -- 1マスジャンプ：隣へ跳ぶ。2段上まで跳び乗れる（床からでも。沈みかけのサイコロの上へも）
            let
              jx = c.x + dx
              jz = c.z + dz
            in
              if not (w.inBounds jx jz) || w.creatureAt jx jz || w.surface jx jz - sc > max (climbUnit * w.jump1H) (climbH w) then bump
              else act "jump1" jx jz
          else case here of
            Nothing -> decide w c dir "normal" dist -- 床の上では普通に移動
            Just _ ->
              let
                jx = c.x + dx * 2
                jz = c.z + dz * 2
              in
                if not (w.inBounds jx jz) || w.creatureAt jx jz || w.surface jx jz - sc > climbH w then bump
                else act "jump" jx jz
        else step w c dx dz mode here sc

-- 隣のマスへの普通の行動（歩く・転がす・降りる・押す・登る）
step :: View -> Actor -> Int -> Int -> String -> Maybe Die -> Number -> Action
step w c dx dz mode here sc =
  let
    nx = c.x + dx
    nz = c.z + dz
    there = atM w nx nz
    sn = w.surface nx nz
  in
    if not (w.inBounds nx nz) then none
    else if w.creatureAt nx nz then bump
    else case here of
      Just h ->
        let
          hn = w.height nx nz
        in
          -- special：隣へ降りる（床でも、低いサイコロの上でも）
          -- 沈むサイコロが半分の高さまで来たら、普通の移動でも床へ飛び降りられる
          if mode == "special" || (not (isJust there) && h.state == "sinking" && h.h <= 0.5) then
            if isJust there && sn - sc > climbH w then bump else act "hop" nx nz
          -- 隣の列が今のサイコロと同じ高さ以上：その上へ乗り移る（1段までなら登れる）
          else if hn > h.lv then
            if sn - sc > climbH w then bump else act "step" nx nz
          -- 横が空いている：サイコロを転がす（積んだサイコロも横へ。下が低ければ落ちる）
          else if still w h && maybe true (still w) there then act "roll" nx nz
          -- 転がせない時は降りて歩く
          else if isJust there then act "step" nx nz
          else none
      -- 床の上
      Nothing -> case there of
        Nothing -> act "walk" nx nz
        Just _
          | mode == "special" || mode == "push1" ->
              -- 押し飛ばし：何かに当たるまで滑っていく。push1 は1マスだけ押す（設定の段数までなら、積んだ列をまるごと）
              let
                -- col：押す列、free k：k 個先が空いているか、far：滑って行ける最も遠いマス数
                col = w.colAt nx nz
                free k =
                  let
                    bx = nx + dx * k
                    bz = nz + dz * k
                  in
                    w.inBounds bx bz && not (isJust (atM w bx bz)) && not (w.creatureAt bx bz)
                far k = if free (k + 1) then far (k + 1) else k
                d = far 0
              in
                if A.length col > w.pushMax || any (not <<< still w) col then bump
                else if d == 0 then bump
                else (act "push" nx nz) { dist = if mode == "push1" then 1 else d }
          | sn > climbH w -> bump -- 積み上がっていて登れない
          | otherwise -> act "climb" nx nz
  where
  maybe b f = case _ of
    Nothing -> b
    Just a -> f a

-- 隣の列のいちばん上のサイコロ（止まっている・誰も乗っていない・足元から上下1段の高さ）だけ持てる
grabbable :: View -> Actor -> Int -> Nullable Die
grabbable w c dir =
  let
    { dx, dz } = dirXZ dir
    nx = c.x + dx
    nz = c.z + dz
  in
    toNullable case atM w nx nz of
      Just d | still w d && not (w.creatureAt nx nz) && not (abs (toNum (d.lv + 1) - w.surface c.x c.z) > 1.01) -> Just d
      _ -> Nothing

-- 投げたサイコロが落ちる所：いちばん遠くまで（壁・生き物・積めない列・動いているサイコロの手前まで）
throwTarget :: View -> Actor -> Int -> Nullable Target
throwTarget w c dir = go 1 (w.surface c.x c.z + holdY) Nothing
  where
  { dx, dz } = dirXZ dir
  go k top res
    | k > w.throwMax = done top res
    | otherwise =
        let
          -- 1マスずつ先を調べ、置ける所があれば res を更新して、さらに先へ。盤の外に出たら打ち切る
          x = c.x + dx * k
          z = c.z + dz * k
        in
          if not (w.inBounds x z) then done top res
          else
            let
              cr = w.creatureAt x z
              -- そこまでに越えるいちばん高い所（投げる弧の高さになる）
              top' = max top (w.surface x z + (if cr then creatureH else 0.0))
              h = w.height x z
              ok = not cr && h < w.maxStack && maybe true (still w) (atM w x z)
            in
              go (k + 1) top' (if ok then Just { x, z, lv: h, k, top: top' } else res)
  -- 越える高さは、落ちる所より先のマスも含めた一番高い所（もとの JavaScript と同じ）
  done top res = toNullable (map (_ { top = top }) res)
  maybe b f = case _ of
    Nothing -> b
    Just a -> f a

-- 置ける所：盤面の中・生き物がいない・積める段数まで・止まっているサイコロの上・足元から上下1段の高さ
placeTarget :: View -> Actor -> Int -> Nullable { x :: Int, z :: Int, lv :: Int }
placeTarget w c dir =
  let
    { dx, dz } = dirXZ dir
    tx = c.x + dx
    tz = c.z + dz
    h = w.height tx tz
    stillTop = case atM w tx tz of
      Nothing -> true
      Just t -> still w t
  in
    toNullable
      if not (w.inBounds tx tz) || w.creatureAt tx tz then Nothing
      else if h >= w.maxStack || not stillTop || abs (toNum h - w.surface c.x c.z) > 1.01 then Nothing
      else Just { x: tx, z: tz, lv: h }

-- 整数 → 小数
toNum :: Int -> Number
toNum = Int.toNumber
