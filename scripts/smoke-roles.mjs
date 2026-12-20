// 模型分工 回归测试
// 覆盖：resolveKeyByRole 的索引解析、无效索引回退、未配置时回退、
//       三角色独立、边界（越界/负数/非整数/无 keys）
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

const { resolveKeyByRole } = await import(base + '/engine/event.js')

let pass = 0, fail = 0
function ok(cond, msg, extra) {
  if (cond) { pass++; console.log('  ok   ' + msg) }
  else { fail++; console.log('  FAIL ' + msg + (extra ? ' — ' + extra : '')) }
}

const KEYS = [
  { name: 'A', key: 'key-a', baseUrl: 'https://a.example/v1', model: 'm-a' },
  { name: 'B', key: 'key-b', baseUrl: 'https://b.example/v1', model: 'm-b' },
  { name: 'C', key: 'key-c', baseUrl: 'https://c.example/v1', model: 'm-c' }
]

function makeS(over = {}) {
  return Object.assign({
    name: '测试者',
    playerKeys: KEYS,
    selectedKey: 0,
    modelRoles: { narrator: -1, chronicler: -1, worldgen: -1 }
  }, over)
}

// —— 1. 未配置（-1）时跟随当前选中 ——
{
  const S = makeS()
  ok(resolveKeyByRole(S, 'narrator').key === 'key-a', 'narrator 未配置跟随 selectedKey=0', resolveKeyByRole(S, 'narrator').key)
  S.selectedKey = 2
  ok(resolveKeyByRole(S, 'narrator').key === 'key-c', '改 selectedKey 后跟随变化', resolveKeyByRole(S, 'narrator').key)
}

// —— 2. 三角色可分别指定 ——
{
  const S = makeS({ modelRoles: { narrator: 0, chronicler: 1, worldgen: 2 } })
  ok(resolveKeyByRole(S, 'narrator').key === 'key-a', 'narrator → A')
  ok(resolveKeyByRole(S, 'chronicler').key === 'key-b', 'chronicler → B')
  ok(resolveKeyByRole(S, 'worldgen').key === 'key-c', 'worldgen → C')
}

// —— 3. 指定后不受 selectedKey 影响 ——
{
  const S = makeS({ modelRoles: { narrator: 2, chronicler: 0, worldgen: 1 }, selectedKey: 0 })
  ok(resolveKeyByRole(S, 'narrator').key === 'key-c', 'narrator 固定为 C', resolveKeyByRole(S, 'narrator').key)
  S.selectedKey = 1
  ok(resolveKeyByRole(S, 'narrator').key === 'key-c', '改 selectedKey 不影响已指定的角色')
}

// —— 4. 无效索引回退到当前选中 ——
{
  const S = makeS({ selectedKey: 1 })
  ok(resolveKeyByRole({ ...S, modelRoles: { narrator: 99 } }, 'narrator').key === 'key-b', '越界索引回退')
  ok(resolveKeyByRole({ ...S, modelRoles: { narrator: -5 } }, 'narrator').key === 'key-b', '负数索引回退')
  ok(resolveKeyByRole({ ...S, modelRoles: { narrator: 'x' } }, 'narrator').key === 'key-b', '非整数索引回退')
  ok(resolveKeyByRole({ ...S, modelRoles: { narrator: null } }, 'narrator').key === 'key-b', 'null 索引回退')
  ok(resolveKeyByRole({ ...S, modelRoles: { narrator: undefined } }, 'narrator').key === 'key-b', 'undefined 索引回退')
}

// —— 5. 无 modelRoles 字段时回退 ——
{
  const S = makeS({ selectedKey: 1 })
  delete S.modelRoles
  ok(resolveKeyByRole(S, 'narrator').key === 'key-b', '无 modelRoles 字段时回退')
  ok(resolveKeyByRole(S, 'chronicler').key === 'key-b', '无 modelRoles 时任何角色都回退')
}

// —— 6. 无 keys 时返回 null ——
{
  const S = makeS({ playerKeys: [], selectedKey: 0 })
  ok(resolveKeyByRole(S, 'narrator') === null, '无 keys 返回 null')
}

// —— 7. 角色名未知时回退 ——
{
  const S = makeS({ modelRoles: { narrator: 2 } })
  ok(resolveKeyByRole(S, 'unknown').key === 'key-a', '未知角色回退到 selectedKey')
}

// —— 8. 默认 role 参数是 narrator ——
{
  const S = makeS({ modelRoles: { narrator: 1, chronicler: 2 } })
  ok(resolveKeyByRole(S).key === 'key-b', '省略 role 时按 narrator 解析')
}

// —— 9. 字符串数字索引也能用 ——
{
  const S = makeS({ modelRoles: { narrator: '2' } })
  ok(resolveKeyByRole(S, 'narrator').key === 'key-c', '字符串数字索引可用', resolveKeyByRole(S, 'narrator').key)
}

// —— 10. 索引 0 是有效值（不能被当作 falsy 忽略）——
{
  const S = makeS({ selectedKey: 2, modelRoles: { narrator: 0 } })
  const r = resolveKeyByRole(S, 'narrator')
  ok(r.key === 'key-a', '索引 0 生效（不因 falsy 被忽略）', r.key)
}

console.log('\nSMOKE_ROLES ' + pass + '/' + (pass + fail))
process.exit(fail ? 1 : 0)
