// 渲染冒烟：用 DOM mock 调用各 render 函数，捕获未定义变量/空引用
// 用法：node scripts/smoke-render.mjs
const store = new Map()
globalThis.localStorage = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: k => store.delete(k)
}

// —— 最小 DOM mock ——
class El {
  constructor(tag) {
    this.tagName = (tag || 'div').toUpperCase()
    this.children = []
    this.dataset = {}
    this.style = {}
    this.classList = { add() {}, remove() {}, toggle() {}, contains() { return false } }
    this._html = ''
    this.value = ''
    this.textContent = ''
    this.hidden = false
    this.disabled = false
    this.id = ''
  }
  set innerHTML(v) { this._html = String(v) }
  get innerHTML() { return this._html }
  set textContent(v) { this._t = String(v) }
  get textContent() { return this._t || '' }
  appendChild(c) { this.children.push(c); return c }
  removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1) }
  remove() {}
  querySelector() { return null }
  querySelectorAll() { return [] }
  addEventListener() {}
  removeEventListener() {}
  getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0 } }
  scrollTo() {}
  focus() {}
  click() {}
  closest() { return null }
  getAttribute() { return null }
  setAttribute() {}
  removeAttribute() {}
  hasAttribute() { return false }
  insertAdjacentHTML() {}
  replaceChildren() {}
  prepend() {}
  after() {}
  before() {}
  contains() { return false }
  get rootNode() { return this }
  get firstChild() { return this.children[0] || null }
  get parentNode() { return null }
  get offsetWidth() { return 0 }
  get offsetHeight() { return 0 }
  get scrollTop() { return 0 }
  set scrollTop(v) {}
  select() {}
  showPicker() {}
  get options() { return [] }
  add() {}
}
const byId = new Map()
globalThis.document = {
  getElementById(id) { if (!byId.has(id)) byId.set(id, new El('div')); return byId.get(id) },
  querySelector() { return null },
  querySelectorAll() { return [] },
  createElement(t) { return new El(t) },
  addEventListener() {},
  body: new El('body'),
  documentElement: new El('html')
}
globalThis.window = { addEventListener() {}, localStorage: globalThis.localStorage, matchMedia: () => ({ matches: false, addEventListener() {} }) }
try { Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'node' }, configurable: true }) } catch (e) {}

const base = new URL('../app/js/', import.meta.url).href
const { listPacks } = await import(base + 'worldviews/index.js')
const { newGame } = await import(base + 'engine/state.js')

// 注册世界包
const packs = listPacks()
globalThis.__AW_PACKS__ = globalThis.__AW_PACKS__ || {}
for (const p of packs) globalThis.__AW_PACKS__[p.id] = p

const { renderScene, renderMap, renderProfile, renderFriends, renderBag, renderSettings, renderQuests, renderMarriage } = await import(base + 'ui/render.js')
const { openKeyModal } = await import(base + 'ui/settings-panels.js')

const S = newGame('测试者', packs[0].id)
S.friends = [
  { name: '甲某', realm: '筑基', favor: 50, ageDays: 3600, life: [{ y: 20, t: '报恩', title: '甲某来报旧恩', result: 'r' }], relations: [], grudges: [], history: [], party: true },
  { name: '乙某', realm: '金丹', favor: 20, ageDays: 3600, removed: true, relations: [], grudges: [], history: [] }
]
S.inventory = [
  { name: '青锋剑', type: 'equip', equipped: true, power: 100, price: 500, qi: 50, faithful: 30, rebellion: 10 },
  { name: '丹药', type: 'consumable', count: 3, usable: 'direct', use_effect: { type: 'age_days', value: 30 } }
]
S.daoList = [{ name: '剑道', years: 5, openedAt: 10, lastAt: 30 }]
S.lastMood = 'clear'
S.metaLegacy = [{ world: 'xiuxian', type: '债务', text: '欠了陆战三千灵石', weight: 2, at: 3600 }]
S.death = { count: 0, pending: false, bio: null }
S.audit = [{ at: 3600, kind: 'remove_friend', target: 'x', detail: '' }]
S.quests = [{ title: '寻找失散的族人', status: 'active' }]
S.bigEvents = [{ age: '10岁', text: '上山学艺' }]
S.smallEvents = [{ age: '12岁', text: '捡到一块玉' }]

const api = {
  save() {}, setTab() {}, refreshAll() {}, openModal() {}, closeModal() {},
  toast() {}, centerToast() {}, toastHtml() {}, centerToastHtml() {}, startFlow() {}
}
const app = { S, EV: { history: [], options: null, ended: false }, TAB: 'scene' }

const cases = [
  ['renderScene', () => renderScene(app, api)],
  ['renderMap', () => renderMap(app, api)],
  ['renderProfile', () => renderProfile(app, api)],
  ['renderFriends', () => renderFriends(app, api)],
  ['renderBag', () => renderBag(app, api)],
  ['renderQuests', () => renderQuests(app, api)],
  ['renderMarriage', () => renderMarriage(app, api)],
  ['renderSettings', () => renderSettings(app, api)],
  ['openKeyModal', () => openKeyModal(app, api)]
]

let ok = 0, bad = 0
for (const [name, fn] of cases) {
  try {
    fn()
    console.log(`OK   ${name}`)
    ok++
  } catch (e) {
    console.log(`FAIL ${name}  ${String(e.message).split('\n')[0]}`)
    bad++
  }
}
console.log(`\n渲染：${ok} OK / ${bad} FAIL`)
process.exit(bad ? 1 : 0)
