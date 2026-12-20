// 错误分类：把 LLM 调用的原始报错归为可理解的类别，给出中文处理建议
//
// 设计原则
// 1. 分类只做「展示层」的事，不改动 res.error 原文 —— 重试判断依赖原文里的
//    「网络/超时/ECONN」等关键词，改了会让重试逻辑失效。
// 2. 每类给一句「怎么办」，而不只是「出错了」。
// 3. 无法归类的保留原文（截断），不强行解释。

const RULES = [
  {
    kind: 'key',
    re: /401|unauthorized|invalid\s*api\s*key|incorrect\s*api\s*key|authentication|api\s*key\s*(is\s*)?(invalid|expired)|令牌|密钥.*(无效|错误)/i,
    text: 'API Key 无效或已过期。请到设置里更换 Key，或确认复制时没有多余空格。'
  },
  {
    kind: 'balance',
    re: /402|insufficient|balance|arrears|payment\s*required|余额|欠费|额度不足/i,
    text: '账户余额不足。请充值，或换一个有余量的 Key。'
  },
  {
    kind: 'model',
    re: /model[_ ]?not[_ ]?found|invalid\s*model|model.*does\s*not\s*exist|模型.*(不存在|无效|不支持)/i,
    text: '模型名无效。请点「刷新模型列表」重新拉取，再选择一个可用的模型。'
  },
  {
    kind: 'rate',
    re: /429|rate\s*limit|too\s*many\s*requests|quota\s*exceed|限流|请求过于频繁/i,
    text: '请求过于频繁或额度已用完。请稍后重试，或更换 Key。'
  },
  {
    kind: 'url',
    re: /404|no\s*such\s*endpoint|invalid\s*url|not\s*found.*(endpoint|path)|地址.*(错误|不存在)/i,
    text: '接口地址不对。请检查 Base URL 是否完整（通常以 /v1 结尾），不要带多余的路径。'
  },
  {
    kind: 'forbidden',
    re: /403|forbidden|permission\s*denied|无权限|没有访问权限/i,
    text: '没有访问该模型的权限。请确认 Key 是否开通了这个模型，或换一个模型。'
  },
  {
    kind: 'cors',
    re: /cors|cross[-\s]?origin|failed\s*to\s*fetch|network\s*error|跨域/i,
    text: '请求被跨域策略拦截。该接口可能不支持从应用直连，请检查网络，或换一个支持 CORS 的中转地址。'
  },
  {
    kind: 'timeout',
    re: /timeout|timed\s*out|etimedout|econnreset|econnaborted|econnrefused|超时/i,
    text: '连接超时或网络中断。请检查网络后重试；若频繁出现，可能是服务端响应过慢。'
  },
  {
    kind: 'server',
    re: /\b5\d\d\b|bad\s*gateway|service\s*unavailable|overloaded|internal\s*server\s*error|服务端/i,
    text: '服务端异常。这通常是上游的问题，请稍后重试。'
  },
  {
    kind: 'aborted',
    re: /aborted|已取消/i,
    text: '已取消本次请求。'
  }
]

/**
 * 归类一条错误。
 * @returns {{kind:string, text:string, raw:string}}
 */
export function classifyError(err) {
  const raw = String(err == null ? '' : err)
  for (const r of RULES) {
    if (r.re.test(raw)) return { kind: r.kind, text: r.text, raw }
  }
  // 未归类：保留原文（截断），但去掉过长的堆栈
  const trimmed = raw.replace(/\s+/g, ' ').trim().slice(0, 200)
  return { kind: 'other', text: trimmed || '调用失败，请重试。', raw }
}

/** 只取展示文案 */
export function friendlyError(err) {
  return classifyError(err).text
}

/** 只取类别（用于埋点/统计） */
export function errorKind(err) {
  return classifyError(err).kind
}

/** 该类别是否值得重试（网络/超时/服务端/限流） */
export function isRetriableKind(kind) {
  return kind === 'timeout' || kind === 'server' || kind === 'rate' || kind === 'cors'
}
