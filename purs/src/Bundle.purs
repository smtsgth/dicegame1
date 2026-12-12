-- ゲームが使う PureScript の入口（src/ps.js にまとめる）
module Bundle
  ( module AI
  , module Rules
  , module Act
  , module AIConfig
  ) where

import AI (emptyMind, emptyStats, modesJs, thinkJs)
import Rules (chainMul, checkMatch, points)
import AIConfig (paramDefsJs, levelsJs, levelNamesJs, tipTextJs, offDefault, autoDefault, autoEnabled, resolveAuto)
import Act (decide, grabbable, throwTarget, placeTarget, climbH, jumpH)
