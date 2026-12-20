// 玩家手动修正：AI 生成内容出错时的人工兜底
//
// 设计原则
// 1. 软删除优先（可撤销），硬删除必须二次确认（由 UI 层负责）
// 2. 所有操作只改 S，落盘由调用方 save() 负责
// 3. 每次修正写一条审计记录到 S.audit，便于排查「世界怎么变了」
//
// 注意：S.friends 里的 removed 标记必须在三处过滤生效，否则被移出的 NPC 仍会出现：
//   - npc-memory.buildNpcIndex（提示词 NPC 索引）
//   - prompt.promptFriends（好友摘要）
//   - party.partyMembers（同行列表）

const AUDIT_CAP = 50

function audit(S, kind, target, detail) {
  if (!S) return
  if (!Array.isArray(S.audit)) S.audit = []
  S.audit.push({
    at: Number(S.ageDays) || 0,
    kind: String(kind || ''),
    target: String(target || ''),
    detail: String(detail || '')
  })
  if (S.audit.length > AUDIT_CAP) S.audit = S.audit.slice(-AUDIT_CAP)
}

export function findFriend(S, name) {
  if (!S || !Array.isArray(S.friends)) return null
  const n = String(name || '')
  return S.friends.find(f => f && f.name === n) || null
}

export function listActiveFriends(S) {
  return (S && Array.isArray(S.friends) ? S.friends : []).filter(f => f && !f.removed)
}

export function listRemovedFriends(S) {
  return (S && Array.isArray(S.friends) ? S.friends : []).filter(f => f && f.removed)
}

/** 移出名录（软删除）：不再进提示词、不再参与结算，但数据保留可恢复 */
export function removeFriend(S, name) {
  const f = findFriend(S, name)
  if (!f) return { ok: false, reason: 'missing' }
  if (f.removed) return { ok: false, reason: 'already' }
  f.removed = true
  f.party = false
  audit(S, 'remove_friend', name)
  return { ok: true, name }
}

/** 恢复名录 */
export function restoreFriend(S, name) {
  const f = findFriend(S, name)
  if (!f) return { ok: false, reason: 'missing' }
  if (!f.removed) return { ok: false, reason: 'active' }
  f.removed = false
  audit(S, 'restore_friend', name)
  return { ok: true, name }
}

/** 绝交：清空关系与恩怨，保留历史对话（与「移出名录」语义不同） */
export function breakRelation(S, name) {
  const f = findFriend(S, name)
  if (!f) return { ok: false, reason: 'missing' }
  if (f.removed) return { ok: false, reason: 'removed' }
  const hadRel = Array.isArray(f.relations) && f.relations.length
  const hadGrd = Array.isArray(f.grudges) && f.grudges.length
  f.relations = []
  f.grudges = []
  if (f.married) f.married = null
  audit(S, 'break_relation', name, (hadRel ? 'rel ' : '') + (hadGrd ? 'grudge' : ''))
  return { ok: true, name }
}

/** 丢弃物品（硬删除）：idx 为 S.inventory 下标 */
export function discardItem(S, idx) {
  if (!S || !Array.isArray(S.inventory)) return { ok: false, reason: 'no_inventory' }
  const i = Math.round(Number(idx))
  if (!Number.isFinite(i) || i < 0 || i >= S.inventory.length) return { ok: false, reason: 'bad_index' }
  const it = S.inventory[i]
  S.inventory.splice(i, 1)
  audit(S, 'discard_item', it && it.name, 'x' + ((it && it.count) || 1))
  return { ok: true, name: it && it.name }
}

/**
 * 删除地点：从 S.map 移除。
 * 若删的是当前所在地，自动迁到地图第一个地点，避免卡死。
 */
export function removeLocation(S, locId) {
  if (!S || !Array.isArray(S.map)) return { ok: false, reason: 'no_map' }
  const i = S.map.findIndex(l => l && l.id === locId)
  if (i < 0) return { ok: false, reason: 'missing' }
  if (S.map.length <= 1) return { ok: false, reason: 'last_one' }
  const loc = S.map[i]
  S.map.splice(i, 1)
  let moved = false
  if (S.currentLoc === locId) {
    S.currentLoc = S.map[0].id
    moved = true
  }
  audit(S, 'remove_location', loc && loc.name, moved ? 'moved' : '')
  return { ok: true, name: loc && loc.name, moved }
}

/** 修正境界：手动改 tierIndex / sub，用于 AI 判定明显出错时兜底 */
export function setRealm(S, tierIndex, sub) {
  if (!S) return { ok: false, reason: 'no_state' }
  const t = Math.round(Number(tierIndex))
  const s = Math.round(Number(sub))
  if (!Number.isFinite(t) || t < 0) return { ok: false, reason: 'bad_tier' }
  if (!Number.isFinite(s) || s < 0) return { ok: false, reason: 'bad_sub' }
  const from = (S.tierIndex || 0) + ':' + (S.sub || 0)
  S.tierIndex = t
  S.sub = s
  audit(S, 'set_realm', from, t + ':' + s)
  return { ok: true, from, to: t + ':' + s }
}

/** 读取审计记录（最近 n 条，新的在后） */
export function recentAudit(S, n = 10) {
  const arr = (S && Array.isArray(S.audit)) ? S.audit : []
  return arr.slice(-Math.max(0, Math.round(Number(n) || 0)))
}
