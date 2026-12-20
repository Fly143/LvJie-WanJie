// 跨世界残留：上一个世界的因果，会跟到下一个世界
//
// 这是「旅界」概念的核心——玩家是穿越者，不是每个世界都从零开始。
//
// 数据结构
//   S.metaLegacy = [{ world, type, text, weight, at }]
//     world   来源世界包 id
//     type    债务 | 契约 | 恩怨 | 遗留物
//     text    一句话描述（进提示词）
//     weight  权重 1–3，越高越容易被触发
//     at      记录时的年龄
//
// 规则
//   1. 上限 10 条，超出按 weight 淘汰
//   2. 新局前 10 回合内必须触发一次（由 AI 在 changes.legacy_trigger 里认领）
//   3. 触发后从列表移除，避免无限重复

import { ageLabel } from './util.js'

const LEGACY_MAX = 10
const LEGACY_TYPES = ['债务', '契约', '恩怨', '遗留物']
const TRIGGER_WINDOW = 10   // 前 N 回合内必须触发

export const LEGACY_LIMITS = { LEGACY_MAX, TRIGGER_WINDOW, LEGACY_TYPES }

function normType(t) {
  const s = String(t || '').trim()
  return LEGACY_TYPES.includes(s) ? s : '恩怨'
}

function normWeight(w) {
  const n = Math.round(Number(w) || 1)
  return Math.max(1, Math.min(3, n))
}

/** 追加一条残留 */
export function addLegacy(S, entry) {
  if (!S || !entry) return null
  if (!Array.isArray(S.metaLegacy)) S.metaLegacy = []
  const text = String(entry.text || '').trim().slice(0, 120)
  if (!text) return null
  const item = {
    world: String(entry.world || S.worldview || ''),
    type: normType(entry.type),
    text,
    weight: normWeight(entry.weight),
    at: Number(S.ageDays) || 0
  }
  S.metaLegacy.push(item)
  if (S.metaLegacy.length > LEGACY_MAX) {
    // 超出上限：淘汰权重最低、最旧的
    S.metaLegacy.sort((a, b) => (a.weight - b.weight) || (a.at - b.at))
    S.metaLegacy = S.metaLegacy.slice(-LEGACY_MAX)
  }
  return item
}

/**
 * 把当前世界的未了之事沉淀为残留（切世界 / 轮回时调用）。
 * 从 bigEvents 末尾与未完成的 quests 里提取，避免凭空捏造。
 */
export function harvestLegacy(S, { max = 3 } = {}) {
  if (!S) return []
  const out = []
  const n = Math.max(0, Math.round(Number(max) || 0))
  if (!n) return out

  // 未完成委托 → 债务/契约
  const quests = (S.quests || []).slice(-n)
  for (const q of quests) {
    const title = String((q && (q.title || q.name)) || '').trim()
    if (!title) continue
    out.push({ world: S.worldview, type: '债务', text: `未了之事：${title}`, weight: 2 })
  }

  // 最近的大事件 → 恩怨/遗留物
  const big = (S.bigEvents || []).slice(-(n * 2))
  for (const e of big) {
    if (out.length >= n * 2) break
    const text = String((e && e.text) || '').trim()
    if (!text) continue
    out.push({ world: S.worldview, type: '恩怨', text: `前尘：${text}`.slice(0, 120), weight: 1 })
  }
  return out
}

/** 把一批残留写入存档（去重：同 text 不重复） */
export function commitLegacy(S, entries) {
  if (!S || !Array.isArray(entries)) return []
  const added = []
  const seen = new Set((S.metaLegacy || []).map(x => x && x.text))
  for (const e of entries) {
    if (!e || seen.has(e.text)) continue
    const it = addLegacy(S, e)
    if (it) { added.push(it); seen.add(it.text) }
  }
  return added
}

/** 提示词用的残留摘要 */
export function legacyPrompt(S) {
  const list = (S && Array.isArray(S.metaLegacy)) ? S.metaLegacy : []
  if (!list.length) return ''
  const lines = list.slice(0, 6).map(x => `- ${x.type}：${x.text}`)
  return `【前世的因果】（来自你经历过的其它世界，须自然融入本轮叙事，不要生硬复述）\n${lines.join('\n')}`
}

/** 本回合是否该触发残留（前 N 回合内且还有未触发的） */
export function shouldTriggerLegacy(S, turnCount) {
  const list = (S && Array.isArray(S.metaLegacy)) ? S.metaLegacy : []
  if (!list.length) return false
  return Number(turnCount) <= TRIGGER_WINDOW
}

/**
 * 认领一条残留（AI 在 changes.legacy_trigger 里指定 text 时调用）。
 * @returns {object|null} 被认领的那条
 */
export function claimLegacy(S, text) {
  if (!S || !Array.isArray(S.metaLegacy)) return null
  const key = String(text || '').trim()
  if (!key) return null
  const i = S.metaLegacy.findIndex(x => x && String(x.text || '').includes(key))
  if (i < 0) return null
  const [item] = S.metaLegacy.splice(i, 1)
  return item
}

/** 残留摘要（UI 用） */
export function legacySummary(S) {
  const list = (S && Array.isArray(S.metaLegacy)) ? S.metaLegacy : []
  if (!list.length) return ''
  return list.slice(0, 5).map(x => `${x.type}·${x.text}`).join('；')
}
