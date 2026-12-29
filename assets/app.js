/* 自选监控台 · 两页共用的渲染逻辑。数据在 data-*.js 里另行加载，
   因此所有依赖回测数组的顶层代码都必须按页守卫。 */


















































































































const IDX = [
  {n:'上证指数',p:3649.18,d:-1.10,y:-8.05},
  {n:'沪深300',p:4054.28,d:-1.44,y:-12.43},
  {n:'创业板指',p:2465.23,d:-3.96,y:-23.04},
  {n:'科创50',p:1253.20,d:-2.60,y:-6.77},
  {n:'中证2000',p:2718.86,d:-2.39,y:-15.12},
  {n:'红利低波50',p:1.533,d:0.79,y:13.47,tip:'515450 红利低波50ETF（南方）'},
  {n:'恒生科技',p:4078.23,d:-1.83,y:-26.07,ov:1},
  {n:'纳斯达克',p:24579.42,d:1.09,y:5.75,ov:1}
];

const GROUPS = ['长期底仓','长期观察','长期回避','AI算力链','资源周期','消费医药','红利与债','港股互联网','其他ETF','其他个股'];

/* 到价提醒已经搬到服务端：配置在 config/lines.json，判定与推送给 live/serve.py 的盘中轮询。
   这里原来写死 6 条，只画进度条、不推送、现价还停在 11-06，已废弃。页面只负责增删和展示。 */

/* 买卖点锚点表
   t = 买点价（这笔生意便宜到可以动手），s = 卖点价（贵到不再值得持有）
   两者都由同一根锚反推：股息率 / PB / PE，依据写进 b 与 sb 字段，会原样显示在榜上。
   AI 算力链那 29 只没有可辩护的估值锚，故意不收——宁可空缺，也不编一个数字。 */


































/* 卖点阈值：页面上「为什么是这一档」的来源 */
const SELL_RULES = [
  ['长期底仓','股息率','2.5% – 3.0%','现价对应 3.3%–4.7%，跌到 2.5% 意味着价格已透支未来两年的分红增长'],
  ['长期观察','股息率','3.0% – 5.0%','二档质地偏弱、容错低，卖点压得更低；格力因分红不稳定给 5.0%'],
  ['红利与债（ETF）','价格 P20 / 年线偏离 P80','买看便宜、卖看过热','红利 ETF 分红数据有假事件与除息日尖刺，股息率锚不可靠（详见回测中心说明）；港股汇丰仍按 5.0%→3.5%'],
  ['资源周期','PB 为主','PB 1.40 – 4.5','周期股在高 PB 卖出，不看 PE；中远海控 1.40 约对应十年 70% 分位'],
  ['消费医药','PB / PE','PB 3.0；PE 25 – 40','稳定生意给估值上限：迈瑞 40x 是历史中枢偏上，药明订单波动大只给 25x'],
  ['港股互联网','PE / PB','PE 20；PB 1.9','港股同类资产的长期中枢，超过就谈不上便宜'],
  ['长期回避（仅参照）','股息率 / PB','3.0%；PB 1.25','这两只只想在极低位接，卖点只用来判断「已经不便宜了」']
];

const $ = s => document.querySelector(s);
const sign = v => v > 0 ? '+' : '';
const cls = v => v > 0 ? 'up' : (v < 0 ? 'dn' : 'flat');
const pct = v => v === null || v === undefined || isNaN(v) ? '—' : sign(v) + v.toFixed(2) + '%';
const avg = (arr, k) => { const a = arr.map(x=>x[k]).filter(v=>typeof v==='number'&&!isNaN(v)); return a.length ? a.reduce((s,v)=>s+v,0)/a.length : 0; };
const mktOf = c => c.startsWith('hk') ? 'HK' : c.startsWith('us') ? 'US' : (c.startsWith('sh5')||c.startsWith('sz15')||c.startsWith('sh58')) ? 'ETF' : 'A';
// 雪球个股页：A 股/ETF/指数用「SH600519」这种带前缀的，港股只留 5 位数字（/S/00700）
const xqOf = c => 'https://xueqiu.com/S/' + (c.startsWith('hk') ? c.slice(2) : c.toUpperCase());
// 名称外链：只在「sh/sz/hk + 数字」时才给雪球页。恒生科技指数是 hkHSTECH 这种字母代码，
// 雪球没有对应的个股页，硬拼出来是死链——这类一律退回纯文本。
function stockLink(c, text){
  if(!/^(sh|sz|hk)\d+$/.test(String(c || ''))) return text;
  return '<a class="nm xq" href="' + xqOf(c) + '" target="_blank" rel="noopener noreferrer"' +
    ' title="在雪球查看 ' + text + '">' + text + '</a>';
}
const fmtP = v => v >= 100 ? v.toFixed(2) : v >= 10 ? v.toFixed(2) : v.toFixed(3);

let filterG = '全部', filterA = '', filterM = '', filterTr = '', query = '', sortK = 'd', sortAsc = false;

/* MACD 快照（refresh_data.py 每天收盘写进 data-common.js）：
   {u:1金叉中, k:距交叉天数, z:1在零轴上, x:'top'/'bot', a:距MA20%, s:MA20上翘, h:柱%, hav:柱均值%, hs:柱连缩天数} */
const MACD_SRC = typeof MACD !== 'undefined' && MACD && MACD.m ? MACD.m : null;
const MC_FILTERS = [
  ['', '全部'], ['cross', '刚交叉'], ['up', '金叉'], ['dn', '死叉'],
  ['top', '顶背离'], ['bot', '底背离'],
];

/* 买入锚（refresh_data.py 每天写进 data-common.js）：{g:分组, t:规则, lv:买点线}
   只有现金流稳定的资产才有锚（股息率 / PB / PE 分位、五年 P20、三条件信号）；
   成长股、主题 ETF、债券 ETF 没有可用估值锚，表里显示「无锚」而不是留空 ——
   留空会被当成「数据缺失」，其实是不该用这把尺子量。 */
const ANCHOR_SRC = typeof ANCHOR !== 'undefined' && ANCHOR && ANCHOR.m ? ANCHOR.m : null;
const AN_FILTERS = [['', '全部'], ['has', '有锚'], ['none', '无锚']];

function attachMacd(){
  DATA.forEach(x => { x.mc = MACD_SRC ? (MACD_SRC[x.c] || null) : null; });
}

function attachAnchor(){
  DATA.forEach(x => { x.an = ANCHOR_SRC ? (ANCHOR_SRC[x.c] || null) : null; });
}

/* 有锚：规则名 + 现价相对买点线的位置；无锚：一个灰标，别再算了 */
function anchorCell(a, px){
  if (!ANCHOR_SRC) return '<span class="mx">—</span>';
  if (!a) return '<span class="nan" title="没有可用的估值锚（成长/主题/债券类），不适用买点线">无锚</span>';
  if (a.lv === null || a.lv === undefined)
    return `<span class="anch" title="不是价格型买点，靠三条件信号触发">${a.t}</span>`;
  const gap = px ? (px / a.lv - 1) * 100 : null;
  const tip = `买点线 ${a.lv}${gap === null ? '' : '，现价高 ' + gap.toFixed(1) + '%'}`;
  let gapHtml = '<span class="agap"></span>';
  if (gap !== null){
    gapHtml = gap > 0
      ? `<span class="agap${gap <= 5 ? ' near' : ''}">需跌 ${gap.toFixed(0)}%</span>`
      : `<span class="agap in">线下 ${(-gap).toFixed(0)}%</span>`;
  }
  return `<span class="anch" title="${tip}">${a.t}</span>${gapHtml}`;
}

function anKey(x){
  if (!x.an) return 9e9;                       // 无锚一律排最后
  if (x.an.lv === null || x.an.lv === undefined) return -1;
  return x.p ? x.p / x.an.lv - 1 : 9e8;        // 负数（已跌破买点线）排最前
}

/* 柱缩到近 20 日均值的三成、且已连续缩 2 天 → 交叉状态还没翻，但已经在翻转边缘。
   柱是领先量：阿里的例子是金叉第 6 天、DIF 仍在 DEA 上方，可 11-12 一根大阴线把柱从
   0.60 打到 0.019，均线全向下——「多头」两个字读起来像结论，实际上只差 0.02 就死叉。 */
const HIST_REL = 0.3, HIST_DAYS = 2;
function flipBadge(m, up){
  if (m.h === undefined || m.h === null || !(m.hav > 0)) return '';
  if (m.k < 3) return '';                  // 刚交叉的柱天然接近零，标「将翻转」是噪声
  if (!(m.hs >= HIST_DAYS)) return '';
  const rel = Math.abs(m.h) / m.hav;
  if (rel > HIST_REL) return '';
  return `<span class="mz flip" title="柱（DIF−DEA）连续 ${m.hs} 日缩短，只剩近 20 日均值的 ` +
         `${(rel * 100).toFixed(0)}%；交叉还没翻，但已在翻转边缘">${up ? '将死叉' : '将金叉'}</span>`;
}

function macdCell(m){
  if (!m) return '<span class="mx">—</span>';
  const fresh = m.k <= 3, up = m.u === 1;
  const word = up ? (fresh ? '刚金叉' : '金叉') : (fresh ? '刚死叉' : '死叉');
  return `<span class="mstat ${up ? 'up' : 'dn'}${fresh ? ' fresh' : ''}">${word}</span>` +
         `<span class="mday">${m.k}天</span>` +
         `<span class="mz">${m.z ? '轴上' : '轴下'}</span>` + flipBadge(m, up);
}

function divCell(m){
  if (!m || !m.x) return '<span class="mx">—</span>';
  const top = m.x === 'top';
  return `<span class="mdiv ${top ? 'up' : 'dn'}">${top ? '顶背离' : '底背离'}</span>` +
         `<span class="mday">${m.xk}天前</span>`;
}

// 排序值：多头按「金叉几天」升序排前面，空头整体排在后面；背离按 顶 → 底 → 无
const mcKey = m => m ? (m.u ? m.k : 1000 + m.k) : 99999;
const dvKey = m => m && m.x ? (m.x === 'top' ? 0 : 1000) + (m.xk || 0) : 99999;

/* 趋势买点：无锚组的判据。有锚的看买点线，无锚的没有「便宜」可量，只能看趋势有没有起来。
   四道闸：金叉中 → DIF 在零轴上 → 价在 MA20 上方且 MA20 上翘 → 距 MA20 不超 8%（不追高）。
   债券/货币类不适用——它们的锚是到期收益率与久期，不是价格趋势。 */
const TR_MAX_DEV = 8, TR_FRESH = 10;
const isBond = n => /国债|信用债|短融|政金|货币|存单/.test(n);
function trendOf(x){
  if (isBond(x.n)) return {k:'na', rank:0, why:'债券/货币类，判据是到期收益率与久期，不适用趋势'};
  const m = x.mc;
  if (!m || m.a === undefined || m.a === null) return {k:'miss', rank:0, why:'没有日线数据'};
  if (m.u !== 1) return {k:'dn', rank:1, why:`MACD 死叉 ${m.k} 天，趋势没起来`};
  if (!m.z) return {k:'under', rank:2, why:'金叉但在零轴下方，是下跌中的反弹，趋势没确立'};
  if (!(m.a > 0) || !m.s) return {k:'weak', rank:2, why:'价格在 MA20 下方或 MA20 未上翘'};
  if (m.a > TR_MAX_DEV) return {k:'hot', rank:3, why:`离 MA20 已 ${m.a.toFixed(1)}%，追高`};
  return m.k <= TR_FRESH
    ? {k:'fresh', rank:9, why:`四闸全过，金叉 ${m.k} 个交易日内——刚翻上`}
    : {k:'on', rank:8, why:`四闸全过，但金叉已 ${m.k} 天，属趋势中段`};
}

function trendCell(t, m){
  if (t.k === 'na') return '<span class="nan" title="' + t.why + '">不适用</span>';
  if (t.k === 'miss') return '<span class="mx" title="' + t.why + '">—</span>';
  if (t.k === 'fresh') return `<span class="trb fresh" title="${t.why}">刚翻上</span><span class="mday">${m.a>0?'+':''}${m.a.toFixed(1)}%</span>`;
  if (t.k === 'on') return `<span class="trb on" title="${t.why}">趋势中</span><span class="mday">${m.k}天</span>`;
  if (t.k === 'hot') return `<span class="trb hot" title="${t.why}">追高</span><span class="mday">+${m.a.toFixed(1)}%</span>`;
  if (t.k === 'weak') return `<span class="trb weak" title="${t.why}">均线未跟</span>`;
  if (t.k === 'under') return `<span class="trb under" title="${t.why}">轴下</span><span class="mday">${m.k}天</span>`;
  return `<span class="trb dn" title="${t.why}">死叉</span><span class="mday">${m.k}天</span>`;
}

const TR_FILTERS = [
  ['', '全部'], ['ok', '趋势成立'], ['fresh', '刚翻上'], ['wait', '轴上待确认'], ['na', '不适用'],
];
const trHit = (x, k) => {
  const t = trendOf(x);
  if (k === 'ok') return t.k === 'fresh' || t.k === 'on';
  if (k === 'fresh') return t.k === 'fresh';
  if (k === 'wait') return t.k === 'under' || t.k === 'hot' || t.k === 'weak';
  if (k === 'na') return t.k === 'na';
  return true;
};

function renderKpis(){
  if (!document.getElementById('kpis')) return;   // 研究页没有这组容器
  const up = DATA.filter(x=>x.d>0).length, dn = DATA.filter(x=>x.d<0).length;
  const flat = DATA.length - up - dn;          // 平盘（含无涨跌数据的）不再从分母里消失
  const a = avg(DATA,'d');
  const sorted = [...DATA].sort((x,y)=>y.d-x.d);
  const best = sorted[0], worst = sorted[sorted.length-1];
  $('#kpis').innerHTML = `
    <div class="kpi"><div class="l">跟踪标的</div><div class="v">${DATA.length}</div><div class="m">覆盖 ${GROUPS.length} 个分组</div></div>
    <div class="kpi"><div class="l">今日涨跌</div><div class="v"><span class="up">${up}</span> <span style="color:var(--ink-3);font-size:20px;font-weight:400">/</span> ${flat?`<span style="font-size:22px;color:var(--ink-2);font-weight:600">${flat}平</span> <span style="color:var(--ink-3);font-size:20px;font-weight:400">/</span> `:''}<span class="dn">${dn}</span></div><div class="m">下跌占比 ${(dn/DATA.length*100).toFixed(0)}%${flat?` · 平盘 ${flat} 只`:''}</div></div>
    <div class="kpi"><div class="l">平均涨跌</div><div class="v ${cls(a)}">${pct(a)}</div><div class="m">中位数 ${pct(median(DATA.map(x=>x.d)))}</div></div>
    <div class="kpi"><div class="l">最强 / 最弱</div><div class="v" style="font-size:19px;line-height:1.32;margin-top:9px"><span class="up">${best.n} ${pct(best.d)}</span><br><span class="dn">${worst.n} ${pct(worst.d)}</span></div></div>`;
}
function median(a){const s=[...a].sort((x,y)=>x-y);const m=Math.floor(s.length/2);return s.length%2?s[m]:(s[m-1]+s[m])/2;}

/* ---------- 大盘分钟量能 ---------- */

const volYi = x => !x ? '—' : x >= 1e12 ? (x / 1e12).toFixed(2) + '万亿'
  : x >= 1e8 ? (x / 1e8).toFixed(0) + '亿' : (x / 1e4).toFixed(0) + '万';
const bigNum = x => x >= 1e12 ? [(x / 1e12).toFixed(2), '万亿']
  : x >= 1e8 ? [(x / 1e8).toFixed(0), '亿'] : [(x / 1e4).toFixed(0), '万'];
const fmtHm = hm => hm ? hm.slice(0, 2) + ':' + hm.slice(2) : '—';

function volTag(day) {
  if (day == null) return ['—', ''];
  if (day >= 1.5) return ['显著放量', 'hot'];
  if (day >= 1.2) return ['放量日', 'hot'];
  if (day >= 0.85) return ['平量', ''];
  return ['缩量日', 'cold'];
}

/* 横轴坐标：全天固定 242 格（241 根分钟 + 午休留 1 格，免得 11:30 与 13:00 重叠）。
   两张图共用同一套 x 映射，刻度才对得齐。 */
const FULL = 242;
const hmi = hm => {                       // "1000" → 30；11:30 → 120；13:00 → 121
  const t = (+hm.slice(0, 2)) * 60 + (+hm.slice(2)) - 570;
  return t > 120 ? t - 89 : t;
};

/* 对比对象：'4' = 近 4 日同一分钟（默认），'y' = 昨日同一分钟（按钮切换）。
   存在 localStorage 里，60 秒轮询整块重绘时不会被打回默认值。 */
let VOLMODE = '4';
try { if (localStorage.getItem('volmode') === 'y') VOLMODE = 'y'; } catch (e) { /* 隐私模式下不存 */ }
const volOnY = () => VOLMODE === 'y';
const volBaseOf = d => (volOnY() ? (d.ybase || {}) : (d.base || {}));
const volSegs = d => (volOnY() ? (d.segsY || []) : (d.segs || []));

/* 柱子是今天每分钟，灰虚线是同一时刻的对比基线（默认近 4 日均，可切昨日）——
   同一时刻自己跟自己比，才不会被「开盘、尾盘天然放量」骗到。达到 2 倍的分钟标琥珀色。 */
function volChart(d) {
  const BASE = volBaseOf(d);
  const S = (d.series || []).filter(x => x[1] > 0);   // 14:59 收盘集合竞价记 0，别在图上留个洞
  if (S.length < 2) return '';
  const W = 1000, H = 118, PB = 2, PH = H - PB;
  // 纵轴按 P98 截顶，而不是按峰值：9:31 那一根 395 亿是每天开盘的常态，
  // 拿它归一，58% 的柱子会挤在底部 20% 的高度里，10:30-11:30 的起伏完全看不见。
  // 截顶后日常段能占到近 40%，被截的只有 2% 的柱子。q(0.5)*2.5 是兜底，防止极缩量日纵轴压得太低。
  const asc = S.map(x => x[1]).sort((a, b) => a - b);
  const q = p => asc[Math.min(asc.length - 1, Math.floor((asc.length - 1) * p))];
  const mx = Math.max(q(0.98), q(0.5) * 2.5, 1);
  const bw = W / FULL;
  let bars = '', pts = [], ticks = '', axis = '', grid = '', shade = '';
  // 放量段底色：和下面那排「13:01–13:18」标签一一对应，找位置不用数格子
  (volSegs(d)).forEach(sg => {
    const x0 = hmi(sg.s) * bw, x1 = (hmi(sg.e) + 1) * bw;
    shade += `<rect x="${x0.toFixed(1)}" y="0" width="${(x1 - x0).toFixed(1)}" height="${PH}"
      fill="var(--warn)" opacity=".075"/>`;
  });
  S.forEach(([hm, a]) => {
    const x = hmi(hm) * bw, h = Math.min(a / mx, 1) * PH;
    const b = BASE[hm] || 0;
    const hot = b > 0 && a / b >= 2;
    const bx = (x + bw * 0.14).toFixed(1), bwid = Math.max(bw * 0.72, .6).toFixed(2);
    bars += `<rect data-hm="${hm}" x="${bx}" y="${(PH - h).toFixed(1)}" width="${bwid}"`
      + ` height="${Math.max(h, .6).toFixed(1)}" fill="${hot ? 'var(--warn)' : 'var(--accent)'}"`
      + ` opacity="${hot ? '.9' : '.3'}"/>`;
    // 顶到纵轴上限的柱子压一道实心边：提示「实际比看到的更高」，真实值靠悬停读
    if (a > mx) bars += `<rect x="${bx}" y="0" width="${bwid}" height="1.6"`
      + ` fill="${hot ? 'var(--warn)' : 'var(--accent)'}"/>`;
    // 基线高过今天的地方贴着顶画，意思是「平时这几分钟比今天还多」
    if (b) pts.push((x + bw / 2).toFixed(1) + ',' + Math.max(0, PH - b / mx * PH).toFixed(1));
  });
  // 两条参考线：没有刻度的话，柱子高低只能看相对，分不清 30 亿还是 300 亿
  const xEnd = Math.min(W, (hmi(S[S.length - 1][0]) + 1) * bw);   // 盘中参考线只画到当前，别横穿空白
  [0.33, 0.66].forEach(f => {
    const y = (PH - f * PH).toFixed(1);
    grid += `<line x1="0" y1="${y}" x2="${xEnd.toFixed(1)}" y2="${y}" stroke="var(--line-soft)"`
      + ` stroke-width="1" stroke-dasharray="2 4"/>`;
  });
  // 刻度不依赖 S：盘中下午的刻度还没发生，也得先把坐标轴画出来
  [['0930', '09:30'], ['1030', '10:30'], ['1130', '11:30 / 13:00'], ['1400', '14:00'], ['1500', '15:00']].forEach(([t, lab]) => {
    const cx = hmi(t) / FULL * W;
    ticks += `<line x1="${cx.toFixed(1)}" y1="0" x2="${cx.toFixed(1)}" y2="${PH}" stroke="var(--line-soft)" stroke-width="1"/>`;
    // 刻度文字放在 SVG 外面：图用了 preserveAspectRatio="none"（横向填满、纵向固定高度），
    // 文字留在里面会被横向拉扁
    const p = cx / W * 100;
    const tf = t === '0930' ? '' : (t === '1500' ? 'transform:translateX(-100%)' : 'transform:translateX(-50%)');
    axis += `<span style="left:${p.toFixed(2)}%;${tf}">${lab}</span>`;
  });
  const vyax = [0.66, 0.33].map(f =>
    `<span style="top:${((1 - f) * 100).toFixed(1)}%">${volYi(mx * f)}</span>`).join('');

  // 指数分时：单独一条 44px 窄条垫在柱子下面。不叠在柱子上，一是不想互相压住，
  // 二是量柱的纵轴（亿元）和点位没有可比关系，共用一根轴必然误导。
  // 纵轴以昨收为中轴，涨跌用同一把尺子；最少给 ±0.8% 满幅，
  // 否则横盘 0.3% 的一天会被放大成剧烈波动，反而看不出「今天其实没波动」。
  let pstrip = '';
  const pxx = ((d.px && d.px.s) || []).filter(x => x[1] > 0);
  if (pxx.length > 1 && d.px.pre) {
    const pre = d.px.pre, PH2 = 44, cy2 = PH2 / 2;
    let dev = 0;
    pxx.forEach(([, p]) => { dev = Math.max(dev, Math.abs(p / pre - 1)); });
    const rg = Math.max(dev * 1.08, 0.008);
    const Yp = p => Math.max(0, Math.min(PH2, cy2 - (p / pre - 1) / rg * cy2));
    const ppts = pxx.map(([hm, p]) => (hmi(hm) * bw).toFixed(1) + ',' + Yp(p).toFixed(1)).join(' ');
    // 放量段的琥珀底纹延续到这条窄条上：上下对齐着看，才知道放的那几段价格在干什么
    const pshade = (volSegs(d) || []).map(sg => {
      const x0 = hmi(sg.s) * bw, x1 = (hmi(sg.e) + 1) * bw;
      return `<rect x="${x0.toFixed(1)}" y="0" width="${(x1 - x0).toFixed(1)}" height="${PH2}"
        fill="var(--warn)" opacity=".08"/>`;
    }).join('');
    pstrip = `<div class="vpch"><svg class="vpxs" viewBox="0 0 ${W} ${PH2}" preserveAspectRatio="none"
      aria-label="${d.px.n || '指数'}分时">${pshade}
      <line x1="0" y1="${cy2}" x2="${W}" y2="${cy2}" stroke="var(--ink-3)"
        stroke-width="1" stroke-dasharray="3 3" opacity=".5"/>
      <polyline points="${ppts}" fill="none" stroke="var(--card)" stroke-width="3.4"
        stroke-linejoin="round" stroke-linecap="round" opacity=".9"/>
      <polyline points="${ppts}" fill="none" stroke="var(--ink)" stroke-width="1.4"
        stroke-linejoin="round" stroke-linecap="round"/></svg>
      <span class="vppre">昨收 ${pre.toFixed(2)}</span></div>`;
  }

  return `<div class="vcwrap" data-k="min"><div class="vch">
    <svg class="vchart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-label="大盘分钟成交额">
    ${shade}${grid}${ticks}${bars}
    ${pts.length ? `<polyline points="${pts.join(' ')}" fill="none" stroke="var(--ink-3)" stroke-width="1.2"
      stroke-dasharray="3 3" opacity=".6" stroke-linejoin="round"/>` : ''}
  </svg><div class="vyaxis">${vyax}</div></div>${pstrip}
  <div class="vaxis">${axis}</div><i class="vcursor"></i><div class="vtip"></div></div>`;
}

/* 近 30 分钟量能（对上一交易日）：把连续 30 分钟的成交额和基线一起求和再相除。
   单分钟倍数压不住脉冲——缩量日照样能冒 2 倍柱，那是大单扫过，不是放量。
   滚 30 分钟之后噪声被摊平，剩下的才是「资金还在不在持续进来」。
   分母只用上一交易日，不掺近 4 日均，所以这块读数不跟「对比昨日」开关走。 */
function volR30(d) {
  const S = (d.r30 || []).filter(x => x[1] > 0);
  if (S.length < 5) return '';
  // 96px：这块只有一条倍数曲线，56px 时 1.0→1.3 只差 4px，涨没涨看不出来
  const W = 1000, H = 96, PH = H - 2;
  const th = d.r30Th || 1.3;
  const asc = S.map(x => x[1]).sort((a, b) => a - b);
  const q = p => asc[Math.min(asc.length - 1, Math.floor((asc.length - 1) * p))];
  // 纵轴同样按 P98 截顶：开盘头几根窗口只有几分钟，倍数会窜到 5、6 倍，别让它把整条压平
  const ym = Math.min(6, Math.max(2.4, Math.ceil(q(0.98) * 1.06 * 10) / 10));
  const X = hm => hmi(hm) / FULL * W;
  const Y = v => Math.max(0, PH - Math.min(v, ym) / ym * PH);
  const line = S.map(([hm, v]) => X(hm).toFixed(1) + ',' + Y(v).toFixed(1)).join(' ');
  const area = `${X(S[0][0]).toFixed(1)},${PH} ${line} ${X(S[S.length - 1][0]).toFixed(1)},${PH}`;
  // 连续 ≥1.3 的区间铺琥珀底纹：一眼就能看出「13:01 一直放到 14:20」这种连续段
  let shade = '', s0 = null;
  S.forEach(([hm, v], i) => {
    const up = v >= th;
    if (up && s0 === null) s0 = hm;
    if (s0 !== null && (!up || i === S.length - 1)) {
      const e = up ? hm : S[i - 1][0];
      const x0 = X(s0), x1 = Math.max(X(e) + 1, x0 + 1);
      shade += `<rect x="${x0.toFixed(1)}" y="0" width="${(x1 - x0).toFixed(1)}" height="${PH}"`
        + ` fill="var(--warn)" opacity=".1"/>`;
      s0 = null;
    }
  });
  const yth = Y(th).toFixed(1);
  /* 1.0× 基准线：图抬到 96px 后 1.0 与 1.3 的间距才够（约 11px），画出来才知道
     曲线是在「比昨天多」还是「比昨天少」那一侧。倍数窜到 3.6 倍以上时两条线
     会挤成 4px 一团，那种日子就只留 1.3 阈值，不画基准线。 */
  const baseOk = ym <= 3.6;
  const y1 = Y(1).toFixed(1);
  const baseX = X(S[S.length - 1][0]).toFixed(1);
  let ticks = '', axis = '';
  [['0930', '09:30'], ['1030', '10:30'], ['1130', '11:30 / 13:00'], ['1400', '14:00'], ['1500', '15:00']]
    .forEach(([hm, lab]) => {
      ticks += `<line x1="${X(hm).toFixed(1)}" y1="0" x2="${X(hm).toFixed(1)}" y2="${PH}"
        stroke="var(--line-soft)" stroke-width="1"/>`;
      const p = hmi(hm) / FULL * 100;
      const tf = hm === '0930' ? '' : hm === '1500' ? 'transform:translateX(-100%)' : 'transform:translateX(-50%)';
      axis += `<span style="left:${p.toFixed(2)}%;${tf}">${lab}</span>`;
    });
  return `<div class="vcwrap vr30" data-k="r30">
    <span class="vth" style="top:${parseFloat(yth).toFixed(1)}px">${th.toFixed(1)}×</span>
    ${baseOk ? `<span class="vth vth1" style="top:${y1}px">1.0×</span>` : ''}
    <svg class="vchart vrsvg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-label="近30分钟量能倍数">
      ${shade}${ticks}
      ${baseOk ? `<line x1="0" y1="${y1}" x2="${baseX}" y2="${y1}"
        stroke="var(--ink-3)" stroke-width="1" stroke-dasharray="2 4" opacity=".4"/>` : ''}
      <line x1="0" y1="${yth}" x2="${X(S[S.length - 1][0]).toFixed(1)}" y2="${yth}"
        stroke="var(--warn)" stroke-width="1" stroke-dasharray="3 3" opacity=".55"/>
      <polygon points="${area}" fill="var(--ink-3)" opacity=".13"/>
      <polyline points="${line}" fill="none" stroke="var(--ink)" stroke-width="1.7"
        stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
    </svg><div class="vaxis">${axis}</div><i class="vcursor"></i><div class="vtip"></div></div>`;
}

/* 累计量能：今日累计 vs 上一交易日累计。
   两条线的垂直距离就是「多头了多少钱」，斜率差就是「什么时候开始放的」。
   横坐标固定铺满全天（09:30–15:00），所以盘中看时今日线只画到当前分钟，右边留白。 */
const cumAt = (S, hm) => {
  let v = null;
  for (const [h, a] of S) { if (h <= hm) v = a; else break; }
  return v;
};
const wan = x => Math.round(x / 1e8).toLocaleString('zh-CN') + '亿';
const volEst = x => x >= 1e12 ? (x / 1e12).toFixed(2) + '万亿'
  : Math.round(x / 1e8).toLocaleString('zh-CN') + '亿';

function volCumChart(d) {
  const S = d.cumSeries || [], P = d.cumPrev || [];
  if (S.length < 3 || !P.length) return '';
  const W = 1000, H = 112, PB = 2, PH = H - PB;
  // y 轴按「昨日全天」归一：今天的线爬到哪儿、离昨天的顶还差多远，一眼可见
  const mx = Math.max(P[P.length - 1][1], S[S.length - 1][1]) * 1.02;
  const X = hm => hmi(hm) / FULL * W;
  const Y = v => Math.max(0, PH - v / mx * PH);
  const path = arr => arr.map(([hm, v]) => X(hm).toFixed(1) + ',' + Y(v).toFixed(1)).join(' ');
  const today = path(S), prev = path(P);
  const ex = X(S[S.length - 1][0]).toFixed(1);
  // 差值带：只画到当前时点（盘中今日线还没走到 15:00，昨日线不能整条铺过去）
  const cut = S[S.length - 1][0];
  const Pc = P.filter(([hm]) => hmi(hm) <= hmi(cut));
  const over = S[S.length - 1][1] >= (cumAt(P, cut) || 0);
  const band = Pc.length > 1
    ? `<polygon points="${today} ${Pc.map(([hm, v]) => X(hm).toFixed(1) + ',' + Y(v).toFixed(1)).reverse().join(' ')}"
        fill="${over ? 'var(--warn)' : 'var(--ink-3)'}" opacity=".1"/>`
    : '';

  let ticks = '', axis = '';
  [['0930', '09:30'], ['1030', '10:30'], ['1130', '11:30 / 13:00'], ['1400', '14:00'], ['1500', '15:00']]
    .forEach(([hm, lab]) => {
      ticks += `<line x1="${X(hm).toFixed(1)}" y1="0" x2="${X(hm).toFixed(1)}" y2="${PH}"
        stroke="var(--line-soft)" stroke-width="1"/>`;
      const p = hmi(hm) / FULL * 100;
      const tf = hm === '0930' ? '' : hm === '1500' ? 'transform:translateX(-100%)' : 'transform:translateX(-50%)';
      axis += `<span style="left:${p.toFixed(2)}%;${tf}">${lab}</span>`;
    });

  return `<svg class="vchart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-label="累计成交额：今日与上一交易日对比">
    ${ticks}
    ${band}
    ${prev ? `<polyline points="${prev}" fill="none" stroke="var(--ink-3)" stroke-width="1.3"
      stroke-dasharray="4 3" opacity=".85" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>` : ''}
    <polyline points="${today}" fill="none" stroke="var(--ink)" stroke-width="1.9"
      stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
    <line x1="${ex}" y1="0" x2="${ex}" y2="${PH}" stroke="var(--ink-3)" stroke-width="1"
      opacity=".45" vector-effect="non-scaling-stroke"/>
  </svg><div class="vaxis">${axis}</div>`;
}

/* 累计量能：曲线常驻，具体数字靠鼠标放上去读——
   这样「到 10:00 为止多少、比昨天同期放了多少」能任意时点问，不用钉死几个整点。 */
let VCUM = null;
let VMIN = null;                                   // 分钟图的序列，悬停读数用
let V30 = null;                                    // 近 30 分钟滚动倍数
let VOLDATA = null;                                // 最近一次接口数据，切「对比昨日」时原地重绘

function volCum(d) {
  const chart = volCumChart(d);
  if (!chart) return '';
  const end = d.last.hm, r0 = d.prevDay;
  const est = d.estDay != null
    ? ` · 预计全天 <em title="按近 4 日同时点累计额占全天的比例外推">${volEst(d.estDay)}</em>`
    : '';
  return `<div class="vsec">
    <div class="vsech"><b>累计量能</b><span>截止 ${fmtHm(end)} 今日 ${wan(d.cum)}${est}${
      r0 ? ` · 较昨日同期${r0 >= 1 ? '多' : '少'} ${wan(Math.abs(d.cum - (d.prevCum || 0)))}` : ''}</span>
      <span class="vhint">鼠标移到曲线上看任意时点</span>
      <span class="vkey"><i class="lb"></i>今日<i class="ll"></i>${(d.prevDate || '').slice(5)}</span></div>
    <div class="vcwrap" data-k="cum">${chart}<i class="vcursor"></i><div class="vtip"></div></div>
  </div>`;
}

/* 悬停读数：按鼠标 x 反查最近的分钟，读「截至这一分钟」的两条累计。
   累计口径要和整点卡片一致（含该分钟），不然 10:00 那格会差一分钟的量。 */
function bindVolHover() {
  const box = document.getElementById('volbox');
  if (!box || box.dataset.hover) return;
  box.dataset.hover = '1';
  const hide = () => {
    box.querySelectorAll('.vcursor').forEach(el => { el.style.display = 'none'; });
    box.querySelectorAll('.vtip').forEach(el => { el.style.display = 'none'; });
  };
  const read = (w, clientX) => {
    if (!w) { hide(); return; }
    const cur = w.querySelector('.vcursor'), tip = w.querySelector('.vtip');
    if (!cur || !tip) { hide(); return; }
    const r = w.getBoundingClientRect();
    const idx = Math.min(FULL, Math.max(0, Math.round((clientX - r.left) / r.width * FULL)));
    let left = null, html = '', hmNow = null;

    if (w.dataset.k === 'min') {          // 分钟图：这一分钟成交了多少、对比基线多少
      if (!VMIN || !VMIN.S.length) { hide(); return; }
      let hm = null, a = null, gi = -1;
      for (const [h, v] of VMIN.S) {
        const i = hmi(h);
        if (i <= idx) { hm = h; a = v; gi = i; } else break;
      }
      if (!hm) { hide(); return; }
      hmNow = hm;
      const onY = volOnY();
      const pb = (onY ? VMIN.yb : VMIN.base)[hm] || 0;   // 当前对比对象
      const sb = (onY ? VMIN.base : VMIN.yb)[hm] || 0;   // 另一把尺子，降一档显示
      const ratio = pb ? a / pb : null, sratio = sb ? a / sb : null;
      const rc = ratio >= 2 ? 'hot' : ratio < 0.8 ? 'cold' : '';
      left = (gi + 0.5) / FULL * 100;     // 落在这一格柱子的中间，别贴格子左沿
      html = `<b>${fmtHm(hm)}</b>成交 ${volYi(a)} <span class="vs">·</span> ${onY ? '昨日' : '近4日均'} ${pb ? volYi(pb) : '—'}`
        + (ratio ? `<em class="${rc}">${ratio.toFixed(2)}×</em>` : '')
        + (sratio ? `<span class="vt2">${onY ? '近4日均' : '昨日同期'} ${volYi(sb)} <em>${sratio.toFixed(2)}×</em></span>` : '');
      // 同一分钟的指数点位：量价一对照，才知道这段放量是「买上去」还是「砸下来」
      if (VMIN.px && VMIN.px.s && VMIN.px.pre) {
        let p = null;
        for (const [ph, pv] of VMIN.px.s) { if (hmi(ph) <= idx) p = pv; else break; }
        if (p != null) {
          const pc = (p / VMIN.px.pre - 1) * 100;
          html += `<span class="vt2">指数 ${p.toFixed(2)} <em class="${pc >= 0 ? 'up' : 'dn'}">${pc >= 0 ? '+' : ''}${pc.toFixed(2)}%</em></span>`;
        }
      }
    } else if (w.dataset.k === 'r30') {    // 近 30 分钟滚动倍数：这一分钟「最近半小时」的量能倍数
      if (!V30 || !V30.S.length) { hide(); return; }
      let hm = null, v = null;
      for (const [h, x] of V30.S) { if (hmi(h) <= idx) { hm = h; v = x; } else break; }
      if (!hm) { hide(); return; }
      hmNow = hm;
      const up = v >= V30.th;
      left = hmi(hm) / FULL * 100;
      html = `<b>${fmtHm(hm)}</b>近 30 分钟 <em class="${up ? 'hot' : ''}">${v.toFixed(2)}×</em>`
        + `<span class="vt2">${up ? '在持续放量' : '未达 ' + V30.th.toFixed(1) + '×'} · 对昨日同一批分钟</span>`;
    } else {                              // 累计图：截至这一分钟的两条累计
      if (!VCUM || !VCUM.S.length) { hide(); return; }
      let hm = null, t = null;
      for (const [h, v] of VCUM.S) { if (hmi(h) <= idx) { hm = h; t = v; } else break; }
      if (!hm) { hide(); return; }
      hmNow = hm;
      const p = cumAt(VCUM.P, hm), ratio = p ? t / p : null;
      const rc = ratio >= 1.2 ? 'hot' : ratio < 0.85 ? 'cold' : '';
      left = hmi(hm) / FULL * 100;
      html = `<b>${fmtHm(hm)}</b>今 ${wan(t)} <span class="vs">·</span> 昨 ${p ? wan(p) : '—'}`
        + (ratio ? `<em class="${rc}">${ratio.toFixed(2)}×</em>` : '');
    }

    // 高亮当前这根柱子：只有竖线的话，密到 242 根时看不出指的是哪一根
    w.querySelectorAll('rect[data-hm]').forEach(el => {
      el.classList.toggle('on', el.dataset.hm === hmNow);
    });
    cur.style.display = 'block';
    cur.style.left = left + '%';
    tip.innerHTML = html;
    tip.style.display = 'block';
    // 按像素判断放哪边：百分比阈值在窄屏上会算歪，浮层被右边裁掉
    const wpx = r.width, tw = tip.offsetWidth, px = left / 100 * wpx;
    let l;
    if (px + 10 + tw <= wpx) l = px + 9;                     // 右边放得下
    else if (px - 10 - tw >= 0) l = px - 9 - tw;             // 翻到左边
    else l = Math.max(0, Math.min(wpx - tw, px - tw / 2));   // 两边都挤：居中并夹在容器内
    tip.style.right = 'auto';
    tip.style.left = l + 'px';
    tip.style.transform = 'none';
  };
  box.addEventListener('mousemove', e => {
    const w = e.target.closest && e.target.closest('.vcwrap');
    if (!w) { hide(); return; }
    read(w, e.clientX);
  });
  // 手机上没 hover，手指按住拖动也能读
  const touch = e => {
    const w = e.target.closest && e.target.closest('.vcwrap');
    if (w && e.touches.length) read(w, e.touches[0].clientX);
  };
  box.addEventListener('touchstart', touch, { passive: true });
  box.addEventListener('touchmove', touch, { passive: true });
  box.addEventListener('mouseleave', hide);
}

/* 盘面解读：把上面几张图读成三句话。
   全是硬编码的分类树，不接模型——盘中每几十秒刷一次，同一份数据必须永远给同一句结论，
   否则「上午说放量滞涨、下午说缩量上行」比不写还糟。
   三行分别回答：量能怎么走的（节奏）、量动的时候价在干什么（量价）、现在盯什么（盯点）。 */
function volRead(d) {
  const S = (d.r30 || []).filter(x => x[1] > 0);
  const px = d.px;
  if (S.length < 20 || !px || !(px.s || []).length) return '';
  const th = d.r30Th || 1.3;
  const P = px.s;
  const pxAt = hm => { let v = null; for (const [h, p] of P) { if (h <= hm) v = p; else break; } return v; };
  const last = S[S.length - 1][0];

  /* 开盘前 30 分钟窗口是残的，倍数会虚高（今天 09:30 报 2.79× 就是这么来的）。
     统计最高/最低/占比时先剔掉，否则整段结论被一根假柱子带跑。 */
  const full = S.filter(([hm]) => hmi(hm) - hmi('0930') >= 30);
  const stat = full.length >= 5 ? full : S;
  let hi = stat[0], lo = stat[0];
  for (const x of stat) { if (x[1] > hi[1]) hi = x; if (x[1] < lo[1]) lo = x; }
  const aboveN = stat.filter(x => x[1] >= th).length;
  const pct = Math.round(aboveN / stat.length * 100);
  const at = new Map(S);
  const FULL0 = full.length ? full[0][0] : null;

  /* 按阈值切段：up 段 = 全程守在阈值上方，其余 = 退潮断档。
     段首若落在开盘残窗里，截到第一个完整窗口——否则「量 2.79×→1.32×」里的 2.79 是假数。 */
  const segs = [];
  let i0 = 0, up0 = S[0][1] >= th;
  for (let i = 1; i <= S.length; i++) {
    const up = i < S.length ? S[i][1] >= th : !up0;
    if (up !== up0) {
      let a = S[i0][0], v0 = S[i0][1];
      if (FULL0 && a < FULL0) { a = FULL0; v0 = at.get(FULL0); }
      let mn = S[i0][1];
      for (let k = i0; k < i; k++) if (S[k][1] < mn) mn = S[k][1];
      segs.push({ up: up0, a, b: S[i - 1][0], n: i - i0, v0, v1: S[i - 1][1], mn,
        p0: pxAt(a), p1: pxAt(S[i - 1][0]) });
      i0 = i; up0 = up;
    }
  }
  /* 量价分类：价格门槛随段长走，不是固定 0.4%。
     7 分钟涨 0.28% 和 60 分钟涨 0.28% 不是一回事——前者算齐升，后者只能算横住。
     每分钟 0.008% 约等于全天 1.2% 的节奏，上下限各卡一刀防极端。 */
  const kind = g => {
    g.chg = (g.p0 && g.p1) ? (g.p1 / g.p0 - 1) * 100 : null;
    if (g.chg == null) return g.up ? '放量' : '量能退潮';
    const tp = Math.max(.15, Math.min(.5, g.n * .008));
    if (g.up) return g.chg >= tp ? '量价齐升' : g.chg <= -tp ? '放量下跌' : '放量滞涨';
    return g.chg >= tp ? '缩量上行' : g.chg <= -tp ? '缩量下跌' : '缩量横盘';
  };

  const shape = pct >= 80 ? '基本一直站在阈值上方，属于持续放量。'
    : pct <= 15 ? '几乎没站上过阈值，属缩量日，单分钟那些 2 倍柱子都是脉冲。'
      : segs.filter(g => g.up).length >= 2 ? '量能是分段的，中间有断档。' : '';
  // 模板里不留换行：<p> 里的换行会被折成一个空格，中文句子里冒出来很扎眼
  const r1 = `<div class="vrr"><i>节奏</i><p>${fmtHm(stat[0][0])}–${fmtHm(last)} 共 ${stat.length} 个读数，<em>${aboveN}</em> 分钟在 <em>${th.toFixed(1)}×</em> 上方（<em>${pct}%</em>），最高 <em>${hi[1].toFixed(2)}×</em>（${fmtHm(hi[0])}）、最低 <em>${lo[1].toFixed(2)}×</em>（${fmtHm(lo[0])}）。${shape}</p></div>`;

  // 只讲够长的段落（<8 分钟是抖动，没信息量）；正在走的这一段交给「盯点」，不重复讲
  const hist = segs.filter(g => g.n >= 8 && g.b !== last).slice(0, 3);
  const r2 = hist.length ? `<div class="vrr"><i>量价</i><p>${hist.map(g => `${fmtHm(g.a)}–${fmtHm(g.b)} <em>${kind(g)}</em>：量 ${g.v0.toFixed(2)}×→${g.v1.toFixed(2)}×${g.mn < Math.min(g.v0, g.v1) - .03 ? `（中途 ${g.mn.toFixed(2)}×）` : ''}，指数 ${g.p0 ? g.p0.toFixed(2) : '—'}→${g.p1 ? g.p1.toFixed(2) : '—'}${g.chg == null ? '' : `（<em class="${g.chg >= 0 ? 'up' : 'dn'}">${g.chg >= 0 ? '+' : ''}${g.chg.toFixed(2)}%</em>）`}`).join('；')}</p></div>` : '';

  /* 盯点要落到可验证的两个数上：R30 守不守阈值、价格破不破本段最低。
     价格用「本段最低」而不是「起涨点」，因为盘中回踩经常扫一下起涨点再走。 */
  const R = d.r30Now;
  const nowHm = (() => { const t = new Date(); return ('0' + t.getHours()).slice(-2) + ('0' + t.getMinutes()).slice(-2); })();
  const lunch = last === '1130' && nowHm > '1132' && nowHm < '1300';
  const done = last >= '1500';
  let r3 = '';
  if (!R) r3 = '';
  else if (done) r3 = `<div class="vrr"><i>复盘</i><p>收盘 <em>${R.v.toFixed(2)}×</em>，全天 ${aboveN} 分钟在阈值上方（${pct}%）${pct >= 50 ? '，量能站在多方这边' : '，量能整体偏弱'}。</p></div>`;
  else if (!R.full) r3 = `<div class="vrr"><i>盯点</i><p>开盘不足 30 分钟（窗口只有 ${R.win} 分钟），倍数还是残缺样本，再过 ${30 - R.win} 分钟再看结论。</p></div>`;
  else if (R.v >= th) {
    const st = S[Math.max(0, S.length - R.run)];
    const arr = st ? P.filter(([h]) => h >= st[0]).map(x => x[1]) : [];
    const sup = arr.length ? Math.min(...arr) : null;
    r3 = `<div class="vrr"><i>盯点</i><p>${lunch ? '上午收在' : '现在'} <em class="hot">${R.v.toFixed(2)}×</em>，已连守 ${R.run} 分钟${st ? `（${fmtHm(st[0])} 起）` : ''}。${lunch ? '13:00 开盘' : ''}要同时守住两条：R30 不掉回 <em>${th.toFixed(1)}×</em>，指数不破 <em>${sup != null ? sup.toFixed(2) : '—'}</em>。</p></div>`;
  } else {
    const chg = px.chg;
    r3 = `<div class="vrr"><i>盯点</i><p>现在 <em>${R.v.toFixed(2)}×</em>，低于 ${th.toFixed(1)}× 已 ${R.below} 分钟。${chg != null && chg > 0 ? '价格没跟着跌，属于缩量上行，持续性要打问号' : '量价一起走弱'}，重新站上 ${th.toFixed(1)}× 才算数。</p></div>`;
  }
  if (!r1 && !r3) return '';
  return `<div class="vsec vread">
    <div class="vsech"><b>现在怎么读</b><span>${fmtHm(last)} 数据 · 阈值 ${th.toFixed(1)}× · 随行情自动更新</span></div>
    ${r1}${r2}${r3}
  </div>`;
}

function renderVol(d) {
  const box = document.getElementById('volbox');
  if (!box) return;
  box.dataset.ok = '1';
  const [cumN, cumU] = bigNum(d.cum || 0);
  const [bN, bU] = bigNum(d.cumBase || 0);
  const [tag, tagCls] = volTag(d.day);
  const L = d.last || {};
  // 最近一分钟的倍数跟着「对比昨日」开关走，不然图上换了口径、右上角这个数还是旧的
  const lb = volBaseOf(d)[L.hm] || 0;
  const mb = lb ? L.amt / lb : 0;
  const mbCls = mb >= 2 ? 'hot' : mb < 0.8 ? 'cold' : '';
  // 近 30 分钟量能：判「是不是还在持续放量」，阈值 1.3×。开盘不足 30 分钟时窗口是残缺的，
  // 读数偏噪，所以文字里直接标出来，别让人当真。
  const R30 = d.r30Now, RTH = d.r30Th || 1.3;
  const R30CLS = R30 && R30.v >= RTH ? 'hot' : R30 && R30.v < 0.85 ? 'cold' : '';
  const R30DESC = !R30 ? '—'
    : `${R30.v >= RTH
        ? `<em class="hot">${R30.v.toFixed(2)}×</em> · 已连守 ${R30.run} 分钟`
        : `<em>${R30.v.toFixed(2)}×</em> · 低于 ${RTH.toFixed(1)}× 已 ${R30.below} 分钟`}`
      + `，对 ${(d.r30Date || '').slice(5)} 同一批分钟`
      + (R30.full ? '' : `（开盘不足 30 分钟，窗口只有 ${R30.win} 分钟）`);
  const segs = volSegs(d);
  /* 基线天数不足 4 天（刚接数据、或服务重启后走了本地兜底）时别写死「近 4 日」 */
  const dlab = (d.nb || 0) >= 4 ? '近 4 日' : `近 ${d.nb || 0} 日`;
  box.innerHTML = `
    <div class="vtop">
      <div class="vbig">
        <div class="vl">今日两市成交${d.closed && (L.hm || '') >= '1450' ? '（收盘）' : ''}</div>
        <div class="vn">${cumN}<span>${cumU}</span></div>
        <div class="vc">${dlab}同期 ${bN}${bU} · <b class="${d.day >= 1.2 ? 'hot' : d.day < 0.85 ? 'cold' : ''}">${(d.day || 0).toFixed(2)}×</b></div>
        ${d.prevDay ? `<div class="vc2">昨日 ${(d.prevDate || '').slice(5)} 同期 ${volYi(d.prevCum || 0)} · <b class="${d.prevDay >= 1.2 ? 'hot' : d.prevDay < 0.85 ? 'cold' : ''}">${d.prevDay.toFixed(2)}×</b></div>` : ''}
      </div>
      <div class="vtag ${tagCls}">${tag}</div>
      <div class="vnow">
        <div><span>最近一分钟 ${fmtHm(L.hm)}</span><b>${volYi(L.amt)}</b></div>
        <div><span>同时段平时</span><b>${volYi(mb ? L.amt / mb : 0)}</b></div>
        <div><span>倍数</span><b class="${mbCls}">${mb.toFixed(2)}×</b></div>
        <div><span>近 30 分钟</span><b class="${R30CLS}">${R30 ? R30.v.toFixed(2) + '×' : '—'}</b></div>
      </div>
    </div>
    ${volChart(d)}
    <div class="vlegend">
      <span><i class="lb"></i>今日每分钟</span>
      <span><i class="ll"></i>${volOnY() ? '昨日同一分钟' : `${dlab}同一分钟`}</span>
      <span><i class="lh"></i>达到 2 倍</span>
      ${d.px && d.px.chg != null ? `<span><i class="lp"></i>${(d.px.n || '指数').replace('指数', '')}
        ${d.px.last != null ? d.px.last.toFixed(2) : ''}<em class="${d.px.chg >= 0 ? 'up' : 'dn'}">${d.px.chg >= 0 ? '+' : ''}${d.px.chg.toFixed(2)}%</em></span>` : ''}
      ${d.prevDay ? `<button class="vmod${volOnY() ? ' on' : ''}" id="vmod" title="把柱子的对比对象换成${volOnY() ? '近 4 日均' : '昨日同一分钟'}">
        <i></i>对比昨日</button>` : ''}
      <span class="vhint">鼠标移到柱子上看读数</span>
      <span class="vdate">${d.date} · ${d.nb || 0} 个交易日基线 · 更新 ${(d.at || '').slice(11, 19)}${d.stale ? ' · 数据中断/延迟，非实时' : d.source === 'tencent' ? ' · 东财异常，已用腾讯备用源' : d.offline ? ' · 数据源取数失败，显示本地已存' : ''}</span>
    </div>
    ${segs.length
      ? `<div class="vsegs">${segs.map(s => `<div class="vseg">
          <b>${fmtHm(s.s)}–${fmtHm(s.e)}</b><span>${s.n} 分钟</span>
          <em>${s.mb.toFixed(2)}×</em><span class="vx">多成交 ${volYi(s.excess)}</span></div>`).join('')}</div>`
      : `<div class="vnone">今天没有连续达到 2 倍的放量时段${volOnY() ? '（按昨日同一分钟算）' : ''}。</div>`}
    <div class="vmk">${(d.markets || []).map(m => `<span>${m.n} <b>${volYi(m.cum)}</b>
      <em class="${m.day >= 1.2 ? 'hot' : m.day < 0.85 ? 'cold' : ''}">${(m.day || 0).toFixed(2)}×</em></span>`).join('')}</div>
    ${d.r30 && d.r30.length >= 5 ? `<div class="vsec vr30sec">
      <div class="vsech"><b>近 30 分钟量能</b><span>${R30DESC}</span>
        <span class="vhint">鼠标移到曲线上看任意时点</span>
        <span class="vkey"><i class="lb"></i>30 分钟滚动倍数<i class="ll" style="border-color:var(--warn)"></i>${RTH.toFixed(1)}× 阈值</span></div>
      ${volR30(d)}
    </div>` : ''}
    ${volCum(d)}${volRead(d)}`;
  VCUM = { S: d.cumSeries || [], P: d.cumPrev || [] };
  VMIN = { S: d.series || [], base: d.base || {}, yb: d.ybase || {}, px: d.px || null };
  V30 = { S: d.r30 || [], th: RTH };
  bindVolHover();
  const mod = box.querySelector('#vmod');
  if (mod) mod.onclick = () => {
    VOLMODE = volOnY() ? '4' : 'y';
    try { localStorage.setItem('volmode', VOLMODE); } catch (e) { /* 存不了就只管本次 */ }
    renderVol(VOLDATA);
  };
}

let volBusy = false;
let volTimer = null;
/* 数据源偶尔只回半个盘子（13:04 那次只回深市：指数消失、成交额从 1.5 万亿掉到 8242 亿）。
   这种包比没数据更危险——图上看着正常，数是错的。只在前一次是好包时才拿它拦一道。 */
let VOLGOOD = null;
const volFull = d => !!(d && d.px && (d.markets || []).length >= 2);
function loadVol() {
  const box = document.getElementById('volbox');
  if (!box || volBusy) return;
  volBusy = true;
  fetch('/api/vol', { cache: 'no-store' })
    .then(r => r.json())
    .then(d => {
      if (d.error) throw new Error(d.error);
      if (VOLGOOD && !volFull(d)) d = Object.assign({}, VOLGOOD, { stale: true });
      if (volFull(d)) VOLGOOD = d;
      VOLDATA = d;
      renderVol(d);
    })
    .catch(e => {
      if (!box.dataset.ok) {
        box.innerHTML = `<div class="aempty">分时数据取不到：${e.message || e}<br>
          这个区块要经「启动实时看板」打开页面才有数据（双击 HTML 是纯静态版，没有服务端代理）。</div>`;
      }
    })
    .then(() => { volBusy = false; });
}

/* ---------- ETF 份额 ---------- */

function loadShare() {
  const box = document.getElementById('shbox');
  if (!box) return;
  fetch('/api/share', { cache: 'no-store' })
    .then(r => r.json())
    .then(d => { if (d.error) throw new Error(d.error); renderShare(d); })
    .catch(e => {
      if (!box.dataset.ok) {
        box.innerHTML = `<div class="aempty">份额快照读取失败：${e.message || e}</div>`;
      }
    });
}

/* 份额而不是规模：规模 = 份额 × 净值，净值一跌规模就缩，看着像资金跑了其实份额没动 */
function renderShare(d) {
  const box = document.getElementById('shbox');
  if (!box) return;
  box.dataset.ok = '1';
  const items = d.items || [];
  if (!items.length) {
    box.innerHTML = `<div class="aempty">还没有份额快照。收盘后会自动记一次，第二天起就能看变化。</div>`;
    return;
  }
  const info = document.getElementById('shareinfo');
  if (info) {
    const flow = d.flow || {};
    let flowTxt = '';
    if (flow.broad != null && flow.date) {
      const cls = flow.broad > 0 ? 'up' : flow.broad < 0 ? 'dn' : '';
      const sign = flow.broad > 0 ? '+' : flow.broad < 0 ? '−' : '';
      const when = flow.date === d.date ? `昨日（${flow.date.slice(5)}）` : flow.date;
      flowTxt = ` · ${when}宽基净流入 <b class="${cls}">${sign}${Math.abs(flow.broad).toFixed(1)} 亿</b>`;
    }
    info.innerHTML = `数据截至 ${d.date}${flowTxt} · 已积累 ${d.days} 个交易日`
      + (d.days < 6 ? '（攒够 6 天才有 5 日变化）' : '')
      + ' · 每早 9 点更新，读到的是前一交易日份额 · 鼠标放上看明细';
  }
  box.innerHTML = `<div class="shrow">${items.map(it => {
    const v = it.d1, cls = v > 0 ? 'up' : v < 0 ? 'dn' : '';
    const dtxt = v == null ? '首日' : (v > 0 ? '+' : '') + v.toFixed(2);
    const line = (k, x) => `${k} ${x == null ? '—' : (x > 0 ? '+' : '') + x.toFixed(2)}`;
    const pct = it.p1 == null ? '' : `（${it.p1 > 0 ? '+' : ''}${it.p1.toFixed(2)}%）`;
    const mv = it.mv == null ? '—' : Math.round(it.mv) + ' 亿';
    const px = it.px == null ? '—' : it.px.toFixed(3) + ' 元';
    return `<div class="schip">
      <div class="sn">${it.n}</div>
      <div class="sv">${it.share.toFixed(2)}<span>亿份</span></div>
      <div class="sd ${cls}">${dtxt}</div>
      <div class="stip">
        <div>${it.d} 收盘 · 规模 <b>${mv}</b> · ${px}</div>
        <div>较上一交易日 <b class="${cls}">${line('', v)} 亿份</b>${pct}</div>
        <div>5 日 ${line('', it.d5)} · 20 日 ${line('', it.d20)}</div>
      </div>
    </div>`;
  }).join('')}</div>`;
}

const _stripAnim = {};   // 每张指数卡的动画状态：当前显示值 / 目标值 / rAF 句柄
function stripPx(v){
  const dec = Math.abs(v) < 10 ? 3 : 2;
  return v.toLocaleString('zh-CN',{minimumFractionDigits:dec,maximumFractionDigits:dec});
}
/* 海外指数角标：行情日期不是北京时间今天 → 标「上交易日」；当日盘中（t 为今天）不标。
   静态页没有实时 t 时退回显示「上交易日」——快照本来就不是今天盘中。 */
function stripLag(i){
  const dg = i.t ? String(i.t).replace(/\D/g,'') : '';
  if (dg.length >= 8) {
    const bj = new Date(Date.now() + 8*3600*1000).toISOString().slice(0,10).replace(/-/g,'');
    if (dg.slice(0,8) === bj) return {txt:'', md:''};
    return {txt:'上交易日', md:dg.slice(4,6)+'-'+dg.slice(6,8)};
  }
  return {txt:'上交易日', md:''};
}
function renderStrip(){
  const box = document.getElementById('strip');
  if (!box) return;
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches;

  // 首次渲染：建卡片骨架，后续只改数字，不再重建 innerHTML（否则动画和悬停都会被打断）
  if (!box.querySelector('.pill')) {
    box.innerHTML = IDX.map((i,k)=>`
    <div class="pill${i.ov ? ' has-lag' : ''}" data-k="${k}"${i.tip ? ` title="${i.tip}"` : (i.ov ? ' title="海外市场，交易时段与 A 股不同"' : '')}>
      <div class="n">${i.n}${i.ov ? '<span class="lag"></span>' : ''}</div>
      <div class="p">${stripPx(i.p)}</div>
      <div class="c ${cls(i.d)}">${pct(i.d)}</div>
    </div>`).join('');
    IDX.forEach((i,k)=>{ _stripAnim[k] = { p: i.p, d: i.d, tp: i.p, td: i.d, raf: 0, flashT: 0 }; });
  }

  IDX.forEach((i,k)=>{
    const el = box.querySelector(`.pill[data-k="${k}"]`);
    const st = _stripAnim[k];
    if (!el || !st) return;
    const lagEl = el.querySelector('.lag');
    if (lagEl) {
      const lg = stripLag(i);
      lagEl.textContent = lg.txt;
      lagEl.style.display = lg.txt ? '' : 'none';
      lagEl.title = lg.txt ? ('该市场行情日期 ' + (lg.md ? lg.md + '，' : '') + '为上一交易日收盘') : '';
    }
    const pEl = el.querySelector('.p'), cEl = el.querySelector('.c');
    const tp = i.p, td = i.d;
    if (tp === st.tp && td === st.td) {          // 目标值没变：不重排、不重放动画
      if (!st.raf) { pEl.textContent = stripPx(tp); cEl.textContent = pct(td); cEl.className = 'c ' + cls(td); }
      return;
    }
    const fromP = st.p, fromD = st.d;
    st.tp = tp; st.td = td;
    if (reduce) {                                // 减少动效偏好：直接落值
      st.p = tp; st.d = td;
      pEl.textContent = stripPx(tp); cEl.textContent = pct(td); cEl.className = 'c ' + cls(td);
      return;
    }
    if (st.raf) cancelAnimationFrame(st.raf);

    // 边框与数字闪一下涨/跌色
    const dir = tp !== fromP ? (tp > fromP ? 'up' : 'dn') : (td > fromD ? 'up' : 'dn');
    el.classList.remove('flash-up', 'flash-dn');
    void el.offsetWidth;                         // 强制重排以重放 CSS 动画
    el.classList.add('flash-' + dir);
    clearTimeout(st.flashT);
    st.flashT = setTimeout(()=>el.classList.remove('flash-up', 'flash-dn'), 950);

    // 数字 0.65s 缓出过渡
    const t0 = performance.now(), dur = 650;
    const step = now => {
      const t = Math.min(1, (now - t0) / dur);
      const e = 1 - Math.pow(1 - t, 3);
      const cp = t < 1 ? fromP + (tp - fromP) * e : tp;
      const cd = t < 1 ? fromD + (td - fromD) * e : td;
      st.p = cp; st.d = cd;
      pEl.textContent = stripPx(cp);
      cEl.textContent = pct(cd);
      cEl.className = 'c ' + cls(cd);
      st.raf = t < 1 ? requestAnimationFrame(step) : 0;
    };
    st.raf = requestAnimationFrame(step);
  });
}

function renderGrid(){
  if (!document.getElementById('grid')) return;
  $('#grid').innerHTML = GROUPS.map(g=>{
    const arr = DATA.filter(x=>x.g.includes(g));
    const a = avg(arr,'d'), a20 = avg(arr,'d20');
    const up = arr.filter(x=>x.d>0).length, dn = arr.filter(x=>x.d<0).length;
    const w = Math.min(Math.abs(a)/10*50, 50);
    const bar = a>=0
      ? `<i style="width:${w}%;background:var(--up);left:50%"></i>`
      : `<i style="width:${w}%;background:var(--dn);left:${50-w}%"></i>`;
    return `<div class="gcard" data-g="${g}">
      <div class="gh"><span class="gn">${g}</span><span class="gc">${arr.length}只</span></div>
      <div class="gv ${cls(a)}">${pct(a)}</div>
      <div class="gd">20日 <b class="g20 ${cls(a20)}">${pct(a20)}</b> · <span class="up">${up}</span>/<span class="dn">${dn}</span></div>
      <div class="track">${bar}</div>
    </div>`;
  }).join('');
  document.querySelectorAll('.gcard').forEach(el=>{
    el.onclick = ()=>{ filterG = filterG===el.dataset.g ? '全部' : el.dataset.g; renderChips(); renderTable(); renderGridState(); };
  });
  renderGridState();
}
function renderGridState(){
  document.querySelectorAll('.gcard').forEach(el=>el.classList.toggle('on', el.dataset.g===filterG));
}

function renderChips(){
  // 「全部标的」表在研究页；今日页没有这组容器，实时层会盲调这个函数
  if (!document.getElementById('chips')) return;
  const all = ['全部',...GROUPS];
  const gchips = all.map(g=>`<button class="chip ${filterG===g?'on':''}" data-g="${g}">${g}</button>`).join('');
  const mchips = MC_FILTERS.map(([k,label])=>
    `<button class="chip mchip ${filterM===k?'on':''}" data-m="${k}">${label}</button>`).join('');
  const achips = AN_FILTERS.map(([k,label])=>
    `<button class="chip mchip ${filterA===k?'on':''}" data-a="${k}">${label}</button>`).join('');
  const tchips = TR_FILTERS.map(([k,label])=>
    `<button class="chip mchip ${filterTr===k?'on':''}" data-t="${k}">${label}</button>`).join('');
  const nAn = DATA.filter(x=>x.an).length;
  const nTr = MACD_SRC ? DATA.filter(x=>trHit(x,'ok')).length : 0;
  const nFree = MACD_SRC ? DATA.filter(x=>!x.an && trHit(x,'ok')).length : 0;
  const nFresh = MACD_SRC ? DATA.filter(x=>!x.an && trHit(x,'fresh')).length : 0;
  $('#chips').innerHTML = gchips +
    `<input type="search" id="q" placeholder="搜索名称或代码…" value="${query}">` +
    (ANCHOR_SRC
      ? `<div class="chips-macd"><span class="lab">买入锚</span>${achips}` +
        `<span class="lab hint">有锚 ${nAn} · 无锚 ${DATA.length - nAn}（成长/主题/债券，不适用买点线）</span></div>`
      : '') +
    (MACD_SRC
      ? `<div class="chips-macd"><span class="lab">MACD</span>${mchips}` +
        `<span class="lab hint">${MACD.d} 收盘${MACD.miss && MACD.miss.length ? ' · ' + MACD.miss.length + ' 只无数据' : ''}</span></div>` +
        `<div class="chips-macd"><span class="lab">趋势</span>${tchips}` +
        `<span class="lab hint">成立 ${nTr} · 无锚 ${nFree}（刚翻上 ${nFresh}）</span></div>`
      : '');
  document.querySelectorAll('.chip[data-g]').forEach(el=>{
    el.onclick = ()=>{ filterG = el.dataset.g; renderChips(); renderTable(); renderGridState(); };
  });
  document.querySelectorAll('.chip[data-m]').forEach(el=>{
    el.onclick = ()=>{ filterM = filterM === el.dataset.m ? '' : el.dataset.m; renderChips(); renderTable(); };
  });
  document.querySelectorAll('.chip[data-a]').forEach(el=>{
    el.onclick = ()=>{ filterA = filterA === el.dataset.a ? '' : el.dataset.a; renderChips(); renderTable(); };
  });
  document.querySelectorAll('.chip[data-t]').forEach(el=>{
    el.onclick = ()=>{ filterTr = filterTr === el.dataset.t ? '' : el.dataset.t; renderChips(); renderTable(); };
  });
  const q = $('#q');
  q.oninput = e => { query = e.target.value.trim(); renderTable(); };
}

function renderTable(){
  if (!document.getElementById('tb')) return;
  let rows = DATA.filter(x=>filterG==='全部' || x.g.includes(filterG));
  if(query) rows = rows.filter(x=>x.n.includes(query)||x.c.toLowerCase().includes(query.toLowerCase()));
  if(filterA) rows = rows.filter(x=> filterA==='has' ? !!x.an : !x.an);
  if(filterM) rows = rows.filter(x=>{
    const m = x.mc;
    if(!m) return false;
    if(filterM==='cross') return m.k <= 3;
    if(filterM==='up') return m.u === 1;
    if(filterM==='dn') return m.u === 0;
    if(filterM==='top') return m.x === 'top';
    if(filterM==='bot') return m.x === 'bot';
    return true;
  });
  if(filterTr) rows = rows.filter(x=>trHit(x, filterTr));
  rows.sort((a,b)=>{
    let x=a[sortK], y=b[sortK];
    if(sortK==='n'){ x=a.n; y=b.n; }
    if(sortK==='g'){ x=a.g[0]; y=b.g[0]; }
    if(sortK==='mc'){ x=mcKey(a.mc); y=mcKey(b.mc); }
    if(sortK==='dv'){ x=dvKey(a.mc); y=dvKey(b.mc); }
    if(sortK==='an'){ x=anKey(a); y=anKey(b); }
    if(sortK==='tr'){ x=trendOf(a).rank; y=trendOf(b).rank; }
    if(typeof x==='string') return sortAsc ? x.localeCompare(y,'zh') : y.localeCompare(x,'zh');
    return sortAsc ? x-y : y-x;
  });
  $('#tcount').textContent = `${rows.length} 条`;
  if(!rows.length){ $('#tb').innerHTML = `<tr><td colspan="13" class="empty">没有匹配的标的</td></tr>`; return; }
  $('#tb').innerHTML = rows.map(r=>{
    const m = mktOf(r.c);
    const tr = trendOf(r);
    const gs = r.g.map(g=>`<span class="gtag">${g}</span>`).join('');
    return `<tr>
      <td><a class="nm xq" href="${xqOf(r.c)}" target="_blank" rel="noopener noreferrer" title="在雪球查看 ${r.n}">${r.n}</a><span class="mkt ${m}">${m}</span><span class="cd">${r.c}</span></td>
      <td class="anc-td">${anchorCell(r.an, r.p)}</td>
      <td class="tr-td">${MACD_SRC ? trendCell(tr, r.mc) : '—'}</td>
      <td>${fmtP(r.p)}</td>
      <td class="${cls(r.d)}">${pct(r.d)}</td>
      <td class="${cls(r.d20)}">${pct(r.d20)}</td>
      <td class="${cls(r.y)}">${pct(r.y)}</td>
      <td>${r.pe>0?r.pe.toFixed(1):'—'}</td>
      <td>${r.pb>0?r.pb.toFixed(2):'—'}</td>
      <td>${r.dy>0?r.dy.toFixed(2)+'%':'—'}</td>
      <td>${MACD_SRC ? macdCell(r.mc) : '—'}</td>
      <td>${MACD_SRC ? divCell(r.mc) : '—'}</td>
      <td class="g-td">${gs}</td>
    </tr>`;
  }).join('');
  document.querySelectorAll('thead th').forEach(th=>{
    const ar = th.querySelector('.ar');
    if(!ar || !th.dataset.k) return;          // 阈值表等无排序能力的表头直接跳过
    const on = th.dataset.k===sortK;
    ar.textContent = on ? (sortAsc?'▲':'▼') : '';
    th.classList.toggle('sorted', on);
    // d20 / y / dy 是收盘快照字段：排序提示后面必须补一句数据日期，
    // 否则这几列表头只写「点击排序」，很容易被当成盘中实时值。
    const hasSnap = typeof SNAP!=='undefined' && SNAP;
    const snapNote = th.dataset.k==='dy'
      ? ' · ' + (hasSnap ? '按 '+SNAP+' 股息率，非实时' : '按最近快照股息率，非实时')
      : ((th.dataset.k==='d20' || th.dataset.k==='y')
        ? ' · 快照字段，' + (hasSnap ? '截至 '+SNAP+' 收盘，非实时' : '随收盘更新，非实时')
        : '');
    th.title = (on ? (sortAsc?'升序，点击改为降序':'降序，点击改为升序') : '点击按此列排序') + snapNote;
    th.onclick = ()=>{
      if(sortK===th.dataset.k){
        sortAsc = !sortAsc;
      } else {
        sortK = th.dataset.k;
        // 数值列默认降序（找涨幅最大），但 MACD / 背离 / 锚默认升序：
        // 前两者要「刚翻红的排前面」，锚要「离买点线最近的排前面」
        sortAsc = (sortK === 'mc' || sortK === 'dv' || sortK === 'an');
      }
      renderTable();
    };
  });
}

function renderSplit(){
  if (!document.getElementById('split')) return;
  const sets = [
    {n:'长期底仓', k:'长期底仓', c:'#d9363e'},
    {n:'红利与债', k:'红利与债', c:'#8b93a1'},
    {n:'AI算力链', k:'AI算力链', c:'#0f9d58'}
  ];
  let html = '';
  ['d','d20'].forEach(k=>{
    html += `<div style="font-size:11.5px;color:var(--ink-3);margin:${k==='d20'?'16px':'0'} 0 9px">${k==='d'?'今日':'近 20 日'}</div>`;
    sets.forEach(s=>{
      const arr = DATA.filter(x=>x.g.includes(s.k));
      const v = avg(arr,k);
      const w = Math.min(Math.abs(v)/12*50, 50);
      const left = v>=0 ? 50 : 50-w;
      html += `<div class="srow">
        <div class="sl">${s.n}</div>
        <div class="sbar"><i style="width:${w}%;left:${left}%;background:${v>=0?'#d9363e':'#0f9d58'}"></i></div>
        <div class="sv ${cls(v)}">${pct(v)}</div>
      </div>`;
    });
  });
  html += `<div class="saxis"><span></span><span style="text-align:center">← 跌 &nbsp;·&nbsp; 涨 →</span><span></span></div>`;
  $('#split').innerHTML = html;
}

/* ---------- 到价提醒（服务端配置，页面只做增删与展示） ---------- */

function alPx(v){
  if (v === null || v === undefined || !isFinite(v)) return '—';
  if (Math.abs(v) >= 100 && Math.abs(v - Math.round(v)) < 1e-9) return String(Math.round(v));
  return Math.abs(v) < 1 ? v.toFixed(3) : v.toFixed(2);
}

function alToday(){
  var d = new Date();
  function p(n){ return (n < 10 ? '0' : '') + n; }
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

/* 进度条 = 从建线价走到触发线走了几成：建线当天 0%，正好到线 100%。
   分母是「建线价 → 触发线」这段距离，跟「还需 17.6%」那个数字不是一回事。
   老配置没有 p0（建线价）时，退回「25% 当满格」的旧算法。 */
function alProg(a){
  var px = a.px, lv = a.lv, p0 = a.p0, up = a.dir === 'above';
  if (!(px > 0)) return 0;
  if (p0 > 0) {
    var span = up ? (lv - p0) : (p0 - lv);
    var done = up ? (px - p0) : (p0 - px);
    // span ≤ 0 说明建线时价格已经在触发侧，这段距离没有刻度：到了就满格，没到就是 0
    if (span <= 0) return (up ? px >= lv : px <= lv) ? 100 : 0;
    return Math.max(0, Math.min(100, done / span * 100));
  }
  var d = up ? (lv - px) / px * 100 : (px - lv) / px * 100;
  return Math.max(0, Math.min(100, 100 - d / 25 * 100));
}

/* 距触发线的百分比距离；现价或目标缺失时返回 null（无行情，排到最后）。 */
function alDist(a){
  var px = a.px, lv = a.lv, up = a.dir === 'above';
  if (!(px > 0) || !(lv > 0)) return null;
  return (up ? (lv - px) / px : (px - lv) / px) * 100;
}

/* 卡片进度条统一画「接近度」：离触发线越近越满，45% 当满格
   （这些宽基离买点普遍较远，分母太小会让大半张卡片的条子是空的）。
   跟 alProg（从建线价走了几成）不是一回事，后者只留在提示里。 */
function alCloseness(a){
  var d = alDist(a);
  if (d === null) return 0;
  if (d <= 0) return 100;
  return Math.max(0, Math.min(100, 100 - d / 45 * 100));
}

/* 底部轻提示（替代原生 alert / confirm 弹窗）：自动消失，不阻塞页面。 */
function panelToast(msg, kind){
  if (!document.body) return;
  var box = document.getElementById('panelToast');
  if (!box){
    box = document.createElement('div');
    box.id = 'panelToast';
    box.setAttribute('role', 'status');
    box.setAttribute('aria-live', 'polite');
    document.body.appendChild(box);
  }
  box.textContent = msg;
  box.className = 'ptoast show' + (kind ? ' ' + kind : '');
  clearTimeout(box._timer);
  box._timer = setTimeout(function(){ box.classList.remove('show'); }, 3200);
}

/* 危险操作二次确认：第一次点把按钮文字换成「确认删除?」，3.5 秒内再点才执行。 */
function bindTwoStep(btn, run, askLabel, onAsk){
  var orig = btn.textContent, timer = null;
  function reset(){
    clearTimeout(timer);
    btn.classList.remove('ask');
    btn.textContent = orig;
    btn.removeAttribute('aria-label');
    if (onAsk) onAsk(false);
  }
  btn.addEventListener('click', function(ev){
    ev.stopPropagation();
    if (btn.classList.contains('ask')){ reset(); run(); return; }
    btn.classList.add('ask');
    btn.textContent = askLabel;
    btn.setAttribute('aria-label', askLabel + '（再点一次确认）');
    if (onAsk) onAsk(true);
    clearTimeout(timer);
    timer = setTimeout(reset, 3500);
  });
}

/* 到线分级：已到线 / 接近（10% 内）/ 等待 / 无行情。 */
function alTier(d){
  if (d === null) return 'nopx';
  if (d <= 0) return 'hit';
  if (d < 10) return 'near';
  return 'wait';
}

/* 编辑中的草稿放在 EDIT 里：自动刷新重绘时按草稿还原，输入到一半不会被冲掉。 */
var EDIT = null;      // {c, n, lv, dir, note, msg}
var AL_ROWS = [];     // 最近一次拿到的行，改点/取消时原地重绘用
var AL_ANIM = {};     // 上一轮展示值 {c:{pxTxt,px,distTxt,dist,prog}}，变化时做滚动/闪光

function alReduced(){
  return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

/* 数字从 from 滚到 to（easeOutCubic）；减少动态效果时直接落终值 */
function alTweenText(el, from, to, fmt, ms){
  if (!el || from === to) return;
  if (alReduced()) { el.textContent = fmt(to); return; }
  var t0 = null, span = ms || 600;
  function step(ts){
    if (t0 === null) t0 = ts;
    var k = Math.min(1, (ts - t0) / span);
    var e = 1 - Math.pow(1 - k, 3);
    el.textContent = fmt(from + (to - from) * e);
    if (k < 1) requestAnimationFrame(step);
    else el.textContent = fmt(to);
  }
  requestAnimationFrame(step);
}

/* 卡片重绘后按 data-* 对比上轮：价格变了滚数字+按涨跌闪色，距离变了滚小数，进度条从旧值滑到新值。
   编辑中的卡片保持原快照不动，保存后再正常比较。 */
function animateAlerts(box, editing){
  var next = {};
  Array.prototype.forEach.call(box.querySelectorAll('.ac[data-code]'), function(card){
    var c = card.getAttribute('data-code');
    if (editing && editing.c === c){
      if (AL_ANIM[c]) next[c] = AL_ANIM[c];
      return;
    }
    var pxTxt = card.getAttribute('data-px') || '';
    var distTxt = card.getAttribute('data-dist') || '';
    var pctTxt = card.getAttribute('data-pct') || '';
    var prog = parseFloat(card.getAttribute('data-prog'));
    var pxNum = parseFloat(pxTxt), distNum = distTxt === '' ? null : parseFloat(distTxt);
    var pctNum = pctTxt === '' ? null : parseFloat(pctTxt);
    next[c] = {pxTxt: pxTxt, px: pxNum, distTxt: distTxt, dist: distNum,
               pctTxt: pctTxt, pct: pctNum, prog: prog};
    var old = AL_ANIM[c];
    if (!old) return;
    var pxOk = isFinite(old.px) && isFinite(pxNum) && pxTxt !== '—' && old.pxTxt !== '—';
    var pxChanged = pxOk && old.pxTxt !== pxTxt;
    if (pxChanged){
      var apx = card.querySelector('.apx');
      if (apx) alTweenText(apx, old.px, pxNum, function(v){ return alPx(v); }, 620);
      clearTimeout(card._ft);
      card.classList.remove('flash-up', 'flash-dn');
      void card.offsetWidth;                       // 强制重排，连续更新时动画能重新播放
      card.classList.add(pxNum > old.px ? 'flash-up' : 'flash-dn');
      card._ft = setTimeout(function(){ card.classList.remove('flash-up', 'flash-dn'); }, 950);
    }
    if (old.distTxt !== distTxt && old.dist !== null && distNum !== null &&
        isFinite(old.dist) && isFinite(distNum)){
      var adv = card.querySelector('.adv');
      if (adv) alTweenText(adv, old.dist, distNum, function(v){ return v.toFixed(1); }, 520);
    }
    if (old.pctTxt !== pctTxt && old.pct !== null && pctNum !== null &&
        isFinite(old.pct) && isFinite(pctNum)){
      var apct = card.querySelector('.apct');
      if (apct) alTweenText(apct, old.pct, pctNum, function(v){ return pct(v); }, 620);
    }
    var bar = card.querySelector('.abar i');
    if (bar && isFinite(old.prog) && isFinite(prog) && Math.abs(old.prog - prog) > 0.01 && !alReduced()){
      bar.style.transition = 'none';
      bar.style.width = old.prog + '%';
      bar.getBoundingClientRect();
      bar.style.transition = '';
      bar.style.width = prog + '%';
    }
  });
  Object.keys(AL_ANIM).forEach(function(k){ if (!next[k]) delete AL_ANIM[k]; });
  Object.keys(next).forEach(function(k){ AL_ANIM[k] = next[k]; });
}

function alEsc(s){
  return String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function editCard(a){
  var e = EDIT;
  return '<div class="ac editing" data-card="' + alEsc(a.c) + '">' +
    '<div class="ah"><span class="an">' + alEsc(a.n) +
      '<span class="acd">' + alEsc(a.c) + '</span></span>' +
      '<span class="ap">现价 ' + alPx(a.px) + '</span></div>' +
    '<div class="ae">' +
      '<label class="aef" title="改点位后，进度条从当时的现价重新起算">点位<input class="aeLv" type="number" step="0.01" min="0" value="' +
        alEsc(e.lv) + '"></label>' +
      '<select class="aeDir">' +
        '<option value="below"' + (e.dir === 'below' ? ' selected' : '') + '>跌破</option>' +
        '<option value="above"' + (e.dir === 'above' ? ' selected' : '') + '>涨破</option>' +
      '</select>' +
      '<input class="aeNote" maxlength="24" placeholder="备注" value="' + alEsc(e.note) + '">' +
    '</div>' +
    '<div class="aefoot">' +
      '<button class="aes" type="button">保存</button>' +
      '<button class="aec" type="button">取消</button>' +
      '<button class="aex" type="button">删除</button>' +
      '<span class="aemsg">' + alEsc(e.msg || '') + '</span>' +
    '</div></div>';
}

function renderAlerts(rows){
  var box = document.getElementById('alerts');
  if (!box) return;
  // live.js 每轮行情刷新会顺手重绘一次，但它不传参：这时沿用上一次拿到的行，
  // 否则会把卡片刷成「还没有提醒线」。真正的数据来源是 loadLines()。
  if (rows) AL_ROWS = rows;
  rows = AL_ROWS;
  if (!AL_ROWS.length){
    Object.keys(AL_ANIM).forEach(function(k){ delete AL_ANIM[k]; });
    box.innerHTML = '<div class="aempty">还没有提醒线。下面填代码和点位，到点会推到手机；' +
      '只在交易时段判定，同一条每天最多提醒一次。已建好的线，鼠标移到卡片上可以改点位。</div>';
    return;
  }
  // 按接近度排：已到线 > 接近 > 等待 > 无行情；同一档内距离小的在前。
  var sorted = AL_ROWS.slice().sort(function(x, y){
    var dx = alDist(x), dy = alDist(y);
    if (dx === null) return dy === null ? 0 : 1;
    if (dy === null) return -1;
    return dx - dy;
  });
  box.innerHTML = sorted.map(function(a){
    if (EDIT && EDIT.c === a.c) return editCard(a);
    var px = a.px, lv = a.lv, up = a.dir === 'above';
    var dist = alDist(a);
    var tier = alTier(dist);
    var hit = tier === 'hit', near = tier === 'near';
    var prog = alCloseness(a);
    var state = hit
      ? (a.hit === alToday() ? '今日已提醒 ' + (a.hit_at || '') : '已在触发侧')
      : (near ? '接近触发' : '等待中');
    var gap = (dist !== null && dist > 0) ? Math.abs(lv - px) : null;
    var hasD = a.d !== null && a.d !== undefined && isFinite(a.d);
    var dTxt = hasD ? pct(a.d) : '';
    var dCls = hasD ? (a.d > 0 ? 'up' : a.d < 0 ? 'dn' : 'flat') : '';
    var tip = (a.p0 > 0)
      ? '建线价 ' + alPx(a.p0) + ' · 已走 ' + alProg(a).toFixed(0) + '% · 到线 ' + alPx(lv)
      : '未记录建线价';
    return '<div class="ac ' + tier + (a.on ? '' : ' off') + '" data-code="' + alEsc(a.c) +
      '" data-px="' + alEsc(px) + '" data-dist="' + (dist === null ? '' : dist) + '" data-prog="' + prog +
      '" data-pct="' + (hasD ? a.d : '') + '">' +
      '<div class="ah"><span class="an">' + stockLink(a.c, a.n) + '<span class="acd">' + a.c + '</span></span>' +
      '<span class="ast">' + state + '</span></div>' +
      '<div class="amain"><span class="adist">' + (hit ? '已到线' :
        dist === null ? '等待行情' : '还需' + (up ? '涨' : '跌') + ' <span class="adv">' + dist.toFixed(1) + '</span>%') + '</span>' +
      (gap !== null ? '<span class="agap">差 ' + alPx(gap) + ' 点</span>' : '') + '</div>' +
      '<div class="ab" title="' + tip + '"><div class="abar"><i style="width:' + prog + '%"></i></div></div>' +
      '<div class="af"><span class="arange"><span class="apx">' + alPx(px) + '</span>' +
        (dTxt ? '<span class="apct ' + dCls + '">' + dTxt + '</span>' : '') +
        ' → ' + alPx(lv) +
        ' <span class="adir ' + (up ? 'up' : 'dn') + '">' + (up ? '涨破' : '跌破') + '</span></span>' +
      (a.note ? '<span class="anote">' + alEsc(a.note) + '</span>' : '') + '</div>' +
      '<div class="acbtns">' +
        '<button class="ace" data-edit="' + alEsc(a.c) + '" title="改点位 / 方向 / 备注">改</button>' +
        '<button class="acx" data-del="' + alEsc(a.c) + '" title="删除这条">×</button>' +
      '</div></div>';
  }).join('');
  animateAlerts(box, EDIT);
  bindAlerts(box);
}

function bindAlerts(box){
  Array.prototype.forEach.call(box.querySelectorAll('[data-del]'), function(b){
    bindTwoStep(b, function(){
      var c = b.getAttribute('data-del');
      if (EDIT && EDIT.c === c) EDIT = null;
      postLine({action:'del', c:c}, null, function(){
        var line = document.getElementById('alMsg');
        if (line) line.textContent = '';
        panelToast('已删除提醒线 ' + c);
      });
    }, '删?');
  });
  Array.prototype.forEach.call(box.querySelectorAll('[data-edit]'), function(b){
    b.onclick = function(){ startEdit(b.getAttribute('data-edit')); };
  });

  var card = box.querySelector('.ac.editing');
  if (!card) return;
  var c = card.getAttribute('data-card');
  var lv = card.querySelector('.aeLv');
  var dir = card.querySelector('.aeDir');
  var note = card.querySelector('.aeNote');
  // 输入即时回写草稿：30 秒自动刷新把卡片重绘一次，值还在
  lv.oninput = function(){ if (EDIT) EDIT.lv = lv.value; };
  dir.onchange = function(){ if (EDIT) EDIT.dir = dir.value; };
  note.oninput = function(){ if (EDIT) EDIT.note = note.value; };
  // 回车=保存、Esc=取消，跟一般表单的手感一致
  [lv, note].forEach(function(el){
    el.onkeydown = function(ev){
      if (ev.key === 'Enter') { ev.preventDefault(); saveEdit(card); }
      else if (ev.key === 'Escape') { EDIT = null; renderAlerts(AL_ROWS); }
    };
  });
  card.querySelector('.aes').onclick = function(){ saveEdit(card); };
  card.querySelector('.aec').onclick = function(){ EDIT = null; renderAlerts(AL_ROWS); };
  var aex = card.querySelector('.aex');
  var aemsg = card.querySelector('.aemsg');
  bindTwoStep(aex, function(){
    var c = card.getAttribute('data-card');
    EDIT = null;
    postLine({action:'del', c:c}, null, function(){
      var line = document.getElementById('alMsg');
      if (line) line.textContent = '';
      panelToast('已删除提醒线 ' + c);
    });
  }, '确认删除？', function(asking){
    if (!aemsg) return;
    if (asking) aemsg.textContent = '再点一次确认删除（3.5 秒内有效）';
    else if (aemsg.textContent.indexOf('再点一次') === 0) aemsg.textContent = '';
  });
}

/* 点「改」把卡片就地变成表单：代码和名称不动，只改点位、方向、备注。
   保存走 action=edit，服务端保留原名称；点位或方向真变了才会重置建线价。 */
function startEdit(c){
  var a = null;
  AL_ROWS.forEach(function(x){ if (x.c === c) a = x; });
  if (!a) return;
  EDIT = {c:a.c, n:a.n, lv:a.lv, dir:a.dir, note:a.note || '', msg:''};
  renderAlerts(AL_ROWS);
  var el = document.querySelector('.ac.editing .aeLv');
  if (el) { el.focus(); el.select(); }
}

function saveEdit(card){
  var c = card.getAttribute('data-card');
  var lv = parseFloat(card.querySelector('.aeLv').value);
  var dir = card.querySelector('.aeDir').value;
  var note = (card.querySelector('.aeNote').value || '').trim();
  var msg = card.querySelector('.aemsg');
  if (!isFinite(lv) || lv <= 0){ if (msg) msg.textContent = '点位要填正数'; return; }
  var name = (EDIT && EDIT.c === c) ? EDIT.n : '';
  if (msg) msg.textContent = '保存中…';
  postLine({action:'edit', c:c, n:name, lv:lv, dir:dir, note:note}, msg, function(){
    EDIT = null;                       // 先退出编辑态，否则重新拉数据时又画回表单
  });
}

function postLine(body, msgEl, ok){
  var msg = msgEl || document.getElementById('alMsg');
  if (msg) msg.textContent = '提交中…';
  fetch('/api/lines', {
    method:'POST',
    headers:{'Content-Type':'application/json','X-Board':'1'},
    body: JSON.stringify(body)
  }).then(function(r){ return r.json().then(function(d){ return {ok:r.ok, d:d}; }); })
    .then(function(res){
      if (!res.ok) throw new Error((res.d && res.d.error) || '写入失败');
      if (res.d && res.d.warn) {
        if (msg) msg.textContent = res.d.warn;
        var g = document.getElementById('alMsg');
        if (g && g !== msg) g.textContent = res.d.warn;
      } else if (msg) msg.textContent = '';
      if (ok) ok(res.d);
      loadLines();
    })
    .catch(function(e){ if (msg) msg.textContent = '没成功：' + e.message; });
}

function loadLines(){
  var box = document.getElementById('alerts');
  if (!box) return;
  fetch('/api/lines', {cache:'no-store'})
    .then(function(r){ if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(function(d){
      var lines = d.lines || [];
      renderAlerts(lines);
      var f = document.getElementById('alform');
      if (f) f.hidden = false;
      var info = document.getElementById('alertinfo');
      if (info) info.textContent = lines.length + ' 条 · 盘中每 5 分钟查一次 · 每天最多提醒一条 · 卡片右上角可改点';
    })
    .catch(function(e){
      var t = (e && e.message) || '';
      box.innerHTML = '<div class="aempty">' + (t.indexOf('503') >= 0
        ? '读不到提醒线配置（config/lines.json），可能正被写入或已损坏。刷新页面试试，其他区块不受影响。'
        : '提醒线要经服务打开才能读写（直接双击 html 是静态版）。' +
          '<br>用「启动实时看板.command」启动后刷新本页即可。') + '</div>';
      var f = document.getElementById('alform');
      if (f) f.hidden = true;
    });
}

(function(){
  if (!document.getElementById('alerts')) return;
  loadLines();
  // 正在编辑时不自动刷新：重绘会打断输入、也会把焦点顶掉
  setInterval(function(){ if (!document.hidden && !EDIT) loadLines(); }, 30000);

  var btn = document.getElementById('alBtn');
  if (!btn) return;
  btn.onclick = function(){
    var msg = document.getElementById('alMsg');
    var c = (document.getElementById('alC').value || '').trim();
    var n = (document.getElementById('alN').value || '').trim();
    var lv = parseFloat(document.getElementById('alLv').value);
    var dir = document.getElementById('alDir').value;
    var note = (document.getElementById('alNote').value || '').trim();
    if (!/^[A-Za-z0-9.]{2,20}$/.test(c)) { msg.textContent = '代码格式不对，像 sz399006 / sh510880 / hk00700'; return; }
    if (!isFinite(lv) || lv <= 0) { msg.textContent = '点位要填正数'; return; }
    postLine({action:'add', c:c, n:n, lv:lv, dir:dir, note:note});
    ['alC','alN','alLv','alNote'].forEach(function(id){
      var el = document.getElementById(id); if (el) el.value = '';
    });
  };
})();

/* 分组阈值：页面上「为什么是这一档」的来源，改这里表格就跟着变 */
const BUY_RULES = [
  ['长期底仓','股息率','3.8% – 5.0%','现价股息率 3.3%–4.7%，要求再让 0.2–0.3pp 安全垫'],
  ['长期观察','股息率','4.5% – 8.5%','二档质地略弱，补偿要求更高；格力因利润下滑要 8.5%'],
  ['红利与债','股息率','4.5% – 6.5%','港股按 20% 红利税折算后再与 A 股比'],
  ['资源周期','PB 为主','PB 0.98 – 3.0','周期股利润在顶部，PE 最低时反而最贵'],
  ['消费医药','PB / PE','PB 2.0；PE 15 – 25','稳定生意用双锚：白酒给 PB，医药给 PE'],
  ['港股互联网','PE / PB','PE 12；PB 1.24','与 A 股同类资产比价后定价'],
  ['长期回避（仅参照）','股息率 / PB','4.5%；PB 0.85','跌到也不等于该买，只作“够便宜”的标尺']
];

function renderBuyRules(){
  const tb = document.getElementById('ruleBody');
  if(!tb) return;
  tb.innerHTML = BUY_RULES.map(r =>
    '<tr><td class="n">' + r[0] + '</td><td>' + r[1] + '</td>' +
    '<td class="num r">' + r[2] + '</td><td>' + r[3] + '</td></tr>').join('');
}

function renderSellRules(){
  const tb = document.getElementById('sellRuleBody');
  if(!tb) return;
  tb.innerHTML = SELL_RULES.map(r =>
    '<tr><td class="n">' + r[0] + '</td><td>' + r[1] + '</td>' +
    '<td class="num r">' + r[2] + '</td><td>' + r[3] + '</td></tr>').join('');
}

/* 从「股息率 5.0%」「PB 0.98」「PE 25」「买点 ×1.18」解析出锚的类型与阈值 */
function anchorOf(b){
  let m = /^股息率\s*([\d.]+)\s*%/.exec(b);
  if (m) return {k:'dy', r:+m[1], s:m[1]};
  m = /^PB\s*([\d.]+)/.exec(b);
  if (m) return {k:'pb', r:+m[1], s:m[1]};
  m = /^PE\s*([\d.]+)/.exec(b);
  if (m) return {k:'pe', r:+m[1], s:m[1]};
  m = /^买点\s*×\s*([\d.]+)/.exec(b);
  if (m) return {k:'mul', r:+m[1], s:m[1]};
  return null;
}

/* 反推出「单位量」并把算式写成人能看懂的两行 */
function eqOf(t, b){
  const a = anchorOf(b);
  if (!a) return ['', ''];
  if (a.k === 'dy'){
    const dps = t * a.r / 100;
    return ['每股派息 ' + (dps < 1 ? dps.toFixed(3) : dps.toFixed(2)),
            '÷ ' + a.r.toFixed(1) + '% = ' + fmtP(t)];
  }
  if (a.k === 'pb'){
    const bps = t / a.r;
    return ['每股净资产 ' + bps.toFixed(2), '× ' + a.s + ' = ' + fmtP(t)];
  }
  if (a.k === 'mul'){
    return ['买点价 ' + fmtP(t / a.r), '× ' + a.s + ' = ' + fmtP(t)];
  }
  const eps = t / a.r;
  return ['每股收益 ' + eps.toFixed(2), '× ' + a.s + ' = ' + fmtP(t)];
}

function renderBuy(){
  if (!document.getElementById('buybody')) return;
  const rows = BUY.map(x=>{
    const d = DATA.find(r=>r.c===x.c);
    if(!d) return null;
    const p = d.p, t = x.t, s = x.s;
    return {
      n:d.n, c:x.c, p, t, s, b:x.b, sb:x.sb,
      distBuy:(p-t)/p*100,        // 还需跌
      distSell:(s-p)/p*100,       // 还需涨
      pos:(s>t) ? (p-t)/(s-t)*100 : 0   // 区间位置：0=买点 100=卖点
    };
  }).filter(Boolean).sort((a,b)=>a.distBuy-b.distBuy);

  const hitB  = rows.filter(r=>r.distBuy<=0).length;
  const warm  = rows.filter(r=>r.distSell>0 && r.distSell<=20).length;
  const hitS  = rows.filter(r=>r.distSell<=0).length;
  const close = rows.slice().sort((a,b)=>a.distSell-b.distSell)[0];
  $('#buyinfo').textContent = close
    ? `${rows.length} 只双向有锚 · 已到买点 ${hitB} · 偏贵区 ${warm} · 已超卖点 ${hitS} · 离卖点最近 ${close.n} 还需涨 ${close.distSell.toFixed(1)}%`
    : '';

  const f = v => v.replace(/\s*=\s*/g,'=').replace(/^([÷×])\s*/,'$1');

  $('#buybody').innerHTML = rows.map(r=>{
    let st, label;
    if (r.distBuy <= 0)      { st='buy';  label='已到买点'; }
    else if (r.distSell<=0)  { st='sell'; label='已超卖点'; }
    else if (r.distSell<=8)  { st='near'; label='接近卖点'; }
    else if (r.distSell<=20) { st='warm'; label='偏贵区'; }
    else                     { st='hold'; label='持有区'; }

    const pc = Math.max(0, Math.min(100, r.pos));
    const ab = eqOf(r.t, r.b), as = eqOf(r.s, r.sb);
    // 红利 ETF 的锚是「价格 P20 / 年线偏离 P80」，反推不出单位量：直接写锚名，别留一个空的「买 · 卖」
    const hasEq = !!(ab[0] || as[1]);
    const eqL1 = hasEq ? ab[0] : '价格分位锚';
    const eqL2 = hasEq ? ('买 ' + f(ab[1]) + ' · 卖 ' + f(as[1])) : (r.b + ' → ' + r.sb);
    const dB = r.distBuy<=0 ? '−' + Math.abs(r.distBuy).toFixed(1) + '%' : r.distBuy.toFixed(1) + '%';
    const dS = r.distSell<=0 ? '−' + Math.abs(r.distSell).toFixed(1) + '%' : '+' + r.distSell.toFixed(1) + '%';
    const tip = `${r.n}｜买点 ${fmtP(r.t)}（${r.b}）→ 现价 ${fmtP(r.p)} → 卖点 ${fmtP(r.s)}（${r.sb}）｜区间位置 ${r.pos.toFixed(0)}%`;

    return `<div class="brow ${st}" data-c="${r.c}" title="${tip}">
      <div class="bn"><a class="nm xq" href="${xqOf(r.c)}" target="_blank" rel="noopener noreferrer" title="在雪球查看 ${r.n}">${r.n}</a><span class="cd">${r.c}</span></div>
      <div class="bd">${fmtP(r.p)}</div>
      <div class="bd">${fmtP(r.t)}</div>
      <div class="bd">${fmtP(r.s)}</div>
      <div class="bp"><div class="bpt"><i style="width:${pc}%"></i><b style="left:${pc}%"></b></div>
        <div class="bpx"><span>${dB}</span><span>${dS}</span></div></div>
      <div class="bb"><span class="bz"><i>${eqL1}</i><b>${eqL2}</b></span><span class="badge">${label}</span></div>
    </div>`;
  }).join('');

  document.querySelectorAll('.brow').forEach(el=>{
    el.onclick = (e)=>{
      // 点名称是「去雪球看」，点行内其他地方才是「筛选下方明细」，两者别抢
      if (e.target.closest('a')) return;
      const c = el.dataset.c;
      // 自选监控台（index.html）没有下方明细表，原来这里的 $('#tcount').closest 会抛
      // TypeError，表现为「点了没反应」。没明细表的页面改成整行跳行情页。
      const tp = document.getElementById('tcount');
      if (!tp){
        if (/^(sh|sz|hk)\d+$/.test(c)) window.open(xqOf(c), '_blank', 'noopener');
        return;
      }
      const row = DATA.find(x=>x.c===c);
      if(!row) return;
      filterG = '全部'; filterM = ''; query = row.n;
      renderChips(); renderTable();
      const panel = tp.closest('.panel');
      if(panel) panel.scrollIntoView({behavior:'smooth', block:'start'});
    };
  });
}



/* 四种视图共用一份五年数据：按末尾 N 个交易日切片，国债序列只有近一年这一段 */
function dvSlice(k){
  const n = DV5.dates.length, st = Math.max(0, n - k);
  return {
    dates: DV5.dates.slice(st), bond: k <= DV5.bond1y.length ? DV5.bond1y.slice(DV5.bond1y.length - k) : null,
    etfs: DV5.etfs.map(function(e){
      return Object.assign({}, e, {p: e.p.slice(st), from: Math.max(0, (e.from || 0) - st)});
    })
  };
}
/* 数据按页加载：今日页不带回测数组，这里必须守住，
   否则 DV5 未定义会让整段 app.js 中断 */
var DV1 = null, DV2 = null, DV3 = null;
if (typeof DV5 !== 'undefined'){ DV1 = dvSlice(242); DV2 = dvSlice(484); DV3 = dvSlice(726); }
let dvPeriod = '5';
/* 单只图的纵轴口径：pv = 价格（买点在下、卖点在上，直觉一致）；yv = 股息率（越高越便宜） */
let dvAxis = 'pv';
var DIVD = (typeof DV5 !== 'undefined') ? DV5 : null;
const DVPER = {'1': '近一年', '2': '近两年', '3': '近三年', '5': '五年'};

/* ── 红利ETF 买点回测（纯 SVG 手绘，无外部依赖） ── */
const DVC = {
  // 第五色用中性石板灰：绿/红已经占给买点卖点，不再引入第三种语义色
  light: ['#2F4FD8','#BA7517','#7C5CD6','#0E8FA8','#6E7B8B'],
  dark:  ['#8BA3FF','#D89B3E','#A78BF0','#2FB3CC','#A8B2C0']
};
let dvMode = 'all';
(function(){
  try{
    var q = new URLSearchParams(location.search);
    var m = q.get('dv');
    if (!m) m = localStorage.getItem('dvMode');
    if (m && (m === 'all' || DIVD.etfs.some(function(e){ return e.c === m; }))) dvMode = m;
    var pp = q.get('p');
    if (!pp) pp = localStorage.getItem('dvPer');
    if (pp && DVPER[pp] && pp !== '5') dvSetPeriod(pp);
    var ax = q.get('dva') || localStorage.getItem('dvAxis');
    if (ax === 'pv' || ax === 'yv') dvAxis = ax;
  }catch(e){}
})();

function dvTheme(){
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  return {
    dark: dark,
    c: dark ? DVC.dark : DVC.light,
    ink:  dark ? '#e9ebf1' : '#111318',
    ink2: dark ? '#a4abb9' : '#555c6a',
    ink3: dark ? '#9aa2b1' : '#6b7280',
    line: dark ? '#262b35' : '#e7e9ef',
    card: dark ? '#15181f' : '#ffffff',
    grid: dark ? 'rgba(255,255,255,.07)' : 'rgba(17,24,39,.06)',
    band: dark ? 'rgba(46,179,123,.10)' : 'rgba(15,157,88,.07)',
    zone: dark ? 'rgba(46,179,123,.13)' : 'rgba(15,157,88,.10)',
    // 只有两种语义色：买点＝绿、卖点＝红（警戒是卖点的浅一档，仍用红，靠透明度分层）
    green: dark ? '#2eb37b' : '#0f9d58',
    red:   dark ? '#f0616b' : '#d9363e',
    redBg: dark ? 'rgba(240,97,107,.13)' : 'rgba(217,54,62,.10)'
  };
}
/* ── 分红口径：滚动 TTM（过去 12 个月每份派现合计）──
   div 事件表 = 基金公告的除息日 + 每份派现（2026-11 逐笔核对，已剔除 6 笔假事件）。
   五只统一用价格分位 / 年线偏离分位作锚，分红只用于 TTM 展示与收益计量，不参与买卖点。 */
function dvBase(e){
  for (var i = 0; i < DV5.etfs.length; i++){ if (DV5.etfs[i].c === e.c) return DV5.etfs[i]; }
  return e;
}
function dvMinus(iso, days){
  var d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() - days);
  var m = ('0' + (d.getMonth() + 1)).slice(-2), dd = ('0' + d.getDate()).slice(-2);
  return d.getFullYear() + '-' + m + '-' + dd;
}
function dvOff(e){
  var b = dvBase(e);
  return Math.max(0, b.p.length - e.p.length);   // 当前周期相对全量的起点偏移
}
function dvTtm(e){
  if (e._ttm) return e._ttm;                     // 缓存挂在当前周期对象上，切周期各自独立
  var b = dvBase(e), dates = DV5.dates, ev = b.div || [], off = dvOff(e);
  var n = e.p.length, out = new Array(n), q = [], j = 0, i, k, sum;
  for (i = 0; i < dates.length; i++){
    while (j < ev.length && ev[j][0] <= dates[i]){ q.push(ev[j]); j++; }
    var cut = dvMinus(dates[i], 365);
    while (q.length && q[0][0] <= cut) q.shift();
    if (i < off) continue;
    sum = 0;
    for (k = 0; k < q.length; k++) sum += q[k][1];
    out[i - off] = sum;
  }
  e._ttm = out;
  return out;
}
function dvAnc(e){ return e.anc || 'dy'; }
/* 分红再投资总回报序列（收益计量专用）。
   页面价格线是**不复权市价**：除息日价格会自然回落，那是真实可成交的价格，信号照常按它判定。
   但算收益时每次除息的现金必须加回去，否则「买入持有」被系统性压低，
   而空仓期「躲过除息」的策略反而被抬高 —— 超额会凭空多出 20~35pp。
   单位净值法：nav[i] = nav[i-1] × (p[i] + 当日每份派现) / p[i-1]。
   分红事件已按基金公告的除息日与每份派现录入（2026-11 用公告逐笔核对，删掉 6 笔假事件；
   515450 于 2026-11-10 除息 0.025 元，净值在该序列里 2026-11-09 回落，事件记 2026-11-09）。 */
function dvTr(e){
  if (e._tr) return e._tr;                       // 缓存挂当前周期对象，切周期各自独立
  var b = dvBase(e), off = dvOff(e), dates = DV5.dates, p = e.p, n = p.length;
  var mp = {}, ev = b.div || [], i;
  for (i = 0; i < ev.length; i++) mp[ev[i][0]] = (mp[ev[i][0]] || 0) + ev[i][1];
  var out = new Array(n), nav = null, prev = null;
  for (i = 0; i < n; i++){
    if (p[i] == null){ out[i] = null; continue; }   // 上市前空档
    if (nav == null){ nav = p[i]; out[i] = nav; prev = p[i]; continue; }
    var amt = mp[dates[i + off]] || 0;
    nav = nav * (p[i] + amt) / prev;
    out[i] = nav;
    prev = p[i];
  }
  e._tr = out;
  return out;
}
function dvDps(e, idx){
  if (dvAnc(e) === 'nav') return null;
  var t = dvTtm(e), i = (idx == null) ? t.length - 1 : idx;
  return t[i] == null ? 0 : t[i];
}
/* nav 锚：价格五年滚动分位价（窗口固定 1217 个交易日 ≈ 五年，每 10 日重算形成阶梯）。
   数据不足五年时 lo 恒为 0，自然退化为「从起点累积」的扩张窗口；
   W 固定而非 min(N,1217)，避免以后刷新追加数据让口径突然从扩张变滚动。 */
function dvNavPx(e){
  if (e._np) return e._np;
  var b = dvBase(e), p = b.p, N = p.length, W = 1217, off = dvOff(e);
  var m = e.p.length, i, j, t;
  var QS = [10, 20, 30, 80, 90], res = {};
  QS.forEach(function(q){ res[q] = new Array(m); });
  for (i = 0; i < N; i += 10){
    var lo = Math.max(0, i - W + 1), arr = [];
    for (j = lo; j <= i; j++){ if (p[j] != null) arr.push(p[j]); }
    var sorted = arr.slice().sort(function(x, y){ return x - y; });
    QS.forEach(function(q){
      var k = sorted.length ? (sorted.length - 1) * q / 100 : 0;
      var l2 = Math.floor(k), h2 = Math.min(l2 + 1, sorted.length - 1);
      var v = sorted.length ? sorted[l2] + (sorted[h2] - sorted[l2]) * (k - l2) : null;
      for (t = Math.max(i, off); t < Math.min(i + 10, N); t++) res[q][t - off] = v;
    });
  }
  e._np = res;
  return res;
}
function dvNp(e, q, idx){
  var a = dvNavPx(e)[q], i = (idx == null) ? a.length - 1 : idx;
  return a[i];
}
/* 年线（MA250）与「年线偏离」：卖点专用尺子。
   价格分位当卖点在单边上涨的标的上会长期亮着（512890 有 79% 的交易日在上方），
   改成「比年线贵多少」的历史分位——趋势里它会来回摆，才分得出「短期过热」和「正常上涨」。
   全部基于五年全量序列计算，再按当前周期切片，切近 1 年时分位不会缩水。 */
function dvMaAll(b){
  if (b._maAll) return b._maAll;
  var p = b.p, N = p.length, out = new Array(N), MA = 250, buf = [], sum = 0, i;
  for (i = 0; i < N; i++){
    if (p[i] != null){ buf.push(p[i]); sum += p[i]; }
    if (buf.length > MA){ sum -= buf.shift(); }
    if (buf.length >= 250 && p[i] != null) out[i] = sum / buf.length;  // 年线要满一年才有意义
  }
  b._maAll = out;
  return out;
}
function dvDevAll(b){
  if (b._devAll) return b._devAll;
  var ma = dvMaAll(b), p = b.p, n = p.length, out = new Array(n), i;
  for (i = 0; i < n; i++){ out[i] = (p[i] != null && ma[i] != null) ? (p[i] / ma[i] - 1) * 100 : null; }
  b._devAll = out;
  return out;
}
function dvDevQAll(b, q){
  b._dqAll = b._dqAll || {};
  if (b._dqAll[q]) return b._dqAll[q];
  var dev = dvDevAll(b), n = dev.length, out = new Array(n), hist = [], i, j, k, l2, h2, v, sorted;
  for (i = 0; i < n; i += 10){
    /* 严格无未来函数：分位只用「块首之前已收盘」的样本。
       旧实现先把块内 10 天全部塞进 hist 再算分位并回填整块，
       等于让块首那天的卖点线看到了未来 9 天。 */
    v = null;
    if (hist.length >= 60){                       // 至少一季度样本，分位才有意义
      sorted = hist.slice().sort(function(x, y){ return x - y; });
      k = (sorted.length - 1) * q / 100;
      l2 = Math.floor(k); h2 = Math.min(l2 + 1, sorted.length - 1);
      v = sorted[l2] + (sorted[h2] - sorted[l2]) * (k - l2);
    }
    for (j = i; j < Math.min(i + 10, n); j++){
      out[j] = v;
      if (dev[j] != null) hist.push(dev[j]);      // 当日收盘之后才成为历史样本
    }
  }
  b._dqAll[q] = out;
  return out;
}
/* 分位 → 对应价格水位：MA250 × (1 + 偏离分位)，返回当前周期索引上的值 */
function dvDevLvl(e, q, idx){
  var b = dvBase(e), off = dvOff(e), m = dvMaAll(b), dq = dvDevQAll(b, q);
  var i = (idx == null) ? e.p.length - 1 : idx;
  var ma = m[i + off], dv = dq[i + off];
  if (ma == null || dv == null) return null;
  return ma * (1 + dv / 100);
}
function dvTarget(e, idx){
  if (dvAnc(e) === 'nav') return dvNp(e, 20, idx);
  return dvDps(e, idx) / (e.build / 100);
}
function dvHeavyP(e, idx){
  if (dvAnc(e) === 'nav') return dvNp(e, 10, idx);
  return dvDps(e, idx) / (e.heavy / 100);
}
/* 卖点一侧改用「年线偏离分位」：P70 警戒 / P80 减半 / P92 清仓（年线未满一年时返回 null，不出信号） */
function dvWarnP(e, idx){ return dvDevLvl(e, 70, idx); }
function dvSellP(e, idx){ return dvDevLvl(e, 80, idx); }
function dvClearP(e, idx){ return dvDevLvl(e, 92, idx); }
/* 触发日：首次站上当日水位；20 个交易日内不重复计（阶梯水位每 10 日重算，微抖不算新信号） */
function dvCross(e, fn, cd){
  var out = [], last = -1e9, i, l, w;
  for (i = 1; i < e.p.length; i++){
    l = fn(e, i); w = fn(e, i - 1);
    if (e.p[i] == null || l == null || e.p[i] < l) continue;
    if (e.p[i - 1] != null && w != null && e.p[i - 1] >= w) continue;
    if (i - last >= (cd == null ? 20 : cd)){ out.push(i); last = i; }
  }
  return out;
}

/* 把每只 ETF 的「门槛 → 买点价」摊开，避免只看图不知道数是怎么来的 */
function renderDvRules(){
  const tb = document.getElementById('dvRuleBody');
  if (!tb) return;
  tb.innerHTML = DIVD.etfs.map(e => {
    const st = dvStats(e), cur = e.p[e.p.length - 1];
    const isNv = dvAnc(e) === 'nav';
    const bp = dvTarget(e), hp = dvHeavyP(e);
    const hit = st.gap <= 0;
    return '<tr><td class="n">' + e.full + '</td>' +
      '<td class="num r">' + (function(){ var t = dvTtm(e); var v = t[t.length - 1]; return (v == null ? 0 : v).toFixed(4); })() + '</td>' +
      '<td class="num r">' + (isNv ? 'P20' : e.build.toFixed(2) + '%') + '</td>' +
      '<td class="num r">' + bp.toFixed(3) + '</td>' +
      '<td class="num r">' + (isNv ? 'P10' : e.heavy.toFixed(2) + '%') + '</td>' +
      '<td class="num r">' + hp.toFixed(3) + '</td>' +
      '<td class="num r">' + cur.toFixed(3) + '</td>' +
      '<td class="num r" style="color:' + (hit ? 'var(--dn)' : 'var(--ink-3)') + '">' +
        (hit ? '已到价' : (st.gap >= 0 ? '+' : '') + st.gap.toFixed(1) + '%') + '</td></tr>';
  }).join('');
}
function dvYield(e, p, idx){
  var dps = dvDps(e, idx);
  return dps == null ? null : dps / p * 100;
}

/* 卖点明细：卖出水位、现价离它多远、过去一年有没有真触发、触发后走势 */
function renderDvSellRules(){
  const tb = document.getElementById('dvSellBody');
  if (!tb) return;
  tb.innerHTML = DIVD.etfs.map(e => {
    const st = dvStats(e);
    const hit = st.distSell <= 0;
    const _cr = dvCross(e, dvSellP, 20), i0 = _cr.length ? _cr[0] : -1;
    let after = '—';
    if (i0 >= 0){
      const ret = (st.last / e.p[i0] - 1) * 100;
      const dd = (+dvPeriod >= 2) ? DIVD.dates[i0].slice(2) : DIVD.dates[i0].slice(5);
      after = (ret >= 0 ? '+' : '') + ret.toFixed(1) + '% <span style="color:var(--ink-3)">(' + dd + ')</span>';
    }
    return '<tr><td class="n">' + e.full + '</td>' +
      '<td class="num r">' + (dvAnc(e) === 'nav' ? '年线偏离P80' : '×' + (e.sellM || 1.18).toFixed(2)) + '</td>' +
      '<td class="num r" style="color:var(--up);font-weight:600">' + st.sellP.toFixed(3) + '</td>' +
      '<td class="num r">' + e.p[e.p.length - 1].toFixed(3) + '</td>' +
      '<td class="num r" style="color:var(--up)">' + (hit ? '已超卖点 ' + st.distSell.toFixed(1) + '%' : '+' + st.distSell.toFixed(1) + '%') + '</td>' +
      '<td class="num r">' + (st.sdays ? st.sdays + ' 天' : '0 天' + (st.wdays ? '（警戒 ' + st.wdays + ' 天）' : '')) + '</td>' +
      '<td class="num r" style="color:' + (i0 >= 0 ? 'var(--dn)' : 'var(--ink-3)') + '">' + after + '</td></tr>';
  }).join('');
}

function dvStats(e){
  // 上市前的空档（159691 从 2023-04-21 才有价格）用 null 占位，统计与作图都要跳过
  const isNav = dvAnc(e) === 'nav';
  const np = isNav ? dvNavPx(e) : null;
  const ttm = isNav ? null : dvTtm(e);
  const nP = e.p.length;
  const onAt = i => {
    if (i < 0 || i >= nP || e.p[i] == null) return false;
    return isNav ? (np[20][i] != null && e.p[i] <= np[20][i])
                 : (ttm[i] != null && ttm[i] >= e.build * e.p[i] / 100);   // 股息率 ≥ build%
  };
  let days = 0, sig = [];
  for (let i = 0; i < nP; i++){
    if (onAt(i)){ days++; if (!onAt(i - 1)) sig.push(i); }
  }
  const ys = isNav ? e.p.map(() => null)
                   : e.p.map((v, i) => (v == null ? null : dvYield(e, v, i)));
  const valid = e.p.filter(v => v != null);
  const last = valid[valid.length - 1];
  const t = dvTarget(e), sp = dvSellP(e), wp = dvWarnP(e), cp = dvClearP(e);
  const spv = sp == null ? last : sp, wpv = wp == null ? last : wp;
  // 阶梯锚下卖点/警戒水位逐日滚动，统计也要按当日水位
  let sdays = 0, wdays = 0, cdays = 0;
  for (let i = 0; i < nP; i++){
    const v = e.p[i];
    if (v == null) continue;
    const spI = dvSellP(e, i), wpI = dvWarnP(e, i), cpI = dvClearP(e, i);
    if (spI != null && v >= spI) sdays++;
    else if (wpI != null && v >= wpI) wdays++;
    if (cpI != null && v >= cpI) cdays++;
  }
  const okY = ys.filter(v => v != null);
  return {
    ys: ys, days: days, sig: sig,
    gap: (last - t) / t * 100,
    sellP: spv, warnP: wpv, clearP: cp, buyP: t,
    distSell: (spv - last) / last * 100,
    sdays: sdays, wdays: wdays, cdays: cdays,
    ymax: okY.length ? Math.max.apply(null, okY) : 0,
    ymin: okY.length ? Math.min.apply(null, okY) : 0,
    rets: (function(){                       // 含分红再投资，否则持有收益被除息系统性压低
      var tr = dvTr(e), q = tr[tr.length - 1];
      return sig.map(i => { const p0 = tr[i + 1] != null ? tr[i + 1] : tr[i]; return (q / p0 - 1) * 100; });
    })(),
    last: last
  };
}

function drawDiv(){
  const host = document.getElementById('dvChart');
  if (!host) return;
  const W = Math.max(420, host.clientWidth || 800), H = 300;
  const L = 46, R = 58, T = 20, B = 30;
  const n = DIVD.dates.length;
  const k = dvTheme();
  const isAll = dvMode === 'all';
  const idxSel = isAll ? -1 : DIVD.etfs.findIndex(e => e.c === dvMode);
  const sel = isAll ? null : DIVD.etfs[idxSel];

  const paths = [], hlines = [], slines = [];
  let yvals = [];

  if (isAll){
    DIVD.etfs.forEach((e, i) => {
      const t = dvTarget(e);
      const vals = e.p.map(v => (v == null ? null : (v - t) / t * 100));
      paths.push({vals: vals, color: k.c[i], width: 2, dash: null, op: 1});
      yvals = yvals.concat(vals.filter(v => v != null));
    });
    // 卖点/警戒水平线只在有「股息率锚」标的时有共同倍数；全部净值分位锚时各只 P80 不同，不画共享线
    const dyE = DIVD.etfs.filter(e => dvAnc(e) === 'dy');
    if (dyE.length){
      const gW = (dyE[0].warnM - 1) * 100, gS = (dyE[0].sellM - 1) * 100;
      yvals.push(gS, gW);
      hlines.push({v: gS, color: k.red, dash: '6 3', label: '卖点 +' + gS.toFixed(0) + '%（股息率锚 ' + dyE.length + ' 只）', op: 1});
      hlines.push({v: gW, color: k.red, dash: '2 4', label: '警戒 +' + gW.toFixed(0) + '%', op: .5});
    }
  } else {
    const isNv = dvAnc(sel) === 'nav';
    // nav 锚没有股息率口径，强制价格轴
    const pv = isNv || dvAxis === 'pv';
    const vals = sel.p.map((v, i) => (v == null ? null : (pv ? v : dvYield(sel, v, i))));
    // 单只模式主线走中性灰，把颜色全部让给买点绿 / 卖点红
    paths.push({vals: vals, color: k.ink2, width: 2.2, dash: null, op: 1});
    yvals = yvals.concat(vals.filter(v => v != null));
    // 价格口径下：买点在下、卖点在上，和常识一致；股息率口径则是反过来（率越高越便宜）
    const pBuy = dvTarget(sel), pHeavy = dvHeavyP(sel), pWarn = dvWarnP(sel), pSell = dvSellP(sel);
    if (pv){
      // TTM / 净值分位锚的水位逐日变化 → 画阶梯线而不是水平线
      [[dvTarget, k.green, '5 4', '买点', 1], [dvHeavyP, k.green, '1 3', '重仓', .55],
       [dvWarnP, k.red, '2 4', '警戒', .5], [dvSellP, k.red, '6 3', '卖点', 1]].forEach(z => {
        const arr = [];
        for (let i = 0; i < n; i++) arr.push(sel.p[i] == null ? null : z[0](sel, i));
        slines.push({vals: arr, color: z[1], dash: z[2], label: z[3] + ' ' +
          (z[0](sel) == null ? '—' : z[0](sel).toFixed(3)), op: z[4]});
        yvals = yvals.concat(arr.filter(v => v != null));
      });
    } else {
      const cvt = p => dvYield(sel, p);
      const lv = p => { const w = cvt(p); return w == null ? '—' : w.toFixed(2) + '%'; };
      yvals.push(cvt(pBuy), cvt(pHeavy), cvt(pWarn), cvt(pSell));
      hlines.push({v: cvt(pBuy),   color: k.green, dash: '5 4', label: '买点 ' + lv(pBuy), op: 1});
      hlines.push({v: cvt(pHeavy), color: k.green, dash: '1 3', label: '重仓 ' + lv(pHeavy), op: .55});
      hlines.push({v: cvt(pWarn),  color: k.red,   dash: '2 4', label: '警戒 ' + lv(pWarn), op: .5});
      hlines.push({v: cvt(pSell),  color: k.red,   dash: '6 3', label: '卖点 ' + lv(pSell), op: 1});
    }
    // 10Y 国债只有近一年的序列，五年视图不画；价格口径下量纲不同，也不画
    if (DIVD.bond && !pv){
      paths.push({vals: DIVD.bond, color: k.ink3, width: 1.3, dash: '3 3', op: .95});
      yvals = yvals.concat(DIVD.bond);
    }
  }

  let lo = Math.min.apply(null, yvals), hi = Math.max.apply(null, yvals);
  const pad = (hi - lo) * .14 || .4;
  lo -= pad; hi += pad;
  if (isAll){ lo = Math.min(lo, -2); hi = Math.max(hi, 2); }
  const steps = [0.01, 0.02, 0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 2.5, 5, 10, 20, 25, 50];
  let stp = steps[steps.length - 1];
  for (const cd of steps){ if ((hi - lo) / cd <= 5.5){ stp = cd; break; } }
  lo = Math.floor(lo / stp) * stp; hi = Math.ceil(hi / stp) * stp;
  const ticks = Math.round((hi - lo) / stp);
  // nav 锚强制价格轴：即使 URL 里带着 ?dva=yv，刻度也不该加 % 后缀
  const priceAxis = !isAll && (dvAnc(sel) === 'nav' || dvAxis === 'pv');
  const tdec = stp >= 1 ? 0 : (stp >= 0.1 ? 1 : (stp >= 0.01 ? 2 : 3));
  const tfmt = v => v.toFixed(tdec) + (priceAxis ? '' : '%');

  const sx = i => L + i * (W - L - R) / (n - 1);
  const sy = v => T + (hi - v) / (hi - lo) * (H - T - B);

  let s = '';
  // 净值分位锚下不再有「共同买点窗口」——绿色区域就是每只自己的达标日，不再叠固定日期带
  if (isAll){
    // 卖点区淡红带只在有「股息率锚」标的时成立（共同倍数 ×1.18）
    const dyE0 = DIVD.etfs.filter(e => dvAnc(e) === 'dy')[0];
    if (dyE0){
      const gS = (dyE0.sellM - 1) * 100;
      const yS = Math.max(T, sy(gS));
      s += '<rect x="' + L + '" y="' + T + '" width="' + (W - L - R) + '" height="' + (yS - T).toFixed(1) +
           '" fill="' + k.redBg + '"/>';
    }
  }
  if (!isAll){
    const st = dvStats(sel);
    const isNv = dvAnc(sel) === 'nav';
    const np20 = isNv ? dvNavPx(sel)[20] : null;
    let run = null;
    for (let i = 0; i < n; i++){
      const on = isNv ? (sel.p[i] != null && np20[i] != null && sel.p[i] <= np20[i])
                      : st.ys[i] >= sel.build;
      if (on && run === null) run = i;
      if ((!on || i === n-1) && run !== null){
        const end = on ? i : i - 1;
        s += '<rect x="' + sx(run).toFixed(1) + '" y="' + T + '" width="' + Math.max(1.5, sx(end) - sx(run)).toFixed(1) +
             '" height="' + (H - T - B) + '" fill="' + k.zone + '"/>';
        run = null;
      }
    }
  }

  for (let j = 0; j <= ticks; j++){
    const v = lo + stp * j, y = sy(v).toFixed(1);
    s += '<line x1="' + L + '" y1="' + y + '" x2="' + (W - R) + '" y2="' + y + '" stroke="' + k.grid + '" stroke-width="1"/>';
    s += '<text x="' + (L - 8) + '" y="' + (parseFloat(y) + 3.5) + '" text-anchor="end" font-size="10.5" fill="' +
         k.ink3 + '" font-family="inherit">' + tfmt(v) + '</text>';
  }

  if (isAll){
    const y0 = sy(0).toFixed(1);
    s += '<line x1="' + L + '" y1="' + y0 + '" x2="' + (W - R) + '" y2="' + y0 + '" stroke="' + k.ink3 +
         '" stroke-width="1.2" stroke-dasharray="2 4"/>';
    s += '<text x="' + (W - R - 6) + '" y="' + (parseFloat(y0) - 6) + '" text-anchor="end" font-size="10.5" fill="' + k.ink3 +
         '" font-family="inherit">买点价</text>';
    // 图注：卖点区说明按锚类型分支
    const dyN = DIVD.etfs.filter(e => dvAnc(e) === 'dy').length;
    s += '<text x="' + (L + 2) + '" y="' + (T - 7) + '" font-size="10" fill="' + k.ink3 + '" font-family="inherit">' +
         (dyN
           ? '红色阴影区 = 卖点区（股息率锚 ' + dyN + ' 只：现价 ≥ 买点价 ×1.18；净值锚卖点为各自 P80）'
           : '0 线 = 各只自己的买点（价格五年 P20）；卖点按年线偏离 P80 各算各的，单只视图看') + '</text>';
  }

  const longSpan = n > 400;
  // 跨年视图标「年/月」，近一年标「月-日」
  const lbl = i => longSpan ? DIVD.dates[i].slice(2, 7).replace('-', '/') : DIVD.dates[i].slice(5);
  const step = Math.ceil(n / (longSpan ? 6 : 7));
  if (longSpan){
    // 年份分界线，让五年的跨度一眼可读
    for (let i = 0; i < n; i++){
      if (DIVD.dates[i].slice(5) === '01-05' || (i > 0 && DIVD.dates[i].slice(0, 4) !== DIVD.dates[i-1].slice(0, 4))){
        s += '<line x1="' + sx(i).toFixed(1) + '" y1="' + T + '" x2="' + sx(i).toFixed(1) + '" y2="' + (H - B) +
             '" stroke="' + k.grid + '" stroke-width="1"/>';
      }
    }
  }
  for (let i = 0; i < n; i += step){
    s += '<text x="' + sx(i).toFixed(1) + '" y="' + (H - 10) + '" text-anchor="middle" font-size="10.5" fill="' +
         k.ink3 + '" font-family="inherit">' + lbl(i) + '</text>';
  }

  hlines.forEach(h => {
    const y = sy(h.v).toFixed(1);
    s += '<line x1="' + L + '" y1="' + y + '" x2="' + (W - R) + '" y2="' + y + '" stroke="' + h.color +
         '" stroke-width="1.5" stroke-dasharray="' + h.dash + '" opacity="' + (h.op || 1) + '"/>';
    // 窄屏时右侧放不下标签，改贴在图内右缘
    const inside = W < 640;
    s += '<text x="' + (inside ? W - R - 6 : W - R + 6) + '" y="' + (parseFloat(y) + 3.5) +
         '" text-anchor="' + (inside ? 'end' : 'start') + '" font-size="10" fill="' +
         h.color + '" font-family="inherit" opacity="' + (h.op || 1) + '">' + h.label + '</text>';
  });

  const usedY = [];
  const placeLabel = (y) => {
    // 标签互相压字时上下推开：同一列里保持 11px 间距
    let ty = y;
    for (let guard = 0; guard < 12; guard++){
      let hit = usedY.find(u => Math.abs(u - ty) < 11);
      if (!hit) break;
      ty = hit + 11;
      if (ty > H - B - 2) ty = y - 11 * (guard + 1);
    }
    usedY.push(ty);
    return ty;
  };
  slines.forEach(h => {
    let d = '', pen = false, lastY = null;
    for (let i = 0; i < n; i++){
      const v = h.vals[i];
      if (v == null){ pen = false; continue; }
      const y = sy(v);
      // 阶梯：先水平到当日 x，再垂直跳到新水位，肉眼能读出「调仓日」
      d += (pen ? 'H' + sx(i).toFixed(1) + ' V' : 'M' + sx(i).toFixed(1) + ' ') + y.toFixed(1) + ' ';
      pen = true; lastY = y;
    }
    s += '<path d="' + d + '" fill="none" stroke="' + h.color + '" stroke-width="1.5" stroke-dasharray="' +
         h.dash + '" opacity="' + (h.op || 1) + '"/>';
    if (lastY != null){
      const inside = W < 640;
      const ly = placeLabel(lastY + 3.5);
      // 标签被推开时画一小段引线，避免读者看错对应关系
      if (Math.abs(ly - (lastY + 3.5)) > 0.6){
        s += '<line x1="' + (W - R - 2) + '" y1="' + (lastY + 3.5).toFixed(1) + '" x2="' + (W - R + 4) +
             '" y2="' + (ly - 3).toFixed(1) + '" stroke="' + h.color + '" stroke-width="1" opacity="' + (h.op || .6) + '"/>';
      }
      s += '<text x="' + (inside ? W - R - 6 : W - R + 6) + '" y="' + ly.toFixed(1) +
           '" text-anchor="' + (inside ? 'end' : 'start') + '" font-size="10" fill="' + h.color +
           '" font-family="inherit" opacity="' + (h.op || 1) + '">' + h.label + '</text>';
    }
  });

  paths.forEach(p => {
    let d = '', pen = false;
    for (let i = 0; i < n; i++){
      const v = p.vals[i];
      if (v == null){ pen = false; continue; }   // 上市前空档：断开而不是连一条直线
      d += (pen ? 'L' : 'M') + sx(i).toFixed(1) + ' ' + sy(v).toFixed(1) + ' ';
      pen = true;
    }
    s += '<path d="' + d + '" fill="none" stroke="' + p.color + '" stroke-width="' + p.width +
         '" stroke-linejoin="round" stroke-linecap="round" opacity="' + p.op + '"' +
         (p.dash ? ' stroke-dasharray="' + p.dash + '"' : '') + '/>';
    if (p.vals[n-1] != null){
      s += '<circle cx="' + sx(n-1).toFixed(1) + '" cy="' + sy(p.vals[n-1]).toFixed(1) +
           '" r="3" fill="' + p.color + '"/>';
    }
  });

  if (!isAll){
    const st = dvStats(sel);
    // 纵轴口径：价格视图直接用价格，股息率视图用股息率（nav 锚强制价格轴）
    const vy = i => (dvAnc(sel) === 'nav' || dvAxis === 'pv') ? sel.p[i] : st.ys[i];
    st.sig.forEach(i => {
      s += '<circle cx="' + sx(i).toFixed(1) + '" cy="' + sy(vy(i)).toFixed(1) +
           '" r="4.5" fill="none" stroke="' + k.green + '" stroke-width="2"/>';
    });
    // 警戒/卖点区间直接把线段变色：逐日打点在连续 100+ 天时会连成一条假「第二根线」
    // 阶梯锚下用当日水位判定（nav：P30/P80 逐日滚动；dy：TTM 滚动）
    [[dvWarnP, k.red, 2.4, .4], [dvSellP, k.red, 3, 1]].forEach(z => {
      let d = '', pen = false;
      for (let i = 0; i < n; i++){
        const lvl = z[0](sel, i);
        const inZ = sel.p[i] != null && lvl != null && sel.p[i] >= lvl;
        if (inZ){
          d += (pen ? 'L' : 'M') + sx(i).toFixed(1) + ' ' + sy(vy(i)).toFixed(1) + ' ';
          pen = true;
        } else pen = false;
      }
      if (d) s += '<path d="' + d + '" fill="none" stroke="' + z[1] + '" stroke-width="' + z[2] +
           '" stroke-opacity="' + z[3] + '" stroke-linejoin="round" stroke-linecap="round"/>';
    });
    // 每段卖点区的首日画红色圆环＝触发日；每段警戒区首日画淡红圆环（20 日冷却，避免水位微抖重复报）
    [[dvSellP, k.red, 1], [dvWarnP, k.red, .5]].forEach(z => {
      dvCross(sel, z[0], 20).forEach(i => {
        s += '<circle cx="' + sx(i).toFixed(1) + '" cy="' + sy(vy(i)).toFixed(1) +
             '" r="4.5" fill="none" stroke="' + z[1] + '" stroke-opacity="' + z[2] + '" stroke-width="2"/>';
      });
    });
  }

  s += '<g id="dvHover"></g>';
  host.querySelectorAll('svg').forEach(el => el.remove());
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', W); svg.setAttribute('height', H);
  svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
  svg.style.fontFamily = 'inherit';
  svg.innerHTML = s;
  host.appendChild(svg);

  dvChrome(k, isAll, idxSel, sel);
  dvBind(host, W, H, L, R, T, B, n, sx, sy, k, isAll, sel, idxSel);
}

function dvChrome(k, isAll, idxSel, sel){
  const tabs = [{c: 'all', n: '全部对比'}].concat(DIVD.etfs.map(e => ({c: e.c, n: e.full})));
  document.getElementById('dvTabs').innerHTML = tabs.map((t, i) => {
    const on = t.c === dvMode;
    const sw = i === 0 ? '' : '<span style="display:inline-block;width:7px;height:7px;border-radius:2px;background:' +
      k.c[i-1] + ';margin-right:5px;vertical-align:1px"></span>';
    return '<button class="dv-tab' + (on ? ' on' : '') + '" data-m="' + t.c + '">' + sw + t.n + '</button>';
  }).join('');
  document.querySelectorAll('.dv-tab').forEach(b => {
    b.onclick = () => { dvMode = b.dataset.m; try { localStorage.setItem('dvMode', dvMode); } catch(e){} drawDiv(); renderBtCmp(); };
  });

  document.getElementById('dvSide').innerHTML = DIVD.etfs.map((e, i) => {
    const st = dvStats(e);
    const hit = st.gap <= 0;
    const sellHit = st.distSell <= 0;
    const isNv = dvAnc(e) === 'nav';
    return '<div class="dv-row' + (dvMode === e.c ? ' on' : '') + '" data-m="' + e.c + '" title="' +
      (isNv ? '买点(价格P20) ' + dvTarget(e).toFixed(3) + '｜卖点(年线偏离P80) ' + st.sellP.toFixed(3)
            : '买点 ' + dvTarget(e).toFixed(3) + '｜卖点 ' + st.sellP.toFixed(3) + '（= 买点 ×' +
              (e.sellM || 1.18).toFixed(2) + '，股息率约 ' +
              (dvYield(e, st.sellP) == null ? '—' : dvYield(e, st.sellP).toFixed(2)) + '%）') + '">' +
      '<span class="sw" style="background:' + k.c[i] + '"></span>' +
      '<span class="nm">' + e.n + '</span>' +
      '<span class="gp' + (hit ? ' hit' : '') + '">' + (hit ? '已到价' : '+' + st.gap.toFixed(1) + '%') +
      '<b class="' + (sellHit ? 'sell' : '') + '">距卖点 ' + (sellHit ? '' : '+') + st.distSell.toFixed(1) + '%</b></span>' +
      '</div>';
  }).join('');
  document.querySelectorAll('.dv-row').forEach(r => {
    r.onclick = () => { dvMode = r.dataset.m; drawDiv(); renderBtCmp(); };
  });

  const cap = document.getElementById('dvCap');
  const per = DVPER[dvPeriod] || '五年';
  const nd = DIVD.dates.length;
  const dm = v => (v >= 0 ? '+' : '') + v.toFixed(1) + '%';
  if (isAll){
    const rows = DIVD.etfs.map(e => ({e: e, st: dvStats(e)}));
    const sigTotal = rows.reduce((a, r) => a + r.st.sig.length, 0);
    const hitL = rows.filter(r => r.st.sdays > 0);
    const detail = hitL.map(r => {
      const _cr = dvCross(r.e, dvSellP, 20), i = _cr.length ? _cr[0] : -1;
      return r.e.n + '（' + DIVD.dates[i].slice(2) + ' 触发、连续 ' + r.st.sdays + ' 天，至今 ' + dm((r.st.last / r.e.p[i] - 1) * 100) + '）';
    });
    const best = rows.slice().sort((a, b) => b.st.sig.length - a.st.sig.length)[0];
    // 信号真实分布区间：不要用 1 年/5 年的固定说法去描述 2/3 年
    const sigDs = [];
    rows.forEach(r => r.st.sig.forEach(i => { if (DIVD.dates[i]) sigDs.push(DIVD.dates[i]); }));
    sigDs.sort();
    const fM = d => d.slice(0, 4) + ' 年 ' + (+d.slice(5, 7)) + ' 月';
    const spanTxt = sigDs.length
      ? '信号从 ' + fM(sigDs[0]) + ' 一直到 ' + fM(sigDs[sigDs.length - 1]) + '，'
      : '这段区间没有信号，';
    cap.innerHTML = '0 线以下＝买点区（价格跌破各只自己的买点价 P20）。' + per + ' ' + nd + ' 个交易日，' + DIVD.etfs.length + ' 只合计 <b>' +
      sigTotal + ' 次</b>买点信号，信号最多的是 <b>' + best.e.n + '（' + best.st.sig.length + ' 次）</b>——' +
      (dvPeriod === '5'
        ? '信号集中在 2022 年那轮下跌和 2024 年初，都是板块跌出五年低位的阶段；2024 年下半年起板块一路上行，五只陆续越过各自的卖点线，买点信号消失。'
        : (dvPeriod === '1'
          ? '近一年板块整体在五年高位运行，五只大部分时间都在买点上方，只有局部回踩 P20 时才有信号。'
          : spanTxt + '多在门槛附近反复摩擦、单次空间不大。')) +
      '卖出方向：<b style="color:var(--up)">各自看年线偏离 P80，站上即卖点区</b>——' +
      (hitL.length
        ? per + '有 <b>' + hitL.length + ' 只</b>真触发：' + detail.join('、') + '。'
        : per + DIVD.etfs.length + ' 只都没触发。');
    document.getElementById('dvinfo').textContent = per + ' · ' + nd + ' 个交易日 · 截至 ' +
      btModDate('div') + ' · 单位：距买点偏离度（0 线＝各只 P20 买点价）';
  } else {
    const st = dvStats(sel);
    const isNv = dvAnc(sel) === 'nav';
    const avg = st.rets.length ? (st.rets.reduce((a, b) => a + b, 0) / st.rets.length) : null;
    const win = st.rets.length ? st.rets.filter(r => r > 0).length / st.rets.length * 100 : null;
    const pct = st.days / (nd - (sel.from || 0)) * 100;
    if (isNv){
      const validP = sel.p.filter(v => v != null);
      cap.innerHTML = '<b>' + sel.full + '</b> · 买点＝<b>价格五年 P20</b>（重仓 P10）｜卖点＝<b>年线偏离 P80</b>（清仓 P92）' +
        ' · ' + per + '达标 <b>' + st.days + ' 天</b>（' + (pct < 10 ? pct.toFixed(1) : pct.toFixed(0)) + '% 的交易日）' +
        ' · 买点信号 <b>' + st.sig.length + ' 次</b>' +
        (avg === null ? ' · <b>区间内未触发</b>' : ' · 信号次日买入持有至今平均（含分红）<b>' + dm(avg) + '</b>（胜率 ' + win.toFixed(0) + '%' +
          (st.rets.length === 1 ? '，仅 1 次样本' : '，各信号持有期高度重叠、非独立样本') + '）') +
        ' · 价格区间 ' + Math.min.apply(null, validP).toFixed(3) + '–' + Math.max.apply(null, validP).toFixed(3) +
        '<br><b style="color:var(--up)">卖点 ' + st.sellP.toFixed(3) + '（年线偏离 P80）</b>' +
        ' · ' + (st.distSell >= 0 ? '还需涨 <b style="color:var(--up)">+' + st.distSell.toFixed(1) + '%</b>'
                                 : '已超卖点 <b style="color:var(--up)">' + st.distSell.toFixed(1) + '%</b>') +
        ' · ' + per + '进卖点 <b>' + st.sdays + ' 天</b> · 警戒区（年线偏离 P70~P80） <b>' + st.wdays + ' 天</b>' +
        '<br><span style="color:var(--ink-3)">绿色底色 = 本只自己的达标区（价格 ≤ 当日 P20 买点线）；两条阶梯线各每 10 个交易日重算，只用当日之前的历史样本；上市首年年线不足 250 天，那段时间没有卖点线；这一组全部按净值分位定锚，所以纵轴只有价格、没有股息率（早期「股息率 ≥ 4.5%」的买点因分红假事件已弃用）</span>';
    } else {
      cap.innerHTML = '<b>' + sel.full + '</b> · 建仓门槛 ' + sel.build + '% / 重仓 ' + sel.heavy + '%' +
        ' · ' + per + '达标 <b>' + st.days + ' 天</b>（' + (pct < 10 ? pct.toFixed(1) : pct.toFixed(0)) + '% 的交易日）' +
        ' · 买点信号 <b>' + st.sig.length + ' 次</b>' +
        (avg === null ? ' · <b>区间内未触发</b>' : ' · 信号次日买入持有至今平均（含分红）<b>' + dm(avg) + '</b>（胜率 ' + win.toFixed(0) + '%' +
          (st.rets.length === 1 ? '，仅 1 次样本' : '，各信号持有期高度重叠、非独立样本') + '）') +
        ' · 股息率区间 ' + st.ymin.toFixed(2) + '%–' + st.ymax.toFixed(2) + '%' +
        '<br><b style="color:var(--up)">卖点 ' + st.sellP.toFixed(3) + '（买点 ×' + (sel.sellM || 1.18).toFixed(2) +
        '，对应股息率 ' + (dvYield(sel, st.sellP) == null ? '—' : dvYield(sel, st.sellP).toFixed(2)) + '%）</b>' +
        ' · ' + (st.distSell >= 0 ? '还需涨 <b style="color:var(--up)">+' + st.distSell.toFixed(1) + '%</b>'
                                 : '已超卖点 <b style="color:var(--up)">' + st.distSell.toFixed(1) + '%</b>') +
        ' · ' + per + '进卖点 <b>' + st.sdays + ' 天</b> · 警戒区（×1.10~×1.18 之间） <b>' + st.wdays + ' 天</b>' +
        '<br><span style="color:var(--ink-3)">绿色底色 = 本只自己的达标区（股息率 ≥ ' + sel.build + '%）；阶梯线随 TTM 分红滚动</span>';
    }
    // 卖出信号：站上当日卖点水位，20 交易日冷却
    const sellSig = dvCross(sel, dvSellP, 20);
    cap.innerHTML += execBtHtml({n: nd, c: dvTr(sel), b: st.sig, s: sellSig,
      trNote: '净值含分红再投资（按公告派现）· 价格线仍为实际市价'}, sel.n);
    document.getElementById('dvinfo').textContent = per + ' · ' + nd + ' 个交易日 · 截至 ' +
      btModDate('div') + ' · ' +
      (isNv ? '单位：价格（元）· 买点＝价格分位、卖点＝年线偏离，阶梯线随窗口滚动'
            : (dvAxis === 'pv' ? '单位：价格（元）· 买点在下、卖点在上（阶梯线随 TTM 分红变化）'
                               : '单位：股息率 % · 数值越高＝价格越便宜'));
  }
  document.querySelectorAll('#dvPer button').forEach(b => {
    b.classList.toggle('on', b.dataset.p === dvPeriod);
    b.onclick = () => dvSetPeriod(b.dataset.p);
  });
  // 纵轴口径只对「股息率锚」的单只标的成立：全部对比按距买点偏离度作图，
  // 净值分位锚没有股息率序列。以前这里留两个 disabled 按钮（点不动、也没有
  // 提示），看上去像坏了；改成不显示按钮、直接写一句为什么。
  const axBox = document.getElementById('dvAx');
  const axNote = document.getElementById('dvAxNote');
  const hasDy = DIVD.etfs.some(e => dvAnc(e) !== 'nav');
  const axisUsable = hasDy && !isAll && dvAnc(sel) !== 'nav';
  if (axBox) axBox.style.display = axisUsable ? '' : 'none';
  if (axNote){
    // 全部对比时左边的 dvinfo 已经写了「单位：距买点偏离度」，只有「本来能切、这里却切不了」
    // 那种情形才需要补一句，其余不啰嗦
    const showNote = !axisUsable && (isAll ? hasDy : true);
    axNote.style.display = showNote ? '' : 'none';
    if (showNote){
      if (isAll){
        axNote.innerHTML = '全部对比只能看偏离度';
        axNote.title = '「全部对比」把五只画在同一根轴上，用的是「距各自买点还差多少 %」（0 线＝各只自己的 P20 买点价）。这种比法跟股息率不是一回事，所以这里没有价格/股息率可切。';
      } else {
        axNote.innerHTML = '纵轴只有价格';
        axNote.title = '这一组五只都按价格算便宜还是贵（价格五年分位、年线偏离），没有「股息率」这条曲线，所以切不过去。原因是分红数据不可靠：2024-10-09、2025-04-07 有多只同日跳变的假事件，除息日算出来的 TTM 还会出尖刺。分红金额本身仍在上表「TTM 分红」列里，可以看。';
      }
    }
  }
  document.querySelectorAll('#dvAx button').forEach(b => {
    b.classList.toggle('on', dvAxis === b.dataset.a);
    b.onclick = () => { dvAxis = b.dataset.a; try { localStorage.setItem('dvAxis', dvAxis); } catch(e){} drawDiv(); };
  });
}

/* 5 年 / 1 年切换：数据只剩末尾 242 日时，所有统计都会自动按当前视图重算 */
function dvSetPeriod(p){
  dvPeriod = p;
  try { localStorage.setItem('dvPer', p); } catch(e){}
  DIVD = p === '1' ? DV1 : (p === '2' ? DV2 : (p === '3' ? DV3 : DV5));
  drawDiv();
  renderDvRules();
  renderDvSellRules();
}

function dvBind(host, W, H, L, R, T, B, n, sx, sy, k, isAll, sel, idxSel){
  const tip = document.getElementById('dvTip');
  const hov = document.getElementById('dvHover');
  const wrap = host;

  function show(clientX){
    const rect = wrap.getBoundingClientRect();
    const px = clientX - rect.left;
    let i = Math.round((px - L) / ((W - L - R) / (n - 1)));
    i = Math.max(0, Math.min(n - 1, i));
    const x = sx(i).toFixed(1);
    let g = '<line x1="' + x + '" y1="' + T + '" x2="' + x + '" y2="' + (H - B) + '" stroke="' + k.ink3 +
            '" stroke-width="1" stroke-dasharray="2 3" opacity=".75"/>';
    let html = '<div class="h">' + DIVD.dates[i] + '</div>';

    if (isAll){
      DIVD.etfs.forEach((e, j) => {
        const t = dvTarget(e), pv = e.p[i];
        if (pv == null){
          html += '<div class="r"><i><span style="display:inline-block;width:6px;height:6px;border-radius:2px;background:' +
            k.c[j] + ';margin-right:5px"></span>' + e.n + '</i><span style="color:' + k.ink3 + '">未上市</span></div>';
          return;
        }
        const gap = (pv - t) / t * 100;
        g += '<circle cx="' + x + '" cy="' + sy(gap).toFixed(1) + '" r="3.2" fill="' + k.c[j] + '"/>';
        html += '<div class="r"><i><span style="display:inline-block;width:6px;height:6px;border-radius:2px;background:' +
          k.c[j] + ';margin-right:5px"></span>' + e.n + '</i><span>' + (gap >= 0 ? '+' : '') + gap.toFixed(1) + '%</span></div>';
      });
      const live = DIVD.etfs.filter(e => e.p[i] != null);
      const below = live.filter(e => e.p[i] <= dvTarget(e)).length;
      let closest = null;
      live.forEach(e => {
        const d = (dvSellP(e) - e.p[i]) / e.p[i] * 100;
        if (!closest || d < closest.d) closest = {n: e.n, d: d};
      });
      html += '<div class="r" style="margin-top:4px;border-top:1px solid ' + k.line + ';padding-top:4px"><i>状态</i><span>' +
        (below ? '买点区内 ' + below + ' 只' : '全部在买点上方') + '</span></div>';
      if (closest) html += '<div class="r"><i>距卖点最近</i><span style="color:' + k.red + '">' + closest.n + ' +' +
        (closest.d >= 0 ? '' : '') + closest.d.toFixed(1) + '%</span></div>';
    } else {
      if (sel.p[i] == null){ tip.innerHTML = '<div class="h">' + DIVD.dates[i] + '</div><div class="r"><i>未上市</i><span>—</span></div>'; tip.style.opacity = 1; return; }
      const isNv = dvAnc(sel) === 'nav';
      const y = isNv ? null : dvYield(sel, sel.p[i], i);
      const b = (!isNv && DIVD.bond && dvAxis !== 'pv') ? DIVD.bond[i] : null;
      const st = dvStats(sel);
      const cv = (isNv || dvAxis === 'pv') ? sel.p[i] : y;
      g += '<circle cx="' + x + '" cy="' + sy(cv).toFixed(1) + '" r="3.6" fill="' + k.ink2 + '" stroke="' + k.card + '" stroke-width="1.5"/>';
      // 当日阶梯水位（随 TTM 分红 / 净值窗口逐日变化）
      const bBuy = dvTarget(sel, i), bHeavy = dvHeavyP(sel, i);
      const sSell = dvSellP(sel, i), sWarn = dvWarnP(sel, i);
      const tag = (sSell != null && sel.p[i] >= sSell) ? '卖点区 · 减半仓'
        : ((sWarn != null && sel.p[i] >= sWarn) ? '警戒区 · 不加仓'
        : (isNv ? (bHeavy != null && sel.p[i] <= bHeavy ? '重仓区' : (bBuy != null && sel.p[i] <= bBuy ? '建仓区' : '等待'))
                : (y >= sel.heavy ? '重仓区' : (y >= sel.build ? '建仓区' : '等待'))));
      const tagColor = (sWarn != null && sel.p[i] >= sWarn) ? k.red
        : ((isNv ? (bBuy != null && sel.p[i] <= bBuy) : y >= sel.build) ? k.green : k.ink);
      html += '<div class="r"><i>价格</i><span>' + sel.p[i].toFixed(3) + '</span></div>' +
        (isNv
          ? '<div class="r"><i>净值分位</i><span>' + (function(){
              const np = dvNavPx(sel), P = np[20][i];
              return P == null ? '—' : ('买点 P20＝' + P.toFixed(3));
            })() + '</span></div>'
          : '<div class="r"><i>股息率</i><span>' + y.toFixed(2) + '%</span></div>') +
        '<div class="r"><i>买点</i><span>' + (bBuy == null ? '—' : bBuy.toFixed(3)) + (isNv ? '（P20）' : '') + '</span></div>' +
        (b == null ? '' : '<div class="r"><i>10Y 国债</i><span>' + b.toFixed(2) + '%</span></div>' +
          '<div class="r"><i>股债利差</i><span>' + (y - b).toFixed(2) + 'pp</span></div>') +
        '<div class="r"><i>卖点</i><span style="color:' + k.red + '">' + (sSell == null ? '—' : sSell.toFixed(3)) +
          (isNv ? '（年线偏离P80）' : '（×' + (sel.sellM || 1.18).toFixed(2) + '）') + '</span></div>' +
        '<div class="r"><i>距卖点</i><span style="color:' + k.red + '">' +
          (sSell == null ? '—' : '+' + ((sSell - sel.p[i]) / sel.p[i] * 100).toFixed(1) + '%') + '</span></div>' +
        '<div class="r" style="margin-top:4px;border-top:1px solid ' + k.line + ';padding-top:4px"><i>判定</i><span style="color:' + tagColor + '">' + tag + '</span></div>';
    }

    hov.innerHTML = g;
    tip.innerHTML = html;
    tip.style.opacity = 1;
    const tw = tip.offsetWidth || 160;
    let left = px + 14;
    if (left + tw > wrap.clientWidth - 4) left = px - tw - 14;
    tip.style.left = Math.max(4, left) + 'px';
    tip.style.top = '14px';
  }

  wrap.onmousemove = e => show(e.clientX);
  wrap.onmouseleave = () => {
    tip.style.opacity = 0;
    if (hov) hov.innerHTML = '';
  };
}

let dvTimer = null;
let bkTimer = null;
let kcTimer = null;
let htTimer = null;
let cyTimer = null;   // 少了这行，resize 一触发就在 clearTimeout(cyTimer) 处抛 ReferenceError
window.addEventListener('resize', () => {
  clearTimeout(dvTimer);
  dvTimer = setTimeout(drawDiv, 120);
  clearTimeout(cyTimer);
  cyTimer = setTimeout(drawCy, 120);
  clearTimeout(bkTimer);
  bkTimer = setTimeout(drawBank, 120);
  clearTimeout(kcTimer);
  kcTimer = setTimeout(drawKc, 120);
  clearTimeout(htTimer);
  htTimer = setTimeout(drawHt, 120);
  clearTimeout(etfTimer);
  etfTimer = setTimeout(function(){
    var ep = document.getElementById('bt-etf');
    if (ep && !ep.hidden) drawEtf();
  }, 120);
});



/* ── 创业板指 买卖点回测：估值 / 情绪 / 趋势 三指标 ── */
var cyPeriod = '5';
var CYN = {'0': '成立以来', '5': '五年', '3': '近三年', '2': '近两年', '1': '近一年'};
var CYY = {'5': 5, '3': 3, '2': 2, '1': 1};

/* 周期切换只切视图：分位仍按完整历史算，所以 1 年视图里「便宜/贵」的口径和 5 年一致 */
function cyView(){
  var N = CYB.d.length, st = 0;
  var y = CYY[cyPeriod];
  if (y){
    var dt = new Date(CYB.d[N-1] + 'T00:00:00Z');
    dt.setUTCFullYear(dt.getUTCFullYear() - y);
    var from = dt.toISOString().slice(0, 10);
    while (st < N && CYB.d[st] < from) st++;
  }
  var M = N - st;
  function sl(a){ return a.slice(st); }
  return {
    st: st, n: M,
    d: sl(CYB.d), c: sl(CYB.c), pe: sl(CYB.pe), pp: sl(CYB.pp), tp: sl(CYB.tp),
    dev: sl(CYB.dev), ex: sl(CYB.ex),
    b: CYB.b.filter(function(i){ return i >= st; }).map(function(i){ return i - st; }),
    s: CYB.s.filter(function(i){ return i >= st; }).map(function(i){ return i - st; })
  };
}

function cySetPeriod(p){
  cyPeriod = p;
  try { localStorage.setItem('cyPer', p); } catch(e){}
  document.querySelectorAll('#cyPer button').forEach(function(b){
    b.classList.toggle('on', b.getAttribute('data-p') === p);
    b.onclick = function(){ cySetPeriod(b.getAttribute('data-p')); };
  });
  drawCy();
}
function cyTheme(){
  var dark = document.documentElement.getAttribute('data-theme') === 'dark';
  return {
    dark: dark,
    ink:  dark ? '#e9ebf1' : '#111318',
    ink2: dark ? '#a4abb9' : '#555c6a',
    ink3: dark ? '#9aa2b1' : '#6b7280',
    card: dark ? '#15181f' : '#ffffff',
    line: dark ? '#262b35' : '#e7e9ef',
    grid: dark ? 'rgba(255,255,255,.07)' : 'rgba(17,24,39,.06)',
    green: dark ? '#2eb37b' : '#0f9d58',
    greenBg: dark ? 'rgba(46,179,123,.11)' : 'rgba(15,157,88,.07)',
    red: dark ? '#f0616b' : '#d9363e',
    redBg: dark ? 'rgba(240,97,107,.11)' : 'rgba(217,54,62,.07)',
    amber: dark ? '#e0a33a' : '#b8791a',
    amberBg: dark ? 'rgba(224,163,58,.14)' : 'rgba(184,121,26,.09)',
    // 无数据区（斜纹）—— 用来交代「这段为什么没有买卖点」，不是装饰
    nodata: dark ? 'rgba(255,255,255,.075)' : 'rgba(17,24,39,.075)',
    nodataLine: dark ? 'rgba(255,255,255,.22)' : 'rgba(17,24,39,.2)'
  };
}

function cyHitBuy(i){ return CYB.b.indexOf(i) >= 0; }
function cyHitSell(i){ return CYB.s.indexOf(i) >= 0; }

function drawCy(){
  var host = document.getElementById('cyChart');
  if (!host || typeof CYB === 'undefined') return;
  document.querySelectorAll('#cyPer button').forEach(function(b){
    b.classList.toggle('on', b.getAttribute('data-p') === cyPeriod);
    b.onclick = function(){ cySetPeriod(b.getAttribute('data-p')); };
  });
  var W = Math.max(420, host.clientWidth || 860), H = 384;
  var L = 56, R = 62, T = 16;
  var yT = T, yB = 246, y2T = 288, y2B = 352;
  var V = cyView(), n = V.n, k = cyTheme();
  var sx = function(i){ return L + i * (W - L - R) / (n - 1); };

  var lo = Math.min.apply(null, V.c), hi = Math.max.apply(null, V.c);
  var span = hi - lo, stp = Math.pow(10, Math.floor(Math.log10(span / 4)));
  var cand = [1, 2, 2.5, 5, 10].map(function(m){ return m * stp; });
  for (var ci = 0; ci < cand.length; ci++){ if (span / cand[ci] <= 6){ stp = cand[ci]; break; } }
  lo = Math.floor(lo / stp) * stp; hi = Math.ceil(hi / stp) * stp;
  var sy = function(v){ return yB - (v - lo) / (hi - lo) * (yB - yT); };
  var sy2 = function(v){ return y2B - v / 100 * (y2B - y2T); };

  var s = '';
  var ticks = Math.round((hi - lo) / stp);
  for (var j = 0; j <= ticks; j++){
    var v = lo + stp * j, y = sy(v).toFixed(1);
    s += '<line x1="' + L + '" y1="' + y + '" x2="' + (W - R) + '" y2="' + y + '" stroke="' + k.grid + '"/>';
    s += '<text x="' + (L - 8) + '" y="' + (parseFloat(y) + 3.5) + '" text-anchor="end" font-size="10.5" fill="' +
         k.ink3 + '" font-family="inherit">' + v.toFixed(0) + '</text>';
  }

  // 无估值分位区：PE 数据只能追到 2016-11，分位又要满 5 年窗口 → 2021-11 之前算不出分位，
  // 于是那十年不可能有信号。用斜纹把「数据边界」画出来，别让空白看着像漏画。
  var p0 = 0;
  while (p0 < n && V.pp[p0] == null) p0++;
  var gx = p0 < n ? sx(p0) : L;
  if (p0 > 0 && gx - L > 60){
    s += '<defs><pattern id="cyNoData" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">' +
         '<line x1="0" y1="0" x2="0" y2="7" stroke="' + k.nodata + '" stroke-width="1.4"/></pattern></defs>';
    s += '<rect x="' + L + '" y="' + yT + '" width="' + (gx - L).toFixed(1) + '" height="' + (yB - yT) + '" fill="url(#cyNoData)"/>';
    s += '<rect x="' + L + '" y="' + y2T + '" width="' + (gx - L).toFixed(1) + '" height="' + (y2B - y2T) + '" fill="url(#cyNoData)"/>';
    s += '<line x1="' + gx.toFixed(1) + '" y1="' + yT + '" x2="' + gx.toFixed(1) + '" y2="' + y2B +
         '" stroke="' + k.nodataLine + '" stroke-width="1" stroke-dasharray="4 4"/>';
    var cx = ((L + gx) / 2).toFixed(1);
    // 文字放副图空白处，避开主图价格线
    s += '<text x="' + cx + '" y="' + ((y2T + y2B) / 2 - 2) + '" text-anchor="middle" font-size="11.5" fill="' +
         k.ink3 + '" font-family="inherit">无 PE 分位数据 · 不出信号</text>';
    s += '<text x="' + cx + '" y="' + ((y2T + y2B) / 2 + 15) + '" text-anchor="middle" font-size="10" fill="' +
         k.ink3 + '" font-family="inherit">' + V.d[0].slice(0, 7).replace('-', '/') + ' → ' +
         V.d[p0].slice(0, 7).replace('-', '/') + '（分位需满 5 年）</text>';
  }

  // 副图：估值分位 0~100，便宜区绿底、昂贵区红底
  // PE 只有 2016-11 起、且要满 5 年窗口才认分位，所以底色带只从第一个有效分位那天开始画
  var bgX = p0 < n ? sx(p0) : (W - R), bgW = (W - R) - bgX;
  s += '<rect x="' + bgX.toFixed(1) + '" y="' + sy2(25).toFixed(1) + '" width="' + bgW.toFixed(1) + '" height="' +
       (y2B - sy2(25)).toFixed(1) + '" fill="' + k.greenBg + '"/>';
  s += '<rect x="' + bgX.toFixed(1) + '" y="' + y2T + '" width="' + bgW.toFixed(1) + '" height="' +
       (sy2(85) - y2T).toFixed(1) + '" fill="' + k.redBg + '"/>';
  [0, 50, 100].forEach(function(g){
    var y = sy2(g).toFixed(1);
    s += '<line x1="' + L + '" y1="' + y + '" x2="' + (W - R) + '" y2="' + y + '" stroke="' + k.grid + '"/>';
    s += '<text x="' + (L - 8) + '" y="' + (parseFloat(y) + 3.5) + '" text-anchor="end" font-size="10" fill="' +
         k.ink3 + '" font-family="inherit">' + g + '%</text>';
  });
  s += '<text x="' + (L + 3) + '" y="' + (y2T - 6) + '" font-size="10" fill="' + k.ink3 + '" font-family="inherit">估值分位（PE-TTM 五年排名）</text>';

  // x 轴日期
  var longSpan = n > 400;
  var step = Math.ceil(n / 7);
  for (var i = 0; i < n; i += step){
    var lb = longSpan ? V.d[i].slice(2, 7).replace('-', '/') : V.d[i].slice(5);
    s += '<text x="' + sx(i).toFixed(1) + '" y="' + (H - 12) + '" text-anchor="middle" font-size="10.5" fill="' +
         k.ink3 + '" font-family="inherit">' + lb + '</text>';
  }

  // 价格线
  var d1 = '';
  for (var a = 0; a < n; a++){ d1 += (a ? 'L' : 'M') + sx(a).toFixed(1) + ' ' + sy(V.c[a]).toFixed(1) + ' '; }
  s += '<path d="' + d1 + '" fill="none" stroke="' + k.ink2 + '" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"/>';

  // 斜纹区里的历史高点只做事实标注（当年没有估值数据，规则判不了），不是买卖信号
  if (cyPeriod === '0' && p0 > 2){
    var hq = 0, hi2 = 0;
    for (var q = 0; q < p0; q++){ if (V.c[q] > hq){ hq = V.c[q]; hi2 = q; } }
    s += '<circle cx="' + sx(hi2).toFixed(1) + '" cy="' + sy(hq).toFixed(1) + '" r="3" fill="none" stroke="' +
         k.nodataLine + '" stroke-width="1.4"/>';
    s += '<text x="' + (sx(hi2) + 8).toFixed(1) + '" y="' + (sy(hq) - 8).toFixed(1) + '" font-size="10" fill="' +
         k.ink3 + '" font-family="inherit">' + V.d[hi2].slice(0, 7) + ' 高点 ' + hq.toFixed(0) + '（无估值数据）</text>';
  }

  // 估值分位线（空值处断笔）
  var d2 = '', pen2 = false;
  for (var b = 0; b < n; b++){
    if (V.pp[b] == null){ pen2 = false; continue; }
    d2 += (pen2 ? 'L' : 'M') + sx(b).toFixed(1) + ' ' + sy2(V.pp[b]).toFixed(1) + ' ';
    pen2 = true;
  }
  if (d2) s += '<path d="' + d2 + '" fill="none" stroke="' + k.ink3 + '" stroke-width="1.2" stroke-opacity=".9"/>';

  // 卖点：红色竖虚线 + 红点
  var lastS = -99;
  V.s.forEach(function(i){
    var x = sx(i).toFixed(1), y = sy(V.c[i]).toFixed(1);
    s += '<line x1="' + x + '" y1="' + yT + '" x2="' + x + '" y2="' + yB + '" stroke="' + k.red +
         '" stroke-width="1" stroke-dasharray="3 3" opacity=".5"/>';
    s += '<circle cx="' + x + '" cy="' + y + '" r="4.6" fill="' + k.red + '" stroke="' + k.card + '" stroke-width="1.5"/>';
    var ty = (i - lastS) < 40 ? (parseFloat(y) + 18) : (parseFloat(y) - 9);
    s += '<text x="' + (parseFloat(x) + 8) + '" y="' + ty + '" font-size="10" fill="' + k.red +
         '" font-family="inherit">卖点 ' + V.c[i].toFixed(0) + '</text>';
    lastS = i;
  });

  // 买点：绿色实心点
  V.b.forEach(function(i){
    s += '<circle cx="' + sx(i).toFixed(1) + '" cy="' + sy(V.c[i]).toFixed(1) + '" r="3.4" fill="' + k.green +
         '" stroke="' + k.card + '" stroke-width="1.2"/>';
  });
  // 最后一个买点标个字
  if (V.b.length){
    var li = V.b[V.b.length - 1];
    s += '<text x="' + (sx(li).toFixed(1)) + '" y="' + (sy(V.c[li]) + 20).toFixed(1) +
         '" text-anchor="end" font-size="10" fill="' + k.green + '" font-family="inherit">买点区</text>';
  }

  s += '<g id="cyHover"></g>';
  host.querySelectorAll('svg').forEach(function(el){ el.remove(); });
  var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', W); svg.setAttribute('height', H);
  svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
  svg.style.fontFamily = 'inherit';
  svg.innerHTML = s;
  host.appendChild(svg);

  cyBind(host, W, H, L, R, T, V, sx, sy, k);
  renderCySide();
  renderCyCap();
  renderCyGear();
  renderCySize();
}

function cyBind(host, W, H, L, R, T, V, sx, sy, k){
  var n = V.n;
  var tip = document.getElementById('cyTip');
  var g = document.getElementById('cyHover');
  host.onmousemove = function(e){
    var rect = host.getBoundingClientRect();
    var px = e.clientX - rect.left;
    var i = Math.round((px - L) / ((W - L - R) / (n - 1)));
    i = Math.max(0, Math.min(n - 1, i));
    var x = sx(i).toFixed(1);
    g.innerHTML = '<line x1="' + x + '" y1="' + T + '" x2="' + x + '" y2="' + (H - 28) +
      '" stroke="' + k.ink3 + '" stroke-width="1" stroke-dasharray="2 3" opacity=".7"/>' +
      '<circle cx="' + x + '" cy="' + sy(V.c[i]).toFixed(1) + '" r="3.2" fill="' + k.ink2 +
      '" stroke="' + k.card + '" stroke-width="1.2"/>';

    var pe = V.pe[i], pp = V.pp[i], tp = V.tp[i], dv = V.dev[i], ex = V.ex[i];
    var f1 = function(v, suf){ return v == null ? '—' : v.toFixed(1) + (suf || ''); };
    var f0 = function(v, suf){ return v == null ? '—' : v + (suf || ''); };
    var tag, tc;
    if (V.s.indexOf(i) >= 0){ tag = '卖点信号日 · 减仓'; tc = k.red; }
    else if (V.b.indexOf(i) >= 0){ tag = '买点信号日 · 三条全满足'; tc = k.green; }
    else if (pp == null){ tag = '无估值分位数据'; tc = k.ink3; }
    else if (pp <= 25 && tp <= 30 && dv <= -15){ tag = '买点区内'; tc = k.green; }
    else if (pp >= 85 && tp >= 80){ tag = '卖点条件成立'; tc = k.red; }
    else if (pp >= 85){ tag = '估值偏高，情绪没跟上'; tc = k.red; }
    else { tag = '中性'; tc = k.ink3; }

    tip.innerHTML = '<div class="h">' + V.d[i] + '</div>' +
      '<div class="r"><i>收盘</i><span>' + V.c[i].toFixed(2) + '</span></div>' +
      '<div class="r"><i>PE-TTM</i><span>' + f1(pe) + '</span></div>' +
      '<div class="r"><i>估值分位</i><span>' + f0(pp, '%') + '</span></div>' +
      '<div class="r"><i>换手率</i><span>' + f1(ex, '%') + '</span></div>' +
      '<div class="r"><i>情绪分位</i><span>' + f0(tp, '%') + '</span></div>' +
      '<div class="r"><i>年线偏离</i><span>' + (dv == null ? '—' : (dv > 0 ? '+' : '') + dv.toFixed(1) + '%') + '</span></div>' +
      '<div class="r" style="margin-top:4px;border-top:1px solid ' + k.line + ';padding-top:4px"><i>判定</i>' +
      '<span style="color:' + tc + '">' + tag + '</span></div>';
    tip.style.opacity = 1;
    var tw = tip.offsetWidth || 160;
    var left = px + 14;
    if (left + tw > host.clientWidth - 4) left = px - tw - 14;
    tip.style.left = Math.max(4, left) + 'px';
    tip.style.top = '14px';
  };
  host.onmouseleave = function(){
    tip.style.opacity = 0;
    if (g) g.innerHTML = '';
  };
}

function renderCySide(){
  var el = document.getElementById('cySide');
  if (!el || typeof CYB === 'undefined') return;
  var i = CYB.d.length - 1, k = cyTheme();
  var pe = CYB.pe[i], pp = CYB.pp[i], tp = CYB.tp[i], ex = CYB.ex[i], dv = CYB.dev[i], c = CYB.c[i];
  var okP = pp <= 25, okT = tp <= 30, okD = dv <= -15;
  var cnt = (okP ? 1 : 0) + (okT ? 1 : 0) + (okD ? 1 : 0);
  var label, color, bg, bd;
  if (cyHitSell(i)){ label = '卖点区 · 减仓'; color = k.red; bg = k.redBg; bd = k.red; }
  else if (cnt === 3){ label = '买点区 · 三条全满足'; color = k.green; bg = k.greenBg; bd = k.green; }
  else if (cnt === 2){ label = '接近买点 · 两条满足'; color = k.ink2; bg = 'var(--card)'; bd = k.line; }
  else { label = '中性 · 继续等'; color = k.ink3; bg = 'var(--card)'; bd = k.line; }

  function flag(ok){
    return '<b style="color:' + (ok ? k.green : k.ink3) + '">' + (ok ? '✓ 满足' : '✗ 不满足') + '</b>';
  }
  el.innerHTML =
    '<div class="cy-row"><i>最新收盘</i><b>' + c.toFixed(2) + '</b></div>' +
    '<div class="cy-row"><i>PE-TTM</i><b>' + pe.toFixed(1) + '</b></div>' +
    '<div class="cy-row"><i>位置温度</i><b style="color:' + tempColor(pp) + '">' + tempVal(pp) + '</b></div>' +
    '<div class="cy-row"><i>① 估值分位</i>' + flag(okP) + '</div>' +
    '<div class="cy-row"><i>&nbsp;&nbsp;' + pp + '% ≤ 25%</i><b></b></div>' +
    '<div class="cy-row"><i>② 情绪分位</i>' + flag(okT) + '</div>' +
    '<div class="cy-row"><i>&nbsp;&nbsp;换手 ' + ex.toFixed(2) + '% · ' + tp + '%</i><b></b></div>' +
    '<div class="cy-row"><i>③ 年线偏离</i>' + flag(okD) + '</div>' +
    '<div class="cy-row"><i>&nbsp;&nbsp;' + (dv > 0 ? '+' : '') + dv.toFixed(1) + '% ≤ −15%</i><b></b></div>' +
    '<div class="cy-badge" style="color:' + color + ';background:' + bg + ';border-color:' + bd + '">' + label + '</div>';
}

/* 买点只说「触发 / 不触发」，从没说「买多少」。
   这里补的是档位而不是仓位：分档变量用年线偏离（买点三条件里唯一有连续深度的），
   60 日后续逐档现算。刻意不给百分比——买点全挤在几簇里，凯利一类的公式只会给出假精确。 */
function renderCyGear(){
  var el = document.getElementById('cyGear');
  if (!el || typeof CYB === 'undefined' || !CYB.b || !CYB.b.length) return;
  var n = CYB.d.length, dv = CYB.dev[n - 1];
  // 次日成交口径，和图上信号一致
  function fwd60(j){ return (j + 61 < n) ? (CYB.c[j + 61] / CYB.c[j + 1] - 1) * 100 : null; }
  // 和正文一样用 −（U+2212），别和半角 - 混排
  function sg(v, d){ return (v < 0 ? '−' : '+') + Math.abs(v).toFixed(d == null ? 1 : d); }

  var G = [
    {nm:'浅档', rg:'−15 ~ −20%', lo:-20,  hi:-15},
    {nm:'中档', rg:'−20 ~ −25%', lo:-25,  hi:-20},
    {nm:'深档', rg:'≤ −25%',     lo:-1e9, hi:-25}
  ];
  var hit = -1;
  G.forEach(function(g, x){
    g.n = 0; g.arr = [];
    CYB.b.forEach(function(j){
      var v = CYB.dev[j];
      if (v == null || !(v > g.lo && v <= g.hi)) return;
      g.n++;
      var f = fwd60(j);
      if (f !== null) g.arr.push(f);
    });
    if (dv != null && dv > g.lo && dv <= g.hi) hit = x;
  });

  // 买点成簇：首触发后往往还要跌一段，这是「别一次打满」的硬依据
  var clusters = [], cur = [CYB.b[0]];
  for (var q = 1; q < CYB.b.length; q++){
    if (CYB.b[q] - cur[cur.length - 1] <= 30) cur.push(CYB.b[q]);
    else { clusters.push(cur); cur = [CYB.b[q]]; }
  }
  clusters.push(cur);
  var lastC = clusters[clusters.length - 1];
  var lastDrop = (CYB.c[n - 1] / CYB.c[lastC[0]] - 1) * 100;
  var worst = 0;
  clusters.forEach(function(cc){
    var lo = Infinity;
    cc.forEach(function(j){ if (CYB.c[j] < lo) lo = CYB.c[j]; });
    var dr = (lo / CYB.c[cc[0]] - 1) * 100;
    if (dr < worst) worst = dr;
  });
  var indep = 0, lastInd = -1e9;
  CYB.b.forEach(function(j){ if (j - lastInd >= 60){ indep++; lastInd = j; } });

  var html = '<div class="gear-h">买点深浅档位' +
    '<span class="q">先分深浅，比例在下一块换算 · 全部 ' + CYB.b.length + ' 次买点、' + clusters.length + ' 簇</span></div>' +
    '<div class="gear-row">';
  G.forEach(function(g, x){
    var line;
    if (!g.n) line = '这段历史没触发过';
    else if (!g.arr.length) line = g.n + ' 次 · 没有满 60 日的后续';
    else {
      // 用中位而不是均值：浅档 7 次里有 2024-09 那根 +48.8%，均值会被一根 K 线主导
      var sr = g.arr.slice().sort(function(a, b){ return a - b; });
      var med = sr.length % 2 ? sr[(sr.length - 1) / 2] : (sr[sr.length / 2 - 1] + sr[sr.length / 2]) / 2;
      var win = g.arr.filter(function(v){ return v > 0; }).length;
      line = g.n + ' 次 · 60 日中位 ' + sg(med) + '% · 胜率 ' + win + '/' + g.arr.length +
        (g.n > g.arr.length ? '（另 ' + (g.n - g.arr.length) + ' 次未满 60 日）' : '');
    }
    html += '<div class="gzcard' + (x === hit ? ' on' : '') + '">' +
      (x === hit ? '<span class="gnow">当前</span>' : '') +
      '<div class="gk">' + g.nm + '</div>' +
      '<div class="gv">年线偏离 ' + g.rg + '</div>' +
      '<div class="gs">' + line + '</div></div>';
  });
  html += '</div>';

  if (hit >= 0){
    var m = clusters[clusters.length - 1];
    html += '<div class="gear-f">当前年线偏离 <b>' + sg(dv) + '%</b>，落在<b>' + G[hit].nm + '</b>。' +
      '本簇首触发在 ' + CYB.d[m[0]] + '，至今 <b>' + sg(lastDrop) + '%</b>；' +
      '历史上最深的一簇从首触发到底部还要再跌 <b>' + Math.abs(worst).toFixed(1) + '%</b>——所以触发了就一次打满，在这套信号上代价很高。' +
      '<br>为什么这里不给比例：' + CYB.b.length + ' 次买点落在 ' + clusters.length + ' 簇里，60 日口径的独立样本只有 ' +
      indep + ' 个，凯利公式算出来的只是假精确。所以这一层只区分深浅，具体比例在下一块按你的风险预算换算。</div>';
  } else if (dv != null){
    html += '<div class="gear-f">当前年线偏离 <b>' + sg(dv) + '%</b>，不在上表任何档位内——档位只对已经触发的买点有意义，' +
      '没触发时下一块的换算也不出数。上表统计口径：' + CYB.d[CYB.b[0]] + ' 以来的 ' + CYB.b.length +
      ' 次买点全部纳入，含未满 60 日的。</div>';
  }
  el.innerHTML = html;
}

/* 仓位换算：只回答「这笔亏得起多少买」，不预测收益。
   上限 = 单笔可亏 ÷ 历史最差浮亏（买点次日买入后 60 日内的最低点）。
   三档累进给得多，是因为中档 5 次的 60 日中位明显好过浅档；单次仍不超过上限的 1/3，
   因为买点成簇，首触发之后往往还有一段下跌。 */
function renderCySize(){
  var out = document.getElementById('szOut');
  if (!out || typeof CYB === 'undefined' || !CYB.b || !CYB.b.length) return;
  var n = CYB.d.length, dv = CYB.dev[n - 1];

  // 历史最差：逐次买点算「次日买入 → 60 日内最低收盘」的浮亏，只取走完 60 日的
  var worst = 0, maeN = 0;
  CYB.b.forEach(function(j){
    var a = j + 1;
    if (a + 60 >= n || CYB.c[a] == null) return;
    var lo = CYB.c[a];
    for (var t = a + 1; t <= a + 60; t++){ if (CYB.c[t] != null && CYB.c[t] < lo) lo = CYB.c[t]; }
    var m = (lo / CYB.c[a] - 1) * 100;
    maeN++;
    if (m < worst) worst = m;
  });
  if (!maeN || worst >= 0) worst = -0.1;   // 兜底，避免除零

  // 档位边界与买点条件一致（买点判定是 ≤ −15%）
  var hit = -1;
  if (dv != null) hit = dv <= -25 ? 2 : dv <= -20 ? 1 : dv <= -15 ? 0 : -1;
  var gnm = ['浅档', '中档', '深档'][hit] || '';
  var gfr = hit >= 0 ? [1 / 3, 2 / 3, 1][hit] : 0;
  var gtx = ['1/3', '2/3', '3/3'][hit] || '';

  var riskEl = document.getElementById('szRisk'), heldEl = document.getElementById('szHave');
  [riskEl, heldEl].forEach(function(ip){
    if (ip && !ip.dataset.szBound){ ip.dataset.szBound = '1'; ip.oninput = renderCySize; }
  });
  var risk = riskEl ? parseFloat(riskEl.value) : 2;
  var held = heldEl ? parseFloat(heldEl.value) : 0;
  if (!isFinite(risk) || risk <= 0) risk = 2;
  if (!isFinite(held) || held < 0) held = 0;

  var cap = risk / Math.abs(worst) * 100;
  var once = cap / 3;
  var target = cap * gfr;
  var add = Math.max(0, Math.min(once, target - held));
  function f1(v){ return v.toFixed(1) + '%'; }

  var rows = '<div class="sz-line"><i>单只上限</i><b>' + f1(cap) + '</b><s>' +
      risk.toFixed(1) + '% ÷ ' + Math.abs(worst).toFixed(1) + '% · ' + maeN + ' 次满 60 日的买点里最差的那次</s></div>';

  if (hit < 0){
    rows += '<div class="sz-line"><i>当前档位</i><b>未触发</b><s>不在任何档位，没有加仓依据</s></div>';
    rows += '<div class="sz-line"><i>本次可加</i><b>—</b><s>等买点信号，别提前埋</s></div>';
  } else {
    rows += '<div class="sz-line"><i>当前档位目标</i><b>' + f1(target) + '</b><s>' +
      gnm + ' = 上限 × ' + gtx + '，跌得越深给得越多</s></div>';
    rows += '<div class="sz-line"><i>本次可加</i><b>' + f1(add) + '</b><s>' +
      (add <= 0
        ? (held > cap + 0.05 ? '已超上限 ' + f1(held - cap) + ' · 已有 ' + held.toFixed(1) + '%'
                             : '已到该档目标 · 已有 ' + held.toFixed(1) + '%')
        : '单次上限 ' + f1(once) + '（= 上限 ÷ 3）· 已有 ' + held.toFixed(1) + '%') + '</s></div>';
  }
  out.innerHTML = rows;

  var note = document.getElementById('szNote');
  if (note) note.innerHTML = '上限只反映<b>亏得起多少</b>，不代表看好程度：' + risk.toFixed(1) +
    '% 换成 ' + f1(cap) + ' 的仓位，正好对应一次最差情形（' + Math.abs(worst).toFixed(1) +
    '%）亏掉 ' + risk.toFixed(1) + '%。分批不是为了摊薄，是历史上买点会连续报（2023-12 那批 6 连发、' +
    '从首触发到底部又跌 12.7%）。参数改了当场重算，不构成投资建议。';
}

function renderCyCap(){
  var el = document.getElementById('cyCap');
  if (!el || typeof CYB === 'undefined') return;
  var V = cyView(), n = V.n, i = n - 1;
  var per = CYN[cyPeriod] || '五年';
  var dm = function(v){ return (v >= 0 ? '+' : '') + v.toFixed(1) + '%'; };
  // 信号日收盘出信号 → 次日收盘成交，所以收益从 idx+1 起算（更贴近真实执行）
  function fwd(idx, kd){ return (idx + 1 + kd < n) ? (V.c[idx + 1 + kd] / V.c[idx + 1] - 1) * 100 : null; }
  var _mean = function(a){ return a.reduce(function(x, y){ return x + y; }, 0) / a.length; };
  var _med = function(a){
    var sr = a.slice().sort(function(x, y){ return x - y; });
    return sr.length % 2 ? sr[(sr.length - 1) / 2] : (sr[sr.length / 2 - 1] + sr[sr.length / 2]) / 2;
  };
  var _win = function(a){ return a.filter(function(x){ return x > 0; }).length / a.length * 100; };
  // 只看均值/胜率没法判断买点有没有用：必须和「同期任意一天买入」比，才叫超额
  function statObj(kd){
    var arr = V.b.map(function(x){ return fwd(x, kd); }).filter(function(x){ return x !== null; });
    if (!arr.length) return null;
    var base = [], t, f;
    for (t = 0; t < n; t++){ f = fwd(t, kd); if (f !== null) base.push(f); }
    // 独立样本：同一 kd 窗口内不重复计数，否则一段行情会被数成好几次
    var ind = [], last = -1e9;
    V.b.forEach(function(x){ if (x - last >= kd){ ind.push(x); last = x; } });
    var iarr = ind.map(function(x){ return fwd(x, kd); }).filter(function(x){ return x !== null; });
    var avg = _mean(arr), bavg = base.length ? _mean(base) : null;
    var win = _win(arr), bwin = base.length ? _win(base) : null;
    return {avg: avg, med: _med(arr), win: win, n: arr.length,
            bavg: bavg, bwin: bwin,
            exc: bavg == null ? null : avg - bavg,
            wd: bwin == null ? null : win - bwin,
            nInd: ind.length, nIndOk: iarr.length, indAvg: iarr.length ? _mean(iarr) : null};
  }
  function stat(kd){
    var o = statObj(kd);
    if (!o) return '样本不足';
    return dm(o.avg) + '（中位 ' + dm(o.med) + '，胜率 ' + o.win.toFixed(0) + '%，' + o.n + ' 次' +
      (o.exc == null ? '' : '，超额 ' + dpp(o.exc)) + '）';
  }
  var mx = Math.max.apply(null, V.c), mxi = V.c.indexOf(mx);
  var drop = (V.c[i] / mx - 1) * 100;
  var dfmt = function(d){ return (cyPeriod === '0' || +cyPeriod >= 2) ? d.slice(2) : d.slice(5); };
  var o20 = statObj(20), o60 = statObj(60), o120 = statObj(120);
  var baseTxt = [['20', o20], ['60', o60], ['120', o120]].filter(function(z){ return z[1] && z[1].bavg != null; })
    .map(function(z){ return z[0] + ' 日 ' + dm(z[1].bavg) + '／胜率 ' + z[1].bwin.toFixed(0) + '%'; }).join('、');
  var indTxt = '';
  if (o120 && V.b.length){
    indTxt = '独立样本：' + V.b.length + ' 个买点里，120 日内不重叠的只有 <b>' + o120.nInd + ' 组</b>' +
      (o120.nIndOk < o120.nInd ? '（' + o120.nIndOk + ' 组有完整后续）' : '') +
      '——其余是同一段行情的重复计数，别当成「' + o120.n + ' 次独立验证」。';
  }
  var decayTxt = '';
  if (o60 && o120 && o60.exc != null && o120.exc != null){
    if (o60.exc > 0 && o120.exc < 0){
      decayTxt = '<b>优势会衰减</b>：60 日超额 ' + dpp(o60.exc) + '，到 120 日变成 ' + dpp(o120.exc) +
        '——这套买点只对短期反弹有效，持有超过半年优势就没了。';
    } else if (o60.exc <= 0){
      decayTxt = '<b style="color:var(--dn)">60 日维度就跑输基准 ' + dpp(o60.exc) + '</b>——买点在这里没有 alpha，' +
        '胜率低有一半是因为市场本身弱（基准胜率 ' + (o60.bwin == null ? '—' : o60.bwin.toFixed(0) + '%') + '）。';
    }
  }
  var sellTxt;
  if (V.s.length){
    var sellR = V.s.map(function(x){ return fwd(x, 60); });
    var sellUp = sellR.filter(function(v){ return v != null && v > 0; }).length;
    var sellOk = sellR.filter(function(v){ return v != null; }).length;
    sellTxt = per + '卖点 <b>' + V.s.length + ' 次</b>：' + V.s.map(function(x, xi){
      var r60 = sellR[xi];
      return '<b>' + dfmt(V.d[x]) + '</b>（' + V.c[x].toFixed(0) + ' 点，60 日 ' +
             (r60 === null ? '样本不足' : dm(r60)) + '）';
    }).join('、') + (sellOk === 0
      ? '——都还没有 60 日后续数据，方向待观察。'
      : (sellUp === 0
          ? '——可统计的 ' + sellOk + ' 次之后都是跌的（样本仅 ' + sellOk + ' 个，别当规律）。'
          : '——其中 <b style="color:var(--up)">' + sellUp + ' 次之后是涨的</b>，卖点不是每次都灵。'));
  } else {
    sellTxt = per + '没有卖点触发。';
  }
  el.innerHTML = per + ' ' + n + ' 个交易日，<b>买点信号 ' + V.b.length + ' 次、卖点信号 ' + V.s.length +
    ' 次</b>。' + ((stat(20) === '样本不足' && stat(60) === '样本不足')
      ? '买点都挤在最近两周，还没有 20 日以上的后续数据，胜率算不出来。'
      : '买点<u>次日收盘</u>起算：20 日均 ' + stat(20) + '、60 日均 ' + stat(60) + '、120 日均 ' + stat(120) + '。' +
        (baseTxt ? '<br><span style="color:var(--ink-3)">超额＝相对「同期任意一天买入」的基准（' + baseTxt + '）。' +
          '胜率高不等于买点有用——市场本身在涨的话，随便哪天买胜率也不低。</span>' : '') +
        (btMae(V, 60) == null ? '' : '买点后 60 日内最大浮亏中位 <b>' + dm(btMae(V, 60)) + '</b>（按收盘价算，盘中更深）。') +
        (indTxt ? '<br>' + indTxt : '') +
        (decayTxt ? '<br>' + decayTxt : '')) + '<br>' +
    sellTxt + '<br>' +
    '区间最高 <b>' + mx.toFixed(0) + ' 点</b>（' + V.d[mxi] + '），现在 ' + V.c[i].toFixed(0) + '（' + dm(drop) + '）。' +
    '卖点口径＝估值分位 ≥85% 且（换手分位 ≥80% 或 跌破 60 日线）。原来换手门槛写的是 85%，' +
    '<b>2026-06-22 那天是 81%、差 4 个点就没亮</b>，这次把门槛降到 80% 把那次补回来。' +
    (cyPeriod === '0'
      ? '<br><span style="color:var(--ink-3)">价格从 2010-06-01（' + V.c[0].toFixed(0) + ' 点）起，共 ' + n +
        ' 个交易日。<b>图上斜纹区不是漏画</b>：PE 数据只能追到 2016-11，而估值分位要攒满 5 年（260 周）窗口，' +
        '所以第一个能判定的日子是 2021-11-15 —— 斜纹覆盖的这十一年（含 2015 年 3982 点那轮泡沫）' +
        '没有任何估值数据可算，天然出不了信号。试过把窗口放宽到 3 年，2020 年那波牛市会连报 15 个卖点、' +
        '之后 60 日多半还在涨，明显是错的，所以不放松。</span>'
      : '');
  el.innerHTML += execBtHtml(V, '创业板指');
  document.getElementById('cyinfo').textContent = per + ' · ' + n + ' 个交易日 · 截至 ' +
    btModDate('cy') + ' · 指数级择时，不是个股买卖建议';
}




/* ── 科创50 买卖点回测：PB 全历史分位 / 情绪 / 趋势 ── */
var kcPeriod = '0';
var KCY = {'0': 0, '5': 5, '3': 3, '2': 2, '1': 1};
var KCN = {'0': '成立以来', '5': '五年', '3': '近三年', '2': '近两年', '1': '近一年'};

function kcView(){
  var N = SC50.d.length, st = 0;
  var y = KCY[kcPeriod];
  if (y){
    var dt = new Date(SC50.d[N-1] + 'T00:00:00Z');
    dt.setUTCFullYear(dt.getUTCFullYear() - y);
    var from = dt.toISOString().slice(0, 10);
    while (st < N && SC50.d[st] < from) st++;
  }
  var M = N - st;
  function sl(a){ return a.slice(st); }
  return {
    st: st, n: M,
    d: sl(SC50.d), c: sl(SC50.c), pe: sl(SC50.pe), pb: sl(SC50.pb),
    pp: sl(SC50.pp), pep: sl(SC50.pep), tp: sl(SC50.tp), dev: sl(SC50.dev), ex: sl(SC50.ex),
    ma60: sl(SC50.ma60),
    b: SC50.b.filter(function(i){ return i >= st; }).map(function(i){ return i - st; }),
    s: SC50.s.filter(function(i){ return i >= st; }).map(function(i){ return i - st; })
  };
}

function kcSetPeriod(p){
  kcPeriod = p;
  document.querySelectorAll('#kcPer button').forEach(function(b){
    b.classList.toggle('on', b.getAttribute('data-p') === p);
    b.onclick = function(){ kcSetPeriod(b.getAttribute('data-p')); };
  });
  drawKc();
}
function kcHitSell(i){ return SC50.s.indexOf(i) >= 0; }

function drawKc(){
  var host = document.getElementById('kcChart');
  if (!host || typeof SC50 === 'undefined') return;
  document.querySelectorAll('#kcPer button').forEach(function(b){
    b.classList.toggle('on', b.getAttribute('data-p') === kcPeriod);
    b.onclick = function(){ kcSetPeriod(b.getAttribute('data-p')); };
  });
  var W = Math.max(420, host.clientWidth || 860), H = 384;
  var L = 56, R = 62, T = 16;
  var yT = T, yB = 246, y2T = 288, y2B = 352;
  var V = kcView(), n = V.n, k = cyTheme();
  var sx = function(i){ return L + i * (W - L - R) / (n - 1); };

  var lo = Math.min.apply(null, V.c), hi = Math.max.apply(null, V.c);
  var span = hi - lo, stp = Math.pow(10, Math.floor(Math.log10(span / 4)));
  var cand = [1, 2, 2.5, 5, 10].map(function(m){ return m * stp; });
  for (var ci = 0; ci < cand.length; ci++){ if (span / cand[ci] <= 6){ stp = cand[ci]; break; } }
  lo = Math.floor(lo / stp) * stp; hi = Math.ceil(hi / stp) * stp;
  var sy = function(v){ return yB - (v - lo) / (hi - lo) * (yB - yT); };
  var sy2 = function(v){ return y2B - v / 100 * (y2B - y2T); };

  var s = '';
  var ticks = Math.round((hi - lo) / stp);
  for (var j = 0; j <= ticks; j++){
    var v = lo + stp * j, y = sy(v).toFixed(1);
    s += '<line x1="' + L + '" y1="' + y + '" x2="' + (W - R) + '" y2="' + y + '" stroke="' + k.grid + '"/>';
    s += '<text x="' + (L - 8) + '" y="' + (parseFloat(y) + 3.5) + '" text-anchor="end" font-size="10.5" fill="' +
         k.ink3 + '" font-family="inherit">' + v.toFixed(0) + '</text>';
  }

  // 无分位区：指数 2020-07-23 才发布，PB 分位又要攒满 52 周 → 2021-01 之前判不了
  var p0 = 0;
  while (p0 < n && V.pp[p0] == null) p0++;
  var gx = p0 < n ? sx(p0) : L;
  if (p0 > 0 && gx - L > 60){
    s += '<defs><pattern id="kcNoData" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">' +
         '<line x1="0" y1="0" x2="0" y2="7" stroke="' + k.nodata + '" stroke-width="1.4"/></pattern></defs>';
    s += '<rect x="' + L + '" y="' + yT + '" width="' + (gx - L).toFixed(1) + '" height="' + (yB - yT) + '" fill="url(#kcNoData)"/>';
    s += '<rect x="' + L + '" y="' + y2T + '" width="' + (gx - L).toFixed(1) + '" height="' + (y2B - y2T) + '" fill="url(#kcNoData)"/>';
    s += '<line x1="' + gx.toFixed(1) + '" y1="' + yT + '" x2="' + gx.toFixed(1) + '" y2="' + y2B +
         '" stroke="' + k.nodataLine + '" stroke-width="1" stroke-dasharray="4 4"/>';
    var cx = ((L + gx) / 2).toFixed(1);
    s += '<text x="' + cx + '" y="' + ((y2T + y2B) / 2 - 2) + '" text-anchor="middle" font-size="11.5" fill="' +
         k.ink3 + '" font-family="inherit">无 PB 分位数据 · 不出信号</text>';
    s += '<text x="' + cx + '" y="' + ((y2T + y2B) / 2 + 15) + '" text-anchor="middle" font-size="10" fill="' +
         k.ink3 + '" font-family="inherit">' + V.d[0].slice(0, 7).replace('-', '/') + ' → ' +
         V.d[p0].slice(0, 7).replace('-', '/') + '（分位需满 52 周）</text>';
  }

  // 副图：PB 分位 0~100
  var bgX = p0 < n ? sx(p0) : (W - R), bgW = (W - R) - bgX;
  s += '<rect x="' + bgX.toFixed(1) + '" y="' + sy2(25).toFixed(1) + '" width="' + bgW.toFixed(1) + '" height="' +
       (y2B - sy2(25)).toFixed(1) + '" fill="' + k.greenBg + '"/>';
  s += '<rect x="' + bgX.toFixed(1) + '" y="' + y2T + '" width="' + bgW.toFixed(1) + '" height="' +
       (sy2(85) - y2T).toFixed(1) + '" fill="' + k.redBg + '"/>';
  [0, 50, 100].forEach(function(g){
    var y = sy2(g).toFixed(1);
    s += '<line x1="' + L + '" y1="' + y + '" x2="' + (W - R) + '" y2="' + y + '" stroke="' + k.grid + '"/>';
    s += '<text x="' + (L - 8) + '" y="' + (parseFloat(y) + 3.5) + '" text-anchor="end" font-size="10" fill="' +
         k.ink3 + '" font-family="inherit">' + g + '%</text>';
  });
  s += '<text x="' + (L + 3) + '" y="' + (y2T - 6) + '" font-size="10" fill="' + k.ink3 + '" font-family="inherit">估值分位（PB 全历史排名）</text>';

  // x 轴日期
  var longSpan = n > 400;
  var step = Math.ceil(n / 7);
  for (var i = 0; i < n; i += step){
    var lb = longSpan ? V.d[i].slice(2, 7).replace('-', '/') : V.d[i].slice(5);
    s += '<text x="' + sx(i).toFixed(1) + '" y="' + (H - 12) + '" text-anchor="middle" font-size="10.5" fill="' +
         k.ink3 + '" font-family="inherit">' + lb + '</text>';
  }

  // 卖点条件成立区：PB分位≥85 且（换手≥80 或 破MA60）的连续区间。
  // 卖点报点有 20 日冷却，顶点常常落在冷却窗里没有红点——红色底带告诉你整段都处于卖出状态。
  var sZone = null;
  for (var zi = p0; zi < n; zi++){
    var cond = V.pp[zi] != null && V.tp[zi] != null && V.pp[zi] >= 85 &&
               (V.tp[zi] >= 80 || (V.ma60 != null && V.c[zi] < V.ma60[zi]));
    if (cond && sZone === null) sZone = zi;
    if ((!cond || zi === n - 1) && sZone !== null){
      var zEnd = cond ? zi : zi - 1;
      if (zEnd > sZone){
        s += '<rect x="' + sx(sZone).toFixed(1) + '" y="' + yT + '" width="' + (sx(zEnd) - sx(sZone)).toFixed(1) +
             '" height="' + (yB - yT) + '" fill="' + k.red + '" opacity=".1"/>';
      }
      sZone = null;
    }
  }

  // 价格线
  var d1 = '';
  for (var a = 0; a < n; a++){ d1 += (a ? 'L' : 'M') + sx(a).toFixed(1) + ' ' + sy(V.c[a]).toFixed(1) + ' '; }
  s += '<path d="' + d1 + '" fill="none" stroke="' + k.ink2 + '" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"/>';

  // 估值分位线
  var d2 = '', pen2 = false;
  for (var b = 0; b < n; b++){
    if (V.pp[b] == null){ pen2 = false; continue; }
    d2 += (pen2 ? 'L' : 'M') + sx(b).toFixed(1) + ' ' + sy2(V.pp[b]).toFixed(1) + ' ';
    pen2 = true;
  }
  if (d2) s += '<path d="' + d2 + '" fill="none" stroke="' + k.ink3 + '" stroke-width="1.2" stroke-opacity=".9"/>';

  // 卖点：红色竖虚线 + 红点
  var lastS = -99;
  V.s.forEach(function(i){
    var x = sx(i).toFixed(1), y = sy(V.c[i]).toFixed(1);
    s += '<line x1="' + x + '" y1="' + yT + '" x2="' + x + '" y2="' + yB + '" stroke="' + k.red +
         '" stroke-width="1" stroke-dasharray="3 3" opacity=".5"/>';
    s += '<circle cx="' + x + '" cy="' + y + '" r="4.6" fill="' + k.red + '" stroke="' + k.card + '" stroke-width="1.5"/>';
    var ty = (i - lastS) < 40 ? (parseFloat(y) + 18) : (parseFloat(y) - 9);
    s += '<text x="' + (parseFloat(x) + 8) + '" y="' + ty + '" font-size="10" fill="' + k.red +
         '" font-family="inherit">卖点 ' + V.c[i].toFixed(0) + '</text>';
    lastS = i;
  });

  // 买点：绿色实心点
  V.b.forEach(function(i){
    s += '<circle cx="' + sx(i).toFixed(1) + '" cy="' + sy(V.c[i]).toFixed(1) + '" r="3.4" fill="' + k.green +
         '" stroke="' + k.card + '" stroke-width="1.2"/>';
  });
  if (V.b.length){
    var li = V.b[V.b.length - 1];
    s += '<text x="' + (sx(li).toFixed(1)) + '" y="' + (sy(V.c[li]) + 20).toFixed(1) +
         '" text-anchor="end" font-size="10" fill="' + k.green + '" font-family="inherit">买点区</text>';
  }

  s += '<g id="kcHover"></g>';
  host.querySelectorAll('svg').forEach(function(el){ el.remove(); });
  var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', W); svg.setAttribute('height', H);
  svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
  svg.style.fontFamily = 'inherit';
  svg.innerHTML = s;
  host.appendChild(svg);

  kcBind(host, W, H, L, R, T, V, sx, sy, k);
  renderKcSide();
  renderKcCap();
}

function kcBind(host, W, H, L, R, T, V, sx, sy, k){
  var n = V.n;
  var tip = document.getElementById('kcTip');
  var g = document.getElementById('kcHover');
  host.onmousemove = function(e){
    var rect = host.getBoundingClientRect();
    var px = e.clientX - rect.left;
    var i = Math.round((px - L) / ((W - L - R) / (n - 1)));
    i = Math.max(0, Math.min(n - 1, i));
    var x = sx(i).toFixed(1);
    g.innerHTML = '<line x1="' + x + '" y1="' + T + '" x2="' + x + '" y2="' + (H - 28) +
      '" stroke="' + k.ink3 + '" stroke-width="1" stroke-dasharray="2 3" opacity=".7"/>' +
      '<circle cx="' + x + '" cy="' + sy(V.c[i]).toFixed(1) + '" r="3.2" fill="' + k.ink2 +
      '" stroke="' + k.card + '" stroke-width="1.2"/>';

    var pb = V.pb[i], pp = V.pp[i], pep = V.pep[i], tp = V.tp[i], dv = V.dev[i], ex = V.ex[i];
    var f1 = function(v, suf){ return v == null ? '—' : v.toFixed(1) + (suf || ''); };
    var f0 = function(v, suf){ return v == null ? '—' : v + (suf || ''); };
    var tag, tc;
    if (V.s.indexOf(i) >= 0){ tag = '卖点信号日 · 减仓'; tc = k.red; }
    else if (V.b.indexOf(i) >= 0){ tag = '买点信号日 · 三条全满足'; tc = k.green; }
    else if (pp == null){ tag = '无估值分位数据'; tc = k.ink3; }
    else if (pp <= 25 && tp <= 30 && dv <= -15){ tag = '买点区内'; tc = k.green; }
    else if (pp >= 85 && tp >= 80){ tag = '卖点条件成立'; tc = k.red; }
    else if (pp >= 85){ tag = '估值偏高，情绪没跟上'; tc = k.red; }
    else { tag = '中性'; tc = k.ink3; }

    tip.innerHTML = '<div class="h">' + V.d[i] + '</div>' +
      '<div class="r"><i>收盘</i><span>' + V.c[i].toFixed(2) + '</span></div>' +
      '<div class="r"><i>PB</i><span>' + (pb == null ? '—' : pb.toFixed(3)) + '</span></div>' +
      '<div class="r"><i>PB 分位</i><span>' + f0(pp, '%') + '</span></div>' +
      '<div class="r"><i>PE 参考</i><span>' + f1(V.pe[i]) + ' · ' + f0(pep, '%') + '</span></div>' +
      '<div class="r"><i>换手率</i><span>' + f1(ex, '%') + '</span></div>' +
      '<div class="r"><i>情绪分位</i><span>' + f0(tp, '%') + '</span></div>' +
      '<div class="r"><i>年线偏离</i><span>' + (dv == null ? '—' : (dv > 0 ? '+' : '') + dv.toFixed(1) + '%') + '</span></div>' +
      '<div class="r" style="margin-top:4px;border-top:1px solid ' + k.line + ';padding-top:4px"><i>判定</i>' +
      '<span style="color:' + tc + '">' + tag + '</span></div>';
    tip.style.opacity = 1;
    var tw = tip.offsetWidth || 160;
    var left = px + 14;
    if (left + tw > host.clientWidth - 4) left = px - tw - 14;
    tip.style.left = Math.max(4, left) + 'px';
    tip.style.top = '14px';
  };
  host.onmouseleave = function(){
    tip.style.opacity = 0;
    if (g) g.innerHTML = '';
  };
}

function renderKcSide(){
  var el = document.getElementById('kcSide');
  if (!el || typeof SC50 === 'undefined') return;
  var i = SC50.d.length - 1, k = cyTheme();
  var pb = SC50.pb[i], pp = SC50.pp[i], pep = SC50.pep[i], tp = SC50.tp[i], ex = SC50.ex[i], dv = SC50.dev[i], c = SC50.c[i];
  var okP = pp != null && pp <= 25, okT = tp != null && tp <= 30, okD = dv <= -15;
  var cnt = (okP ? 1 : 0) + (okT ? 1 : 0) + (okD ? 1 : 0);
  var label, color, bg, bd;
  if (kcHitSell(i)){ label = '卖点区 · 减仓'; color = k.red; bg = k.redBg; bd = k.red; }
  else if (cnt === 3){ label = '买点区 · 三条全满足'; color = k.green; bg = k.greenBg; bd = k.green; }
  else if (cnt === 2){ label = '接近买点 · 两条满足'; color = k.ink2; bg = 'var(--card)'; bd = k.line; }
  else { label = '中性 · 继续等'; color = k.ink3; bg = 'var(--card)'; bd = k.line; }

  function flag(ok){
    return '<b style="color:' + (ok ? k.green : k.ink3) + '">' + (ok ? '✓ 满足' : '✗ 不满足') + '</b>';
  }
  el.innerHTML =
    '<div class="cy-row"><i>最新收盘</i><b>' + c.toFixed(2) + '</b></div>' +
    '<div class="cy-row"><i>PB</i><b>' + (pb == null ? '—' : pb.toFixed(3)) + '</b></div>' +
    '<div class="cy-row"><i>PE 参考</i><b>' + (SC50.pe[i] == null ? '—' : SC50.pe[i].toFixed(1) + '（分位 ' + (pep == null ? '—' : pep + '%') + '）') + '</b></div>' +
    '<div class="cy-row"><i>位置温度</i><b style="color:' + tempColor(pp) + '">' + tempVal(pp) + '</b></div>' +
    '<div class="cy-row"><i>① PB 分位</i>' + flag(okP) + '</div>' +
    '<div class="cy-row"><i>&nbsp;&nbsp;' + (pp == null ? '—' : pp + '% ≤ 25%') + '</i><b></b></div>' +
    '<div class="cy-row"><i>② 情绪分位</i>' + flag(okT) + '</div>' +
    '<div class="cy-row"><i>&nbsp;&nbsp;换手 ' + (ex == null ? '—' : ex.toFixed(2) + '%') + ' · ' + (tp == null ? '—' : tp + '%') + '</i><b></b></div>' +
    '<div class="cy-row"><i>③ 年线偏离</i>' + flag(okD) + '</div>' +
    '<div class="cy-row"><i>&nbsp;&nbsp;' + (dv > 0 ? '+' : '') + dv.toFixed(1) + '% ≤ −15%</i><b></b></div>' +
    '<div class="cy-badge" style="color:' + color + ';background:' + bg + ';border-color:' + bd + '">' + label + '</div>';
}

function renderKcCap(){
  var el = document.getElementById('kcCap');
  if (!el || typeof SC50 === 'undefined') return;
  var V = kcView(), n = V.n, i = n - 1;
  var per = KCN[kcPeriod] || '五年';
  var dm = function(v){ return (v >= 0 ? '+' : '') + v.toFixed(1) + '%'; };
  // 信号日收盘出信号 → 次日收盘成交
  function fwd(idx, kd){ return (idx + 1 + kd < n) ? (V.c[idx + 1 + kd] / V.c[idx + 1] - 1) * 100 : null; }
  var _mean = function(a){ return a.reduce(function(x, y){ return x + y; }, 0) / a.length; };
  var _med = function(a){
    var sr = a.slice().sort(function(x, y){ return x - y; });
    return sr.length % 2 ? sr[(sr.length - 1) / 2] : (sr[sr.length / 2 - 1] + sr[sr.length / 2]) / 2;
  };
  var _win = function(a){ return a.filter(function(x){ return x > 0; }).length / a.length * 100; };
  // 同创业板：补「同期任意一天买入」的基准，否则胜率无法解读
  function statObj(kd){
    var arr = V.b.map(function(x){ return fwd(x, kd); }).filter(function(x){ return x !== null; });
    if (!arr.length) return null;
    var base = [], t, f;
    for (t = 0; t < n; t++){ f = fwd(t, kd); if (f !== null) base.push(f); }
    var ind = [], last = -1e9;
    V.b.forEach(function(x){ if (x - last >= kd){ ind.push(x); last = x; } });
    var iarr = ind.map(function(x){ return fwd(x, kd); }).filter(function(x){ return x !== null; });
    var avg = _mean(arr), bavg = base.length ? _mean(base) : null;
    var win = _win(arr), bwin = base.length ? _win(base) : null;
    return {avg: avg, med: _med(arr), win: win, n: arr.length,
            bavg: bavg, bwin: bwin,
            exc: bavg == null ? null : avg - bavg,
            wd: bwin == null ? null : win - bwin,
            nInd: ind.length, nIndOk: iarr.length, indAvg: iarr.length ? _mean(iarr) : null};
  }
  function stat(kd){
    var o = statObj(kd);
    if (!o) return '样本不足';
    return dm(o.avg) + '（中位 ' + dm(o.med) + '，胜率 ' + o.win.toFixed(0) + '%，' + o.n + ' 次' +
      (o.exc == null ? '' : '，超额 ' + dpp(o.exc)) + '）';
  }
  var mx = Math.max.apply(null, V.c), mxi = V.c.indexOf(mx);
  var drop = (V.c[i] / mx - 1) * 100;
  var dfmt = function(d){ return (+kcPeriod >= 2 || kcPeriod === '0') ? d.slice(2) : d.slice(5); };
  var o20 = statObj(20), o60 = statObj(60), o120 = statObj(120);
  var baseTxt = [['20', o20], ['60', o60], ['120', o120]].filter(function(z){ return z[1] && z[1].bavg != null; })
    .map(function(z){ return z[0] + ' 日 ' + dm(z[1].bavg) + '／胜率 ' + z[1].bwin.toFixed(0) + '%'; }).join('、');
  var indTxt = '';
  if (o120 && V.b.length){
    indTxt = '独立样本：' + V.b.length + ' 个买点里，120 日内不重叠的只有 <b>' + o120.nInd + ' 组</b>' +
      (o120.nIndOk < o120.nInd ? '（' + o120.nIndOk + ' 组有完整后续）' : '') +
      '——其余是同一段行情的重复计数，别当成「' + o120.n + ' 次独立验证」。';
  }
  var decayTxt = '';
  if (o60 && o120 && o60.exc != null && o120.exc != null){
    if (o60.exc > 0 && o120.exc < 0){
      decayTxt = '<b>优势会衰减</b>：60 日超额 ' + dpp(o60.exc) + '，到 120 日变成 ' + dpp(o120.exc) +
        '——这套买点只对短期反弹有效，持有超过半年优势就没了。';
    } else if (o60.exc <= 0){
      decayTxt = '<b style="color:var(--dn)">60 日维度就跑输基准 ' + dpp(o60.exc) + '</b>——买点在这里没有 alpha，' +
        '胜率低有一半是因为市场本身弱（基准胜率 ' + (o60.bwin == null ? '—' : o60.bwin.toFixed(0) + '%') + '）。';
    }
  }
  var sellTxt;
  if (V.s.length){
    var sellR = V.s.map(function(x){ return fwd(x, 60); });
    var sellUp = sellR.filter(function(v){ return v != null && v > 0; }).length;
    var sellOk = sellR.filter(function(v){ return v != null; }).length;
    sellTxt = per + '卖点 <b>' + V.s.length + ' 次</b>：' + V.s.map(function(x, xi){
      var r60 = sellR[xi];
      return '<b>' + dfmt(V.d[x]) + '</b>（' + V.c[x].toFixed(0) + ' 点，60 日 ' +
             (r60 === null ? '样本不足' : dm(r60)) + '）';
    }).join('、') + (sellOk === 0
      ? '——都还没有 60 日后续数据，方向待观察。'
      : (sellUp === 0
          ? '——可统计的 ' + sellOk + ' 次之后都是跌的（样本仅 ' + sellOk + ' 个，别当规律）。'
          : '——其中 <b style="color:var(--up)">' + sellUp + ' 次之后是涨的</b>，卖点不是每次都灵。'));
  } else {
    sellTxt = per + '没有卖点触发。';
  }
  el.innerHTML = per + ' ' + n + ' 个交易日，<b>买点信号 ' + V.b.length + ' 次、卖点信号 ' + V.s.length +
    ' 次</b>。买点<u>次日收盘</u>起算：20 日均 ' + stat(20) + '、60 日均 ' + stat(60) + '、120 日均 ' + stat(120) + '。' +
    (baseTxt ? '<br><span style="color:var(--ink-3)">超额＝相对「同期任意一天买入」的基准（' + baseTxt + '）。' +
      '胜率高不等于买点有用——市场本身在涨的话，随便哪天买胜率也不低。</span>' : '') +
    (btMae(V, 60) == null ? '' : '买点后 60 日内最大浮亏中位 <b>' + dm(btMae(V, 60)) + '</b>（按收盘价算，盘中更深）。') +
    (indTxt ? '<br>' + indTxt : '') +
    (decayTxt ? '<br>' + decayTxt : '') + '<br>' +
    sellTxt + '<br>' +
    '区间最高 <b>' + mx.toFixed(0) + ' 点</b>（' + V.d[mxi] + '），现在 ' + V.c[i].toFixed(0) + '（' + dm(drop) + '）。' +
    '卖点口径＝PB 分位 ≥85% 且（换手分位 ≥80% 或 跌破 60 日线），20 日内不重复报。' +
    (kcPeriod === '0'
      ? '<br><span style="color:var(--ink-3)"><b>为什么图上有更高的点没标红点：</b>' +
        '<b>① 2026-06-30 大顶 2208 点</b>——首报卖点在 05-06（1657 点），此后卖出条件<b>天天成立</b>但全落在 20 日冷却窗里，' +
        '顶部当天是冷却第 18 天，下一个报点已到 07-02（1987 点，顶后 2 天）。图上浅红底带就是这段连续卖出状态：' +
        '从 1657 到 2208 一路都是卖点区，红点只是每 20 天敲一次钟。<b>② 2021-07-08 顶 1611 点</b>——' +
        'PB 分位 87.3% 其实已达标，但换手率数据 2021-07-07 才开始、情绪分位攒不出来，且未破 60 日线，当年判不了（数据边界）。' +
        '<b>③ 2025-10-09 的 1539 点（PB 分位 82.6%）和 2026-01-27 的 1556 点（79.9%）</b>——估值差 2~5 个百分点没到 85 线；' +
        '刻意不放宽阈值，因为放宽到 80% 会引入假卖点。</span>' +
        '<br><span style="color:var(--ink-3)"><b>60 日胜率 ' + (o60 ? o60.win.toFixed(0) : '?') + '%，' +
        '但基准胜率就有 ' + (o60 && o60.bwin != null ? o60.bwin.toFixed(0) : '?') + '%、超额 ' +
        (o60 ? dpp(o60.exc) : '—') + '</b>——超跌之后还会再超跌（2022-2023 一路阴跌），' +
        '这套买点在科创 50 上<b>没跑出 alpha</b>。' +
        (o120 ? '120 日看着有 ' + dm(o120.avg) + '，但中位 ' + dm(o120.med) + '、胜率 ' + o120.win.toFixed(0) +
          '%，是少数极端反弹把均值拉上去的——别拿它当「拿满半年就赚」。' : '') +
        '对照组：年线偏离收紧到 −20%，信号 15→4 次，20/60 日胜率升到 75%。PE 分位口径已弃用——2024-11 行情启动后它长期 ≥85%，' +
        '连报 23 次「卖点」、之后 60 日反而 +7.5%。指数 2020-07-23 才发布、PB 分位要攒满 52 周，' +
        '所以 2021 年初之前判不了，斜纹区不是漏画。</span>'
      : '');
  el.innerHTML += execBtHtml(V, '科创 50');
  document.getElementById('kcinfo').textContent = per + ' · ' + n + ' 个交易日 · 截至 ' +
    btModDate('kc') + ' · 指数级择时，不是个股买卖建议';
}

(function(){
  var m = /[?&]kc=([0-5])/.exec(location.search);
  if (m) kcPeriod = m[1];
})();
/* ── 恒生科技：位置对照（不做买卖点） ── */

var htPeriod = '0';
var HTY = {'0': 0, '5': 5, '3': 3, '2': 2, '1': 1};
var HTN = {'0': '成立以来', '5': '五年', '3': '近三年', '2': '近两年', '1': '近一年'};
(function(){ try { var v = localStorage.getItem('htPer'); if (v && HTN[v] !== undefined) htPeriod = v; } catch(e){} })();
var HTLOW = ['2022-03-15', '2022-10-24', '2024-01-31'];   // 历史阶段低点（±90 日最低、回撤 ≤ −35%）
var HTHOT = null;   // 年线偏离 ≥ +25% 的过热日（20 日冷却合并）—— 只是历史参考，不是卖点

function htInd(){
  if (HT._i) return HT._i;
  var n = HT.c.length, ma = [], dd = [], dev = [], ar = [], i, j, s1 = 0;
  for (i = 0; i < n; i++){
    s1 += HT.c[i];
    if (i >= 250) s1 -= HT.c[i - 250];
    ma[i] = i >= 249 ? s1 / 250 : null;
  }
  for (i = 0; i < n; i++){
    if (i < 249){ dd[i] = null; dev[i] = null; continue; }
    var hi = HT.c[i];
    for (j = i - 249; j <= i; j++){ if (HT.c[j] > hi) hi = HT.c[j]; }
    dd[i] = HT.c[i] / hi - 1;
    dev[i] = HT.c[i] / ma[i] - 1;
  }
  var a20 = 0, a250 = 0;
  for (i = 0; i < n; i++){
    a20 += HT.a[i]; if (i >= 20) a20 -= HT.a[i - 20];
    a250 += HT.a[i]; if (i >= 250) a250 -= HT.a[i - 250];
    ar[i] = (i >= 249 && a250 > 0) ? (a20 / 20) / (a250 / 250) : null;
  }
  HT._i = {ma: ma, dd: dd, dev: dev, ar: ar};
  return HT._i;
}

// 过热日：年线偏离 ≥ +25%，20 日冷却合并。全历史只覆盖一段行情，所以只做标注，不做信号
function htHot(){
  if (HTHOT) return HTHOT;
  var I = htInd(), out = [], n = HT.c.length, last = -99, i;
  for (i = 0; i < n; i++){
    if (I.dev[i] != null && I.dev[i] >= 0.25 && i - last >= 20){ out.push(i); last = i; }
  }
  HTHOT = out;
  return out;
}

function htHotStat(){
  var hs = htHot(), N = HT.c.length, r = [], i;
  for (i = 0; i < hs.length; i++){
    if (hs[i] + 60 < N) r.push(HT.c[hs[i] + 60] / HT.c[hs[i]] - 1);
  }
  var up = 0;
  for (i = 0; i < r.length; i++){ if (r[i] > 0) up++; }
  var sr = r.slice().sort(function(a, b){ return a - b; });
  var med = null;
  if (sr.length) med = sr.length % 2 ? sr[(sr.length - 1) / 2] : (sr[sr.length / 2 - 1] + sr[sr.length / 2]) / 2;
  return {n: hs.length, f: r.length, med: med, up: r.length ? up / r.length : null,
          from: hs.length ? HT.d[hs[0]] : null, to: hs.length ? HT.d[hs[hs.length - 1]] : null};
}

// 位置状态：两个维度分开判。年线偏离是「相对一年成本」，回撤是「相对一年高点」——
// 恒生科技这种宽幅震荡里两者会打架（2025-02-04：高于年线 28%，却仍低于 250 日高 7.6%），
// 所以偏热必须由偏离判定，不能被「回撤只有 −7%（看起来不热）」盖掉。
function htStage(dd, dv){
  if (dd == null) return {t: '年线 / 回撤数据未满 250 日', tone: 'na'};
  if (dv != null && dv >= 0.25){
    return dd <= -0.15
      ? {t: '偏热 · 但已从高点回调 ' + (-dd * 100).toFixed(0) + '%', tone: 'hot'}
      : {t: '偏热 · 远离年线', tone: 'hot'};
  }
  if (dd <= -0.45) return {t: '极端区 · 历史少见', tone: 'cold'};
  if (dd <= -0.30) return {t: '深冷 · 接近极端区', tone: 'cold'};
  if (dd <= -0.15) return {t: '偏冷 · 还在年线下方', tone: 'cool'};
  if (dd <= -0.05) return {t: '中性偏弱', tone: 'mid'};
  return {t: '中性', tone: 'flat'};
}

/* ── 按信号执行的净值回测：信号次日收盘成交、单边 0.1% 费用、空仓期不计利息 ── */
// 超额是「两个收益率相减」，单位是百分点（pp），不是收益率 %
function dpp(v){ return v == null ? '—' : (v >= 0 ? '+' : '') + v.toFixed(1) + 'pp'; }
function execBt(V){
  var n = V.n, c = V.c, i;
  var buy = {}, sell = {};
  (V.b || []).forEach(function(x){ if (x + 1 < n) buy[x + 1] = 1; });
  (V.s || []).forEach(function(x){ if (x + 1 < n) sell[x + 1] = 1; });
  var pos = false, cash = 1, sh = 0, trades = 0, hold = 0, validN = 0, base = null;
  var nav = new Array(n), bh = new Array(n);
  for (i = 0; i < n; i++){
    if (c[i] == null){ nav[i] = i ? nav[i - 1] : 1; bh[i] = i ? bh[i - 1] : 1; continue; }
    validN++;                       // 159691 上市前有 359 个 null，年化/持仓占比只按有效交易日算
    if (base == null) base = c[i];
    if (buy[i] && !pos){ sh = cash * 0.999 / c[i]; cash = 0; pos = true; trades++; }
    else if (sell[i] && pos){ cash = sh * c[i] * 0.999; sh = 0; pos = false; trades++; }
    if (pos) hold++;
    nav[i] = pos ? sh * c[i] : cash;
    bh[i] = c[i] / base;
  }
  var endNav = nav[n - 1], endBH = bh[n - 1];
  var yrs = Math.max(0.02, Math.max(1, validN - 1) / 252);
  var ann = Math.pow(Math.max(endNav, 1e-6), 1 / yrs) - 1;
  var peak = nav[0], mdd = 0;
  for (i = 0; i < n; i++){
    if (nav[i] > peak) peak = nav[i];
    var d = nav[i] / peak - 1;
    if (d < mdd) mdd = d;
  }
  return {nav: nav, bh: bh, endNav: endNav, endBH: endBH, ann: ann, mdd: mdd,
          trades: trades, holdPct: (validN ? hold / validN * 100 : 0), n: n};
}

// 买点后 kd 个交易日内的最大浮亏（相对次日买入价），返回中位数
function btMae(V, kd){
  if (!V || !V.b || !V.b.length) return null;
  var n = V.n, c = V.c, out = [];
  V.b.forEach(function(x){
    var a = x + 1;
    if (a >= n || c[a] == null) return;
    var lo = c[a], j;
    for (j = a + 1; j <= Math.min(a + kd, n - 1); j++){ if (c[j] != null && c[j] < lo) lo = c[j]; }
    out.push((lo / c[a] - 1) * 100);
  });
  if (!out.length) return null;
  out.sort(function(x, y){ return x - y; });
  return out.length % 2 ? out[(out.length - 1) / 2] : (out[out.length / 2 - 1] + out[out.length / 2]) / 2;
}

function execSvg(nav, bh, k){
  var W = 560, H = 108, P = 5, n = nav.length, i;
  var lo = Math.min.apply(null, nav.concat(bh)), hi = Math.max.apply(null, nav.concat(bh));
  if (hi - lo < 1e-6) hi = lo + 0.01;
  function poly(arr, color, dash){
    var pts = [], step = Math.max(1, Math.floor(n / 200));
    for (i = 0; i < n; i += step){
      pts.push((P + i / (n - 1) * (W - 2 * P)).toFixed(1) + ',' +
               (H - P - (arr[i] - lo) / (hi - lo) * (H - 2 * P)).toFixed(1));
    }
    pts.push((W - P) + ',' + (H - P - (arr[n - 1] - lo) / (hi - lo) * (H - 2 * P)).toFixed(1));
    return '<polyline points="' + pts.join(' ') + '" fill="none" stroke="' + color + '" stroke-width="1.7"' +
           (dash ? ' stroke-dasharray="4 3"' : '') + '/>';
  }
  // 本金 1.000 基准线，一眼看出有没有亏本
  var y1 = H - P - (1 - lo) / (hi - lo) * (H - 2 * P);
  var base = (1 >= lo && 1 <= hi)
    ? '<line x1="' + P + '" y1="' + y1.toFixed(1) + '" x2="' + (W - P) + '" y2="' + y1.toFixed(1) +
      '" stroke="' + k.ink3 + '" stroke-width="1" stroke-dasharray="1.5 4" opacity=".5"/>'
    : '';
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="' + H + '" preserveAspectRatio="none"' +
    ' style="display:block;margin:6px 0 4px">' + base + poly(bh, k.ink3, true) + poly(nav, k.ink, false) + '</svg>';
}

function execBtHtml(V, label){
  if (!V || !V.n) return '';
  if (!((V.b && V.b.length) || (V.s && V.s.length))) return '';
  var r = execBt(V), k = cyTheme();
  var dm = function(v){ return (v >= 0 ? '+' : '') + (v * 100).toFixed(1) + '%'; };
  var diff = r.endNav - r.endBH;
  var note, hp = r.holdPct.toFixed(0);
  if (r.trades <= 1 && r.holdPct >= 95){
    note = '窗口里只成交 ' + r.trades + ' 次、几乎全程持仓 —— 这等于「买入后不动」，' +
      '与买入持有相差 ' + (diff * 100).toFixed(1) + 'pp，来自<b>次日成交的价差与 0.1% 买入费用</b>，不是择时能力；' +
      '后续买点信号因已持仓全部未执行。';
  } else if (Math.abs(diff) < 0.005){
    note = '两者基本持平（' + (diff * 100).toFixed(1) + 'pp）——成交 ' + r.trades + ' 次、持仓 ' + hp +
      '%，规则没带来可观超额；空仓期不计利息，实际会再低一点。';
  } else if (diff < 0){
    note = '策略<b>跑输</b>买入持有 ' + Math.abs(diff * 100).toFixed(1) + 'pp。持仓占 ' + hp + '% 时间，' +
      (r.holdPct < 60 ? '大部分时间空仓，<b>踏空了持仓期的涨幅（含分红）</b>是主因'
                      : '几乎全程在场，差额主要来自成交费用与进出点') +
      '——别把「回撤更小」当成有效；卖点若长期不亮，规则会退化成一次性进场。';
  } else if (r.trades <= 1){
    note = '只成交 ' + r.trades + ' 次，前 ' + (100 - r.holdPct).toFixed(0) + '% 的时间在空仓 —— ' +
      '超额来自<b>「什么时候才进场」</b>，本质是一次性择时，样本只有一个，别过度解读；空仓期不计利息，实际收益会更低。';
  } else if (r.holdPct < 60){
    note = '持仓只占 ' + hp + '% 时间，超额主要来自<b>空仓躲跌</b>而不是买得准；空仓期不计利息，实际收益会再低一点。';
  } else {
    note = '持仓占 ' + hp + '% 时间，超额来自「什么时候在场」而不是选个股。';
  }
  return '<div style="margin-top:11px;border-top:1px solid var(--line-soft);padding-top:9px;max-width:760px">' +
    '<b>按信号执行 vs 买入持有' + (label ? '（' + label + '）' : '') + '</b> ' +
    '<span style="color:var(--ink-3);font-size:11.5px">信号次日收盘成交 · 单边 0.1% 费用 · 空仓期不计利息' +
      (V.trNote ? ' · ' + V.trNote : '') + '</span>' +
    '<div style="color:var(--ink-3);font-size:11px;margin-top:3px">实线＝策略 · 虚线＝同窗口买入持有 · 点线＝本金 1.000</div>' +
    execSvg(r.nav, r.bh, k) +
    '<div class="nav-row"><i>策略期末净值</i><b>' + r.endNav.toFixed(3) + '（年化 ' + dm(r.ann) + '）</b></div>' +
    '<div class="nav-row"><i>买入持有</i><b style="color:var(--ink-3)">' + r.endBH.toFixed(3) + '</b></div>' +
    '<div class="nav-row"><i>超额</i><b style="color:' + (diff >= 0 ? 'var(--up)' : 'var(--dn)') + '">' +
      (diff >= 0 ? '+' : '') + (diff * 100).toFixed(1) + 'pp</b></div>' +
    '<div class="nav-row"><i>策略最大回撤</i><b>' + dm(r.mdd) + '</b></div>' +
    '<div class="nav-row"><i>成交 / 持仓时间</i><b>' + r.trades + ' 次 · ' + r.holdPct.toFixed(0) + '%</b></div>' +
    '<div style="color:var(--ink-3);font-size:11.5px;line-height:1.55;margin-top:6px">' + note + '</div>' +
    '</div>';
}

/* ── 位置温度 0~100（越高越贵），五个 tab 口径拉齐 ──
   色阶刻意避开涨跌红绿：冷=蓝、偏冷=青、中性=灰、偏热=琥珀、热=橙。
   红色在本页只表示「涨」，温度再贵也不会用同一个正红，避免误读。 */
function tempDark(){
  try { return document.documentElement.getAttribute('data-theme') === 'dark'; } catch(e){ return false; }
}
function tempColor(t){
  var dk = tempDark();
  if (t == null) return dk ? '#7b8496' : '#8b92a1';
  if (t <= 20) return dk ? '#7aa7ff' : '#2f6fd0';
  if (t <= 40) return dk ? '#5ac8dd' : '#1c7f93';
  if (t <= 60) return dk ? '#9aa2b1' : '#6b7280';
  if (t <= 80) return dk ? '#e6b063' : '#9a6512';
  return dk ? '#ff8f63' : '#c2410c';
}
function tempWord(t){
  if (t == null) return '—';
  if (t <= 20) return '冷';
  if (t <= 40) return '偏冷';
  if (t <= 60) return '中性';
  if (t <= 80) return '偏热';
  return '热';
}
/* 只在色块上填了颜色还不够：数字旁边永远带一个字，颜色认错也读不错 */
function tempVal(t){
  if (t == null) return '—';
  return Math.round(t) + ' / 100<span class="tw">· ' + tempWord(t) + '</span>';
}
// 红利：固定 dps 口径的股息率分位取反（始终用五年全集 DV5）
function dvTemp(){
  try{
    var e = null;
    if (dvMode !== 'all'){
      for (var q = 0; q < DV5.etfs.length; q++){ if (DV5.etfs[q].c === dvMode){ e = DV5.etfs[q]; break; } }
    }
    if (!e) e = DV5.etfs[0];
    var ys = [], i;
    if (dvAnc(e) === 'nav'){
      // 温度 = 年线偏离的历史分位：和卖点同一把尺子，趋势里不会常年顶在 100
      var b0 = dvBase(e), devAll = dvDevAll(b0), devNow = devAll[devAll.length - 1];
      if (devNow == null) return {t: null, nm: e.n};
      var cN = 0, nN = 0;
      for (i = 0; i < devAll.length; i++){
        if (devAll[i] == null) continue;
        nN++; if (devAll[i] <= devNow) cN++;
      }
      if (nN < 20) return {t: null, nm: e.n};
      return {t: Math.round(cN / nN * 100), nm: e.n};
    }
    // TTM 股息率分位：率越高越便宜，取反成温度
    var ttm = dvTtm(e);
    for (i = 0; i < e.p.length; i++){ if (e.p[i] != null && e.p[i] > 0 && ttm[i] > 0) ys.push(ttm[i] / e.p[i]); }
    if (ys.length < 20) return {t: null, nm: e.n};
    var y0 = ys[ys.length - 1], cnt = 0;
    for (i = 0; i < ys.length; i++){ if (ys[i] <= y0) cnt++; }
    return {t: Math.round((1 - cnt / ys.length) * 100), nm: e.n};
  }catch(e){ return {t: null, nm: ''}; }
}
// 恒生科技：年线偏离的全历史分位
function htTemp(){
  try{
    var I = htInd(), vals = [], i;
    for (i = 0; i < I.dev.length; i++){ if (I.dev[i] != null) vals.push(I.dev[i]); }
    if (vals.length < 20) return null;
    var v0 = vals[vals.length - 1], cnt = 0;
    for (i = 0; i < vals.length; i++){ if (vals[i] <= v0) cnt++; }
    return Math.round(cnt / vals.length * 100);
  }catch(e){ return null; }
}
// 银行股：按该标的自己的锚算温度——PB 锚用 PB 分位，股息率锚用股息率分位取反
function bkTemp(){
  var t = null, nm = bkCode, src = 'PB 分位';
  try{
    var raw = BANK.s[bkCode], mt = (BANK.meta && BANK.meta[bkCode]) || {};
    nm = mt.name || bkCode;
    if (mt.anchor === 'dy'){
      var ys = [], w;
      for (w = 0; w < raw.dy.length; w++){ if (raw.dy[w] != null && raw.dy[w] > 0) ys.push(raw.dy[w]); }
      if (ys.length >= 20){
        var y0 = ys[ys.length - 1], cnt = 0;
        for (w = 0; w < ys.length; w++){ if (ys[w] <= y0) cnt++; }
        t = Math.round((1 - cnt / ys.length) * 100);
        src = '股息率分位取反';
      }
    } else {
      for (var w2 = raw.pbp.length - 1; w2 >= 0; w2--){ if (raw.pbp[w2] != null){ t = Math.round(raw.pbp[w2]); break; } }
    }
  }catch(e){}
  return {t: t, nm: nm, src: src};
}
function posTemps(){
  var out = [];
  var dv = dvTemp();
  out.push({tab: 'div', name: '红利 ETF', t: dv.t, src: dv.nm + ' · 年线偏离分位'});
  var cyT = (typeof CYB !== 'undefined' && CYB.pp.length) ? CYB.pp[CYB.pp.length - 1] : null;
  out.push({tab: 'cy', name: '创业板指', t: cyT == null ? null : Math.round(cyT), src: 'PE 五年分位'});
  if (typeof ETF_TR !== 'undefined' && ETF_TR.now) out.push({tab: 'etf', name: '创业板 ETF', t: ETF_TR.now.temp, src: '年线偏离分位'});
  var bt = bkTemp();
  out.push({tab: 'bk', name: '银行股', t: bt.t, src: bt.nm + ' · ' + bt.src});
  var kcT = (typeof SC50 !== 'undefined' && SC50.pp.length) ? SC50.pp[SC50.pp.length - 1] : null;
  out.push({tab: 'kc', name: '科创 50', t: kcT == null ? null : Math.round(kcT), src: 'PB 全历史分位'});
  out.push({tab: 'ht', name: '恒生科技', t: htTemp(), src: '年线偏离分位'});
  out.push({tab: 'dr', name: '创业红利比', t: (typeof DR === 'undefined' ? null : drTemp()), src: '比值八年分位'});
  return out;
}
/* ── 回测中心数据新鲜度：逐模块末端交易日 + 是否落后 ── */
var BT_MODS = [
  {t: 'cy',  nm: '创业板',   get: function(){ return CYB.d[CYB.d.length - 1]; }},
  {t: 'etf', nm: '创业板 ETF', get: function(){ return typeof ETF_TR === 'undefined' ? null : ETF_TR.d[ETF_TR.d.length - 1]; }},
  {t: 'dr',  nm: '创业红利比', get: function(){ return DR.d[DR.d.length - 1]; }}
];
function btModDate(t){
  for (var i = 0; i < BT_MODS.length; i++){
    if (BT_MODS[i].t === t){ try { return BT_MODS[i].get(); } catch(e){ return null; } }
  }
  return null;
}
/* 今天 19:30 之后才该有当日数据；周末回退到最近工作日 */
function btExpectedDate(){
  var now = new Date();
  var d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  var passed = now.getHours() > 19 || (now.getHours() === 19 && now.getMinutes() >= 30);
  if (!passed) d.setDate(d.getDate() - 1);
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() - 1);
  return d;
}
/* fromStr（YYYY-MM-DD）到 toDate 之间还差几个工作日；0 = 已是最新 */
function btWorkGap(fromStr, toDate){
  if (!fromStr) return null;
  var p = fromStr.split('-');
  var cur = new Date(+p[0], +p[1] - 1, +p[2]);
  var end = new Date(toDate.getFullYear(), toDate.getMonth(), toDate.getDate());
  var n = 0, guard = 0;
  while (cur < end && guard++ < 90){
    cur.setDate(cur.getDate() + 1);
    var w = cur.getDay();
    if (w !== 0 && w !== 6) n++;
  }
  return n;
}
function renderBtStamp(){
  var el = document.getElementById('btStamp');
  if (!el) return;
  var base = null, minD = null, dates = {};
  BT_MODS.forEach(function(m){
    var d = btModDate(m.t);
    dates[m.t] = d;
    if (d && (!base || d > base)) base = d;
    if (d && (!minD || d < minD)) minD = d;
  });
  if (!base){ el.innerHTML = ''; return; }
  // 整体状态取「最落后的模块」：只看最晚那个会掩盖某个源没更新的情况
  var gapBase = btWorkGap(base, btExpectedDate());
  var gapMin = btWorkGap(minD, btExpectedDate());
  var cls, txt;
  if (gapBase == null){ cls = 'warn'; txt = '日期待核'; }
  else if (gapBase > 0){ cls = 'warn'; txt = '落后 ' + gapBase + ' 个交易日'; }
  else if (gapMin > 0){ cls = 'warn'; txt = '有模块滞后'; }
  else { cls = 'ok'; txt = '已是最新'; }
  var fresh = (typeof REFRESHED === 'string' ? REFRESHED.slice(5) : '—');
  var mods = BT_MODS.map(function(m){
    var d = dates[m.t];
    var lag = !d || (base && d < base);
    // 与最新日期一致的模块只写名字（日期上面「数据截至」已经写了），落后/缺失的才把日期标出来
    var same = d && base && d === base;
    return '<span class="m' + (lag ? ' lag' : '') + '" title="' + m.nm + ' 数据末端：' +
      (d || '无') + (lag ? '（落后于 ' + base + '）' : '') + '">' + m.nm +
      (same ? '' : ' ' + (d ? d.slice(5) : '—')) + '</span>';
  }).join('');
  el.innerHTML = '<span class="hd"><span class="hd1">数据截至 <b>' + base + '</b> 收盘</span>' +
    '</span>' +
    '<span class="mods">' + mods + '</span>' +
    '<span class="st ' + cls + '">' + txt + '</span>';
  el.title = '各模块末端的交易日如上；标黄表示该模块落后于最新模块。' +
    '自动刷新：工作日 19:30（脚本 scripts/refresh_data.py，全量重建买卖点）';
}

/* 静态说明里原本写死的交易日数与日期区间，改成按当前数据填，避免刷新后文案过期 */
function fillNoteSpans(){
  function set(id, txt){
    var el = document.getElementById(id);
    if (el && txt != null) el.textContent = txt;
  }
  try {
    var dd = DV5.dates, dl = dd[dd.length - 1];
    set('dvNoteSpan', '近五年 ' + dd.length + ' 个交易日（' + dd[0] + ' → ' + dl + '）');
    set('dvNoteWin', dd[0].slice(0, 7) + ' → ' + dl.slice(0, 7) + ' 这同一段 ' + dd.length + ' 天');
  } catch(e){}
  try { set('bkNoteDays', String(BANK.d.length)); } catch(e){}
  try { set('htNoteDays', String(HT.d.length)); } catch(e){}
}

function renderBtCmp(){
  var el = document.getElementById('btCmp');
  if (!el) return;
  var cur = 'div';
  var onBtn = document.querySelector('#btTabs button.on');
  if (onBtn) cur = onBtn.getAttribute('data-t');
  else { try { cur = localStorage.getItem('btTab') || 'div'; } catch(e){} }
  el.innerHTML = posTemps().map(function(x){
    var c = tempColor(x.t), v = x.t == null ? '—' : x.t;
    var pos = x.t == null ? 2 : Math.max(2, Math.min(98, x.t));
    return '<div class="bt-chip' + (x.tab === cur ? ' on' : '') + '" data-t="' + x.tab + '"' +
      ' title="' + (x.t == null ? '暂无数据' : x.t + '/100 · ' + tempWord(x.t)) + '｜' + x.src + '">' +
      '<div class="t1"><span class="nm">' + x.name + '</span>' +
      '<span class="tv" style="color:' + c + '">' + v + '</span></div>' +
      '<div class="src">' + tempWord(x.t) + ' · ' + x.src + '</div>' +
      '<div class="bar"><i style="left:' + pos + '%"></i></div></div>';
  }).join('');
  el.querySelectorAll('.bt-chip').forEach(function(ch){
    ch.onclick = function(){ btShow(ch.getAttribute('data-t'), true); };
  });
}

function htView(){
  var I = htInd(), N = HT.d.length, st = 0, y = HTY[htPeriod];
  if (y){
    var dt = new Date(HT.d[N - 1] + 'T00:00:00Z');
    dt.setUTCFullYear(dt.getUTCFullYear() - y);
    var from = dt.toISOString().slice(0, 10);
    while (st < N && HT.d[st] < from) st++;
  }
  function sl(a){ return a.slice(st); }
  return {st: st, n: N - st, d: sl(HT.d), c: sl(HT.c), a: sl(HT.a),
          ma: sl(I.ma), dd: sl(I.dd), dev: sl(I.dev), ar: sl(I.ar)};
}

function htSetPeriod(p){
  htPeriod = p;
  try { localStorage.setItem('htPer', p); } catch(e){}
  document.querySelectorAll('#htPer button').forEach(function(b){
    b.classList.toggle('on', b.getAttribute('data-p') === p);
    b.onclick = function(){ htSetPeriod(b.getAttribute('data-p')); };
  });
  drawHt();
}

function drawHt(){
  var host = document.getElementById('htChart');
  if (!host || typeof HT === 'undefined') return;
  document.querySelectorAll('#htPer button').forEach(function(b){
    b.classList.toggle('on', b.getAttribute('data-p') === htPeriod);
    b.onclick = function(){ htSetPeriod(b.getAttribute('data-p')); };
  });
  var W = Math.max(420, host.clientWidth || 860), H = 418;
  var L = 56, R = 62, T = 18;
  var yT = T, yB = 196, dT = 224, dB = 292, vT = 320, vB = 388;
  var V = htView(), n = V.n, k = cyTheme();
  var blue = k.dark ? '#5b8def' : '#2f6fdb';
  var sx = function(i){ return L + i * (W - L - R) / (n - 1); };

  var lo = Math.min.apply(null, V.c), hi = Math.max.apply(null, V.c);
  var span = hi - lo, stp = Math.pow(10, Math.floor(Math.log10(span / 4)));
  var cand = [1, 2, 2.5, 5, 10].map(function(m){ return m * stp; });
  for (var ci = 0; ci < cand.length; ci++){ if (span / cand[ci] <= 6){ stp = cand[ci]; break; } }
  lo = Math.floor(lo / stp) * stp; hi = Math.ceil(hi / stp) * stp;
  var sy  = function(v){ return yB - (v - lo) / (hi - lo) * (yB - yT); };
  var syD = function(v){ return dT + (-v) / 0.75 * (dB - dT); };       // 0 → 顶，−75% → 底
  var syV = function(v){ return vB - (v + 0.60) / 1.40 * (vB - vT); }; // −60% → 底，+80% → 顶

  var s = '', i;
  // 价格网格
  var ticks = Math.round((hi - lo) / stp);
  for (var j = 0; j <= ticks; j++){
    var pv = lo + stp * j, py = sy(pv).toFixed(1);
    s += '<line x1="' + L + '" y1="' + py + '" x2="' + (W - R) + '" y2="' + py + '" stroke="' + k.grid + '"/>';
    s += '<text x="' + (L - 8) + '" y="' + (parseFloat(py) + 3.5) + '" text-anchor="end" font-size="10.5" fill="' +
         k.ink3 + '" font-family="inherit">' + pv.toFixed(0) + '</text>';
  }

  // 极端回撤区：dd ≤ −45% 的连续段，整条竖带（价格 + 两个副图）
  var zs = null;
  for (i = 0; i < n; i++){
    var hit = V.dd[i] != null && V.dd[i] <= -0.45;
    if (hit && zs === null) zs = i;
    if ((!hit || i === n - 1) && zs !== null){
      var ze = hit ? i : i - 1;
      if (ze > zs){
        s += '<rect x="' + sx(zs).toFixed(1) + '" y="' + yT + '" width="' + Math.max(1, sx(ze) - sx(zs)).toFixed(1) +
             '" height="' + (vB - yT) + '" fill="' + k.red + '" opacity=".07"/>';
      }
      zs = null;
    }
  }

  // 副图一：回撤
  s += '<text x="' + (L + 3) + '" y="' + (dT - 6) + '" font-size="10" fill="' + k.ink3 + '" font-family="inherit">距 250 日高点回撤</text>';
  [0, -0.25, -0.5, -0.75].forEach(function(g){
    var y = syD(g).toFixed(1);
    s += '<line x1="' + L + '" y1="' + y + '" x2="' + (W - R) + '" y2="' + y + '" stroke="' + k.grid + '"/>';
    s += '<text x="' + (L - 8) + '" y="' + (parseFloat(y) + 3.5) + '" text-anchor="end" font-size="10" fill="' +
         k.ink3 + '" font-family="inherit">' + (g * 100).toFixed(0) + '%</text>';
  });
  var d1 = '', on1 = false;
  for (i = 0; i < n; i++){
    if (V.dd[i] == null){ on1 = false; continue; }
    d1 += (on1 ? 'L' : 'M') + sx(i).toFixed(1) + ' ' + syD(V.dd[i]).toFixed(1) + ' ';
    on1 = true;
  }
  if (d1){
    var p0 = 0; while (p0 < n && V.dd[p0] == null) p0++;
    s += '<path d="' + d1 + 'L' + sx(n - 1).toFixed(1) + ' ' + dT + ' L' + sx(p0).toFixed(1) + ' ' + dT + ' Z" fill="' +
         k.red + '" opacity=".09"/>';
    s += '<path d="' + d1 + '" fill="none" stroke="' + k.red + '" stroke-width="1.2" stroke-opacity=".85"/>';
  }

  // 副图二：年线偏离
  s += '<text x="' + (L + 3) + '" y="' + (vT - 6) + '" font-size="10" fill="' + k.ink3 + '" font-family="inherit">年线偏离（收盘 ÷ MA250 − 1）</text>';
  [-0.6, -0.3, 0, 0.3, 0.6].forEach(function(g){
    var y = syV(g).toFixed(1);
    s += '<line x1="' + L + '" y1="' + y + '" x2="' + (W - R) + '" y2="' + y + '" stroke="' + (g === 0 ? k.nodataLine : k.grid) +
         '"' + (g === 0 ? ' stroke-dasharray="3 3"' : '') + '/>';
    s += '<text x="' + (L - 8) + '" y="' + (parseFloat(y) + 3.5) + '" text-anchor="end" font-size="10" fill="' +
         k.ink3 + '" font-family="inherit">' + (g * 100).toFixed(0) + '%</text>';
  });
  var d2 = '', on2 = false;
  for (i = 0; i < n; i++){
    if (V.dev[i] == null){ on2 = false; continue; }
    d2 += (on2 ? 'L' : 'M') + sx(i).toFixed(1) + ' ' + syV(V.dev[i]).toFixed(1) + ' ';
    on2 = true;
  }
  if (d2) s += '<path d="' + d2 + '" fill="none" stroke="' + k.green + '" stroke-width="1.2" stroke-opacity=".85"/>';

  // 年线
  var d3 = '', on3 = false;
  for (i = 0; i < n; i++){
    if (V.ma[i] == null){ on3 = false; continue; }
    d3 += (on3 ? 'L' : 'M') + sx(i).toFixed(1) + ' ' + sy(V.ma[i]).toFixed(1) + ' ';
    on3 = true;
  }
  if (d3) s += '<path d="' + d3 + '" fill="none" stroke="' + blue + '" stroke-width="1.3" stroke-opacity=".9"/>';

  // 收盘价
  var d0 = '';
  for (i = 0; i < n; i++){ d0 += (i ? 'L' : 'M') + sx(i).toFixed(1) + ' ' + sy(V.c[i]).toFixed(1) + ' '; }
  s += '<path d="' + d0 + '" fill="none" stroke="' + k.ink2 + '" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/>';

  // 历史阶段低点
  HTLOW.forEach(function(dt, idx){
    var ii = V.d.indexOf(dt);
    if (ii < 0) return;
    var x = sx(ii).toFixed(1), y = sy(V.c[ii]).toFixed(1);
    s += '<circle cx="' + x + '" cy="' + y + '" r="4" fill="' + k.card + '" stroke="' + k.ink2 + '" stroke-width="1.6"/>';
    s += '<text x="' + (parseFloat(x) + (idx === 2 ? -8 : 8)) + '" y="' + (parseFloat(y) + 18) + '" text-anchor="' +
         (idx === 2 ? 'end' : 'start') + '" font-size="10" fill="' + k.ink3 + '" font-family="inherit">底 ' +
         V.c[ii].toFixed(0) + '</text>';
  });

  // 过热日黄点：年线偏离 ≥ +25%（历史参考，不是卖点）
  var hs = htHot(), shown = 0, firstX = null, firstY = null;
  hs.forEach(function(gi){
    var ii = V.d.indexOf(HT.d[gi]);
    if (ii < 0) return;
    var hx = sx(ii), hy = sy(V.c[ii]);
    if (firstX == null){ firstX = hx; firstY = hy; }
    shown++;
    s += '<circle cx="' + hx.toFixed(1) + '" cy="' + hy.toFixed(1) + '" r="3.6" fill="' + k.amber +
         '" stroke="' + k.card + '" stroke-width="1.2"/>';
  });
  if (shown && firstX != null){
    s += '<text x="' + (firstX + 7).toFixed(1) + '" y="' + (firstY - 10).toFixed(1) +
         '" font-size="10" fill="' + k.amber + '" font-family="inherit">过热 ×' + shown + '（参考）</text>';
  }

  // x 轴日期
  var longSpan = n > 400, step = Math.ceil(n / 7);
  for (i = 0; i < n; i += step){
    var lb = longSpan ? V.d[i].slice(2, 7).replace('-', '/') : V.d[i].slice(5);
    s += '<text x="' + sx(i).toFixed(1) + '" y="' + (H - 12) + '" text-anchor="middle" font-size="10.5" fill="' +
         k.ink3 + '" font-family="inherit">' + lb + '</text>';
  }

  s += '<g id="htHover"></g>';
  host.querySelectorAll('svg').forEach(function(el){ el.remove(); });
  var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', W); svg.setAttribute('height', H);
  svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
  svg.style.fontFamily = 'inherit';
  svg.innerHTML = s;
  host.appendChild(svg);

  htBind(host, W, H, L, R, T, V, sx, sy, k);
  renderHtSide();
  renderHtCap();
}

function htBind(host, W, H, L, R, T, V, sx, sy, k){
  var n = V.n;
  var tip = document.getElementById('htTip');
  var g = document.getElementById('htHover');
  host.onmousemove = function(e){
    var rect = host.getBoundingClientRect();
    var px = e.clientX - rect.left;
    var i = Math.round((px - L) / ((W - L - R) / (n - 1)));
    i = Math.max(0, Math.min(n - 1, i));
    var x = sx(i).toFixed(1);
    g.innerHTML = '<line x1="' + x + '" y1="' + T + '" x2="' + x + '" y2="' + (H - 28) +
      '" stroke="' + k.ink3 + '" stroke-width="1" stroke-dasharray="2 3" opacity=".7"/>' +
      '<circle cx="' + x + '" cy="' + sy(V.c[i]).toFixed(1) + '" r="3.2" fill="' + k.ink2 +
      '" stroke="' + k.card + '" stroke-width="1.2"/>';
    var dd = V.dd[i], dv = V.dev[i], ar = V.ar[i];
    var pc = function(v){ return v == null ? '—' : (v > 0 ? '+' : '') + (v * 100).toFixed(1) + '%'; };
    var st = htStage(dd, dv), stage = st.t;
    tip.innerHTML = '<div class="h">' + V.d[i] + '</div>' +
      '<div class="r"><i>收盘</i><span>' + V.c[i].toFixed(2) + '</span></div>' +
      '<div class="r"><i>距 250 日高</i><span>' + pc(dd) + '</span></div>' +
      '<div class="r"><i>年线偏离</i><span>' + pc(dv) + '</span></div>' +
      '<div class="r"><i>成交额温度</i><span>' + (ar == null ? '—' : ar.toFixed(2) + '×') + '</span></div>' +
      '<div class="r"><i>成交额</i><span>' + V.a[i].toFixed(0) + ' 亿</span></div>' +
      '<div class="r" style="margin-top:4px;border-top:1px solid ' + k.line + ';padding-top:4px"><i>位置</i>' +
      '<span style="color:' + (st.tone === 'cold' ? k.red : (st.tone === 'hot' ? k.amber : k.ink2)) + '">' + stage + '</span></div>';
    tip.style.opacity = 1;
    var tw = tip.offsetWidth || 160, left = px + 14;
    if (left + tw > host.clientWidth - 4) left = px - tw - 14;
    tip.style.left = Math.max(4, left) + 'px';
    tip.style.top = '14px';
  };
  host.onmouseleave = function(){
    tip.style.opacity = 0;
    if (g) g.innerHTML = '';
  };
}

function renderHtSide(){
  var el = document.getElementById('htSide');
  if (!el || typeof HT === 'undefined') return;
  var I = htInd(), n = HT.c.length, i = n - 1, k = cyTheme();
  var c = HT.c[i], dd = I.dd[i], dv = I.dev[i], ar = I.ar[i], ma = I.ma[i];
  var hi250 = Math.max.apply(null, HT.c.slice(i - 249, i + 1));
  var gap = (hi250 * 0.55) / c - 1;       // 再跌多少进入 −45% 极端区
  var st = htStage(dd, dv), label = st.t, color, bg, bd;
  if (st.tone === 'cold'){ color = k.red; bg = k.redBg; bd = k.red; }
  else if (st.tone === 'hot'){ color = k.amber; bg = k.amberBg; bd = k.amber; }
  else if (st.tone === 'cool' || st.tone === 'mid'){ color = k.ink2; bg = 'var(--card)'; bd = k.line; }
  else { color = k.ink3; bg = 'var(--card)'; bd = k.line; }
  var pc = function(v){ return v == null ? '—' : (v > 0 ? '+' : '') + (v * 100).toFixed(1) + '%'; };
  el.innerHTML =
    '<div class="cy-row"><i>最新收盘 · ' + HT.d[i].slice(5) + '</i><b>' + c.toFixed(2) + '</b></div>' +
    '<div class="cy-row"><i>距 250 日高 ' + hi250.toFixed(0) + '</i><b>' + pc(dd) + '</b></div>' +
    '<div class="cy-row"><i>250 日均线</i><b>' + (ma == null ? '—' : ma.toFixed(0)) + '</b></div>' +
    '<div class="cy-row"><i>年线偏离</i><b>' + pc(dv) + '</b></div>' +
    '<div class="cy-row"><i>成交额温度</i><b>' + (ar == null ? '—' : ar.toFixed(2) + '×') + '</b></div>' +
    '<div class="cy-row"><i>距过热线 +25%</i><b>' + (dv == null ? '—' : (dv >= 0.25 ? '已过热' : '还差 ' + ((0.25 - dv) * 100).toFixed(0) + 'pp')) + '</b></div>' +
    '<div class="cy-row"><i>位置温度</i><b style="color:' + tempColor(htTemp()) + '">' + tempVal(htTemp()) + '</b></div>' +
    '<div class="cy-row"><i>再跌进极端区</i><b>' + (gap < 0 ? '−' + (-gap * 100).toFixed(1) + '%' : '已在区内') + '</b></div>' +
    '<div class="cy-row"><i>历史最低回撤</i><b>' + pc(Math.min.apply(null, I.dd.filter(function(v){ return v != null; }))) + '</b></div>' +
    '<div class="cy-badge" style="color:' + color + ';background:' + bg + ';border-color:' + bd + '">' + label + '</div>';
}

function renderHtCap(){
  var el = document.getElementById('htCap');
  if (!el || typeof HT === 'undefined') return;
  var V = htView(), n = V.n, i = n - 1, per = HTN[htPeriod] || '成立以来';
  var dm = function(v){ return (v > 0 ? '+' : '') + (v * 100).toFixed(1) + '%'; };
  function fwd(idx, kd){ return (idx + kd < n) ? V.c[idx + kd] / V.c[idx] - 1 : null; }
  var mxc = Math.max.apply(null, V.c), mxi = V.c.indexOf(mxc);
  var pk = V.c[0], mdd = 0;
  for (var q = 0; q < n; q++){ if (V.c[q] > pk) pk = V.c[q]; if (V.c[q] / pk - 1 < mdd) mdd = V.c[q] / pk - 1; }
  var mnc = Math.min.apply(null, V.c), mni = V.c.indexOf(mnc);
  var yrs = n / 244;
  var cagr = Math.pow(V.c[i] / V.c[0], 1 / yrs) - 1;
  var dfmt = function(d){ return (+htPeriod >= 2 || htPeriod === '0') ? d.slice(2) : d.slice(5); };
  var HS = htHotStat(), hsAll = htHot(), hsIn = 0;
  for (var hq = 0; hq < hsAll.length; hq++){ if (HT.d[hsAll[hq]] >= V.d[0]) hsIn++; }
  var hotTxt = '';
  if (HS.n){
    hotTxt = '<br><b>图上黄点＝年线偏离 ≥ +25% 的过热日</b>（20 日冷却合并后全历史 <b>' + HS.n + ' 次</b>' +
      (hsIn === HS.n ? '' : '，当前区间显示 ' + hsIn + ' 次') +
      '，' + HS.from.slice(2) + ' ~ ' + HS.to.slice(2) + '，全部落在 2024-09 ~ 2025-10 这一波行情里）。' +
      (HS.med == null ? '' : '之后 60 日中位 <b>' + dm(HS.med) + '</b>，60 日后仍上涨的只有 ' +
        Math.round(HS.up * 100) + '%（' + HS.f + ' 次可统计）。') +
      '样本太少、又全来自同一段上涨，所以黄点只回答「历史上过热长什么样」，<b>不是卖点</b>。';
  }

  var rows = HTLOW.map(function(dt){
    var ii = V.d.indexOf(dt);
    if (ii < 0) return '';
    var f60 = fwd(ii, 60), f120 = fwd(ii, 120), f20 = fwd(ii, 20);
    return '<tr><td>' + dfmt(dt) + '</td><td class="num r">' + V.c[ii].toFixed(0) + '</td>' +
           '<td class="num r">' + dm(V.dd[ii]) + '</td>' +
           '<td class="num r">' + (f20 == null ? '—' : dm(f20)) + '</td>' +
           '<td class="num r">' + (f60 == null ? '—' : dm(f60)) + '</td>' +
           '<td class="num r">' + (f120 == null ? '—' : dm(f120)) + '</td></tr>';
  }).join('');

  el.innerHTML =
    per + ' ' + n + ' 个交易日：区间 <b>' + dm(V.c[i] / V.c[0] - 1) + '</b>（年化 ' + dm(cagr) + '），' +
    '最高 <b>' + mxc.toFixed(0) + '</b>（' + dfmt(V.d[mxi]) + '）、最低 <b>' + mnc.toFixed(0) + '</b>（' + dfmt(V.d[mni]) + '），' +
    '区间内最大回撤 <b>' + dm(mdd) + '</b>。<br>' +
    '现在 ' + V.c[i].toFixed(0) + '：距 250 日高 ' + (V.dd[i] == null ? '—' : dm(V.dd[i])) +
    '、年线偏离 ' + (V.dev[i] == null ? '—' : dm(V.dev[i])) +
    '、成交额温度 ' + (V.ar[i] == null ? '—' : V.ar[i].toFixed(2) + '×') + '。' + hotTxt +
    (rows ? '<div class="rscroll" style="margin-top:8px"><table class="rtab" style="min-width:520px">' +
      '<colgroup><col style="width:110px"><col><col><col><col><col></colgroup>' +
      '<thead><tr><th>历史阶段低点</th><th class="r">点位</th><th class="r">当日回撤</th>' +
      '<th class="r">后 20 日</th><th class="r">后 60 日</th><th class="r">后 120 日</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div>' : '') +
    '<br><span style="color:var(--ink-3)">三行是<b>事后回看挑出来的最低点</b>，所以后面 60 日自然都是涨的 —— 这正是幸存者偏差：' +
    '同一档「回撤 ≤ −45%」按 20 日冷却去数，2021-11 ~ 2022-06 一共触发 <b>9 次</b>，其中 <b>7 次 60 日后还在跌</b>。' +
    '半山腰和山脚用位置指标分不出来，所以这块只报「现在有多冷」，不报「该不该买」。' +
    '2026-10-29 的 3744（回撤 −39%）是这轮的阶段低点，后续样本还没走完，没进表。</span>';
  document.getElementById('htinfo').textContent = per + ' · ' + n + ' 个交易日 · 截至 ' +
    btModDate('ht') + ' · 位置对照，不是买卖信号';
}


/* ── 创业红利比：创业板指 ÷ 中证红利指数（两条都是价格指数，都不含分红） ──
   阈值 0.35 / 0.62 是给定的经验档位，这块的活是把它放到八年数据里验一遍：
   各档占多少天、站进去之后成长的 60 日表现有没有真的比红利好。 */
var DRY = {'0': '全历史', '5': '近五年', '3': '近三年', '1': '近一年'};
var drPeriod = '0';
(function(){
  try {
    var m = /[?&]drp=(0|1|3|5)/.exec(location.search);
    var v = m ? m[1] : localStorage.getItem('drPer');
    if (v && DRY[v]) drPeriod = v;
  } catch(e){}
})();
var DR_BANDS = [
  {lo: 0,    hi: 0.35,     name: '≤ 0.35',      tone: 'buy',  desc: '成长相对便宜 · 分批买成长'},
  {lo: 0.35, hi: 0.62,     name: '0.35 – 0.62', tone: 'mid',  desc: '中性 · 均衡定投'},
  {lo: 0.62, hi: Infinity, name: '≥ 0.62',      tone: 'sell', desc: '成长相对昂贵 · 偏红利'}
];
function drAt(i){ return DR.cy[i] / DR.dv[i]; }
function drLast(){ return drAt(DR.d.length - 1); }
function drBandOf(v){
  for (var i = 0; i < DR_BANDS.length; i++){
    if (v >= DR_BANDS[i].lo && v < DR_BANDS[i].hi) return DR_BANDS[i];
  }
  return DR_BANDS[DR_BANDS.length - 1];
}
/* 全历史分位：温度用这把尺子。跟着图表周期跳会让人以为温度在变 */
function drPct(v){
  var n = DR.d.length, c = 0;
  for (var i = 0; i < n; i++){ if (drAt(i) <= v) c++; }
  return n ? c / n * 100 : 0;
}
function drTemp(){ return Math.round(drPct(drLast())); }
function drMed(a){
  if (!a.length) return null;
  var b = a.slice().sort(function(x, y){ return x - y; }), m = b.length >> 1;
  return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2;
}
function drView(){
  var N = DR.d.length, st = 0, y = +drPeriod;
  if (y){
    var d = new Date(DR.d[N - 1] + 'T00:00:00Z');
    d.setUTCFullYear(d.getUTCFullYear() - y);
    var from = d.toISOString().slice(0, 10);
    while (st < N && DR.d[st] < from) st++;
  }
  var r = [], i;
  for (i = st; i < N; i++) r.push(drAt(i));
  return {st: st, n: N - st, d: DR.d.slice(st), cy: DR.cy.slice(st),
          dv: DR.dv.slice(st), r: r};
}
function drBandStats(V){
  var n = V.n, out = [];
  DR_BANDS.forEach(function(b){
    var days = 0, rcy = [], rdv = [], sp = [], i;
    for (i = 0; i < n; i++){
      var v = V.r[i];
      if (!(v >= b.lo && v < b.hi)) continue;
      days++;
      if (i + 60 < n){
        var a = V.cy[i + 60] / V.cy[i] - 1, c = V.dv[i + 60] / V.dv[i] - 1;
        rcy.push(a); rdv.push(c); sp.push(a - c);
      }
    }
    out.push({b: b, days: days, n60: sp.length,
              mcy: drMed(rcy), mdv: drMed(rdv), msp: drMed(sp)});
  });
  return out;
}
/* 最近一次跨进某档的日期（cur 真、前一天假 = 那天刚进来） */
function drLastEnter(test){
  var n = DR.d.length;
  for (var i = n - 1; i > 0; i--){
    if (test(drAt(i)) && !test(drAt(i - 1))) return DR.d[i];
  }
  return null;
}
function drSetPeriod(p){
  drPeriod = p;
  try { localStorage.setItem('drPer', p); } catch(e){}
  drawDr();
}

/* 两条指数腿的配色跟着主题走（CSS 变量），图例里的小圆点用的是同两个变量 */
function drPal(){
  var cs = null;
  try { cs = getComputedStyle(document.documentElement); } catch(e){}
  var g = function(nm, fb){
    var v = cs ? (cs.getPropertyValue(nm) || '').trim() : '';
    return v || fb;
  };
  return { cy: g('--dr-cy', '#c2410c'), dv: g('--dr-dv', '#2f6fd0') };
}

function drawDr(){
  var host = document.getElementById('drChart');
  if (!host || typeof DR === 'undefined') return;
  document.querySelectorAll('#drPer button').forEach(function(b){
    b.classList.toggle('on', b.getAttribute('data-p') === drPeriod);
    b.onclick = function(){ drSetPeriod(b.getAttribute('data-p')); };
  });
  var V = drView(), n = V.n, k = cyTheme(), P = drPal();
  var W = Math.max(420, host.clientWidth || 860);
  var L = 52, R = 74, T = 26, B = 34, MAIN = 284, GAP = 30, SUB = 88;
  var H = T + MAIN + GAP + SUB + B;
  var MB = T + MAIN, ST = MB + GAP, SB = ST + SUB;

  /* 上图（主）：比值。两条分界线始终画进来，切到短周期也得看见「离档位还差多远」 */
  var lo = Math.min.apply(null, V.r), hi = Math.max.apply(null, V.r);
  lo = Math.min(lo, 0.35); hi = Math.max(hi, 0.62);
  var pad = (hi - lo) * 0.10 || 0.02;
  lo -= pad; hi += pad;

  /* 下图（副）：两条指数各按「本区间首日 = 100」归一化。
     2465 和 5532 直接摆一起会把红利的波动压平；而叠在主图上，三条线相关性太高、
     会糊成一团，所以单开一区、与主图共用 x 轴。真实点位在鼠标提示和右侧读数列里。 */
  var ncy = [], ndv = [], j;
  for (j = 0; j < n; j++){ ncy.push(V.cy[j] / V.cy[0] * 100); ndv.push(V.dv[j] / V.dv[0] * 100); }
  var nlo = Math.min(Math.min.apply(null, ncy), Math.min.apply(null, ndv));
  var nhi = Math.max(Math.max.apply(null, ncy), Math.max.apply(null, ndv));
  var npad = (nhi - nlo) * 0.10 || 4;
  nlo -= npad; nhi += npad;

  var sx = function(i){ return L + i * (W - L - R) / (n - 1); };
  var sy = function(v){ return T + (hi - v) / (hi - lo) * MAIN; };
  var ny = function(v){ return ST + (nhi - v) / (nhi - nlo) * SUB; };
  var s = '', i;

  // 三档底色：下绿（成长便宜）、上红（成长昂贵）
  s += '<rect x="' + L + '" y="' + sy(0.35).toFixed(1) + '" width="' + (W - L - R) +
       '" height="' + (sy(lo) - sy(0.35)).toFixed(1) + '" fill="' + k.green + '" opacity=".09"/>';
  s += '<rect x="' + L + '" y="' + T + '" width="' + (W - L - R) +
       '" height="' + (sy(0.62) - T).toFixed(1) + '" fill="' + k.red + '" opacity=".09"/>';

  // 主图横网格 + 左轴刻度
  var stp = 0.1;
  for (var v = Math.ceil(lo / stp) * stp; v <= hi + 1e-9; v += stp){
    var py = sy(v).toFixed(1);
    s += '<line x1="' + L + '" y1="' + py + '" x2="' + (W - R) + '" y2="' + py + '" stroke="' + k.grid + '"/>';
    s += '<text x="' + (L - 8) + '" y="' + (parseFloat(py) + 3.5) + '" text-anchor="end" font-size="10.5" fill="' +
         k.ink3 + '" font-family="inherit">' + v.toFixed(2) + '</text>';
  }

  // 时间刻度：竖网格只铺在主图，日期只写在最底下一行（两区共用一根 x 轴）
  var step = Math.ceil(n / 7);
  for (i = 0; i < n; i += step){
    var vx = sx(i).toFixed(1);
    s += '<line x1="' + vx + '" y1="' + T + '" x2="' + vx + '" y2="' + MB + '" stroke="' + k.grid + '"/>';
    var lb = n > 400 ? V.d[i].slice(2, 7).replace('-', '/') : V.d[i].slice(5);
    s += '<text x="' + vx + '" y="' + (H - 12) + '" text-anchor="middle" font-size="10.5" fill="' +
         k.ink3 + '" font-family="inherit">' + lb + '</text>';
  }

  // 两条分界线
  [[0.35, k.green, '便宜线 0.35'], [0.62, k.red, '昂贵线 0.62']].forEach(function(z){
    var y = sy(z[0]).toFixed(1);
    s += '<line x1="' + L + '" y1="' + y + '" x2="' + (W - R) + '" y2="' + y + '" stroke="' + z[1] +
         '" stroke-width="1.3" stroke-dasharray="5 4" stroke-opacity=".9"/>';
    s += '<text x="' + (W - R + 7) + '" y="' + (parseFloat(y) + 3.5) + '" font-size="10.5" fill="' + z[1] +
         '" font-family="inherit">' + z[2] + '</text>';
  });

  // 比值线
  var d = '';
  for (i = 0; i < n; i++){ d += (i ? 'L' : 'M') + sx(i).toFixed(1) + ' ' + sy(V.r[i]).toFixed(1) + ' '; }
  s += '<path d="' + d + '" fill="none" stroke="' + k.ink2 +
       '" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>';

  // 当前点
  var cx = sx(n - 1), cy = sy(V.r[n - 1]);
  s += '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="4.2" fill="' + k.card +
       '" stroke="' + k.ink + '" stroke-width="2"/>';

  /* ── 副图：两条指数腿 ── */
  s += '<line x1="' + L + '" y1="' + ST + '" x2="' + (W - R) + '" y2="' + ST + '" stroke="' + k.line + '"/>';
  if (nlo < 100 && nhi > 100){
    var by = ny(100).toFixed(1);
    s += '<line x1="' + L + '" y1="' + by + '" x2="' + (W - R) + '" y2="' + by + '" stroke="' + k.ink3 +
         '" stroke-width="1" stroke-dasharray="3 3" stroke-opacity=".45"/>';
  }
  var nstp = (nhi - nlo) > 120 ? 50 : ((nhi - nlo) > 60 ? 25 : 10);
  for (var nv = Math.ceil(nlo / nstp) * nstp; nv <= nhi + 1e-9; nv += nstp){
    var qy = ny(nv).toFixed(1);
    s += '<text x="' + (L - 8) + '" y="' + (parseFloat(qy) + 3.5) + '" text-anchor="end" font-size="10" fill="' +
         k.ink3 + '" font-family="inherit">' + nv + '</text>';
  }
  [[ncy, P.cy], [ndv, P.dv]].forEach(function(z){
    var dd = '';
    for (var q = 0; q < n; q++){ dd += (q ? 'L' : 'M') + sx(q).toFixed(1) + ' ' + ny(z[0][q]).toFixed(1) + ' '; }
    s += '<path d="' + dd + '" fill="none" stroke="' + z[1] +
         '" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/>';
  });
  s += '<text x="' + L + '" y="' + (ST - 11) + '" font-size="10" fill="' + k.ink3 +
       '" font-family="inherit">两条指数腿 · 区间首日＝100（看相对强弱，不看点位）</text>';

  s += '<g id="drHover"></g>';
  host.querySelectorAll('svg').forEach(function(el){ el.remove(); });
  var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', W); svg.setAttribute('height', H);
  svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
  svg.style.fontFamily = 'inherit';
  svg.innerHTML = s;
  host.appendChild(svg);

  drBind(host, {W: W, H: H, L: L, R: R, T: T, SB: SB, V: V,
                sx: sx, sy: sy, ny: ny, ncy: ncy, ndv: ndv, P: P, k: k});
  renderDrSide();
  renderDrCap();
}

function drBind(host, O){
  var W = O.W, H = O.H, L = O.L, R = O.R, T = O.T, SB = O.SB, V = O.V, k = O.k;
  var sx = O.sx, sy = O.sy, ny = O.ny, P = O.P;
  var n = V.n;
  var tip = document.getElementById('drTip');
  var g = document.getElementById('drHover');
  var pctTxt = function(v){
    var a = Math.abs(v) < 0.0005 ? 0 : v;
    return (a > 0 ? '+' : (a < 0 ? '−' : '')) + Math.abs(a * 100).toFixed(1) + '%';
  };
  var chgHtml = function(v){
    var c = v > 0.0005 ? k.red : (v < -0.0005 ? k.green : k.ink3);
    return ' <em style="font-style:normal;font-size:11px;color:' + c + '">' + pctTxt(v) + '</em>';
  };
  host.onmousemove = function(e){
    var rect = host.getBoundingClientRect();
    var px = e.clientX - rect.left;
    var i = Math.round((px - L) / ((W - L - R) / (n - 1)));
    i = Math.max(0, Math.min(n - 1, i));
    var x = sx(i).toFixed(1), y = sy(V.r[i]).toFixed(1);
    g.innerHTML = '<line x1="' + x + '" y1="' + T + '" x2="' + x + '" y2="' + SB +
      '" stroke="' + k.ink3 + '" stroke-width="1" stroke-dasharray="2 3" opacity=".7"/>' +
      '<circle cx="' + x + '" cy="' + y + '" r="3.2" fill="' + k.ink + '" stroke="' + k.card + '" stroke-width="1.2"/>' +
      '<circle cx="' + x + '" cy="' + ny(O.ncy[i]).toFixed(1) + '" r="2.6" fill="' + P.cy +
      '" stroke="' + k.card + '" stroke-width="1"/>' +
      '<circle cx="' + x + '" cy="' + ny(O.ndv[i]).toFixed(1) + '" r="2.6" fill="' + P.dv +
      '" stroke="' + k.card + '" stroke-width="1"/>';
    var b = drBandOf(V.r[i]);
    var bc = b.tone === 'buy' ? k.green : (b.tone === 'sell' ? k.red : k.ink2);
    tip.innerHTML = '<div class="h">' + V.d[i] + '</div>' +
      '<div class="r"><i>比值</i><span>' + V.r[i].toFixed(4) + '</span></div>' +
      '<div class="r"><i style="color:' + P.cy + '">创业板指</i><span>' + V.cy[i].toFixed(2) +
        chgHtml(V.cy[i] / V.cy[0] - 1) + '</span></div>' +
      '<div class="r"><i style="color:' + P.dv + '">中证红利</i><span>' + V.dv[i].toFixed(2) +
        chgHtml(V.dv[i] / V.dv[0] - 1) + '</span></div>' +
      '<div class="r" style="margin-top:4px;border-top:1px solid ' + k.line + ';padding-top:4px"><i>档位</i>' +
      '<span style="color:' + bc + '">' + b.name + '</span></div>';
    tip.style.opacity = 1;
    var tw = tip.offsetWidth || 168, left = px + 14;
    if (left + tw > host.clientWidth - 4) left = px - tw - 14;
    tip.style.left = Math.max(4, left) + 'px';
    tip.style.top = '14px';
  };
  host.onmouseleave = function(){
    tip.style.opacity = 0;
    if (g) g.innerHTML = '';
  };
}

function renderDrSide(){
  var el = document.getElementById('drSide');
  if (!el || typeof DR === 'undefined') return;
  var i = DR.d.length - 1, last = drLast(), b = drBandOf(last), k = cyTheme();
  var pct = drPct(last);
  var to35 = (last - 0.35) / last * 100;      // 还要跌多少才进便宜区
  var to62 = (0.62 - last) / last * 100;      // 还要涨多少才进昂贵区
  var color = b.tone === 'buy' ? k.green : (b.tone === 'sell' ? k.red : k.ink2);
  el.innerHTML =
    '<div class="cy-row"><i>最新比值 · ' + DR.d[i].slice(5) + '</i><b>' + last.toFixed(4) + '</b></div>' +
    '<div class="cy-row"><i>创业板指</i><b>' + DR.cy[i].toFixed(2) + '</b></div>' +
    '<div class="cy-row"><i>中证红利</i><b>' + DR.dv[i].toFixed(2) + '</b></div>' +
    '<div class="cy-row"><i>八年分位</i><b>' + pct.toFixed(0) + '%</b></div>' +
    '<div class="cy-row"><i>距便宜线 0.35</i><b>' + (to35 > 0 ? '−' + to35.toFixed(1) + '%' : '已在区内') + '</b></div>' +
    '<div class="cy-row"><i>距昂贵线 0.62</i><b>' + (to62 > 0 ? '+' + to62.toFixed(1) + '%' : '已在区内') + '</b></div>' +
    '<div class="cy-row"><i>位置温度</i><b style="color:' + tempColor(drTemp()) + '">' + tempVal(drTemp()) + '</b></div>' +
    '<div class="cy-badge" style="color:' + color + ';background:var(--card);border-color:' + color + '">' + b.name + ' · ' + b.desc + '</div>';
}

(function(){
  var m = /[?&]cy=([0-5])/.exec(location.search);
  if (m) cyPeriod = m[1];
  else { try { var v = localStorage.getItem('cyPer'); if (v && CYN[v] !== undefined) cyPeriod = v; } catch(e){} }
})();

function renderDrCap(){
  var el = document.getElementById('drCap');
  if (!el || typeof DR === 'undefined') return;
  var V = drView(), n = V.n, per = DRY[drPeriod] || '全历史', k = cyTheme();
  // 统一：正数带 +、负数用 U+2212、极小值归零（避免 -0.0%）
  var pms = function(v, unit){
    if (v == null) return '—';
    var a = Math.abs(v) < 0.0005 ? 0 : v;
    return (a > 0 ? '+' : (a < 0 ? '−' : '')) + Math.abs(a * 100).toFixed(1) + (unit || '%');
  };
  var dm = function(v){ return pms(v, '%'); };
  var last = drLast(), band = drBandOf(last), pct = drPct(last);
  var mx = Math.max.apply(null, V.r), mn = Math.min.apply(null, V.r);
  var mxi = V.r.indexOf(mx), mni = V.r.indexOf(mn);
  var dfmt = function(d){ return (+drPeriod >= 2 || drPeriod === '0') ? d.slice(2) : d.slice(5); };
  var bc = band.tone === 'buy' ? k.green : (band.tone === 'sell' ? k.red : k.ink2);

  // 三档验证表（当前区间内）
  var stats = drBandStats(V), tot = 0;
  stats.forEach(function(x){ tot += x.days; });
  var body = document.getElementById('drBandBody');
  if (body){
    body.innerHTML = stats.map(function(x){
      var tone = x.b.tone === 'buy' ? k.green : (x.b.tone === 'sell' ? k.red : k.ink2);
      var spCol = x.msp == null ? k.ink3 : (x.msp >= 0 ? k.red : k.green);
      return '<tr><td style="color:' + tone + ';font-weight:600">' + x.b.name + '</td>' +
        '<td>' + x.b.desc + '</td>' +
        '<td class="num r">' + (tot ? (x.days / tot * 100).toFixed(1) + '%' : '—') + '</td>' +
        '<td class="num r">' + x.days + '</td>' +
        '<td class="num r">' + (x.n60 ? dm(x.mcy) : '—') + '</td>' +
        '<td class="num r">' + (x.n60 ? dm(x.mdv) : '—') + '</td>' +
        '<td class="num r" style="font-weight:600;color:' + spCol + '">' +
          (x.msp == null ? '—' : pms(x.msp, 'pp')) + '</td></tr>';
    }).join('');
  }

  // 最近一次进入便宜 / 昂贵档，以及那之后两腿各走了多少
  function fwdFull(dstr, kd){
    var i = DR.d.indexOf(dstr);
    if (i < 0 || i + kd >= DR.d.length) return null;
    return {cy: DR.cy[i + kd] / DR.cy[i] - 1, dv: DR.dv[i + kd] / DR.dv[i] - 1};
  }
  var e35 = drLastEnter(function(v){ return v < 0.35; });
  var e62 = drLastEnter(function(v){ return v >= 0.62; });
  function evTxt(label, dstr){
    if (!dstr) return '';
    var f = fwdFull(dstr, 60);
    return '最近一次' + label + '是 <b>' + dstr + '</b>' +
      (f ? '，之后 60 日创业板 <b>' + dm(f.cy) + '</b>、中证红利 <b>' + dm(f.dv) + '</b>（差 ' +
           pms(f.cy - f.dv, 'pp') + '）' : '，60 日还没走完') + '。';
  }

  var gapTxt = '';
  if (last < 0.62) gapTxt += '，涨到昂贵线 0.62 还得 <b>+' + ((0.62 / last - 1) * 100).toFixed(1) + '%</b>';
  if (last > 0.35) gapTxt += '，跌回便宜线 0.35 得 <b>−' + ((1 - 0.35 / last) * 100).toFixed(1) + '%</b>';

  el.innerHTML =
    per + ' ' + n + ' 个交易日：比值最高 <b>' + mx.toFixed(4) + '</b>（' + dfmt(V.d[mxi]) + '）、最低 <b>' +
    mn.toFixed(4) + '</b>（' + dfmt(V.d[mni]) + '）。<br>' +
    '现在 <b style="color:' + bc + '">' + last.toFixed(4) + '</b>，落在 <b style="color:' + bc + '">' +
    band.name + '</b>（' + band.desc + '），八年分位 <b>' + pct.toFixed(0) + '%</b>' + gapTxt + '。<br>' +
    evTxt('掉进 ≤ 0.35 的便宜区', e35) + evTxt('站上 ≥ 0.62 的昂贵区', e62) +
    '<br><span style="color:var(--ink-3)">' +
    '下方副图把两条腿按区间首日归一，用来看清「比值是谁抬上去的」：比值往上，要么创业板涨得更快、要么红利在跌。' +
    '表里「之后 60 日」取<b>中位数</b>，差＝创业板 − 红利。' +
    '同一档内相邻交易日高度重叠、不是独立样本，所以看方向、不看绝对幅度。</span>';

  var info = document.getElementById('drinfo');
  if (info) info.textContent = per + ' · ' + n + ' 个交易日 · 截至 ' + btModDate('dr') +
    ' · 比值＝创业板指 ÷ 中证红利（都是价格指数）';
}

/* 今日页专属：研究页没有 KPI/分组/三世界这些容器 */
if (document.getElementById('kpis')){
  renderKpis(); renderStrip(); renderGrid(); renderSplit();   // 到价提醒由下面 loadLines() 异步拉
}
/* 全部标的表在研究页，靠 #tb 判断 */
if (document.getElementById('tb')){ attachAnchor(); attachMacd(); renderChips(); renderTable(); }


/* ── 银行股 买卖点回测：大行看股息率、城商行看 PB 分位 ── */
var bkCode = 'sh601398', bkPeriod = '5';
(function(){
  var m1 = /[?&]bk=(sz399986|sh601398|sh600036|sz002142)/.exec(location.search);
  var m2 = /[?&]bkp=([235])/.exec(location.search);
  if (m1) bkCode = m1[1];
  if (m2) bkPeriod = m2[1];
  try {
    if (!m1){ var v1 = localStorage.getItem('bkCode'); if (/^(sz399986|sh601398|sh600036|sz002142)$/.test(v1 || '')) bkCode = v1; }
    if (!m2){ var v2 = localStorage.getItem('bkPer'); if (v2 === '2' || v2 === '3' || v2 === '5') bkPeriod = v2; }
  } catch(e){}
})();
var BKY = {'5': 5, '3': 3, '2': 2};
var BKORDER = ['sz399986', 'sh601398', 'sh600036', 'sz002142'];

function bkMeta(){ return BANK.meta[bkCode]; }

/* 分红再投资总回报序列（收益计量专用）。
   图上价格线仍是不复权市价：除息日真实回落，那是当时能成交的价格，信号按它判定。
   但「按信号执行 vs 买入持有」「买点后 N 日」必须把每次派现按前收盘价再投回去，
   否则银行股每年 3~6% 的现金分红会被记成亏损。
   事件表 = 公告的除息日 + 每股派现（BANK.div，刷新脚本按公告维护）。
   中证银行是价格指数、无个股派现事件，tr 与 c 相同；成分股分红另在页面标注。 */
function bkTr(code){
  var raw = BANK.s[code];
  if (raw._tr) return raw._tr;
  var ev = (BANK.div && BANK.div[code]) || [], mp = {}, i;
  for (i = 0; i < ev.length; i++) mp[ev[i][0]] = (mp[ev[i][0]] || 0) + ev[i][1];
  var c = raw.c, n = c.length, out = new Array(n), nav = null, prev = null;
  for (i = 0; i < n; i++){
    if (c[i] == null){ out[i] = null; continue; }
    if (nav == null){ nav = c[i]; out[i] = nav; prev = c[i]; continue; }
    nav = nav * (c[i] + (mp[BANK.d[i]] || 0)) / prev;
    out[i] = nav; prev = c[i];
  }
  raw._tr = out;
  return out;
}
/* 股息率锚的逐日水位：原来图上水平线按「最新年度分红」画一条直线，
   历史信号却按「当年年度分红」判定 —— 招行 2021-11 在 51.30 标了卖点、线却在 57.60。
   改成按当日隐含分红反推的阶梯线，线与信号严格同源。 */
function bkLv(code, kind, idx){
  var raw = BANK.s[code], m = BANK.meta[code], key = '_lv_' + kind;
  if (m.anchor !== 'dy') return null;
  if (!raw[key]){
    var n = raw.c.length, a = new Array(n), i;
    for (i = 0; i < n; i++){
      a[i] = (raw.c[i] != null && raw.dy[i] != null)
        ? (raw.dy[i] * raw.c[i] / 100) / (m[kind] / 100) : null;
    }
    raw[key] = a;
  }
  var arr = raw[key];
  return arr[idx == null ? arr.length - 1 : idx];
}
/* 分位窗口标注：指数用蛋卷周频 500 周（十年），宁波用日频 1250 日（五年） */
function bkWin(code){
  if (code === 'sz399986') return '周频十年';
  return BANK.meta[code].anchor === 'dy' ? '日频十年' : '日频五年';
}

function bkView(){
  var raw = BANK.s[bkCode], N = BANK.d.length, st = 0;
  var y = BKY[bkPeriod] || 5;
  var dt = new Date(BANK.d[N - 1] + 'T00:00:00Z');
  dt.setUTCFullYear(dt.getUTCFullYear() - y);
  var from = dt.toISOString().slice(0, 10);
  while (st < N && BANK.d[st] < from) st++;
  var M = N - st;
  function sl(a){ return a.slice(st); }
  return {
    st: st, n: M, d: sl(BANK.d), c: sl(raw.c), tr: sl(bkTr(bkCode)), pb: sl(raw.pb),
    dy: sl(raw.dy), pbp: sl(raw.pbp),
    b: raw.b.filter(function(i){ return i >= st; }).map(function(i){ return i - st; }),
    s: raw.s.filter(function(i){ return i >= st; }).map(function(i){ return i - st; })
  };
}

function bkSetCode(c){
  bkCode = c;
  try { localStorage.setItem('bkCode', c); } catch(e){}
  drawBank(); renderBkSide(); renderBkCap();
  renderBtCmp();
}
function bkSetPeriod(p){
  bkPeriod = p;
  try { localStorage.setItem('bkPer', p); } catch(e){}
  drawBank(); renderBkCap();
}

function drawBank(){
  var host = document.getElementById('bkChart');
  if (!host || typeof BANK === 'undefined') return;
  document.querySelectorAll('#bkPer button').forEach(function(b){
    b.classList.toggle('on', b.getAttribute('data-p') === bkPeriod);
    b.onclick = function(){ bkSetPeriod(b.getAttribute('data-p')); };
  });
  var tabs = document.getElementById('bkTabs');
  if (tabs && !tabs.dataset.done){
    tabs.innerHTML = BKORDER.map(function(c){
      return '<button class="dv-tab" data-c="' + c + '">' + BANK.meta[c].name + '</button>';
    }).join('');
    tabs.dataset.done = '1';
  }
  document.querySelectorAll('#bkTabs .dv-tab').forEach(function(b){
    b.classList.toggle('on', b.getAttribute('data-c') === bkCode);
    b.onclick = function(){ bkSetCode(b.getAttribute('data-c')); };
  });

  // 右栏信息卡比图表高，若 SVG 固定 386px 会在左下留出一大块空白。
  // 先渲染右栏再量高度，让图表与右栏等高；386 时各坐标与原值完全一致。
  var sideEl = document.getElementById('bkSide');
  if (sideEl && typeof renderBkSide === 'function') renderBkSide();
  var sideH = sideEl ? sideEl.offsetHeight : 0;
  var W = Math.max(420, host.clientWidth || 860);
  var H = Math.max(386, Math.min(520, sideH - 12 || 386));
  var L = 56, R = 66, T = 32, yT = 32;
  var y2B = H - 32, y2T = y2B - 62, yB = y2T - 44;
  var V = bkView(), n = V.n, m = bkMeta(), k = cyTheme();
  var isDy = m.anchor === 'dy';
  var sx = function(i){ return L + i * (W - L - R) / (n - 1); };
  var cw = (W - L - R) / (n - 1);

  var vals = V.c.filter(function(v){ return v != null; });
  var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
  if (isDy){
    if (m.pBuy < lo * 1.02) lo = Math.min(lo, m.pBuy * 0.985);
    if (m.pSell < hi * 1.16) hi = Math.max(hi, m.pSell * 1.015);
  }
  var span = hi - lo, stp = Math.pow(10, Math.floor(Math.log10(span / 4)));
  var cand = [1, 2, 2.5, 5, 10].map(function(x){ return x * stp; });
  for (var ci = 0; ci < cand.length; ci++){ if (span / cand[ci] <= 6){ stp = cand[ci]; break; } }
  lo = Math.floor(lo / stp) * stp; hi = Math.ceil(hi / stp) * stp;
  var sy = function(v){ return yB - (v - lo) / (hi - lo) * (yB - yT); };

  var s = '';

  // x 轴时间刻度：5 年按年、2~3 年按半年、更短按季度
  var bkAbsM = function(ds){ return (+ds.slice(0, 4)) * 12 + (+ds.slice(5, 7)) - 1; };
  var bkSpanM = bkAbsM(V.d[n - 1]) - bkAbsM(V.d[0]);
  var bkGapM = bkSpanM >= 30 ? 12 : (bkSpanM >= 12 ? 6 : 3);
  var bkMarks = [];
  for (var bkY = 0; bkY < n; bkY++){
    var bkDs = V.d[bkY];
    if (bkY > 0 && bkDs.slice(0, 7) === V.d[bkY - 1].slice(0, 7)) continue;   // 只取每月首个交易日
    if (bkY > 0 && bkAbsM(bkDs) % bkGapM !== 0) continue;
    bkMarks.push({ x: sx(bkY), ds: bkDs, yr: bkSpanM >= 12 && bkDs.slice(5, 7) === '01' });
  }
  // 年份分界线画在价格线之前，避免竖线压在走势上
  bkMarks.forEach(function(mk){
    if (!mk.yr) return;
    s += '<line x1="' + mk.x.toFixed(1) + '" y1="' + yT + '" x2="' + mk.x.toFixed(1) + '" y2="' + y2B +
         '" stroke="' + k.grid + '" stroke-width="1"/>';
  });

  var ticks = Math.round((hi - lo) / stp);
  for (var j = 0; j <= ticks; j++){
    var tv = lo + stp * j, ty = sy(tv).toFixed(1);
    s += '<line x1="' + L + '" y1="' + ty + '" x2="' + (W - R) + '" y2="' + ty + '" stroke="' + k.grid + '"/>';
    s += '<text x="' + (L - 8) + '" y="' + (parseFloat(ty) + 3.5) + '" text-anchor="end" font-size="10.5" fill="' +
         k.ink3 + '" font-family="inherit">' + tv.toFixed(2) + '</text>';
  }

  var buyTest = isDy
    ? function(i){ return V.dy[i] != null && V.dy[i] >= m.buy; }
    : function(i){ return V.pbp[i] != null && V.pbp[i] <= m.buy; };
  var sellTest = isDy
    ? function(i){ return V.dy[i] != null && V.dy[i] <= m.warn; }
    : function(i){ return V.pbp[i] != null && V.pbp[i] >= m.sell; };
  function zoneRects(test, color, op){
    var out = '', i = 0;
    while (i < n){
      if (!test(i)){ i++; continue; }
      var j2 = i;
      while (j2 + 1 < n && test(j2 + 1)) j2++;
      var x0 = Math.max(L, sx(i) - cw / 2), x1 = Math.min(W - R, sx(j2) + cw / 2);
      out += '<rect x="' + x0.toFixed(1) + '" y="' + yT + '" width="' + Math.max(1.5, x1 - x0).toFixed(1) +
             '" height="' + (y2B - yT) + '" fill="' + color + '" opacity="' + op + '"/>';
      i = j2 + 1;
    }
    return out;
  }
  s += zoneRects(buyTest, k.green, .075);
  s += zoneRects(sellTest, k.red, .07);

  if (isDy){
    // 三条线改阶梯：逐年分红不同，用当日隐含年度分红反推水位，与历史信号同源
    var lvDefs = [
      {k: 'buy',  color: k.green, dash: '5 4', op: 1,  pre: '买点 '},
      {k: 'warn', color: k.red,   dash: '2 4', op: .5, pre: '警戒 '},
      {k: 'sell', color: k.red,   dash: '6 3', op: 1,  pre: '卖点 '}
    ];
    var lvLabels = [];
    lvDefs.forEach(function(z){
      var d = '', pen = false, lastV = null, lastY = null, i;
      for (i = 0; i < n; i += 10){
        var v = bkLv(bkCode, z.k, V.st + i);
        if (v == null || v < lo || v > hi){ pen = false; continue; }
        var yy = sy(v);
        d += (pen ? 'H' + sx(i).toFixed(1) + ' V' : 'M' + sx(i).toFixed(1) + ' ') + yy.toFixed(1) + ' ';
        pen = true; lastV = v; lastY = yy;
      }
      if (d) s += '<path d="' + d + '" fill="none" stroke="' + z.color + '" stroke-width="1.1" stroke-dasharray="' +
                  z.dash + '" opacity="' + z.op + '"/>';
      if (lastV != null) lvLabels.push({y: lastY, v: lastV, color: z.color, op: z.op, pre: z.pre});
    });
    lvLabels.sort(function(a, b){ return a.y - b.y; });
    for (var li = 1; li < lvLabels.length; li++){
      if (lvLabels[li].y - lvLabels[li - 1].y < 12) lvLabels[li].y = lvLabels[li - 1].y + 12;
    }
    lvLabels.forEach(function(z){
      s += '<text x="' + (W - R + 5) + '" y="' + (z.y + 3.5).toFixed(1) + '" font-size="9" fill="' + z.color +
           '" font-family="inherit" opacity="' + z.op + '">' + z.pre + z.v.toFixed(2) + '</text>';
    });
  }

  var d1 = '', pen1 = false;
  for (var a = 0; a < n; a++){
    if (V.c[a] == null){ pen1 = false; continue; }
    d1 += (pen1 ? 'L' : 'M') + sx(a).toFixed(1) + ' ' + sy(V.c[a]).toFixed(1) + ' ';
    pen1 = true;
  }
  s += '<path d="' + d1 + '" fill="none" stroke="' + k.ink2 + '" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"/>';

  var isPct = !isDy, sy2;
  if (isPct){
    sy2 = function(v){ return y2B - v / 100 * (y2B - y2T); };
    s += '<rect x="' + L + '" y="' + sy2(m.buy).toFixed(1) + '" width="' + (W - L - R) + '" height="' +
         (y2B - sy2(m.buy)).toFixed(1) + '" fill="' + k.greenBg + '"/>';
    s += '<rect x="' + L + '" y="' + y2T + '" width="' + (W - L - R) + '" height="' +
         (sy2(m.sell) - y2T).toFixed(1) + '" fill="' + k.redBg + '"/>';
    [0, 25, 50, 75, 100].forEach(function(v){
      var y = sy2(v).toFixed(1);
      s += '<text x="' + (L - 8) + '" y="' + (parseFloat(y) + 3.5) + '" text-anchor="end" font-size="9.5" fill="' +
           k.ink3 + '" font-family="inherit">' + v + '%</text>';
    });
  } else {
    var dv = V.dy.filter(function(v){ return v != null; });
    var dlo = Math.max(0, Math.min.apply(null, dv.concat([m.sell])) - 0.4);
    var dhi = Math.max.apply(null, dv.concat([m.buy])) + 0.4;
    sy2 = function(v){ return y2B - (v - dlo) / (dhi - dlo) * (y2B - y2T); };
    s += '<rect x="' + L + '" y="' + y2T + '" width="' + (W - L - R) + '" height="' +
         (sy2(m.buy) - y2T).toFixed(1) + '" fill="' + k.greenBg + '"/>';
    s += '<rect x="' + L + '" y="' + sy2(m.sell).toFixed(1) + '" width="' + (W - L - R) + '" height="' +
         (y2B - sy2(m.sell)).toFixed(1) + '" fill="' + k.redBg + '"/>';
    [m.sell, m.buy].forEach(function(v){
      var y = sy2(v).toFixed(1);
      s += '<text x="' + (L - 8) + '" y="' + (parseFloat(y) + 3.5) + '" text-anchor="end" font-size="9.5" fill="' +
           k.ink3 + '" font-family="inherit">' + v.toFixed(1) + '</text>';
    });
  }
  var d2 = '', pen2 = false;
  for (var b2 = 0; b2 < n; b2++){
    var vv = isPct ? V.pbp[b2] : V.dy[b2];
    if (vv == null){ pen2 = false; continue; }
    d2 += (pen2 ? 'L' : 'M') + sx(b2).toFixed(1) + ' ' + sy2(vv).toFixed(1) + ' ';
    pen2 = true;
  }
  s += '<path d="' + d2 + '" fill="none" stroke="' + k.ink3 + '" stroke-width="1.2" stroke-opacity=".9"/>';
  s += '<line x1="' + L + '" y1="' + y2B + '" x2="' + (W - R) + '" y2="' + y2B + '" stroke="' + k.grid + '"/>';

  // x 轴时间刻度：5 年按年、2~3 年按半年、更短按季度落点（先算好位置，年份分界线要画在价格线下面）
  var bkLastX = -999;
  bkMarks.concat([{ x: sx(n - 1), ds: V.d[n - 1] }]).forEach(function(mk){
    if (mk.x - bkLastX < 44) return;
    bkLastX = mk.x;
    s += '<line x1="' + mk.x.toFixed(1) + '" y1="' + y2B + '" x2="' + mk.x.toFixed(1) + '" y2="' + (y2B + 4) +
         '" stroke="' + k.ink3 + '" stroke-width="1" opacity=".45"/>';
    s += '<text x="' + mk.x.toFixed(1) + '" y="' + (H - 11) + '" text-anchor="middle" font-size="10.5" fill="' +
         k.ink3 + '" font-family="inherit">' + mk.ds.slice(2, 7).replace('-', '/') + '</text>';
  });

  s += '<text x="' + L + '" y="14" font-size="10" fill="' + k.ink3 + '" font-family="inherit">' +
       (isDy ? '收盘价 · 绿底＝股息率达标区（价格越低越绿）' : '收盘价 · 绿底＝PB 分位 ≤' + m.buy + '%') + '</text>';
  s += '<text x="' + L + '" y="' + (y2T - 7) + '" font-size="10" fill="' + k.ink3 + '" font-family="inherit">' +
       (isDy ? '股息率（%）· 绿＝≥' + m.buy.toFixed(1) + '% 买点区，红＝≤' + m.warn.toFixed(1) + '% 警戒区'
             : 'PB 分位（0-100）· 绿＝便宜，红＝贵') + '</text>';

  V.b.forEach(function(i){
    if (V.c[i] == null) return;
    s += '<circle cx="' + sx(i).toFixed(1) + '" cy="' + sy(V.c[i]).toFixed(1) + '" r="3.6" fill="' + k.green +
         '" stroke="' + k.card + '" stroke-width="1.4"/>';
  });
  var bkLastSellLbl = -999;
  V.s.forEach(function(i){
    if (V.c[i] == null) return;
    var x = sx(i).toFixed(1), y = sy(V.c[i]).toFixed(1);
    s += '<line x1="' + x + '" y1="' + (parseFloat(y) - 11) + '" x2="' + x + '" y2="' + yB +
         '" stroke="' + k.red + '" stroke-width="1" stroke-dasharray="3 3" opacity=".45"/>';
    s += '<circle cx="' + x + '" cy="' + y + '" r="4.6" fill="' + k.red + '" stroke="' + k.card + '" stroke-width="1.5"/>';
    // 密集信号只留间距足够的「卖点」文字，红点仍全部保留
    if (parseFloat(x) - bkLastSellLbl >= 44){
      s += '<text x="' + (parseFloat(x) + 8) + '" y="' + (parseFloat(y) - 9) + '" font-size="9.5" fill="' + k.red +
           '" font-family="inherit">卖点</text>';
      bkLastSellLbl = parseFloat(x);
    }
  });
  if (V.b.length){
    var li = V.b[V.b.length - 1];
    if (V.c[li] != null){
      s += '<text x="' + sx(li).toFixed(1) + '" y="' + (sy(V.c[li]) + 18).toFixed(1) +
           '" text-anchor="end" font-size="9.5" fill="' + k.green + '" font-family="inherit">买点</text>';
    }
  }
  if (!V.b.length && !V.s.length){
    s += '<text x="' + ((L + W - R) / 2) + '" y="' + ((yT + y2B) / 2) + '" text-anchor="middle" font-size="11.5" fill="' +
         k.ink3 + '" font-family="inherit">这个窗口里没有信号</text>';
  }

  host.innerHTML = '<svg width="100%" height="' + H + '" viewBox="0 0 ' + W + ' ' + H +
    '" preserveAspectRatio="none">' + s + '<g id="bkHover"></g></svg><div class="dv-tip" id="bkTip"></div>';
  bkBind(host, W, H, L, T, n, sx, sy, k, V, m, isDy);
}

function bkBind(host, W, H, L, T, n, sx, sy, k, V, m, isDy){
  var tip = document.getElementById('bkTip');
  var g = document.getElementById('bkHover');
  host.onmousemove = function(e){
    var rect = host.getBoundingClientRect();
    var px = e.clientX - rect.left;
    var i = Math.round((px - L) / ((W - L - R) / (n - 1)));
    i = Math.max(0, Math.min(n - 1, i));
    var x = sx(i).toFixed(1), c = V.c[i];
    g.innerHTML = '<line x1="' + x + '" y1="' + T + '" x2="' + x + '" y2="' + (H - 32) +
      '" stroke="' + k.ink3 + '" stroke-width="1" stroke-dasharray="2 3" opacity=".7"/>' +
      (c == null ? '' : '<circle cx="' + x + '" cy="' + sy(c).toFixed(1) + '" r="3.2" fill="' + k.ink2 +
        '" stroke="' + k.card + '" stroke-width="1.2"/>');

    var pb = V.pb[i], dy = V.dy[i], pp = V.pbp[i];
    var f = function(v, s2, dg){ return v == null ? '—' : v.toFixed(dg == null ? 2 : dg) + (s2 || ''); };
    var tag, tc;
    if (V.s.indexOf(i) >= 0){ tag = '卖点信号日'; tc = k.red; }
    else if (V.b.indexOf(i) >= 0){ tag = '买点信号日'; tc = k.green; }
    else if (isDy && dy != null && dy <= m.sell){ tag = '卖点区 · 减仓'; tc = k.red; }
    else if (isDy && dy != null && dy >= m.buy){ tag = '买点区内'; tc = k.green; }
    else if (isDy && dy != null && dy <= m.warn){ tag = '警戒区 · 近卖点'; tc = k.red; }
    else if (!isDy && pp != null && pp <= m.buy){ tag = 'PB 分位便宜区'; tc = k.green; }
    else if (!isDy && pp != null && pp >= m.sell){ tag = 'PB 分位昂贵区'; tc = k.red; }
    else { tag = '中性'; tc = k.ink3; }

    tip.innerHTML = '<div class="h">' + V.d[i] + '</div>' +
      '<div class="r"><i>收盘</i><span>' + (c == null ? '—' : c.toFixed(2)) + '</span></div>' +
      '<div class="r"><i>PB</i><span>' + f(pb, '', 3) + '</span></div>' +
      '<div class="r"><i>股息率</i><span>' + f(dy, '%') + '</span></div>' +
      '<div class="r"><i>PB 分位</i><span>' + (pp == null ? '—' : pp + '%') + '</span></div>' +
      '<div class="r" style="margin-top:4px;border-top:1px solid ' + k.line + ';padding-top:4px"><i>判定</i>' +
      '<span style="color:' + tc + '">' + tag + '</span></div>';
    tip.style.opacity = 1;
    var tw = tip.offsetWidth || 160;
    var left = px + 14;
    if (left + tw > host.clientWidth - 4) left = px - tw - 14;
    tip.style.left = Math.max(4, left) + 'px';
    tip.style.top = '14px';
  };
  host.onmouseleave = function(){
    tip.style.opacity = 0;
    if (g) g.innerHTML = '';
  };
}

function renderBkSide(){
  var el = document.getElementById('bkSide');
  if (!el || typeof BANK === 'undefined') return;
  var m = bkMeta(), k = cyTheme();
  var raw = BANK.s[bkCode], lastC = null;
  for (var q = raw.c.length - 1; q >= 0; q--){ if (raw.c[q] != null){ lastC = raw.c[q]; break; } }
  var isDy = m.anchor === 'dy';
  var lastPbp = null;
  for (var w = raw.pbp.length - 1; w >= 0; w--){ if (raw.pbp[w] != null){ lastPbp = raw.pbp[w]; break; } }
  var label, color, bg, bd;
  if (isDy){
    if (m.dyNow <= m.sell){ label = '卖点区 · 减仓'; color = k.red; bg = k.redBg; bd = k.red; }
    else if (m.dyNow <= m.warn){ label = '警戒区 · 停止加仓'; color = k.red; bg = k.redBg; bd = k.red; }
    else if (m.dyNow >= m.buy){ label = '买点区 · 可分批'; color = k.green; bg = k.greenBg; bd = k.green; }
    else { label = '中性 · 等'; color = k.ink3; bg = 'var(--card)'; bd = k.line; }
  } else {
    if (lastPbp != null && lastPbp >= m.sell){ label = '分位偏高 · 该减'; color = k.red; bg = k.redBg; bd = k.red; }
    else if (lastPbp != null && lastPbp <= m.buy){ label = '分位便宜 · 可买'; color = k.green; bg = k.greenBg; bd = k.green; }
    else { label = '分位居中 · 等'; color = k.ink3; bg = 'var(--card)'; bd = k.line; }
  }

  var rows = '';
  rows += '<div class="cy-row"><i>最新收盘</i><b>' + (lastC == null ? '—' : lastC.toFixed(2)) + '</b></div>';
  rows += '<div class="cy-row"><i>PB</i><b>' + m.pbNow.toFixed(3) + '</b></div>';
  if (m.dyNow) rows += '<div class="cy-row"><i>股息率</i><b>' + (isDy && (m.dyNow >= m.buy || m.dyNow <= m.warn) ?
    '<span style="color:' + (m.dyNow >= m.buy ? k.green : k.red) + '">' + m.dyNow.toFixed(2) + '%</span>' : m.dyNow.toFixed(2) + '%') + '</b></div>';
  rows += '<div class="cy-row"><i>PB 十年分位</i><b>' + (m.pb10 == null ? '—' : m.pb10 + '%') + '</b></div>';
  rows += '<div class="cy-row"><i>PB 五年分位</i><b>' + (m.pb5 == null ? '—' : m.pb5 + '%') + '</b></div>';
  if (!isDy) rows += '<div class="cy-row"><i>锚用分位（' + bkWin(bkCode) + '）</i><b style="color:' + k.ink2 + '">' +
    (lastPbp == null ? '—' : lastPbp + '%') + '</b></div>';
  var btv = bkTemp();
  // 右栏较窄，标签过长会把「/ 100」挤出卡片；来源放 title，标签只留四字
  rows += '<div class="cy-row" title="位置温度来源：' + btv.src + '（0 便宜 · 100 贵）"><i>位置温度</i>' +
    '<b style="color:' + tempColor(btv.t) + '">' + tempVal(btv.t) + '</b></div>';
  if (isDy){
    rows += '<div class="cy-row"><i>买点价 ' + m.buy.toFixed(1) + '%</i><b style="color:' + k.green + '">' + m.pBuy.toFixed(2) + '</b></div>';
    rows += '<div class="cy-row"><i>警戒价 ' + m.warn.toFixed(1) + '%</i><b style="color:' + k.red + '">' + m.pWarn.toFixed(2) + '</b></div>';
    rows += '<div class="cy-row"><i>卖点价 ' + m.sell.toFixed(1) + '%</i><b style="color:' + k.red + '">' + m.pSell.toFixed(2) + '</b></div>';
    var dBuy = (m.pBuy / lastC - 1) * 100, dSell = (m.pSell / lastC - 1) * 100;
    rows += '<div class="cy-row"><i>距买点</i><b>' + (dBuy > 0 ? '+' : '') + dBuy.toFixed(1) + '%</b></div>';
    rows += '<div class="cy-row"><i>距卖点</i><b>' + (dSell > 0 ? '+' : '') + dSell.toFixed(1) + '%</b></div>';
  }
  if (m.npl != null){
    rows += '<div class="cy-row"><i>不良率</i><b>' + m.npl.toFixed(2) + '%</b></div>';
    rows += '<div class="cy-row"><i>拨备覆盖率</i><b>' + m.cov.toFixed(0) + '%</b></div>';
    rows += '<div class="cy-row"><i>净息差</i><b>' + (m.nim == null ? '—' : m.nim.toFixed(2) + '%') + '</b></div>';
  }
  rows += '<div class="cy-badge" style="color:' + color + ';background:' + bg + ';border-color:' + bd + '">' + label + '</div>';
  el.innerHTML = rows;
}

function renderBkCap(){
  var el = document.getElementById('bkCap');
  if (!el || typeof BANK === 'undefined') return;
  var m = bkMeta(), V = bkView(), n = V.n, C = V.tr || V.c;
  var per = '近 ' + (BKY[bkPeriod] || 5) + ' 年';
  var dm = function(v){ return (v >= 0 ? '+' : '') + v.toFixed(1) + '%'; };
  // 信号日收盘出信号 → 次日收盘成交；收益一律用分红再投资总回报
  function fwd(idx, kd){
    var a = idx + 1, j = a + kd;
    return (j < n && C[j] != null && C[a] != null) ? (C[j] / C[a] - 1) * 100 : null;
  }
  function statObj(kd){
    var arr = V.b.map(function(x){ return fwd(x, kd); }).filter(function(x){ return x !== null; });
    if (!arr.length) return null;
    var base = [];
    for (var t = 0; t < n; t++){ var f = fwd(t, kd); if (f !== null) base.push(f); }
    var avg = arr.reduce(function(a, b){ return a + b; }, 0) / arr.length;
    var bavg = base.length ? base.reduce(function(a, b){ return a + b; }, 0) / base.length : 0;
    var sr = arr.slice().sort(function(x, y){ return x - y; });
    var med = sr.length % 2 ? sr[(sr.length - 1) / 2] : (sr[sr.length / 2 - 1] + sr[sr.length / 2]) / 2;
    var win = arr.filter(function(x){ return x > 0; }).length / arr.length * 100;
    return {avg: avg, med: med, win: win, n: arr.length, exc: avg - bavg};
  }
  function stat(kd){
    var o = statObj(kd);
    return o ? dm(o.avg) + '（中位 ' + dm(o.med) + '，胜率 ' + o.win.toFixed(0) + '%，' + o.n +
      ' 次，超额 ' + dpp(o.exc) + '）' : '样本不足';
  }
  var BV = {n: n, c: C, b: V.b, s: V.s,
    trNote: (bkCode === 'sz399986' ? '价格指数不含成分股分红' : '净值含分红再投资（按公告派现）') +
            ' · 价格线仍为实际市价'};
  var R = execBt(BV);
  var px = null, qi;
  for (qi = V.c.length - 1; qi >= 0; qi--){ if (V.c[qi] != null){ px = V.c[qi]; break; } }
  var lastPbp = null;
  for (qi = V.pbp.length - 1; qi >= 0; qi--){ if (V.pbp[qi] != null){ lastPbp = V.pbp[qi]; break; } }
  // 标题行此前是静态文本，切周期不更新（显示「近 5 年 · 1212 个交易日」永远不变），这里补上动态值
  document.getElementById('bkinfo').textContent = per + ' · ' + n + ' 个交易日 · 截至 ' +
    btModDate('bk') + ' · 大行看股息率，城商行看 PB 分位';
  var head = per + ' ' + n + ' 个交易日 · <b>' + m.name + '</b> · 锚＝' +
    (m.anchor === 'dy' ? '股息率' : 'PB 分位（' + bkWin(bkCode) + '）');
  var body = (!V.b.length && !V.s.length)
    ? '这个窗口里没有信号。'
    : '买点 <b>' + V.b.length + ' 次、卖点 ' + V.s.length + ' 次</b>' +
      ' · <b>回测实际成交 ' + R.trades + ' 次</b>（其余 ' + (V.b.length + V.s.length - R.trades) +
      ' 个信号因已持仓或空仓被忽略' +
      (V.b.length + V.s.length > 1 ? '；各信号持有期高度重叠，不是独立样本' : '') + '）' +
      (V.b.length ? '。买点后 60 日 ' + stat(60) + '；250 日 ' + stat(250) + '。' : '。');
  var o60 = statObj(60), o250 = statObj(250);
  var TAIL = {
    sz399986: function(){
      return '本窗口 PB 十年分位 ≤20% 择时 <b>' + V.b.length + ' 次</b>买点、250 日超额 <b>' +
        (o250 ? dpp(o250.exc) : '—') + '</b>——阈值是事后在五年全样本上挑的，<b>纯样本内、无样本外验证</b>，' +
        '换个窗口数字就变，别当稳定 alpha。现在十年分位 ' + (lastPbp == null ? '—' : lastPbp + '%') + '。' +
        '<b>中证银行是价格指数</b>，不含成分股分红（约 ' + (m.dyNow || 0).toFixed(1) +
        '%/年），绝对收益被低估；策略与买入持有同口径，超额不受影响。';
    },
    sh601398: function(){
      return '本窗口股息率 ≥5% 这一档 <b>' + V.b.length + ' 次</b>买点、60 日胜率 ' +
        (o60 ? o60.win.toFixed(0) + '%' : '—') + '、250 日 <b>' + (o250 ? dm(o250.avg) : '—') + '</b>（含分红）。' +
        '现在 ' + (m.dyNow == null ? '—' : m.dyNow.toFixed(2) + '%') +
        (m.dyNow <= m.warn ? '，已跌破 ' + m.warn.toFixed(1) + '% 警戒线' : '，仍在警戒线上方') +
        '，距卖点（' + m.pSell.toFixed(2) + '）' + ((m.pSell / px - 1) * 100).toFixed(1) +
        '%——不是买点，是「别再加」的位置。<b>五年全样本里卖点一次没亮过</b>，净值回测只有一次买入，不是规则在反复择时。';
    },
    sh600036: function(){
      return '本窗口股息率 ≥5.5% 共 <b>' + V.b.length + ' 次</b>买点、250 日胜率 ' +
        (o250 ? o250.win.toFixed(0) + '%' : '—') + '、超额 <b>' + (o250 ? dm(o250.exc) : '—') + '</b>（含分红）。' +
        '现在 ' + (m.dyNow == null ? '—' : m.dyNow.toFixed(2) + '%') + '，离买点（' + m.pBuy.toFixed(2) + '）还差 ' +
        Math.abs((m.pBuy / px - 1) * 100).toFixed(1) + '%，不用动。' +
        '五年全样本里 2021-11 那次卖点发生在空仓期、回测<b>没有执行</b>，「避对了」是事后叙述，不是策略收益。';
    },
    sz002142: function(){
      return '城商行这套锚在五年全样本里超额接近 0——PB 中枢跟着 ROE 一起下移，历史分位在这条线上会一直亮。' +
        '本窗口 250 日 <b>' + (o250 ? dm(o250.avg) : '—') + '</b>、超额 <b>' +
        (o250 ? dpp(o250.exc) : '—') + '</b>（含分红）：<b>窗口一换数字就变</b>，正是样本内调参的表现，别当规律。' +
        '五年全样本的卖点信号全落在首次买点之前，空仓时的卖单在回测里被丢弃。';
    }
  };
  // 无信号窗口不能套用「N 次买点、超额 —」的模板，否则会读出「— ——」这种连字符
  var tail = (!V.b.length && !V.s.length)
    ? '本窗口没有触发任何信号，回测全程空仓、不产生净值曲线。阈值是事后在五年全样本上挑的，' +
      '<b>纯样本内、无样本外验证</b>，换个窗口结论就变，别当稳定 alpha。'
    : (TAIL[bkCode] ? TAIL[bkCode]() : '');
  el.innerHTML = head + '。' + body + '<br>' + tail;
  el.innerHTML += execBtHtml(BV, m.name);
}

function renderBkRules(){
  var tb = document.getElementById('bkRuleBody');
  if (!tb || typeof BANK === 'undefined') return;
  var html = BKORDER.map(function(c){
    var m = BANK.meta[c], raw = BANK.s[c], px = null;
    for (var i = raw.c.length - 1; i >= 0; i--){ if (raw.c[i] != null){ px = raw.c[i]; break; } }
    var anchor = m.anchor === 'dy' ? '股息率' : 'PB 分位';
    var buyTxt = m.anchor === 'dy' ? m.buy.toFixed(1) + '%' : '≤' + m.buy + '%';
    var sellTxt = m.anchor === 'dy' ? m.sell.toFixed(1) + '%' : '≥' + m.sell + '%';
    var buyP = m.anchor === 'dy' ? m.pBuy.toFixed(2) : '—';
    var sellP = m.anchor === 'dy' ? m.pSell.toFixed(2) : '—';
    var dist = m.anchor === 'dy' ? ((m.pSell / px - 1) * 100).toFixed(1) + '%' : '—';
    return '<tr><td><b>' + m.name + '</b></td><td>' + m.kind + '</td>' +
      '<td class="num r">' + anchor + '</td>' +
      '<td class="num r" style="color:var(--dn)">' + buyTxt + '</td>' +
      '<td class="num r">' + buyP + '</td>' +
      '<td class="num r" style="color:var(--up)">' + sellTxt + '</td>' +
      '<td class="num r">' + sellP + '</td>' +
      '<td class="num r">' + px.toFixed(2) + '</td>' +
      '<td class="num r">' + dist + '</td></tr>';
  }).join('');
  tb.innerHTML = html;
}



/* ── 回测中心 Tab：红利 / 创业板 / 银行 ── */
var btTab = 'etf';
(function(){
  var m = /[?&]tab=(cy|dr|etf)/.exec(location.search);
  if (m){ btTab = m[1]; }
  else if (/[?&]cy=/.test(location.search)){ btTab = 'cy'; }
  else {
    try {
      var sv = localStorage.getItem('btTab');
      if (/^(cy|dr|etf)$/.test(sv || '')) btTab = sv;
    } catch(e){}
  }
})();
function btShow(t, save){
  btTab = t;
  ['cy','dr','etf'].forEach(function(x){
    var pane = document.getElementById('bt-' + x);
    if (pane) pane.hidden = (x !== t);
  });
  document.querySelectorAll('#btTabs button').forEach(function(b){
    b.classList.toggle('on', b.getAttribute('data-t') === t);
  });
  try { localStorage.setItem('btTab', t); } catch(e){}
  renderBtCmp();
  if (save && window.history && history.replaceState){
    try {
      var u = new URL(location.href);
      u.searchParams.set('tab', t);
      history.replaceState(null, '', u);
    } catch(e){}
  }
  // 面板从 hidden 变可见后 clientWidth 才是真的，重新画一遍
  if (t === 'div'){ drawDiv(); }
  else if (t === 'cy'){ drawCy(); renderCySide(); renderCyCap(); renderCyGear(); renderCySize(); }
  else if (t === 'etf'){ drawEtf(); renderEtfSide(); renderEtfTables(); }
  else if (t === 'kc'){ drawKc(); renderKcSide(); renderKcCap(); }
  else if (t === 'ht'){ drawHt(); }
  else if (t === 'dr'){ drawDr(); }
  else { drawBank(); renderBkSide(); renderBkCap(); }
}
/* ── ETF 趋势策略（159915） ── 数据：assets/data-etf.js（strategy_159915.py --export 生成） ── */
var ETF_SYMS = [
  { code: 'sz159915', key: 'ETF_TR', label: '创业板 ETF 159915' }
];
var etfSym = 'sz159915';
var etfRule = 'base';      // base = MA40 正式；ch = 买点不变+纯吊灯3.4ATR（MA25 切换入口已移除，alt 数据仅用于下方规则对比表）
var etfPeriod = '0';
var etfTimer = null;
var etfOff = { c: false, m: false, band: false, stop: false, oth: false };
var etfMddMark = /(^|[?&])etfm=1/.test(location.search);   // 最大回撤区间在图上的标注开关（?etfm=1）
try {
  var etfSv = localStorage.getItem('etfPeriod');
  if (/^(0|1|2|5)$/.test(etfSv || '')) etfPeriod = etfSv;
  var etfQ = /[?&]etfp=(0|1|2|5)/.exec(location.search);   // 允许用链接直接指定区间
  if (etfQ) etfPeriod = etfQ[1];
  var etfSs = localStorage.getItem('etfSym');
  if (ETF_SYMS.some(function(x){ return x.code === etfSs; })) etfSym = etfSs;
  var etfSq = /[?&]etfs=sz159915/.exec(location.search);
  if (etfSq) etfSym = 'sz159915';
  var etfRs = localStorage.getItem('etfRule');
  if (etfRs === 'base' || etfRs === 'ch') etfRule = etfRs;
  var etfRq = /[?&]etfr=(base|ch)/.exec(location.search);
  if (etfRq) etfRule = etfRq[1];
} catch(e){}

function etfData(){
  // 注意：这些数据文件用的是顶层 const，不会挂到 window 上，只能按标识符直接引用
  var D = null;
  try {
    if (etfSym === 'sz159915' && typeof ETF_TR !== 'undefined') D = ETF_TR;
  } catch(e){ D = null; }
  return (D && D.d && D.d.length) ? D : null;
}

/* 当前规则视图：把「另一套规则」的数组与统计合并进来，供图和表直接读。
   V.n = 均线窗口；V.oth = 另一套规则（净值面板上画成对照线） */
function etfView(){
  var D = etfData();
  if (!D) return null;
  var base = D, alt = D.alt || null, ch = D.ch || null;
  if (etfRule === 'alt' && alt){
    var V = {}, k;
    for (k in D) V[k] = D[k];
    for (k in alt) V[k] = alt[k];
    V.isAlt = true; V.isCh = false; V.oth = base; V.othN = base.n || 40;
    return V;
  }
  if (etfRule === 'ch' && ch){
    var W = {}, kk;
    for (kk in D) W[kk] = D[kk];
    for (kk in ch) W[kk] = ch[kk];
    W.isAlt = false; W.isCh = true; W.oth = base; W.othN = base.n || 40;
    return W;
  }
  D.isAlt = false; D.isCh = false; D.oth = alt; D.othN = alt ? alt.n : null;
  return D;
}

function etfSetRule(r){
  if (r !== 'base' && r !== 'alt' && r !== 'ch') return;
  if (r === 'alt' && !(etfData() && etfData().alt)) return;
  if (r === 'ch' && !(etfData() && etfData().ch)) return;
  etfRule = r;
  try { localStorage.setItem('etfRule', r); } catch(e){}
  var yEl = document.getElementById('etfYearly');
  if (yEl) delete yEl.dataset.done;
  drawEtf(); renderEtfSide(); renderEtfTables();
}

function etfSetSym(code){
  if (!ETF_SYMS.some(function(x){ return x.code === code; })) return;
  etfSym = code;
  try { localStorage.setItem('etfSym', code); } catch(e){}
  var yEl = document.getElementById('etfYearly');
  if (yEl) delete yEl.dataset.done;
  drawEtf(); renderEtfSide(); renderEtfTables();
}

function etfStart(p, D){
  var n = D.d.length;
  if (p === '0') return 0;
  var last = D.d[n - 1], yrs = parseInt(p, 10);
  var target = (parseInt(last.slice(0, 4), 10) - yrs) + last.slice(4);
  var s = 0;
  while (s < n && D.d[s] < target) s++;
  return s;
}

function etfSetPeriod(p){
  etfPeriod = p;
  try { localStorage.setItem('etfPeriod', p); } catch(e){}
  drawEtf();
}

function etfNice(span, count){
  var raw = span / count, mag = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), nm = raw / mag;
  return (nm <= 1 ? 1 : nm <= 2 ? 2 : nm <= 2.5 ? 2.5 : nm <= 5 ? 5 : 10) * mag;
}

function drawEtf(){
  var host = document.getElementById('etfChart'), D = etfView();
  if (!host || !D || typeof cyTheme !== 'function') return;
  var k = cyTheme();
  var acc = k.dark ? '#8ba3ff' : '#2f4fd8';
  var acc2 = k.dark ? '#EF9F27' : '#BA7517';       // 另一套规则的对照线
  document.querySelectorAll('#etfSym button').forEach(function(b){
    b.classList.toggle('on', b.getAttribute('data-s') === etfSym);
    b.onclick = function(){ etfSetSym(b.getAttribute('data-s')); };
  });
  document.querySelectorAll('#etfRule button').forEach(function(b){
    var r = b.getAttribute('data-r');
    b.classList.toggle('on', r === etfRule);
    var raw = etfData();
    b.disabled = (r === 'alt' && !raw.alt) || (r === 'ch' && !raw.ch);
    b.onclick = function(){ etfSetRule(r); };
  });
  document.querySelectorAll('#etfPer button').forEach(function(b){
    b.classList.toggle('on', b.getAttribute('data-p') === etfPeriod);
    b.onclick = function(){ etfSetPeriod(b.getAttribute('data-p')); };
  });
  document.querySelectorAll('.etf-sw').forEach(function(sw){
    var key = sw.getAttribute('data-sw');
    sw.parentNode.style.cursor = 'pointer';
    sw.parentNode.style.opacity = etfOff[key] ? '.4' : '1';
    sw.parentNode.onclick = function(){ etfOff[key] = !etfOff[key]; drawEtf(); };
  });
  var lgMa = document.getElementById('etfLgMa');
  if (lgMa) lgMa.textContent = 'MA' + D.n;
  var lgBand = document.getElementById('etfLgBand');
  if (lgBand) lgBand.textContent = D.isCh
    ? '买入线（MA' + D.n + '×' + (1 + D.band).toFixed(2) + '）· 无破位线，仅吊灯卖'
    : '买入线（MA' + D.n + '×' + (1 + D.band).toFixed(2) + '）/ 破位线（MA' + D.n + '×' + (1 - D.band).toFixed(2) + '）';
  var lgOth = document.getElementById('etfLgOth');
  if (lgOth) lgOth.textContent = D.oth ? '净值面板：MA' + D.othN + ' 对照线' : '另一套规则（暂无）';
  var rb = document.getElementById('etfRuleBuy');
  if (rb) rb.textContent = '收盘 ≥ MA' + D.n + ' × ' + (1 + D.band).toFixed(2);
  var rk = document.getElementById('etfRuleBrk');
  if (rk) rk.textContent = D.isCh ? '不设破位线' : '收盘 ≤ MA' + D.n + ' × ' + (1 - D.band).toFixed(2);
  var rn = document.getElementById('etfRuleBrkNote');
  if (rn) rn.innerHTML = D.isCh
    ? '本规则<b>只看吊灯止损</b>，不因跌破均线提前离场'
    : '管阴跌。MA' + D.n + ' 每天在动，<b>别死记价位</b>';
  var ra = document.getElementById('etfRuleAtr');
  if (ra) ra.textContent = '收盘 ≤ 持仓期最高收盘 − ' + D.k_atr + ' × ATR20';
  var oldSvg = host.querySelector('svg');
  if (oldSvg) oldSvg.parentNode.removeChild(oldSvg);

  /* 手机端按容器实际宽度画（不再强行 420 再缩小），左右留白收窄给曲线更多空间 */
  var W = Math.max(280, host.clientWidth || 900), narrow = W < 520;
  var L = narrow ? 42 : 56, R = narrow ? 46 : 64;
  var P1 = [24, 252], P2 = [304, 450], P3 = [496, 586], XB = 616;
  var s0 = etfStart(etfPeriod, D), n = D.d.length, m = n - s0, plotW = W - L - R;
  var sx = function(i){ return L + (i - s0) * plotW / Math.max(1, m - 1); };
  var s = '', i, j;

  /* ---- 价格区间 ---- */
  var lo = Infinity, hi = -Infinity;
  for (i = s0; i < n; i++){
    lo = Math.min(lo, D.c[i], D.lo[i]);
    hi = Math.max(hi, D.c[i], D.u[i]);
    if (D.stop[i] != null) lo = Math.min(lo, D.stop[i]);
  }
  var pad = (hi - lo) * 0.07 || 1;
  lo -= pad; hi += pad;
  var sy = function(v){ return P1[1] - (v - lo) / (hi - lo) * (P1[1] - P1[0]); };

  /* ---- 净值（对数轴，区间内从 1 起算）---- */
  var base = D.eq[s0], baseb = D.eqb[s0];
  var O = D.oth, baseo = O ? O.eq[s0] : 1;
  var lv = [], lb = [], lo2 = [], lmin = Infinity, lmax = -Infinity;
  for (i = s0; i < n; i++){
    lv[i] = D.eq[i] / base; lb[i] = D.eqb[i] / baseb;
    if (O) lo2[i] = O.eq[i] / baseo;
    lmin = Math.min(lmin, lv[i], lb[i], O ? lo2[i] : Infinity);
    lmax = Math.max(lmax, lv[i], lb[i], O ? lo2[i] : -Infinity);
  }
  var lg0 = Math.log(lmin) / Math.LN10 - 0.08, lg1 = Math.log(lmax) / Math.LN10 + 0.08;
  var sy2 = function(v){ return P2[1] - (Math.log(v) / Math.LN10 - lg0) / (lg1 - lg0) * (P2[1] - P2[0]); };

  /* ---- 回撤（区间内 running peak，单位 %）---- */
  var dds = [], ddb = [], dmin = 0, pk = 1, pkb = 1;
  for (i = s0; i < n; i++){
    pk = Math.max(pk, lv[i]); pkb = Math.max(pkb, lb[i]);
    dds[i] = (lv[i] / pk - 1) * 100; ddb[i] = (lb[i] / pkb - 1) * 100;
    dmin = Math.min(dmin, dds[i], ddb[i]);
  }
  var dminP = Math.ceil((-dmin + 4) / 5) * 5;            // 正数，留一点余量
  var sy3 = function(v){ return P3[1] + v / dminP * (P3[1] - P3[0]); };

  function line(a, b, c, d, stroke, w, dash, op){
    return '<line x1="' + a.toFixed(1) + '" y1="' + b.toFixed(1) + '" x2="' + c.toFixed(1) + '" y2="' + d.toFixed(1) +
      '" stroke="' + stroke + '" stroke-width="' + (w || 1) + '"' + (dash ? ' stroke-dasharray="' + dash + '"' : '') +
      (op != null ? ' stroke-opacity="' + op + '"' : '') + '/>';
  }
  function txt(x, y, str, fill, size, anchor, weight){
    return '<text x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" font-size="' + (size || 10.5) + '" fill="' + fill +
      '"' + (anchor ? ' text-anchor="' + anchor + '"' : '') + (weight ? ' font-weight="' + weight + '"' : '') +
      ' font-family="inherit">' + str + '</text>';
  }
  function path(getY, from, to){
    var d = '';
    for (var q = from; q < to; q++) d += (q === from ? 'M' : 'L') + sx(q).toFixed(1) + ' ' + getY(q).toFixed(1);
    return d;
  }

  /* ---- x 轴刻度：长窗口按年，短窗口按月 ---- */
  var xt = [], per = m > 500 ? 'y' : 'm', lastKey = '';
  for (i = s0; i < n; i++){
    var dk = per === 'y' ? D.d[i].slice(0, 4) : D.d[i].slice(0, 7);
    if (dk !== lastKey){ xt.push(i); lastKey = dk; }
  }
  /* 刻度太密就抽稀：按可用像素给每个标签留够宽度，从最新一端往前取，保证最新年份/月份一定在
     间距按平均每个刻度多少像素算，不用相邻两刻度的距离（区间起点落在月中时第一个「月」只有几天） */
  if (xt.length > 1){
    var gapPx = plotW / (xt.length - 1);
    var needPx = per === 'y' ? 34 : 48;
    var stepX = Math.max(1, Math.ceil(needPx / gapPx));
    xt = xt.filter(function(v, q){ return (xt.length - 1 - q) % stepX === 0; });
    /* 区间从月中/年中开始的话，第一个刻度会紧贴下一个（例如 5 年期的 2021 与 2022），去掉它更整洁 */
    var closeX = needPx * 0.7;
    while (xt.length > 1 && Math.abs(sx(xt[1]) - sx(xt[0])) < closeX) xt.shift();
  }

  /* ---- 面板 1：价格 ---- */
  s += txt(L, 15, D.isCh
    ? '价格 · MA' + D.n + ' ×' + (1 + D.band).toFixed(2) + ' 买 · 纯吊灯卖 · 持仓期底色'
    : '价格 · MA' + D.n + ' ±' + Math.round(D.band * 100) + '% 带 · 持仓期底色', k.ink3, 11);
  var st1 = etfNice(hi - lo, narrow ? 4 : 5);
  for (var v = Math.ceil(lo / st1) * st1; v <= hi; v += st1){
    var yv = sy(v);
    s += line(L, yv, W - R, yv, k.grid);
    s += txt(L - 8, yv + 3.5, v.toFixed(st1 >= 1 ? 0 : st1 >= 0.1 ? 2 : 3), k.ink3, 10.5, 'end');
  }
  /* ---- 最大回撤区间标注（etfCap 里按钮开关）---- */
  var G = D.mddSeg;
  if (etfMddMark && G){
    var piM = D.d.indexOf(G.peak), tiM = D.d.indexOf(G.trough),
        riM = G.recover ? D.d.indexOf(G.recover) : -1;
    if (piM >= 0 && tiM > piM && tiM >= s0){
      var xa = sx(Math.max(piM, s0)), xb = sx(Math.min(tiM, n - 1));
      s += '<rect x="' + xa.toFixed(1) + '" y="' + P1[0] + '" width="' + Math.max(1, xb - xa).toFixed(1) +
        '" height="' + (P3[1] - P1[0]) + '" fill="rgba(217,54,62,.13)"/>';
      var xc = (riM > tiM && riM < n) ? sx(riM) : null;
      if (xc != null) s += '<rect x="' + xb.toFixed(1) + '" y="' + P1[0] + '" width="' + Math.max(0, xc - xb).toFixed(1) +
        '" height="' + (P3[1] - P1[0]) + '" fill="rgba(139,146,161,.10)"/>';
      s += line(xa, P1[0], xa, P3[1], 'rgba(217,54,62,.55)', 1, '4 3');
      s += line(xb, P1[0], xb, P3[1], 'rgba(217,54,62,.55)', 1, '4 3');
      var mw = function(str, x, fill, wgt){
        s += txt(Math.max(L + 4, Math.min(W - R - 4, x)), P1[0] + 13, str, fill || '#d9363e', 10.5, 'middle', wgt || 600);
      };
      mw('最大回撤 −' + G.depth.toFixed(1) + '%', (xa + xb) / 2);
      mw('高点 ' + G.peak.slice(0, 7), xa, k.ink2, 500);
      mw('谷底 ' + G.trough.slice(0, 7), xb, k.ink2, 500);
      if (xc != null) mw('回本 ' + G.recover.slice(0, 7), (xb + xc) / 2, k.ink3, 500);
    }
  }
  xt.forEach(function(q){ s += line(sx(q), P1[0], sx(q), P3[1], k.grid, 0.8, '2 4', 0.7); });
  // 持仓期底色
  var hs = -1;
  for (i = s0; i < n; i++){
    var on = D.sig[i] > 0, prev = i > s0 ? D.sig[i - 1] > 0 : false;
    if (on && !prev) hs = i;
    if (!on && prev){ s += '<rect x="' + sx(hs).toFixed(1) + '" y="' + P1[0] + '" width="' + Math.max(0.8, sx(i) - sx(hs)).toFixed(1) +
      '" height="' + (P1[1] - P1[0]) + '" fill="rgba(139,146,161,.14)"/>'; hs = -1; }
  }
  if (hs >= 0) s += '<rect x="' + sx(hs).toFixed(1) + '" y="' + P1[0] + '" width="' + (sx(n - 1) - sx(hs)).toFixed(1) +
    '" height="' + (P1[1] - P1[0]) + '" fill="rgba(139,146,161,.14)"/>';
  if (!etfOff.band){
    s += '<path d="' + path(function(q){ return sy(D.u[q]); }, s0, n) + '" fill="none" stroke="' + acc + '" stroke-width="1" stroke-dasharray="5 3" stroke-opacity=".75"/>';
    if (!D.isCh){
      var bu = '', bl = '';
      for (i = s0; i < n; i++){ bu += (i === s0 ? 'M' : 'L') + sx(i).toFixed(1) + ' ' + sy(D.u[i]).toFixed(1); }
      for (i = n - 1; i >= s0; i--){ bl += 'L' + sx(i).toFixed(1) + ' ' + sy(D.lo[i]).toFixed(1); }
      s += '<path d="' + bu + bl + 'Z" fill="' + acc + '" fill-opacity=".15" stroke="none"/>';
      s += '<path d="' + path(function(q){ return sy(D.lo[q]); }, s0, n) + '" fill="none" stroke="' + acc + '" stroke-width="1" stroke-dasharray="5 3" stroke-opacity=".75"/>';
    }
  }
  if (!etfOff.m) s += '<path d="' + path(function(q){ return sy(D.m[q]); }, s0, n) + '" fill="none" stroke="' + k.ink3 + '" stroke-width="1" stroke-dasharray="2 2" stroke-opacity=".8"/>';
  if (!etfOff.stop){
    var dstop = '', pen = false;
    for (i = s0; i < n; i++){
      if (D.stop[i] != null){ dstop += (pen ? 'L' : 'M') + sx(i).toFixed(1) + ' ' + sy(D.stop[i]).toFixed(1); pen = true; }
      else pen = false;
    }
    s += '<path d="' + dstop + '" fill="none" stroke="' + k.dn + '" stroke-width="1.3"/>';
  }
  if (!etfOff.c) s += '<path d="' + path(function(q){ return sy(D.c[q]); }, s0, n) + '" fill="none" stroke="' + k.ink + '" stroke-width="1.4"/>';
  for (i = Math.max(s0, 1); i < n; i++){
    var was = i > s0 ? D.sig[i - 1] > 0 : false, nowOn = D.sig[i] > 0;
    if (nowOn && !was) s += '<path d="M' + sx(i).toFixed(1) + ' ' + (sy(D.c[i]) + 9).toFixed(1) + ' l4.5 7 l-9 0 Z" fill="' + k.dn + '"/>';
    if (!nowOn && was) s += '<path d="M' + sx(i).toFixed(1) + ' ' + (sy(D.c[i]) - 9).toFixed(1) + ' l4.5 -7 l-9 0 Z" fill="' + k.up + '"/>';
  }
  s += txt(W - R + 8, sy(D.c[n - 1]) + 3.5, D.c[n - 1].toFixed(3), k.ink, 10.5, 'start', 600);

  /* ---- 面板 2：净值 ---- */
  /* 宽屏标题与图例同一行；窄屏标题单独一行、图例从左边起排，避免图例被右边界截断 */
  var lgTitleY = narrow ? P2[0] - 24 : P2[0] - 10;
  var lgTextY = narrow ? P2[0] - 8 : P2[0] - 10;
  var lgLineY = lgTextY - 3.5;
  s += txt(L, lgTitleY, '净值 · 对数轴 · 起点＝1', k.ink3, 11);
  var lx = narrow ? L : 228;
  function lg2(color, text, width, dash){
    s += '<line x1="' + lx + '" y1="' + lgLineY + '" x2="' + (lx + 20) + '" y2="' + lgLineY + '" stroke="' + color + '" stroke-width="' + width + '"' + (dash ? ' stroke-dasharray="' + dash + '"' : '') + '/>' +
         txt(lx + 25, lgTextY, text, k.ink2, 10.5);
    lx += narrow ? (25 + text.length * 10.5 + 12) : 74;
  }
  lg2(acc, 'MA' + D.n, 1.8, '');
  if (O) lg2(acc2, 'MA' + D.othN, 1.5, '');
  lg2(k.ink3, '买入持有', 1.3, '4 3');
  [0.1, 0.2, 0.3, 0.5, 0.7, 1, 1.5, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64].forEach(function(v){
    var lg = Math.log(v) / Math.LN10;
    if (lg < lg0 || lg > lg1) return;
    s += line(L, sy2(v), W - R, sy2(v), k.grid, v === 1 ? 1 : 0.8, v === 1 ? '3 3' : '', v === 1 ? 0.5 : 0.7);
    s += txt(L - 8, sy2(v) + 3.5, v + '×', k.ink3, 10.5, 'end');
  });
  s += '<path d="' + path(function(q){ return sy2(lb[q]); }, s0, n) + '" fill="none" stroke="' + k.ink3 + '" stroke-width="1.3" stroke-dasharray="4 3"/>';
  if (O && !etfOff.oth) s += '<path d="' + path(function(q){ return sy2(lo2[q]); }, s0, n) + '" fill="none" stroke="' + acc2 + '" stroke-width="1.5"/>';
  s += '<path d="' + path(function(q){ return sy2(lv[q]); }, s0, n) + '" fill="none" stroke="' + acc + '" stroke-width="1.8"/>';
  var endLbl = [{v: lv[n - 1], y: sy2(lv[n - 1]), c: acc, w: 600}];
  if (O && !etfOff.oth) endLbl.push({v: lo2[n - 1], y: sy2(lo2[n - 1]), c: acc2, w: 500});
  endLbl.push({v: lb[n - 1], y: sy2(lb[n - 1]), c: k.ink3, w: 400});
  endLbl.sort(function(a, b){ return a.y - b.y; });
  endLbl.forEach(function(e, q){
    var yy = e.y;
    if (q > 0 && yy - endLbl[q - 1].y < 11) yy = endLbl[q - 1].y + 11;      // 防重叠
    s += txt(W - R + 8, yy + 3.5, e.v.toFixed(2) + '×', e.c, 10.5, 'start', e.w);
  });
  xt.forEach(function(q){ s += line(sx(q), P2[0], sx(q), P2[1], k.grid, 0.8, '2 4', 0.7); });

  /* ---- 面板 3：回撤 ---- */
  s += txt(L, P3[0] - 10, '距区间内高点的回撤', k.ink3, 11);
  var st3 = etfNice(dminP, 3);
  for (v = 0; v >= -dminP; v -= st3){
    yv = sy3(v);
    s += line(L, yv, W - R, yv, k.grid);
    s += txt(L - 8, yv + 3.5, v.toFixed(0) + '%', k.ink3, 10.5, 'end');
  }
  xt.forEach(function(q){ s += line(sx(q), P3[0], sx(q), P3[1], k.grid, 0.8, '2 4', 0.7); });
  var dS = path(function(q){ return sy3(dds[q]); }, s0, n);
  s += '<path d="' + dS + 'L' + sx(n - 1).toFixed(1) + ' ' + P3[1] + 'L' + sx(s0).toFixed(1) + ' ' + P3[1] + 'Z" fill="' + acc + '" fill-opacity=".16" stroke="none"/>';
  s += '<path d="' + dS + '" fill="none" stroke="' + acc + '" stroke-width="1.4"/>';
  s += '<path d="' + path(function(q){ return sy3(ddb[q]); }, s0, n) + '" fill="none" stroke="' + k.ink3 + '" stroke-width="1" stroke-opacity=".8"/>';
  var iMin = s0;
  for (i = s0; i < n; i++) if (dds[i] < dds[iMin]) iMin = i;
  s += '<circle cx="' + sx(iMin).toFixed(1) + '" cy="' + sy3(dds[iMin]).toFixed(1) + '" r="2.6" fill="' + acc + '"/>';
  s += txt(Math.max(L + 34, Math.min(W - R - 34, sx(iMin))), sy3(dds[iMin]) + (P3[1] - sy3(dds[iMin]) > 26 ? 14 : -6),
           '区间内最深 ' + dds[iMin].toFixed(1) + '%', acc, 10.5, 'middle', 600);

  /* ---- x 轴标签 ---- */
  xt.forEach(function(q){
    s += txt(sx(q), XB, per === 'y' ? D.d[q].slice(0, 4) : D.d[q].slice(2, 7).replace('-', '/'), k.ink3, 10.5, 'middle');
  });

  // 十字线
  s += '<line id="etfCross" x1="0" y1="' + P1[0] + '" x2="0" y2="' + P3[1] + '" stroke="' + k.ink2 + '" stroke-width="0.8" stroke-dasharray="3 3" opacity="0"/>';
  s += '<circle id="etfDot" cx="0" cy="0" r="3" fill="' + k.ink + '" stroke="' + k.card + '" stroke-width="1.2" opacity="0"/>';

  var box = document.createElement('div');
  box.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + (XB + 14) + '" role="img" style="width:100%;height:auto;display:block">' + s + '</svg>';
  var svg = box.firstChild;
  host.appendChild(svg);
  var cross = svg.querySelector('#etfCross'), dot = svg.querySelector('#etfDot'), tip = document.getElementById('etfTip');

  var hideTipTimer = 0;
  function hideEtfTip(){
    tip.style.opacity = 0; cross.setAttribute('opacity', '0'); dot.setAttribute('opacity', '0');
  }
  function showEtfTip(cx, cy){
    var rc = svg.getBoundingClientRect(), sc = W / rc.width;
    var x = (cx - rc.left) * sc, py = cy - rc.top;
    var q = s0 + Math.round((x - L) / plotW * (m - 1));
    q = Math.max(s0, Math.min(n - 1, q));
    cross.setAttribute('x1', sx(q)); cross.setAttribute('x2', sx(q)); cross.setAttribute('opacity', '.75');
    if (!etfOff.c){ dot.setAttribute('cx', sx(q)); dot.setAttribute('cy', sy(D.c[q])); dot.setAttribute('opacity', '1'); }
    else dot.setAttribute('opacity', '0');
    function r(a, b){ return '<div class="r"><i>' + a + '</i><span>' + b + '</span></div>'; }
    var h = '<div class="h">' + D.d[q] + '</div>';
    h += r('收盘', D.c[q].toFixed(3));
    h += r('MA' + D.n, D.m[q].toFixed(3));
    h += r('买入线 / 破位线', D.u[q].toFixed(3) + ' / ' + D.lo[q].toFixed(3));
    if (D.stop[q] != null) h += r('有效卖出线', D.stop[q].toFixed(3));
    h += r('状态', D.sig[q] > 0 ? '持仓' : '空仓');
    h += r('MA' + D.n + ' 净值', lv[q].toFixed(3) + '×');
    if (O) h += r('MA' + D.othN + ' 净值', lo2[q].toFixed(3) + '×');
    h += r('买入持有', lb[q].toFixed(3) + '×');
    h += r('回撤', (dds[q] * 100).toFixed(1) + '%');
    tip.innerHTML = h;
    tip.style.opacity = 1;
    var tw = tip.offsetWidth, th = tip.offsetHeight;
    var left = sx(q) / sc - tw - 14;
    if (left < 0) left = sx(q) / sc + 14;
    if (left + tw > rc.width) left = Math.max(0, rc.width - tw - 4);
    tip.style.left = left.toFixed(0) + 'px';
    tip.style.top = Math.max(6, Math.min(py - 30, rc.height * (XB + 14) / W - th - 6)).toFixed(0) + 'px';
  }
  svg.addEventListener('mousemove', function(ev){ showEtfTip(ev.clientX, ev.clientY); });
  svg.addEventListener('mouseleave', hideEtfTip);
  /* 手机没有 hover：手指点按或滑动也能出十字线和浮层，松手后停留两秒再收起；不拦截页面滚动 */
  function touchEtf(ev){
    if (!ev.touches || !ev.touches.length) return;
    clearTimeout(hideTipTimer);
    showEtfTip(ev.touches[0].clientX, ev.touches[0].clientY);
  }
  svg.addEventListener('touchstart', touchEtf, { passive: true });
  svg.addEventListener('touchmove', touchEtf, { passive: true });
  svg.addEventListener('touchend', function(){
    clearTimeout(hideTipTimer);
    hideTipTimer = setTimeout(hideEtfTip, 2400);
  }, { passive: true });
  renderEtfCap(s0);
}

function renderEtfCap(s0){
  var el = document.getElementById('etfCap'), D = etfView();
  if (!el || !D) return;
  var n = D.d.length, full = (s0 || 0) === 0, g = D.mddSeg;
  var h = '横轴 <b>' + D.d[s0 || 0] + ' → ' + D.d[n - 1] + '</b>（' + (n - (s0 || 0)) + ' 个交易日）。';
  h += full ? '净值从 ' + D.d[0].slice(0, 7) + ' 起算；回撤相对各自历史高点。' : '所选区间内净值重新从 1 起算、回撤只看区间内高点，和右侧「全区间」数字不是一回事。';
  h += '<br><b>最大回撤 ' + g.depth.toFixed(1) + '%</b>：' + g.peak.slice(0, 7) + ' 净值高点 → ' + g.trough.slice(0, 7) + ' 谷底' +
       (g.recover ? '，' + g.recover.slice(0, 7) + ' 才回本' : '') + '。在图上移动或点按，可看每一天的价格、三条线和净值。' +
       ' <button class="etf-mdd-btn" id="etfMddBtn" data-on="' + (etfMddMark ? 1 : 0) + '">' +
       (etfMddMark ? '取消图上标注' : '在图上标出') + '</button>';
  el.innerHTML = h;
  var mb = document.getElementById('etfMddBtn');
  if (mb) mb.onclick = function(){ etfMddMark = !etfMddMark; drawEtf(); };
}

function renderEtfSide(){
  var el = document.getElementById('etfSide'), D = etfView();
  if (!el || !D) return;
  var w = D.now, S = D.s, B = D.b, T = D.tstat;
  function row(a, b, cls, wide){ return '<div class="cy-row' + (wide ? ' is-wide' : '') + '"><i>' + a + '</i><b class="' + (cls || '') + '">' + b + '</b></div>'; }
  function pct(v){ return (v > 0 ? '+' : '') + v.toFixed(1) + '%'; }
  /* 分成「当前」「回测」两组：桌面端是一列，手机端每组各自排两列数据卡，组标题和空仓徽标单独一行 */
  var h = '<div class="etf-grp">';
  h += '<div class="etf-side-h"><span>当前 · ' + w.d.slice(5) + ' 收盘 · MA' + D.n + '</span>' +
       '<span class="cy-badge ' + (w.hold ? 'etf-badge-on' : 'etf-badge-off') + '">' + (w.hold ? '持仓中' : '空仓') + '</span></div>';
  h += row('现价', w.c.toFixed(3));
  h += row('买入线', w.buy.toFixed(3), 'etf-b');
  h += row('还差', pct(w.need), 'etf-b');
  h += row('破位线', w.brk.toFixed(3));
  h += row('MA' + D.n + ' 日均（5 日）', (w.slope5 > 0 ? '+' : '') + w.slope5.toFixed(2) + '%');
  h += row('年线偏离', pct(w.dev));
  if (w.last) h += row('上一笔', w.last[3] != null
    ? w.last[1].toFixed(3) + ' → ' + w.last[3].toFixed(3)
    : w.last[1].toFixed(3) + ' → 持仓中', '', true);
  h += '</div><div class="etf-grp">';
  h += '<div class="etf-side-h">回测 · ' + D.d[0].slice(0, 4) + ' 起全区间</div><div class="etf-side-n">斜杠前后＝策略 / 买入持有</div>';
  h += row('年化', S.cagr.toFixed(1) + '% / ' + B.cagr.toFixed(1) + '%');
  h += row('最大回撤', S.mdd.toFixed(1) + '% / ' + B.mdd.toFixed(1) + '%');
  h += row('Sharpe', S.sharpe.toFixed(2) + ' / ' + B.sharpe.toFixed(2));
  h += row('累计', S.final.toFixed(2) + '× / ' + B.final.toFixed(2) + '×');
  h += row('交易 / 胜率', T.n + ' 笔 / ' + T.win + '%');
  h += row('均笔 / 最差', pct(T.avg) + ' / ' + pct(T.worst));
  h += row('平均仓位', S.expo.toFixed(0) + '%', '', true);
  h += '</div>';
  el.innerHTML = h;
}

function renderEtfTables(){
  var D = etfView(), yEl = document.getElementById('etfYearly');
  if (!D || !yEl) return;
  if (yEl.dataset.done) return;
  function pct(v){ return (v > 0 ? '+' : '') + v.toFixed(1) + '%'; }
  function bar(v){
    var wpx = Math.min(50, Math.abs(v) / 100 * 50).toFixed(1);
    return '<span class="ybwrap"><i class="yb ' + (v >= 0 ? 'up' : 'dn') + '" style="' + (v >= 0 ? 'left:50%' : 'right:50%') +
      ';width:' + wpx + '%"></i></span>';
  }
  function cell(v){ return '<td><span class="ybcell">' + bar(v) + '<b class="' + (v >= 0 ? 'up' : 'dn') + '">' + pct(v) + '</b></span></td>'; }
  var yh = '<table><thead><tr><th>年</th><th>策略</th><th>买入持有</th></tr></thead><tbody>';
  D.yearly.forEach(function(r){
    yh += '<tr><td>' + r[0] + '</td>' + cell(r[1]) + cell(r[2]) + '</tr>';
  });
  yh += '</tbody></table>';
  yEl.innerHTML = yh;

  var th = '<table><thead><tr><th>#</th><th>买入</th><th>买价</th><th>卖出</th><th>卖价</th><th>盈亏</th><th>天</th></tr></thead><tbody>';
  for (var i = D.trades.length - 1; i >= 0; i--){
    var t = D.trades[i], open = (t[4] == null);
    th += '<tr><td>' + (i + 1) + '</td><td>' + t[0] + '</td><td>' + t[1].toFixed(3) + '</td><td>' + (t[2] || '持仓中') + '</td><td>' +
          (t[3] != null ? t[3].toFixed(3) : '—') + '</td><td class="' + (open ? 'flat' : t[4] >= 0 ? 'up' : 'dn') + '"><b>' +
          (open ? '—' : pct(t[4])) + '</b></td><td>' + (t[5] || '—') + '</td></tr>';
  }
  th += '</tbody></table>';
  document.getElementById('etfTrades').innerHTML = th;

  var gh = '<table><thead><tr><th>年线窗口</th><th>年线下方 → 半仓<br><span class="etf-sub">年化 / 最大回撤</span></th><th>年线下方 → 空仓<br><span class="etf-sub">年化 / 最大回撤</span></th></tr></thead><tbody>';
  gh += '<tr><td>本策略（不设闸）</td><td colspan="2"><b>' + D.s.cagr.toFixed(1) + '% / ' + D.s.mdd.toFixed(1) + '%</b></td></tr>';
  D.gate.forEach(function(r){
    gh += '<tr><td>MA' + r.n + '</td><td>' + r.half[0].toFixed(1) + '% / ' + r.half[1].toFixed(1) + '%</td><td>' +
          r.full[0].toFixed(1) + '% / ' + r.full[1].toFixed(1) + '%</td></tr>';
  });
  gh += '</tbody></table>';
  document.getElementById('etfGate').innerHTML = gh;
  document.getElementById('etfYearly').dataset.done = '1';

  var o = D.oos, info = document.getElementById('etfinfo');
  var isIdx = D.kind === '指数';
  /* 三段各包一层 inline-block：换行只发生在段与段之间，不会把「·」甩到行首 */
  if (info){
    var sl1 = D.isCh
      ? 'MA' + D.n + ' ×' + (1 + D.band).toFixed(2) + ' 买 · 仅 ' + D.k_atr + '×ATR20 吊灯卖（无破位线）'
      : 'MA' + D.n + ' ±' + Math.round(D.band * 100) + '% 带进出 · ' + D.k_atr + '×ATR20 吊灯止损';
    var sl2 = D.d[0].slice(0, 4) + ' 年起 ' + D.d.length + ' 个交易日';
    var sl3 = (D.kind === '指数' ? '指数不可直接买卖，仅作规则检验' : 'ETF 买卖规则') + '，不构成投资建议';
    info.innerHTML = '<span class="sl">' + sl1 + '</span> <span class="sl">' + sl2 + '</span> <span class="sl">' + sl3 + '</span>';
  }
  var tt = document.getElementById('etfTitle');
  if (tt) tt.textContent = D.name + ' · MA' + D.n;
  var p0 = document.getElementById('etfP0');
  if (p0) p0.textContent = D.d[0].slice(0, 4) + ' 起';
  var tn = document.getElementById('etfTradeN');
  if (tn) tn.textContent = D.tstat.n;
  var os_ = document.getElementById('etfOos');
  if (os_) os_.textContent = o[0][0].toFixed(1) + '%、回撤 ' + o[0][1].toFixed(1) + '%（买入持有 ' + o[1][0].toFixed(1) + '% / ' + o[1][1].toFixed(1) + '%）';
  var cp = document.getElementById('etfCmpBase');
  if (cp) cp.textContent = D.s.cagr.toFixed(1) + '% / ' + D.s.mdd.toFixed(1) + '%';

  /* 两套规则对照表：三段一致性 + 全区间 + 样本外 */
  var A = D.alt, base = A ? (D.isAlt ? D.oth : D) : null;
  var ce = document.getElementById('etfCmp');
  if (ce && A && base){
    var segNames = ['2015–2018', '2019–2022', '2023–2026'];
    var ch = '<table><thead><tr><th>区间</th><th>MA40（正式）<br><span class="etf-sub">年化 / 最大回撤</span></th>' +
      '<th>MA' + A.n + '（备选）<br><span class="etf-sub">年化 / 最大回撤</span></th><th>买入持有<br><span class="etf-sub">年化 / 最大回撤</span></th></tr></thead><tbody>';
    function cell(p){ return p ? p[0].toFixed(1) + '% / ' + p[1].toFixed(1) + '%' : '—'; }
    (base.segs || []).forEach(function(sg, q){
      var ag = (A.segs || [])[q];
      ch += '<tr><td>' + segNames[q] + '</td><td>' + cell(sg) + '</td><td>' + cell(ag) + '</td><td>' +
        (sg ? sg[2].toFixed(1) + '% / ' + sg[3].toFixed(1) + '%' : '—') + '</td></tr>';
    });
    ch += '<tr class="etf-sum"><td>全区间</td><td>' + cell([base.s.cagr, base.s.mdd]) + '</td><td>' +
      cell([A.s.cagr, A.s.mdd]) + '</td><td>' + cell([base.b.cagr, base.b.mdd]) + '</td></tr>';
    ch += '<tr class="etf-sum"><td>2020 年后（样本外）</td><td>' + cell(base.oos[0]) + '</td><td>' +
      cell(A.oos[0]) + '</td><td>' + cell(base.oos[1]) + '</td></tr>';
    ch += '<tr><td>交易 / 胜率 / 平均仓位</td><td>' + base.tstat.n + ' 笔 / ' + base.tstat.win + '% / ' +
      base.s.expo.toFixed(0) + '%</td><td>' + A.tstat.n + ' 笔 / ' + A.tstat.win + '% / ' + A.s.expo.toFixed(0) +
      '%</td><td>—</td></tr>';
    ch += '</tbody></table>';
    ce.innerHTML = ch;
    var cn = document.getElementById('etfCmpNote');
    if (cn){
      var dCagr = A.s.cagr - base.s.cagr, dMdd = A.s.mdd - base.s.mdd;
      var wins = 0, tot = 0;
      (base.segs || []).forEach(function(sg, q){
        var ag = (A.segs || [])[q];
        if (sg && ag){ tot++; if (ag[0] > sg[0]) wins++; }
      });
      cn.innerHTML = '在这个标的上，MA' + A.n + ' 比 MA40 全区间年化 <b>' + (dCagr >= 0 ? '+' : '') + dCagr.toFixed(1) +
        ' 个点</b>、最大回撤 <b>' + (dMdd >= 0 ? '+' : '') + dMdd.toFixed(1) + ' 个点</b>；三段里有 ' + wins + '/' + tot +
        ' 段年化更高' + (A.oos[0][0] > base.oos[0][0] ? '，2020 年后样本外也更高（' + A.oos[0][0].toFixed(1) + '% vs ' +
        base.oos[0][0].toFixed(1) + '%）' : '，但样本外没有优势') + '。' +
        (dCagr > 1 ? '<b>换窗口在这个标的上是值得的。</b>' : dCagr < -1 ? '<b>这个标的还是 MA40 更合适。</b>' : '两者差不多，不必纠结。') +
        '注意：窗口是在同一段历史上挑的，样本外那一行只说明它没崩，不等于未来继续有效。';
    }
  }

  /* 参数表：行 = 均线窗口，列 = 带宽 */
  var sw = D.sweep;
  if (sw && document.getElementById('etfSweep')){
    var sh = '<table><thead><tr><th>均线窗口</th>';
    sw.band.forEach(function(b){ sh += '<th>±' + Math.round(b * 100) + '%<br><span class="etf-sub">年化 / 最大回撤</span></th>'; });
    sh += '</tr></thead><tbody>';
    sw.ma.forEach(function(n, ri){
      var tag = '';
      if (n === 40) tag = ' <b>（正式）</b>';
      else if (A && n === A.n) tag = ' <b>（备选）</b>';
      sh += '<tr><td>MA' + n + tag + '</td>';
      sw.cells[ri].forEach(function(c, ci){
        var isBase = (n === 40 && Math.abs(sw.band[ci] - D.band) < 1e-9);
        var isAlt = (A && n === A.n && Math.abs(sw.band[ci] - A.band) < 1e-9);
        sh += '<td' + (isBase ? ' class="etf-base"' : isAlt ? ' class="etf-alt"' : '') + '>' + c[0].toFixed(1) + '% / ' + c[1].toFixed(1) + '%</td>';
      });
      sh += '</tr>';
    });
    sh += '</tbody></table>';
    document.getElementById('etfSweep').innerHTML = sh;
    var cagrs = [], mdds = [];
    sw.cells.forEach(function(r){ r.forEach(function(c){ cagrs.push(c[0]); mdds.push(c[1]); }); });
    var span = Math.max.apply(null, cagrs) - Math.min.apply(null, cagrs);
    var best = Math.max.apply(null, cagrs), worst = Math.min.apply(null, cagrs);
    var sorted = cagrs.slice().sort(function(a, b){ return a - b; });
    var med = sorted[Math.floor(sorted.length / 2)];
    var baseCagr = D.s.cagr;
    var sn = document.getElementById('etfSweepNote');
    if (sn){
      var verdict;
      if (baseCagr < med) verdict = '当前参数（' + baseCagr.toFixed(1) + '%）<b>低于这 ' + cagrs.length + ' 个格子的中位数 ' + med.toFixed(1) + '%</b>——换个窗口反而更好，说明这个标的上没有稳定平台';
      else if (span > 8) verdict = '格子之间差 ' + span.toFixed(1) + ' 个点，<b>没有稳定平台</b>：参数怎么调都差不多，差异主要来自运气';
      else verdict = '格子之间只差 ' + span.toFixed(1) + ' 个点，是一整片，参数不必精调';
      sn.innerHTML = '本标的 ' + cagrs.length + ' 个格子的年化从 <b>' + worst.toFixed(1) + '%</b> 到 <b>' + best.toFixed(1) + '%</b>（中位数 ' +
        med.toFixed(1) + '%），最大回撤在 ' + Math.min.apply(null, mdds).toFixed(1) + '%~' + Math.max.apply(null, mdds).toFixed(1) +
        '% 之间——' + verdict;
    }
  }

  /* 标的说明 */
  var ne = document.getElementById('etfNotes');
  /* 每条自成一段（悬挂缩进），换行后文字和首行对齐，不再顶到「·」下面 */
  if (ne) ne.innerHTML = (D.notes || []).map(function(x){ return '<span class="etf-nl">' + x + '</span>'; }).join('');

  /* 只对 159915 成立的经验条目 */
  document.querySelectorAll('#bt-etf [data-only]').forEach(function(el){
    el.style.display = (el.getAttribute('data-only') === etfSym) ? '' : 'none';
  });
  var ex = document.getElementById('etfExpoTag');
  if (ex) ex.innerHTML = '平均仓位只有 ' + D.s.expo.toFixed(0) + '%，一半以上时间不在场内——牛市跑不赢满仓是这套规则的代价';

  /* 年线闸结论：按实际数据说，不写死 159915 的经验 */
  var gn = document.getElementById('etfGateNote');
  if (gn && D.gate && D.gate.length){
    var bestHalf = null, bestFull = null;
    D.gate.forEach(function(r){
      if (!bestHalf || r.half[1] < bestHalf.half[1]) bestHalf = r;
      if (!bestFull || r.full[1] < bestFull.full[1]) bestFull = r;
    });
    var mddsAll = D.gate.map(function(r){ return r.full[1]; }).concat(D.gate.map(function(r){ return r.half[1]; }));
    var helps = Math.min.apply(null, mddsAll) < D.s.mdd - 5;
    gn.innerHTML = '年线闸＝收盘不在「上行的 N 日线」上方就降仓。本标的上回撤最低的是 MA' + bestFull.n + '（空仓档 ' +
      bestFull.full[1].toFixed(1) + '%），但年化只剩 ' + bestFull.full[0].toFixed(1) + '%（不设闸是 ' +
      D.s.cagr.toFixed(1) + '% / ' + D.s.mdd.toFixed(1) + '%）——' +
      (helps ? '回撤是压下去了，代价是收益几乎全丢，而且换一个窗口结论就变，<b>所以不进正式规则</b>'
             : '连回撤都压不下来，<b>这个开关在本标的上没有意义</b>');
  }

  /* 结尾说明：最大回撤区间 + 样本外 + 免责 */
  var g = D.mddSeg, note = document.getElementById('etfNote');
  if (note){
    var h2 = '<b>最大回撤 ' + g.depth.toFixed(1) + '% 在哪：</b>' + g.peak + ' 净值高点 → ' + g.trough + ' 谷底' +
      (g.recover ? '，' + g.recover + ' 才回本' : '，<b>至今没有回本</b>') + '。';
    h2 += '<br><b>怕回撤怎么办：</b>看「年线闸」那张表——它能把回撤压下去一些，但年化同步下降，而且换一个窗口就不成立，' +
      '只适合实在扛不住的情况。真正稳的办法是<b>控制投入比例</b>：把 ' + g.depth.toFixed(1) + '% 的回撤放在三成资金上，对总资产的冲击约 −' +
      (g.depth * 0.3).toFixed(1) + '%。';
    h2 += '<br><b>样本内局限：</b>MA40、±3%、3.5×ATR 是在同一段历史上选的，「参数稳不稳」那张表就是用来检验这件事的。' +
      '2020 年之后的样本外区间（参数只看着 ' + D.d[0].slice(0, 4) + '–2019 选）：年化 <span id="etfOos">—</span>。';
    h2 += '<br>数据取自腾讯日线' + (isIdx ? '（指数无除息调整，买入持有的口径会略低于含分红的实际持有）' : '（前复权，ETF 分红已折算进价格）') + '。';
    h2 += '<br>本页为历史回测与个人跟踪，<b>不构成投资建议</b>。';
    note.innerHTML = h2;
    var os2 = document.getElementById('etfOos');
    if (os2) os2.textContent = o[0][0].toFixed(1) + '%、回撤 ' + o[0][1].toFixed(1) + '%（买入持有 ' + o[1][0].toFixed(1) + '% / ' + o[1][1].toFixed(1) + '%）';
  }
}

document.querySelectorAll('#btTabs button').forEach(function(b){
  b.onclick = function(){ btShow(b.getAttribute('data-t'), true); };
});
if (document.getElementById('btTabs')) btShow(btTab, false);   // 初始套用 URL / localStorage 记住的板块

   // refresh_data.py 每次成功写盘后等长更新
function renderFreshStamp(){
  var el = document.getElementById('freshStamp');
  if (!el || typeof REFRESHED === 'undefined') return;
  var ds = document.getElementById('dataStamp');
  var m = /(\d{4})-(\d{2})-(\d{2})/.exec(ds ? ds.textContent : '');
  el.style.display = '';
  // 按交易日判断，不再用自然日：周末与「当天还没到 19:30」都不算过期
  var gap = m ? btWorkGap(m[0], btExpectedDate()) : null;
  var stale = gap != null && gap > 0;
  el.textContent = '更新于 ' + REFRESHED.slice(5) + (stale ? '（落后 ' + gap + ' 个交易日）' : '');
  el.title = '数据最后交易日 ' + (m ? m[0] : '未知') + ' · 脚本写盘时间 ' + REFRESHED;
  el.style.color = stale ? 'var(--warn)' : '';
  el.style.borderColor = stale ? 'var(--warn-line)' : '';
}
renderFreshStamp();

// ── 数据体检角标：读 const HEALTH（scripts/data_health.py 在每次刷新写盘后生成）──
function escH(s){
  return String(s == null ? '' : s).replace(/[&<>"]/g, function(c){
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];
  });
}
function renderHealthTag(){
  var el = document.getElementById('healthTag');
  if (!el || typeof HEALTH === 'undefined' || !HEALTH) return;
  var issues = HEALTH.issues || [], deg = HEALTH.degraded || [];
  var lv = HEALTH.level || 'ok', n = issues.length + deg.length;
  el.style.display = '';
  if (lv === 'bad'){
    el.textContent = '⚠ 数据异常 ' + n;
    el.style.color = 'var(--up)'; el.style.borderColor = 'var(--up)';
  } else if (lv === 'warn'){
    el.textContent = '⚠ 数据提醒 ' + n;
    el.style.color = 'var(--warn)'; el.style.borderColor = 'var(--warn-line)';
  } else {
    el.textContent = '数据体检 ✓';
    el.style.color = 'var(--dn)'; el.style.borderColor = 'var(--dn)';
  }
  el.style.cursor = 'pointer';
  el.title = '点击查看数据体检详情（巡检于 ' + (HEALTH.at || '') + '）';

  var panel = document.getElementById('healthPanel');
  if (!panel){
    panel = document.createElement('div');
    panel.id = 'healthPanel';
    panel.className = 'health-pop';
    panel.style.display = 'none';
    document.body.appendChild(panel);
  }
  var h = '<div class="hhead">数据体检 <span>' + escH(HEALTH.date || '') + '</span></div>';
  h += '<div class="hmeta">巡检时间 ' + escH(HEALTH.at || '') + (n ? '' : ' · 全部通过') + '</div>';
  if (issues.length){
    h += '<div class="hsec">发现的问题（' + issues.length + '）</div>';
    issues.forEach(function(it){
      h += '<div class="hitem ' + (it.lv === 'bad' ? 'bad' : 'warn') + '">· ' + escH(it.msg || '') + '</div>';
    });
  }
  if (deg.length){
    h += '<div class="hsec">数据源降级（本次刷新 ' + deg.length + ' 条）</div>';
    deg.forEach(function(x){ h += '<div class="hitem warn">· ' + escH(x) + '</div>'; });
  }
  if (!n) h += '<div class="hitem">价格序列、日期、快照、MACD 覆盖、买入锚均正常</div>';
  panel.innerHTML = h;

  el.onclick = function(ev){
    ev.stopPropagation();
    panel.style.display = (panel.style.display === 'none') ? '' : 'none';
  };
  document.addEventListener('click', function(ev){
    if (panel.style.display !== 'none' && ev.target !== el && !panel.contains(ev.target)){
      panel.style.display = 'none';
    }
  });
}
renderHealthTag();
if (document.getElementById('volbox')){
  loadVol();
  // 分时数据 45 秒才变一次，60 秒轮询足够；页面切到后台就不拉，省接口
  volTimer = setInterval(function(){ if (!document.hidden) loadVol(); }, 60000);
  // 切回前台立刻补一次，不然要干等下一个 60 秒
  document.addEventListener('visibilitychange', function(){
    if (!document.hidden) loadVol();
  });
}
if (document.getElementById('shbox')){
  loadShare();
  setInterval(function(){ if (!document.hidden) loadShare(); }, 300000);
}
if (document.getElementById('buybody')){ renderBuyRules(); renderSellRules(); renderBuy(); }
if (document.getElementById('btTabs')){
  renderBtStamp(); fillNoteSpans(); renderBtCmp();
  renderDvRules(); renderDvSellRules(); drawDiv(); drawCy(); drawBank(); drawHt();
  renderBkSide(); renderBkCap(); renderBkRules();
}


  // 深浅色切换
  (function () {
    var btn = document.getElementById('themeBtn');
    if (!btn) return;
    function paint() {
      var dark = document.documentElement.getAttribute('data-theme') === 'dark';
      btn.title = dark ? '切换到浅色' : '切换到深色';
    }
    btn.onclick = function () {
      var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('wb-theme', next); } catch (e) {}
      paint();
      // 这些图只在研究页；今日页没有回测数组，不能盲调
      if (document.getElementById('btTabs')){
        drawDiv(); drawCy(); drawBank(); renderBkSide(); drawHt();
        renderBtCmp();   // 温度色分深浅两套，不重绘会停留旧色
        // 创业红利比的两条指数腿取自 CSS 变量，主题一变必须重画（只看当前 tab，隐藏时宽度为 0）
        var drp = document.getElementById('bt-dr');
        if (drp && !drp.hidden) drawDr();
        var ep = document.getElementById('bt-etf');
        if (ep && !ep.hidden) drawEtf();
      }
    };
    paint();
  })();
