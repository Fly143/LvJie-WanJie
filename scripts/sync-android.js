#!/usr/bin/env node
// 把桌面端 app/ 同步进 Android WebView 资源（复用同一套游戏代码）
//
// 目标目录 android/app/src/main/assets/www/ **不纳入版本管理**，由本脚本生成。
// 因此 Gradle 构建（preBuild）会自动调用它，无需手动执行。
//
// 采用增量同步而非「整目录删除重拷」，原因：
//   Gradle 依据文件 mtime/size 判断资源是否变化。若每次构建都重写全部文件，
//   mergeReleaseAssets 会认为资源全变了，增量构建彻底失效（每次都要重打包）。
//   只写真正变化的文件，才能保住增量构建。
//
// 用法：
//   node scripts/sync-android.js            正常同步
//   node scripts/sync-android.js --check    只检查，不写入（CI 用，有差异时退出码 1）
const fs = require('fs')
const path = require('path')

const root = path.join(__dirname, '..')
const dest = path.join(root, 'android', 'app', 'src', 'main', 'assets', 'www')
const checkOnly = process.argv.includes('--check')

// 源映射：app/ → www/，assets/ → www/assets/
const sources = [{ from: path.join(root, 'app'), to: dest }]
const assetsSrc = path.join(root, 'assets')
if (fs.existsSync(assetsSrc)) sources.push({ from: assetsSrc, to: path.join(dest, 'assets') })

/** 递归列出目录下所有文件的相对路径（POSIX 分隔符，便于比对） */
function walk(dir, base = dir, out = []) {
  if (!fs.existsSync(dir)) return out
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name)
    if (ent.isDirectory()) walk(p, base, out)
    else if (ent.isFile()) out.push(path.relative(base, p).split(path.sep).join('/'))
  }
  return out
}

/** 内容是否相同：先比大小，再逐字节比对 */
function sameContent(a, b) {
  try {
    const sa = fs.statSync(a)
    const sb = fs.statSync(b)
    if (sa.size !== sb.size) return false
    if (sa.size === 0) return true
    return fs.readFileSync(a).equals(fs.readFileSync(b))
  } catch (e) {
    return false
  }
}

// 收集所有「源文件 → 目标文件」映射
const pairs = []
for (const { from, to } of sources) {
  for (const rel of walk(from)) {
    pairs.push({ src: path.join(from, rel), dst: path.join(to, rel), rel })
  }
}

let copied = 0
let removed = 0
let unchanged = 0
const changedList = []

// 1) 写入变化的文件
for (const p of pairs) {
  if (fs.existsSync(p.dst) && sameContent(p.src, p.dst)) {
    unchanged++
    continue
  }
  if (!checkOnly) {
    fs.mkdirSync(path.dirname(p.dst), { recursive: true })
    fs.copyFileSync(p.src, p.dst)
  }
  copied++
  changedList.push('  + ' + p.rel)
}

// 2) 删除目标中源已不存在的文件（如被删的 zen.js）
const wanted = new Set(pairs.map(p => p.dst))
if (!checkOnly && fs.existsSync(dest)) {
  for (const rel of walk(dest)) {
    const abs = path.join(dest, rel)
    if (!wanted.has(abs)) {
      fs.rmSync(abs, { force: true })
      removed++
      changedList.push('  - ' + rel)
    }
  }
}

// 3) 清理空目录
if (!checkOnly && fs.existsSync(dest)) {
  const prune = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue
      const p = path.join(dir, ent.name)
      prune(p)
      if (fs.readdirSync(p).length === 0) fs.rmdirSync(p)
    }
  }
  prune(dest)
}

console.log('android assets ' + (checkOnly ? 'check' : 'sync') + ' → ' + dest)
console.log('  copied ' + copied + ', removed ' + removed + ', unchanged ' + unchanged + ' (total ' + pairs.length + ')')
if (changedList.length) {
  console.log(changedList.slice(0, 40).join('\n'))
  if (changedList.length > 40) console.log('  ... 另有 ' + (changedList.length - 40) + ' 项')
}

if (checkOnly && (copied > 0 || removed > 0)) {
  console.log('\n❌ 目标目录与源不一致，请执行 node scripts/sync-android.js')
  process.exit(1)
}
if (checkOnly) console.log('\n✅ 已是最新')
