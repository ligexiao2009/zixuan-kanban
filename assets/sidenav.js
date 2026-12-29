/* 左侧导航交互：手机抽屉、桌面收起/展开、页内目录滚动联动（全站共用）· 2026-12-28 */
(function () {
  var nav = document.getElementById('snav');
  if (!nav) return;
  var body = document.body;
  var mask = document.getElementById('sbMask');
  var burger = document.getElementById('sbBurger');
  var closeBtn = document.getElementById('sbClose');
  var colBtn = document.getElementById('sbCollapse');

  /* ---------- 手机抽屉 ---------- */
  function setOpen(on) {
    body.classList.toggle('sb-open', on);
    if (mask) mask.setAttribute('aria-hidden', on ? 'false' : 'true');
    if (burger) burger.setAttribute('aria-expanded', on ? 'true' : 'false');
  }
  if (burger) burger.addEventListener('click', function () { setOpen(!body.classList.contains('sb-open')); });
  if (mask) mask.addEventListener('click', function () { setOpen(false); });
  if (closeBtn) closeBtn.addEventListener('click', function () { setOpen(false); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' || e.keyCode === 27) setOpen(false);
  });
  nav.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a') : null;
    if (a && window.innerWidth < 768) setOpen(false);
  });
  window.addEventListener('resize', function () {
    if (window.innerWidth >= 768 && body.classList.contains('sb-open')) setOpen(false);
  });

  /* ---------- 桌面收起 / 展开（记住偏好） ---------- */
  var KEY = 'sbCollapsed';
  function applyCol(on) {
    body.classList.toggle('sb-collapsed', on);
    if (colBtn) {
      var t = on ? '展开侧栏' : '收起侧栏';
      colBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      colBtn.title = t;
      colBtn.setAttribute('aria-label', t);
    }
  }
  var saved = false;
  try { saved = window.localStorage.getItem(KEY) === '1'; } catch (e) {}
  applyCol(saved);
  if (colBtn) colBtn.addEventListener('click', function () {
    var on = !body.classList.contains('sb-collapsed');
    applyCol(on);
    try { window.localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) {}
  });

  /* ---------- 页内目录 .ptoc：点击平滑跳转 + 滚动高亮 ---------- */
  var tocs = [].slice.call(document.querySelectorAll('.ptoc'));
  tocs.forEach(function (toc) {
    var links = [].slice.call(toc.querySelectorAll('a[href^="#"]'));
    if (!links.length) return;
    var secs = links.map(function (a) {
      return document.getElementById((a.getAttribute('href') || '').slice(1));
    });
    function stickyH() {
      var t = toc.getBoundingClientRect().height || 40;
      return t + 16;
    }
    function spy() {
      var y = window.scrollY + stickyH(), cur = 0;
      for (var i = 0; i < secs.length; i++) {
        if (!secs[i]) continue;
        var top = secs[i].getBoundingClientRect().top + window.scrollY;
        if (top <= y) cur = i;
      }
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) cur = links.length - 1;
      links.forEach(function (a, i) { a.classList.toggle('on', i === cur); });
    }
    window.addEventListener('scroll', spy, { passive: true });
    window.addEventListener('resize', spy);
    links.forEach(function (a) {
      a.addEventListener('click', function (e) {
        var href = a.getAttribute('href') || '';
        if (href.charAt(0) !== '#') return;
        e.preventDefault();
        var el = document.getElementById(href.slice(1));
        if (!el) return;
        var top = el.getBoundingClientRect().top + window.scrollY - (toc.getBoundingClientRect().height || 40) - 14;
        try { window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' }); }
        catch (err) { window.scrollTo(0, Math.max(0, top)); }
        if (history.replaceState) history.replaceState(null, '', href);
      });
    });
    spy();
  });

  /* ---------- 侧栏底部状态卡：同步顶栏的更新时间 ---------- */
  var ft = document.getElementById('sbFootTime');
  if (ft) {
    var syncFoot = function () {
      var src = document.getElementById('freshStamp') || document.getElementById('dataStamp');
      var t = src ? (src.textContent || '').trim() : '';
      var m = /(\d{1,2}-\d{1,2}\s+\d{1,2}:\d{2})/.exec(t);
      ft.textContent = m ? (m[1] + ' 已更新') : '';
    };
    syncFoot();
    setTimeout(syncFoot, 900);
    setTimeout(syncFoot, 3000);
  }
})();
