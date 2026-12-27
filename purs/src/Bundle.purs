-- ゲームが使う PureScript の入口（src/ps.js にまとめる）
module Bundle
  ( module AI.Js
  , module AI.Types
  , module Rules
  , module Act
  , module AIConfig
  , module Progress
  , module Tricks
  , module Settings
  , module PuzzleSim
  ) where

-- CPU の思考・ルール・CPU の設定・行動の判定・ゲームの進行・空中技・設定の移行・お題のシミュレーターの順
import AI.Js (modesJs, thinkJs)
import AI.Types (emptyMind, emptyStats)
import Rules (chainMul, checkMatch, points)
import AIConfig (paramDefsJs, levelsJs, levelNamesJs, tipTextJs, offDefault, autoDefault, autoEnabled, resolveAuto)
import Act (decide, grabbable, throwTarget, placeTarget, climbH, jumpH)
import Progress (tick, spawnSpot, sinkStep, riseStep, boardFill, endReason, countdown, thinkTimer)
import Tricks (startTricks, trickTick)
import Settings (defaultSettings, snap, migrate, defaultSlot, slotMissing)
import PuzzleSim (orient, orientOfJs, makeState, parseMode, actAtModeFnJs, movesets, diceKey, allSunk)
