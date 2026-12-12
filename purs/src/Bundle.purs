-- ゲームが使う PureScript の入口（src/ps.js にまとめる）
module Bundle
  ( module AI
  , module Rules
  , module Act
  , module AIConfig
  , module Progress
  , module Tricks
  , module Settings
  ) where

import AI (emptyMind, emptyStats, modesJs, thinkJs)
import Rules (chainMul, checkMatch, points)
import AIConfig (paramDefsJs, levelsJs, levelNamesJs, tipTextJs, offDefault, autoDefault, autoEnabled, resolveAuto)
import Act (decide, grabbable, throwTarget, placeTarget, climbH, jumpH)
import Progress (tick, spawnSpot, sinkStep, riseStep, boardFill, endReason, countdown, thinkTimer)
import Tricks (startTricks, trickTick)
import Settings (defaultSettings, snap, migrate, defaultSlot, slotMissing)
