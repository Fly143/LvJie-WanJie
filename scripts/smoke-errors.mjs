// 报错分类 回归测试
// 覆盖：十类错误的识别、优先级（401 优先于 403）、未归类保原文、重试判定
import { pathToFileURL } from 'url'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const base = pathToFileURL(path.join(__dirname, '..', 'app', 'js')).href

const E = await import(base + '/engine/errors.js')

let pass = 0, fail = 0
function ok(cond, msg, extra) {
  if (cond) { pass++; console.log('  ok   ' + msg) }
  else { fail++; console.log('  FAIL ' + msg + (extra ? ' — ' + extra : '')) }
}

// —— 1. 密钥错误 ——
{
  ok(E.classifyError('HTTP 401: Unauthorized').kind === 'key', '401 → key')
  ok(E.classifyError('Incorrect API key provided').kind === 'key', 'Incorrect API key → key')
  ok(E.classifyError('Invalid API Key').kind === 'key', 'Invalid API Key → key')
  ok(/API Key/.test(E.friendlyError('401 unauthorized')), '提示含 API Key')
}

// —— 2. 余额 ——
{
  ok(E.classifyError('HTTP 402 Payment Required').kind === 'balance', '402 → balance')
  ok(E.classifyError('insufficient balance').kind === 'balance', 'insufficient balance → balance')
  ok(E.classifyError('余额不足').kind === 'balance', '中文余额不足 → balance')
}

// —— 3. 模型 ——
{
  ok(E.classifyError('model_not_found').kind === 'model', 'model_not_found → model')
  ok(E.classifyError('The model does not exist').kind === 'model', 'does not exist → model')
  ok(E.classifyError('模型不存在').kind === 'model', '中文模型不存在 → model')
}

// —— 4. 限流 ——
{
  ok(E.classifyError('HTTP 429').kind === 'rate', '429 → rate')
  ok(E.classifyError('Rate limit reached').kind === 'rate', 'rate limit → rate')
  ok(E.classifyError('Too many requests').kind === 'rate', 'too many → rate')
}

// —— 5. 地址 ——
{
  ok(E.classifyError('HTTP 404').kind === 'url', '404 → url')
  ok(E.classifyError('No such endpoint').kind === 'url', 'no such endpoint → url')
}

// —— 6. 权限 ——
{
  ok(E.classifyError('HTTP 403 Forbidden').kind === 'forbidden', '403 → forbidden')
  ok(E.classifyError('permission denied').kind === 'forbidden', 'permission denied → forbidden')
}

// —— 7. 跨域 ——
{
  ok(E.classifyError('CORS error').kind === 'cors', 'CORS → cors')
  ok(E.classifyError('Failed to fetch').kind === 'cors', 'Failed to fetch → cors')
}

// —— 8. 超时 ——
{
  ok(E.classifyError('ETIMEDOUT').kind === 'timeout', 'ETIMEDOUT → timeout')
  ok(E.classifyError('request timeout').kind === 'timeout', 'timeout → timeout')
  ok(E.classifyError('连接超时').kind === 'timeout', '中文超时 → timeout')
}

// —— 9. 服务端 ——
{
  ok(E.classifyError('HTTP 500').kind === 'server', '500 → server')
  ok(E.classifyError('Bad Gateway').kind === 'server', '502 → server')
  ok(E.classifyError('Service Unavailable').kind === 'server', '503 → server')
}

// —— 10. 取消 ——
{
  ok(E.classifyError('aborted').kind === 'aborted', 'aborted → aborted')
  ok(E.classifyError('已取消').kind === 'aborted', '已取消 → aborted')
}

// —— 11. 优先级：401 应压过 403 ——
{
  ok(E.classifyError('401 Unauthorized (not 403)').kind === 'key', '401 优先于 403')
}

// —— 12. 未归类保原文 ——
{
  const r = E.classifyError('something weird happened')
  ok(r.kind === 'other', '未归类 → other')
  ok(r.text === 'something weird happened', '保留原文', r.text)
  const r2 = E.classifyError('a'.repeat(500))
  ok(r2.text.length <= 200, '超长原文截断到 200', 'got ' + r2.text.length)
}

// —— 13. 空值安全 ——
{
  ok(E.classifyError(null).kind === 'other', 'null → other')
  ok(E.classifyError(undefined).text.length > 0, 'undefined 有兜底文案')
  ok(E.classifyError('').kind === 'other', '空串 → other')
}

// —— 14. errorKind 与 friendlyError 一致 ——
{
  const msg = 'HTTP 429 Too Many Requests'
  ok(E.errorKind(msg) === 'rate', 'errorKind 正确')
  ok(E.friendlyError(msg) === E.classifyError(msg).text, 'friendlyError 与 classify 一致')
}

// —— 15. 重试判定 ——
{
  ok(E.isRetriableKind('timeout') === true, 'timeout 可重试')
  ok(E.isRetriableKind('server') === true, 'server 可重试')
  ok(E.isRetriableKind('rate') === true, 'rate 可重试')
  ok(E.isRetriableKind('cors') === true, 'cors 可重试')
  ok(E.isRetriableKind('key') === false, 'key 不可重试')
  ok(E.isRetriableKind('balance') === false, 'balance 不可重试')
  ok(E.isRetriableKind('model') === false, 'model 不可重试')
  ok(E.isRetriableKind('other') === false, 'other 不可重试')
}

// —— 16. 每类都有非空文案 ——
{
  const samples = ['401', '402', 'model_not_found', '429', '404', '403', 'CORS', 'timeout', '500', 'aborted']
  for (const s of samples) {
    const c = E.classifyError(s)
    ok(c.text.length > 5, `文案非空：${s}`)
  }
}

console.log('\nSMOKE_ERRORS ' + pass + '/' + (pass + fail))
process.exit(fail ? 1 : 0)
