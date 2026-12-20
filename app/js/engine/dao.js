// 道途与意境
//
// 道途：玩家行为长期契合某一理念时开启（由 AI 在 changes.dao 里声明），
//       累计循道年数；**超过 40 年未再循此道则自行消退**。
// 意境：突破或生死关头偶得的心境状态，影响下一轮叙事的语气。
//
// 设计要点
// 1. 道途是「玩家是谁」的长期维度，不是数值成长
// 2. 消退机制让「曾经是什么人」不能永久挂着，必须持续践行
// 3. 意境只做提示词层面的语气引导，不改数值

const DAO_MAX = 6
const DAO_DECAY_YEARS = 40
const DAO_NAME_MAX = 12

export const DAO_DECAY = DAO_DECAY_YEARS

/** 意境池：只影响叙事语气，不改数值 */
export const MOODS = [
  { id: 'clear', name: '澄明', hint: '心境澄澈，叙事宜克制、多留白，少用感叹' },
  { id: 'wrath', name: '愤懑', hint: '胸中块垒未消，叙事宜凌厉、带火气，对话更短' },
  { id: 'bittersweet', name: '悲欣交集', hint: '悲喜交缠，叙事宜细腻、多转折，重细节' },
  { id: 'released', name: '涣然', hint: '如释重负，叙事宜舒展、轻快，节奏可快' },
  { id: 'desolate', name: '萧索', hint: '意兴阑珊，叙事宜冷、人物少言，环境描写加重' },
  { id: 'resolved', name: '决然', hint: '去意已定，叙事宜干净、有决断感，不做过多铺陈' }
]

function ageY(S) {
  return Math.floor((Number(S && S.ageDays) || 0) / 360)
}

function normName(n) {
  return String(n || '').trim().slice(0, DAO_NAME_MAX)
}

/**
 * 开启或延续一条道途。
 * @returns {object|null} 更新后的道途条目；满 6 条且是新品类时返回 null
 */
export function advanceDao(S, name, years = 0) {
  const n = normName(name)
  if (!S || !n) return null
  if (!Array.isArray(S.daoList)) S.daoList = []
  const y = ageY(S)
  let d = S.daoList.find(x => x && x.name === n)
  if (!d) {
    if (S.daoList.length >= DAO_MAX) return null
    d = { name: n, years: 0, openedAt: y, lastAt: y }
    S.daoList.push(d)
  }
  const add = Math.max(0, Math.round(Number(years) || 0))
  d.years = (Number(d.years) || 0) + add
  d.lastAt = y
  return d
}

/** 批量处理 AI 返回的 dao 字段（字符串或数组） */
export function applyDaoField(S, field) {
  if (!S || field == null) return []
  const list = Array.isArray(field) ? field : [field]
  const out = []
  for (const raw of list) {
    const n = normName(typeof raw === 'string' ? raw : (raw && raw.name))
    if (!n) continue
    const d = advanceDao(S, n, raw && typeof raw === 'object' ? raw.years : 0)
    if (d) out.push(d)
  }
  return out
}

/**
 * 道途消退：超过 DAO_DECAY_YEARS 未再循此道则移除。
 * 应在时间推进后调用（advanceFriendDays 内）。
 * @returns {string[]} 本次消退的道途名
 */
export function decayDao(S) {
  if (!S || !Array.isArray(S.daoList) || !S.daoList.length) return []
  const y = ageY(S)
  const before = S.daoList.length
  const removed = []
  S.daoList = S.daoList.filter(d => {
    if (!d) return false
    const last = Number(d.lastAt) || 0
    if (y - last > DAO_DECAY_YEARS) { removed.push(d.name); return false }
    return true
  })
  return S.daoList.length < before ? removed : []
}

/** 随机抽一个意境（突破/生死时调用） */
export function rollMood() {
  return MOODS[Math.floor(Math.random() * MOODS.length)]
}

/** 取当前意境（S.lastMood 持久化，跨回合保留） */
export function currentMood(S) {
  const id = S && S.lastMood
  return MOODS.find(m => m.id === id) || null
}

/** 设定意境并持久化 */
export function setMood(S, moodOrId) {
  if (!S) return null
  const m = typeof moodOrId === 'string' ? MOODS.find(x => x.id === moodOrId) : moodOrId
  if (!m) return null
  S.lastMood = m.id
  return m
}

/** 给提示词用的一段话；无意境时返回空串 */
export function moodPrompt(S) {
  const m = currentMood(S)
  if (!m) return ''
  return `当前心境：${m.name}——${m.hint}。`
}

/** 道途摘要（提示词 / UI 共用） */
export function daoSummary(S) {
  if (!S || !Array.isArray(S.daoList) || !S.daoList.length) return ''
  const y = ageY(S)
  return S.daoList
    .slice()
    .sort((a, b) => (Number(b.years) || 0) - (Number(a.years) || 0))
    .map(d => `${d.name}（${Number(d.years) || 0} 年${y - (Number(d.lastAt) || 0) > DAO_DECAY_YEARS - 5 ? '，将消退' : ''}）`)
    .join('、')
}
