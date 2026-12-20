// 器物侵蚀：装备不只是数值加成，还有认主、承载、温养、反噬
//
// 四个维度
//   faithful  认主进度 0–100。装备后每次使用 +5，未满 100 时效果按比例折减。
//   burden    承载需求（战力）。玩家战力不足则不可装备。
//   qi        温养值 0–100。每回合 -3，温养 +20；低于 30 时效果减半，归零则反噬累积。
//   rebellion 反噬进度 0–100。温养归零时累积，满 100 扣 10% 修为并重置。
//
// 设计意图：让「捡到的神器」有代价，避免纯数值碾压。

import { totalPowerF } from './power.js'

const FAITHFUL_MAX = 100
const QI_MAX = 100
const QI_DECAY_PER_TURN = 3
const QI_NURTURE = 20
const QI_SLEEP_THRESHOLD = 30
const REBELLION_MAX = 100
const USE_FAITHFUL_GAIN = 5

export const ARTIFACT_LIMITS = {
  FAITHFUL_MAX, QI_MAX, QI_DECAY_PER_TURN, QI_NURTURE,
  QI_SLEEP_THRESHOLD, REBELLION_MAX, USE_FAITHFUL_GAIN
}

/** 补齐字段（旧存档没有这些字段） */
export function ensureArtifact(it) {
  if (!it || typeof it !== 'object') return it
  if (it.faithful == null) it.faithful = 0
  if (it.qi == null) it.qi = QI_MAX
  if (it.rebellion == null) it.rebellion = 0
  return it
}

/**
 * 是否可用。
 * @returns {{ok:boolean, reason:'burden'|'unfaithful'|'', ratio?:number}}
 */
export function artifactUsable(S, it) {
  if (!it) return { ok: false, reason: 'burden' }
  ensureArtifact(it)
  const burden = Number(it.burden) || 0
  if (burden > 0) {
    const p = totalPowerF(S)
    if (p < burden) return { ok: false, reason: 'burden' }
  }
  if (Number(it.faithful) < FAITHFUL_MAX) {
    return { ok: true, reason: 'unfaithful', ratio: Math.max(0, Number(it.faithful) || 0) / FAITHFUL_MAX }
  }
  return { ok: true, reason: '' }
}

/** 计算实际效果（base 为原始数值） */
export function artifactEffect(S, it, base) {
  const u = artifactUsable(S, it)
  if (!u.ok) return 0
  let v = Number(base) || 0
  if (u.ratio != null) v *= u.ratio
  if (Number(it.qi) < QI_SLEEP_THRESHOLD) v *= 0.5
  return Math.round(v)
}

/** 温养：+qi +faithful */
export function nurtureArtifact(it) {
  if (!it) return { ok: false }
  ensureArtifact(it)
  it.qi = Math.min(QI_MAX, (Number(it.qi) || 0) + QI_NURTURE)
  it.faithful = Math.min(FAITHFUL_MAX, (Number(it.faithful) || 0) + 5)
  if (it.rebellion > 0) it.rebellion = Math.max(0, it.rebellion - 20)
  return { ok: true, qi: it.qi, faithful: it.faithful, rebellion: it.rebellion }
}

/** 使用一次：累积认主 */
export function useArtifact(it) {
  if (!it) return
  ensureArtifact(it)
  it.faithful = Math.min(FAITHFUL_MAX, (Number(it.faithful) || 0) + USE_FAITHFUL_GAIN)
}

/**
 * 每回合推进：温养衰减、反噬累积与触发。
 * @returns {Array<{type:string,name:string,loss?:number}>} 本回合发生的事件
 */
export function tickArtifacts(S) {
  if (!S || !Array.isArray(S.inventory)) return []
  // 早退：没有装备时不必遍历整个背包（背包上限 200，每回合都会调用）
  let anyEquipped = false
  for (const it of S.inventory) { if (it && it.equipped) { anyEquipped = true; break } }
  if (!anyEquipped) return []
  const events = []
  for (const it of S.inventory) {
    if (!it || !it.equipped) continue
    ensureArtifact(it)
    it.qi = Math.max(0, (Number(it.qi) || 0) - QI_DECAY_PER_TURN)
    if (it.qi <= 0) {
      it.rebellion = Math.min(REBELLION_MAX, (Number(it.rebellion) || 0) + 10)
    }
    if (it.rebellion >= REBELLION_MAX) {
      const loss = Math.max(1, Math.round((Number(S.progress) || 0) * 0.1))
      S.progress = Math.max(0, (Number(S.progress) || 0) - loss)
      it.rebellion = 0
      it.qi = 30
      events.push({ type: 'rebellion', name: it.name, loss })
    }
  }
  return events
}

/** 是否处于沉睡（温养不足） */
export function isSleeping(it) {
  return !!it && Number(it.qi) < QI_SLEEP_THRESHOLD
}

/** 状态摘要（UI / 提示词共用） */
export function artifactSummary(it) {
  if (!it) return ''
  ensureArtifact(it)
  const bits = []
  if (Number(it.faithful) < FAITHFUL_MAX) bits.push(`认主 ${Math.round(it.faithful)}%`)
  if (Number(it.qi) < QI_SLEEP_THRESHOLD) bits.push('温养不足')
  if (Number(it.rebellion) > 0) bits.push(`反噬 ${Math.round(it.rebellion)}%`)
  if (Number(it.burden) > 0) bits.push(`需战力 ${it.burden}`)
  return bits.join(' · ')
}
