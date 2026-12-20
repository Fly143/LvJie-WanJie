// 玩家修正入口 回归测试
// 覆盖：移出名录（软删除）/ 恢复 / 绝交 / 丢弃物品 / 删除地点 / 修正境界
//       以及 removed 标记在三处过滤（NPC 索引 / 同行列表 / 提示词好友）是否生效
import { pathToFileURL } from 'url'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const base = pathToFileURL(path.join(__dirname, '..', 'app', 'js')).href

const store = new Map()
globalThis.localStorage = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: k => store.delete(k)
}

const E = await import(base + '/engine/edit.js')
const { buildNpcIndex } = await import(base + '/engine/npc-memory.js')
const { partyMembers } = await import(base + '/engine/party.js')

let pass = 0, fail = 0
function ok(cond, msg, extra) {
  if (cond) { pass++; console.log('  ok   ' + msg) }
  else { fail++; console.log('  FAIL ' + msg + (extra ? ' — ' + extra : '')) }
}

function makeS() {
  return {
    name: '测试者',
    ageDays: 3600,
    tierIndex: 1,
    sub: 2,
    currentLoc: 'loc_a',
    map: [
      { id: 'loc_a', name: '甲城', type: '城', people: [{ name: '守卫' }] },
      { id: 'loc_b', name: '乙镇', type: '镇', people: [] },
      { id: 'loc_c', name: '丙村', type: '村', people: [] }
    ],
    friends: [
      { name: '甲某', realm: '筑基', favor: 50, party: true, relations: [{ to: '乙某', rel: '旧友' }], grudges: [{ to: '丙某', kind: '怨' }], history: [{ t: '交谈' }], married: 'wife' },
      { name: '乙某', realm: '金丹', favor: 10, party: false, relations: [], grudges: [], history: [] }
    ],
    inventory: [
      { name: '丹药', count: 3, type: 'consumable' },
      { name: '剑', count: 1, type: 'equip' }
    ],
    audit: []
  }
}

// —— 1. 移出名录：软删除，party 归零 ——
{
  const S = makeS()
  const r = E.removeFriend(S, '甲某')
  ok(r.ok === true, 'removeFriend 成功')
  ok(S.friends[0].removed === true, 'removed 标记写入')
  ok(S.friends[0].party === false, 'party 同步归零')
  ok(E.findFriend(S, '甲某') !== null, '数据仍保留（可恢复）')
  ok(E.listActiveFriends(S).length === 1, '活跃列表只剩 1 人', 'got ' + E.listActiveFriends(S).length)
  ok(E.listRemovedFriends(S).length === 1, '已移出列表 1 人')
}

// —— 2. removed 在三处过滤生效 ——
{
  const S = makeS()
  E.removeFriend(S, '甲某')
  const idx = buildNpcIndex(S)
  ok(!idx.has('甲某'), 'NPC 索引不含已移出者')
  ok(idx.has('乙某'), 'NPC 索引仍含活跃者')
  ok(!partyMembers(S).some(f => f.name === '甲某'), '同行列表不含已移出者')
}

// —— 3. 恢复名录 ——
{
  const S = makeS()
  E.removeFriend(S, '甲某')
  const r = E.restoreFriend(S, '甲某')
  ok(r.ok === true, 'restoreFriend 成功')
  ok(S.friends[0].removed === false, 'removed 清除')
  ok(E.listActiveFriends(S).length === 2, '活跃列表恢复 2 人')
  const r2 = E.restoreFriend(S, '甲某')
  ok(r2.ok === false && r2.reason === 'active', '重复恢复返回 active')
}

// —— 4. 绝交：清关系与恩怨，保留历史，解除婚姻 ——
{
  const S = makeS()
  const r = E.breakRelation(S, '甲某')
  ok(r.ok === true, 'breakRelation 成功')
  ok(S.friends[0].relations.length === 0, 'relations 清空')
  ok(S.friends[0].grudges.length === 0, 'grudges 清空')
  ok(S.friends[0].history.length === 1, 'history 保留', 'got ' + S.friends[0].history.length)
  ok(S.friends[0].married === null, '婚姻解除')
  ok(S.friends[0].removed !== true, '绝交不等于移出名录')
}

// —— 5. 丢弃物品 ——
{
  const S = makeS()
  const r = E.discardItem(S, 0)
  ok(r.ok === true, 'discardItem 成功')
  ok(S.inventory.length === 1, '数组长度 -1', 'got ' + S.inventory.length)
  ok(S.inventory[0].name === '剑', '剩余物品正确')
  const bad = E.discardItem(S, 99)
  ok(bad.ok === false && bad.reason === 'bad_index', '越界下标被拒')
}

// —— 6. 删除地点：含当前所在地迁移 ——
{
  const S = makeS()
  const r = E.removeLocation(S, 'loc_b')
  ok(r.ok === true, 'removeLocation 成功')
  ok(S.map.length === 2, '地图 -1', 'got ' + S.map.length)
  ok(S.currentLoc === 'loc_a', '非当前地点删除，位置不变')

  const S2 = makeS()
  const r2 = E.removeLocation(S2, 'loc_a')
  ok(r2.ok === true && r2.moved === true, '删当前所在地触发迁移')
  ok(S2.currentLoc === 'loc_b', '迁移到第一个地点', 'got ' + S2.currentLoc)

  const S3 = makeS()
  S3.map = [{ id: 'only', name: '孤城', type: '城', people: [] }]
  S3.currentLoc = 'only'
  const r3 = E.removeLocation(S3, 'only')
  ok(r3.ok === false && r3.reason === 'last_one', '唯一地点不可删')
}

// —— 7. 修正境界 ——
{
  const S = makeS()
  const r = E.setRealm(S, 3, 1)
  ok(r.ok === true, 'setRealm 成功')
  ok(S.tierIndex === 3 && S.sub === 1, '境界已更新', S.tierIndex + ':' + S.sub)
  const bad = E.setRealm(S, -1, 0)
  ok(bad.ok === false && bad.reason === 'bad_tier', '负数境界被拒')
}

// —— 8. 审计记录 ——
{
  const S = makeS()
  E.removeFriend(S, '甲某')
  E.breakRelation(S, '乙某')
  E.discardItem(S, 1)
  const a = E.recentAudit(S, 10)
  ok(a.length === 3, '审计记录 3 条', 'got ' + a.length)
  ok(a[0].kind === 'remove_friend', '第一条是 remove_friend', a[0].kind)
  ok(a[0].target === '甲某', '审计带目标名', a[0].target)
  ok(typeof a[0].at === 'number', '审计带时间点')
  // 上限截断
  for (let i = 0; i < 60; i++) E.discardItem(S, 0)
  ok(S.audit.length <= 50, '审计上限 50', 'got ' + S.audit.length)
}

// —— 9. 边界：不存在的目标 ——
{
  const S = makeS()
  ok(E.removeFriend(S, '无此人').ok === false, '移出不存在的 NPC 失败')
  ok(E.breakRelation(S, '无此人').ok === false, '绝交不存在的 NPC 失败')
  ok(E.restoreFriend(S, '无此人').ok === false, '恢复不存在的 NPC 失败')
}

console.log('\nSMOKE_EDIT ' + pass + '/' + (pass + fail))
process.exit(fail ? 1 : 0)
