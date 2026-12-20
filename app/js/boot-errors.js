// 启动错误提示（无 inline script，避免 CSP 拦截）
(function () {
  function show(msg) {
    var box = document.getElementById('aw-errbox')
    if (!box) {
      box = document.createElement('div')
      box.id = 'aw-errbox'
      box.style.cssText = 'display:block;position:fixed;left:8px;right:8px;top:8px;z-index:9999;background:#400;color:#fff;padding:10px;font:12px/1.4 monospace;border-radius:8px'
      document.documentElement.appendChild(box)
    } else {
      box.style.display = 'block'
    }
    box.textContent = String(msg)
  }
  // 崩溃时先落盘。只写 localStorage，不弹 modal —— 崩溃现场渲染可能再次抛错。
  function flush() {
    try {
      if (typeof window.__awSave === 'function') window.__awSave()
    } catch (e) { /* 落盘失败也不能阻断错误提示 */ }
  }
  window.addEventListener('error', function (e) {
    flush()
    show('JS错误: ' + (e.message || e.type) + ' @' + (e.filename || '') + ':' + (e.lineno || '') + '（已尽力保存，请重启应用）')
  })
  window.addEventListener('unhandledrejection', function (e) {
    flush()
    show('Promise错误: ' + ((e.reason && e.reason.message) || e.reason || e.type) + '（已尽力保存，请重启应用）')
  })
  document.addEventListener('DOMContentLoaded', function () {
    var w = document.getElementById('welcome')
    if (w && w.hidden && (!document.getElementById('app') || document.getElementById('app').hidden)) {
      show('界面未初始化：欢迎层与游戏层均隐藏')
    }
  })
})()
