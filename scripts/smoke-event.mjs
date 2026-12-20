// 推演回滚 回归测试
// 覆盖：整轮回滚（S 深拷贝 + history/count/options/ended/resultText）、
//      只恢复 S 但保留正文、无快照时不动作、快照只保留一份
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

const { rollbackTurn, rollbackStateKeepText } = await import(base + '/engine/event.js')

let pass = 0, fail = 0
function ok(cond, msg, extra) {
  if (cond) { pass++; console.log('  ok   ' + msg) }
  else { fail++; console.log('  FAIL ' + msg + (extra ? ' — ' + extra : '')) }
}

function makeS() {
  return {
    name: '测试者',
    ageDays: 3600,
    money: { main: 100, mid: 0, high: 0 },
    friends: [{ name: '甲', favor: 10, life: [] }],
    inventory: [{ name: '剑', count: 1 }],
    bigEvents: [{ age: '10岁', text: '开局' }]
  }
}

function makeEV(S) {
  return {
    _preSnapshot: {
      S: JSON.parse(JSON.stringify(S)),
      histLen: 2,
      count: 5,
      options: ['继续'],
      ended: false,
      resultText: '上一轮正文'
    },
    history: [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }],
    count: 5,
    options: ['继续'],
    ended: false,
    resultText: '上一轮正文',
    changesBrief: { x: 1 }
  }
}

// —— 1. 整轮回滚：嵌套对象 / 数组 / 计数 / 选项全部恢复 ——
{
  const S = makeS()
  const EV = makeEV(S)

  S.ageDays = 99999
  S.money.main = 999
  S.friends[0].favor = 50
  S.friends.push({ name: '乙', favor: 1 })
  S.inventory[0].count = 9
  S.bigEvents.push({ age: '乱', text: '乱' })

  EV.history.push({ role: 'user', content: '本轮输入' })
  EV.count = 6
  EV.options = ['a', 'b']
  EV.ended = true
  EV.resultText = '半截正文'
  EV.changesBrief = { y: 2 }

  const r = rollbackTurn(S, EV)

  ok(r === true, 'rollbackTurn 有快照时返回 true')
  ok(S.ageDays === 3600, 'ageDays 恢复', 'got ' + S.ageDays)
  ok(S.money.main === 100, '嵌套 money 恢复', 'got ' + S.money.main)
  ok(S.friends.length === 1, '数组长度恢复', 'got ' + S.friends.length)
  ok(S.friends[0].favor === 10, '数组内嵌套字段恢复', 'got ' + S.friends[0].favor)
  ok(S.inventory[0].count === 1, 'inventory 嵌套恢复', 'got ' + S.inventory[0].count)
  ok(S.bigEvents.length === 1, 'bigEvents 恢复', 'got ' + S.bigEvents.length)
  ok(EV.history.length === 2, 'history 截断到快照长度', 'got ' + EV.history.length)
  ok(EV.count === 5, 'count 恢复', 'got ' + EV.count)
  ok(Array.isArray(EV.options) && EV.options.length === 1, 'options 恢复', JSON.stringify(EV.options))
  ok(EV.ended === false, 'ended 恢复', 'got ' + EV.ended)
  ok(EV.resultText === '上一轮正文', 'resultText 恢复', 'got ' + EV.resultText)
  ok(EV.changesBrief === null, 'changesBrief 清空')
}

// —— 2. 只恢复 S，保留正文（数据写入失败场景）——
{
  const S = makeS()
  const EV = makeEV(S)

  S.money.main = 777
  S.friends.push({ name: '丙', favor: 1 })
  EV.history.push({ role: 'assistant', content: '本轮正文' })
  EV.resultText = '本轮正文'

  const r = rollbackStateKeepText(S, EV)

  ok(r === true, 'rollbackStateKeepText 返回 true')
  ok(S.money.main === 100, 'S 恢复', 'got ' + S.money.main)
  ok(S.friends.length === 1, 'S 数组恢复')
  ok(EV.history.length === 3, 'history 不动（保留正文）', 'got ' + EV.history.length)
  ok(EV.resultText === '本轮正文', 'resultText 不动（保留正文）')
  ok(EV.changesBrief === null, 'changesBrief 清空')
}

// —— 3. 无快照时不动作 ——
{
  const S = makeS()
  const EV = { history: [], count: 0 }
  S.money.main = 555
  const r1 = rollbackTurn(S, EV)
  const r2 = rollbackStateKeepText(S, EV)
  ok(r1 === false, 'rollbackTurn 无快照返回 false')
  ok(r2 === false, 'rollbackStateKeepText 无快照返回 false')
  ok(S.money.main === 555, '无快照时不改 S')
}

// —— 4. 快照只保留一份：新回合覆盖旧快照 ——
{
  const S = makeS()
  const EV = makeEV(S)
  // 第二回合：S 已被第一回合改过，新快照应记录当前状态
  S.money.main = 200
  EV._preSnapshot = {
    S: JSON.parse(JSON.stringify(S)),
    histLen: EV.history.length,
    count: EV.count,
    options: EV.options,
    ended: EV.ended,
    resultText: EV.resultText
  }
  S.money.main = 300
  rollbackTurn(S, EV)
  ok(S.money.main === 200, '新快照覆盖旧快照，恢复到第二回合开始', 'got ' + S.money.main)
}

// —— 5. 快照与 S 完全隔离（深拷贝，不是引用）——
{
  const S = makeS()
  const EV = makeEV(S)
  S.money.main = 12345
  S.friends[0].name = '被改名'
  rollbackTurn(S, EV)
  ok(S.friends[0].name === '甲', '快照是深拷贝，不受后续改名影响', 'got ' + S.friends[0].name)
}

console.log('\nSMOKE_EVENT ' + pass + '/' + (pass + fail))
process.exit(fail ? 1 : 0)
