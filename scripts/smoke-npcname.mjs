// NPC 防重名 回归测试
// 覆盖：首次不改名、重名加中文序号、中文名用尽后数字后缀、避开地图常驻人物、
//       空名安全、超长名截断、changes.friends 实际写入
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

const { uniqueNpcName } = await import(base + '/engine/changes.js')
const { applyChanges } = await import(base + '/engine/changes.js')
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
  S.friends = []
  S.map = []
  return Object.assign(S, over)
}

// —— 1. 首次不改名 ——
{
  const S = makeS()
  ok(uniqueNpcName(S, '李明') === '李明', '无重名时原名返回', uniqueNpcName(S, '李明'))
}

// —— 2. 重名加「·二」——
{
  const S = makeS({ friends: [{ name: '李明' }] })
  ok(uniqueNpcName(S, '李明') === '李明·二', '重名 → 李明·二', uniqueNpcName(S, '李明'))
}

// —— 3. 第二个重名加「·三」——
{
  const S = makeS({ friends: [{ name: '李明' }, { name: '李明·二' }] })
  ok(uniqueNpcName(S, '李明') === '李明·三', '二次重名 → 李明·三', uniqueNpcName(S, '李明'))
}

// —— 4. 中文名用尽后用数字 ——
{
  const S = makeS({
    friends: ['二', '三', '四', '五', '六', '七', '八', '九', '十'].map(s => ({ name: '王五·' + s }))
  })
  S.friends.unshift({ name: '王五' })
  const r = uniqueNpcName(S, '王五')
  ok(/^王五·\d+$/.test(r), '中文序号用尽后走数字后缀', r)
}

// —— 5. 避开地图常驻人物 ——
{
  const S = makeS({
    map: [{ id: 'l1', name: '城', people: [{ name: '张三' }] }]
  })
  ok(uniqueNpcName(S, '张三') === '张三·二', '与地图人物重名也加后缀', uniqueNpcName(S, '张三'))
}

// —— 6. 避开已移出名录的（仍算占用）——
{
  const S = makeS({ friends: [{ name: '李四', removed: true }] })
  ok(uniqueNpcName(S, '李四') === '李四·二', '已移出的名字仍占用', uniqueNpcName(S, '李四'))
}

// —— 7. 空名安全 ——
{
  const S = makeS()
  ok(uniqueNpcName(S, '') === '', '空名返回空串')
  ok(uniqueNpcName(S, '   ') === '', '纯空格返回空串')
  ok(uniqueNpcName(S, null) === '', 'null 返回空串')
}

// —— 8. 名字截断 ——
{
  const S = makeS()
  const long = '这是一个非常非常非常长的名字超过限制'
  const r = uniqueNpcName(S, long)
  ok(r.length <= 20, '超长名被截断', 'got ' + r.length)
}

// —— 9. 去首尾空格 ——
{
  const S = makeS()
  ok(uniqueNpcName(S, '  李明  ') === '李明', '去首尾空格', JSON.stringify(uniqueNpcName(S, '  李明  ')))
}

// —— 10. 空存档安全 ——
{
  const S = makeS()
  ok(uniqueNpcName(S, '赵六') === '赵六', '无 friends/map 时正常')
  ok(uniqueNpcName({ friends: null, map: null }, '赵六') === '赵六', 'null 字段安全')
}

// —— 11. 大量重名不卡死 ——
{
  const S = makeS()
  for (let i = 0; i < 50; i++) S.friends.push({ name: '钱七' + (i > 0 ? '·' + i : '') })
  const r = uniqueNpcName(S, '钱七')
  ok(r.length > 0 && r !== '钱七', '大量重名仍能生成新名', r)
}

// —— 12. applyChanges 实际写入去重 ——
{
  const S = makeS()
  applyChanges(S, { friends: [{ name: '孙八', realm: '筑基' }] })
  ok(S.friends.length === 1, '第一次写入 1 条')
  ok(S.friends[0].name === '孙八', '第一次用原名', S.friends[0].name)

  // 第二次同名：应走「更新」分支，不新增
  applyChanges(S, { friends: [{ name: '孙八', realm: '金丹' }] })
  ok(S.friends.length === 1, '同名第二次不新增（走更新）', 'got ' + S.friends.length)
}

// —— 13. 不同名各自成条 ——
{
  const S = makeS()
  applyChanges(S, { friends: [{ name: '甲某' }, { name: '乙某' }] })
  ok(S.friends.length === 2, '不同名各自成条', 'got ' + S.friends.length)
}

// —— 14. 单轮上限仍生效 ——
{
  const S = makeS()
  const many = []
  for (let i = 0; i < 10; i++) many.push({ name: '路人' + i })
  applyChanges(S, { friends: many })
  ok(S.friends.length <= 6, '单轮上限 6', 'got ' + S.friends.length)
}

// —— 15. 重名不与「更新」混淆 ——
{
  const S = makeS()
  applyChanges(S, { friends: [{ name: '周九', favor: 10 }] })
  const first = S.friends[0]
  // 同名再次出现 → 更新原条目
  applyChanges(S, { friends: [{ name: '周九', favor: 30 }] })
  ok(S.friends.length === 1, '同名是更新而非新增')
  ok(S.friends[0] === first, '更新的是同一条目')
}

console.log('\nSMOKE_NPCNAME ' + pass + '/' + (pass + fail))
process.exit(fail ? 1 : 0)
