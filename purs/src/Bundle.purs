-- ゲームが使う PureScript の入口（src/ps.js にまとめる）
module Bundle
  ( module AI
  , module Rules
  , module Act
  ) where

import AI (emptyMind, emptyStats, modesJs, thinkJs)
import Rules (chainMul, checkMatch, points)
import Act (decide, grabbable, throwTarget, placeTarget, climbH, jumpH)
