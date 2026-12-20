// 生涯榜：跨存档的永久成绩记录
//
// 与 S（单个存档）不同，榜存在 meta（localStorage 全局），
// 所以删档、重开、换世界都不会丢 —— 「成绩只增不减」。
//
// 四条赛道（各自独立，互不覆盖）
//   bestTier     最高境界（tierIndex）
//   longestLife  最长寿命（ageDays）
//   mostFriends  最多同伴（累计结识数）
//   mostDao      最多道途（同时持有的道途数）
//
// 另有累计统计：totalLives（历经多少世）、totalTurns（总共落笔多少回合）

import { loadMeta, saveMeta } from './state.js'

const BOARD_KEY = 'legacyBoard'
const META_LIVES_KEY = 'legacyLives'

function emptyBoard() {
  return {
    bestTier: 0,
    longestLife: 0,
    mostFriends: 0,
    mostDao: 0,
    totalLives: 0,
    totalTurns: 0,
    // 每条赛道的历史最佳归属（哪个名字/哪个世界达成的）
    holders: {}
  }
}

function readBoard() {
  const meta = loadMeta() || {}
  const b = meta[BOARD_KEY]
  if (!b || typeof b !== 'object') return emptyBoard()
  return Object.assign(emptyBoard(), b)
}

function writeBoard(b) {
  saveMeta({ [BOARD_KEY]: b })
}

/**
 * 结算一世：把本世的成绩并入榜单。
 * 只在「一世结束」时调用（死亡 / 主动结束 / 换世界）。
 * @returns {{updated:string[], board:object}} 本次刷新的赛道
 */
export function settleLife(S) {
  if (!S) return { updated: [], board: readBoard() }
  const b = readBoard()
  const updated = []
  const name = String(S.name || '无名者')
  const world = String(S.worldview || '')
  const who = world ? `${name}（${world}）` : name

  const tier = Math.max(0, Math.round(Number(S.tierIndex) || 0))
  const life = Math.max(0, Math.round(Number(S.ageDays) || 0))
  const friends = (S.friends || []).filter(f => f && !f.removed).length
  const dao = (S.daoList || []).filter(Boolean).length

  if (tier > (Number(b.bestTier) || 0)) {
    b.bestTier = tier
    b.holders.bestTier = who
    updated.push('bestTier')
  }
  if (life > (Number(b.longestLife) || 0)) {
    b.longestLife = life
    b.holders.longestLife = who
    updated.push('longestLife')
  }
  if (friends > (Number(b.mostFriends) || 0)) {
    b.mostFriends = friends
    b.holders.mostFriends = who
    updated.push('mostFriends')
  }
  if (dao > (Number(b.mostDao) || 0)) {
    b.mostDao = dao
    b.holders.mostDao = who
    updated.push('mostDao')
  }

  b.totalLives = (Number(b.totalLives) || 0) + 1
  writeBoard(b)
  return { updated, board: b }
}

/** 累加回合数（每回合结束调用，轻量） */
export function bumpTurns(n = 1) {
  const b = readBoard()
  b.totalTurns = (Number(b.totalTurns) || 0) + Math.max(0, Math.round(Number(n) || 0))
  writeBoard(b)
  return b.totalTurns
}

/** 读榜（只读，不写） */
export function readLegacyBoard() {
  return readBoard()
}

/** 是否破过纪录（用于结算页提示） */
export function beatRecord(S) {
  const before = readBoard()
  const tier = Math.max(0, Math.round(Number(S && S.tierIndex) || 0))
  const life = Math.max(0, Math.round(Number(S && S.ageDays) || 0))
  const friends = (S && S.friends ? S.friends.filter(f => f && !f.removed).length : 0)
  const dao = (S && S.daoList ? S.daoList.filter(Boolean).length : 0)
  return {
    bestTier: tier > (Number(before.bestTier) || 0),
    longestLife: life > (Number(before.longestLife) || 0),
    mostFriends: friends > (Number(before.mostFriends) || 0),
    mostDao: dao > (Number(before.mostDao) || 0)
  }
}

/** 榜面数据（UI 用）：四条赛道 + 累计。榜跨世界，与具体存档无关。 */
export function boardView() {
  const b = readBoard()
  return {
    rows: [
      {
        id: 'bestTier',
        label: 'bestTier',
        // 境界名依赖世界包；榜是跨世界的，所以只取「第 N 境」而非具体名
        value: `第 ${(Number(b.bestTier) || 0) + 1} 境`,
        holder: b.holders.bestTier || ''
      },
      { id: 'longestLife', label: 'longestLife', value: `${Math.floor((Number(b.longestLife) || 0) / 360)} 岁`, holder: b.holders.longestLife || '' },
      { id: 'mostFriends', label: 'mostFriends', value: `${Number(b.mostFriends) || 0} 人`, holder: b.holders.mostFriends || '' },
      { id: 'mostDao', label: 'mostDao', value: `${Number(b.mostDao) || 0} 条`, holder: b.holders.mostDao || '' }
    ],
    totalLives: Number(b.totalLives) || 0,
    totalTurns: Number(b.totalTurns) || 0
  }
}

/** 清空榜单（设置里提供，需二次确认） */
export function resetBoard() {
  writeBoard(emptyBoard())
  return true
}
