// 数据变更层冒烟：applyChanges / 赠与识别 / 好友上限 / 提示词截断
// 重点回归：event.js 必须能引用 changes.js 导出的 giftAcceptedAt / extractGiftNames
// （曾因素缺失导入，导致 inferLite 正则兜底整体失效且被 catch 静默吞掉）
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

// localStorage polyfill（引擎里多处直接读 localStorage）
const _store = new Map()
globalThis.localStorage = {
  getItem: k => (_store.has(k) ? _store.get(k) : null),
  setItem: (k, v) => _store.set(k, String(v)),
  removeItem: k => _store.delete(k)
}

// 注册内置世界包（applyChanges / buildSystemPrompt 都依赖 packOf）
await import('../app/js/worldviews/index.js')

const {
  applyChanges, syncGiftsWithNarrative, giftAcceptedAt, extractGiftNames, CHANGE_CAPS
} = await import('../app/js/engine/changes.js')
const { buildSystemPrompt } = await import('../app/js/engine/prompt.js')

const __dirname = path.dirname(fileURLToPath(import.meta.url))

let pass = 0
const fails = []
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS ' + name) }
  else { fails.push(name + (extra ? ' :: ' + extra : '')); console.log('FAIL ' + name + (extra ? ' :: ' + extra : '')) }
}

const baseS = () => ({
  worldview: 'xiuxian',
  ageDays: 100,
  progress: 0,
  tierIndex: 0,
  sub: 0,
  money: { main: 0, mid: 0, high: 0, peak: 0 },
  inventory: [],
  friends: [],
  quests: [],
  bigEvents: [],
  smallEvents: [],
  skills: {},
  techniques: [],
  map: []
})

// —— 货币 ——
{
  const S = baseS()
  const r = applyChanges(S, { money_main: 500 })
  ok('money_main 落库', S.money.main === 500, 'got ' + S.money.main)
  ok('返回变更摘要', Array.isArray(r.major) && Array.isArray(r.minor))
  applyChanges(S, { money_main: 500 })
  ok('货币累加', S.money.main === 1000, 'got ' + S.money.main)
  applyChanges(S, { money_main: -300 })
  ok('货币可扣减', S.money.main === 700, 'got ' + S.money.main)
}

// —— 物品 ——
{
  const S = baseS()
  applyChanges(S, { add_items: [{ name: '回元丹', count: 2, type: 'consumable' }] })
  ok('add_items 落库', S.inventory.length === 1 && S.inventory[0].name === '回元丹')
  ok('物品数量正确', S.inventory[0] && S.inventory[0].count === 2)
  applyChanges(S, { add_items: [{ name: '回元丹', count: 3, type: 'consumable' }] })
  ok('同名物品合并数量', S.inventory.length === 1 && S.inventory[0].count === 5, 'got ' + (S.inventory[0] && S.inventory[0].count))
  applyChanges(S, { add_items: [{ name: '', count: 1 }] })
  ok('空名物品被拒绝', S.inventory.length === 1)
}

// —— 事件数组 ——
{
  const S = baseS()
  applyChanges(S, { major_events: ['突破'], small_events: ['遇见故人'] })
  ok('major_events 落库', S.bigEvents.length === 1 && /突破/.test(S.bigEvents[0].text))
  ok('small_events 落库', S.smallEvents.length === 1)
}

// —— 好友 ——
{
  const S = baseS()
  applyChanges(S, { friends: [{ name: '张三', realm: '练气', intro: '故人' }] })
  ok('friends 新增', S.friends.length === 1 && S.friends[0].name === '张三')
  applyChanges(S, { friends: [{ name: '张三', favor: 10 }] })
  ok('friends 更新不新增', S.friends.length === 1)
  ok('好感度累加', S.friends[0].favor === 10, 'got ' + S.friends[0].favor)
}

// —— 好友总量上限：超出按保留优先级淘汰 ——
{
  const S = baseS()
  const many = []
  for (let i = 0; i < CHANGE_CAPS.max_friends + 10; i++) {
    many.push({ name: '路人' + i, favor: i })
  }
  // married 需叙事佐证才会落库（防 AI 绕过求婚规则）
  many.push({ name: '正妻', favor: 60, mem: '与你结为伴侣', married: 'wife' })
  // 单轮最多写入 CHANGE_CAPS.friends 个，故分批
  for (let i = 0; i < many.length; i += CHANGE_CAPS.friends) {
    applyChanges(S, { friends: many.slice(i, i + CHANGE_CAPS.friends) })
  }
  // party 由 party.js 维护、不经 changes 写入，这里挑一位高好感者手动标记后触发淘汰
  const cand = S.friends.slice().sort((a, b) => (Number(b.favor) || 0) - (Number(a.favor) || 0))[0]
  if (cand) cand.party = true
  const candName = cand && cand.name
  applyChanges(S, { friends: [{ name: candName, favor: 5 }] })

  ok('好友总量被限制', S.friends.length <= CHANGE_CAPS.max_friends, 'got ' + S.friends.length)
  ok('配偶不被淘汰', S.friends.some(f => f.name === '正妻'), 'spouse missing')
  ok('同行者不被淘汰', S.friends.some(f => f.name === candName && f.party), 'party missing')
}

// —— 赠与识别（P0 相关）——
{
  ok('giftAcceptedAt 明确收下 → 到手', giftAcceptedAt('他把一枚筑基丹塞给你，你收下了。', 0) === true)
  ok('giftAcceptedAt 明确拒绝 → 未到手', giftAcceptedAt('他递来一瓶丹药，你摇头拒绝了。', 0) === false)
  ok('giftAcceptedAt 仅许诺 → 未到手', giftAcceptedAt('他说明日送你丹药。', 0) === false)

  const names = extractGiftNames('师父把「九转金丹」塞给你，你双手接过。')
  ok('extractGiftNames 抽出赠物', names.includes('九转金丹'), JSON.stringify(names))

  const refused = extractGiftNames('他递来「olean」你拒绝了。'.replace('olean', '伪丹'))
  ok('被拒的赠物不入库', !refused.includes('伪丹'), JSON.stringify(refused))
}

// —— syncGiftsWithNarrative ——
{
  const ch = { add_items: [{ name: '已有物', count: 1, type: 'special' }] }
  const out = syncGiftsWithNarrative(ch, '他把「新书」递给你，你收下。')
  ok('syncGifts 合并赠物', Array.isArray(out.add_items) && out.add_items.some(x => x.name === '新书'),
    JSON.stringify(out.add_items))
  ok('syncGifts 保留原有物品', out.add_items.some(x => x.name === '已有物'))
}

// —— P0 回归：event.js 必须导入这两个函数 ——
{
  const src = fs.readFileSync(path.join(__dirname, '..', 'app', 'js', 'engine', 'event.js'), 'utf8')
  const imp = (src.match(/import\s*\{[^}]*\}\s*from\s*'\.\/changes\.js'/) || [''])[0]
  ok('event.js 从 changes.js 导入 giftAcceptedAt', /giftAcceptedAt/.test(imp), imp || '未找到 import')
  ok('event.js 从 changes.js 导入 extractGiftNames', /extractGiftNames/.test(imp), imp || '未找到 import')
}

// —— 提示词截断：长存档不应无限膨胀 ——
{
  const S = baseS()
  for (let i = 0; i < 500; i++) S.inventory.push({ name: '物' + i, count: 1, type: 'special', price: i })
  for (let i = 0; i < 200; i++) S.friends.push({ name: '友' + i, favor: i, mem: 'x'.repeat(200), relations: [], grudges: [] })
  for (let i = 0; i < 100; i++) S.quests.push({ title: '任务' + i, status: i % 2 ? 'active' : 'done' })
  const size = buildSystemPrompt(S).length
  ok('提示词体积受控（< 120K 字符）', size > 0 && size < 120000, 'got ' + size + ' chars')
}

console.log(`\nCHANGES ${pass}/${pass + fails.length}`)
if (fails.length) {
  console.error('FAILED: ' + fails.join(' | '))
  process.exit(1)
}
console.log('CHANGES_OK')
