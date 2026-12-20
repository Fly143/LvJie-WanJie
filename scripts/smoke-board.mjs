// 生涯榜 回归测试
// 覆盖：跨存档持久化、只增不减、四条赛道独立、归属记录、累计统计、清空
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

const B = await import(base + '/engine/board.js')
const { newGame } = await import(base + '/engine/state.js')
const { listPacks } = await import(base + '/worldviews/index.js')

let pass = 0, fail = 0
function ok(cond, msg, extra) {
  if (cond) { pass++; console.log('  ok   ' + msg) }
  else { fail++; console.log('  FAIL ' + msg + (extra ? ' — ' + extra : '')) }
}

const BASE = newGame('测试者', listPacks()[0].id)

function makeS(over = {}) {
  const S = JSON.parse(JSON.stringify(BASE))
  S.tierIndex = 0
  S.ageDays = 20 * 360
  S.friends = []
  S.daoList = []
  return Object.assign(S, over)
}

// —— 1. 初始榜为空 ——
{
  B.resetBoard()
  const v = B.boardView(null)
  ok(v.totalLives === 0, '初始 0 世')
  ok(v.totalTurns === 0, '初始 0 回合')
  ok(v.rows.length === 4, '四条赛道', 'got ' + v.rows.length)
}

// —— 2. 结算写入 ——
{
  B.resetBoard()
  const S = makeS({ name: '甲', tierIndex: 3, ageDays: 80 * 360 })
  S.friends = [{ name: 'a' }, { name: 'b' }]
  S.daoList = [{ name: '剑道' }]
  const r = B.settleLife(S)
  ok(r.board.bestTier === 3, '最高境界 3', 'got ' + r.board.bestTier)
  ok(r.board.longestLife === 80 * 360, '最长寿命')
  ok(r.board.mostFriends === 2, '最多同伴 2')
  ok(r.board.mostDao === 1, '最多道途 1')
  ok(r.board.totalLives === 1, '累计 1 世')
  ok(r.updated.length >= 3, '返回刷新的赛道', JSON.stringify(r.updated))
}

// —— 3. 只增不减 ——
{
  B.resetBoard()
  const S1 = makeS({ tierIndex: 5, ageDays: 100 * 360 })
  B.settleLife(S1)
  const S2 = makeS({ tierIndex: 2, ageDays: 30 * 360 })
  B.settleLife(S2)
  const b = B.readLegacyBoard()
  ok(b.bestTier === 5, '低境界不覆盖高境界', 'got ' + b.bestTier)
  ok(b.longestLife === 100 * 360, '短寿命不覆盖长寿命')
  ok(b.totalLives === 2, '但累计世数照常 +1')
}

// —— 4. 归属记录 ——
{
  B.resetBoard()
  const S = makeS({ name: '沈青崖', worldview: 'xiuxian', tierIndex: 7 })
  B.settleLife(S)
  const b = B.readLegacyBoard()
  ok(/沈青崖/.test(b.holders.bestTier || ''), '记录达成者名字', b.holders.bestTier)
  ok(/xiuxian/.test(b.holders.bestTier || ''), '记录世界', b.holders.bestTier)
}

// —— 5. 已移出名录不计入同伴数 ——
{
  B.resetBoard()
  const S = makeS()
  S.friends = [{ name: 'a' }, { name: 'b', removed: true }, { name: 'c' }]
  B.settleLife(S)
  ok(B.readLegacyBoard().mostFriends === 2, '已移出的不计入', 'got ' + B.readLegacyBoard().mostFriends)
}

// —— 6. 破纪录检测 ——
{
  B.resetBoard()
  const S = makeS({ tierIndex: 5, ageDays: 90 * 360 })
  const rec1 = B.beatRecord(S)
  ok(rec1.bestTier === true, '首次必定破纪录')
  ok(rec1.longestLife === true, '首次寿命也破纪录')
  B.settleLife(S)
  const rec2 = B.beatRecord(makeS({ tierIndex: 2, ageDays: 10 * 360 }))
  ok(rec2.bestTier === false, '低于纪录不算破')
  ok(rec2.longestLife === false, '短于纪录不算破')
}

// —— 7. 跨「存档」持久化（同一 localStorage）——
{
  B.resetBoard()
  const S = makeS({ tierIndex: 9 })
  B.settleLife(S)
  // 模拟换存档：新建一个 S，榜应该还在
  const S2 = makeS({ tierIndex: 1 })
  const v = B.boardView(S2)
  ok(B.readLegacyBoard().bestTier === 9, '换存档后榜仍在')
  ok(v.totalLives === 1, '累计世数保留')
}

// —— 8. 累计回合 ——
{
  B.resetBoard()
  B.bumpTurns(5)
  B.bumpTurns(3)
  ok(B.readLegacyBoard().totalTurns === 8, '累计 8 回合', 'got ' + B.readLegacyBoard().totalTurns)
  B.bumpTurns(0)
  ok(B.readLegacyBoard().totalTurns === 8, '加 0 不变')
  B.bumpTurns(-5)
  ok(B.readLegacyBoard().totalTurns === 8, '负数被忽略')
}

// —— 9. 榜面数据格式 ——
{
  B.resetBoard()
  const S = makeS({ tierIndex: 4, ageDays: 60 * 360 })
  B.settleLife(S)
  const v = B.boardView(S)
  ok(v.rows.length === 4, '四行')
  ok(v.rows.every(r => r.id && r.label && r.value), '每行有 id/label/value')
  ok(/第 5 境/.test(v.rows[0].value), '境界显示为「第 N 境」', v.rows[0].value)
  ok(/60 岁/.test(v.rows[1].value), '寿命显示为岁', v.rows[1].value)
  ok(/人/.test(v.rows[2].value), '同伴显示单位', v.rows[2].value)
}

// —— 10. 清空 ——
{
  B.resetBoard()
  B.settleLife(makeS({ tierIndex: 8 }))
  ok(B.readLegacyBoard().bestTier === 8, '清空前有数据')
  B.resetBoard()
  const b = B.readLegacyBoard()
  ok(b.bestTier === 0 && b.totalLives === 0, '清空后归零')
}

// —— 11. 空值安全 ——
{
  B.resetBoard()
  const r = B.settleLife(null)
  ok(r.updated.length === 0, 'null 存档安全')
  ok(B.beatRecord(null).bestTier === false, 'null 破纪录检测安全')
  ok(B.boardView(null).rows.length === 4, 'null 榜面安全')
}

// —— 12. 四条赛道互相独立 ——
{
  B.resetBoard()
  // 第一次：境界高，寿命短
  B.settleLife(makeS({ name: 'A', tierIndex: 9, ageDays: 30 * 360 }))
  // 第二次：境界低，寿命长
  B.settleLife(makeS({ name: 'B', tierIndex: 2, ageDays: 150 * 360 }))
  const b = B.readLegacyBoard()
  ok(b.bestTier === 9, '境界保留 A 的')
  ok(b.longestLife === 150 * 360, '寿命保留 B 的')
  ok(/A/.test(b.holders.bestTier), '境界归属 A')
  ok(/B/.test(b.holders.longestLife), '寿命归属 B')
}

// —— 13. 无 daoList / friends 字段安全 ——
{
  B.resetBoard()
  const S = makeS()
  delete S.daoList
  delete S.friends
  const r = B.settleLife(S)
  ok(r.board.mostDao === 0, '无 daoList 安全')
  ok(r.board.mostFriends === 0, '无 friends 安全')
}

console.log('\nSMOKE_BOARD ' + pass + '/' + (pass + fail))
process.exit(fail ? 1 : 0)
