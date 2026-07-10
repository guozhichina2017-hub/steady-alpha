"use client";

import { useEffect, useMemo, useState, type CSSProperties, type FormEvent } from "react";

type View = "dashboard" | "candidates" | "risk" | "backtest" | "journal";

type Candidate = {
  id: string;
  name: string;
  kind: "ETF" | "股票";
  score: number;
  quality: number;
  valuation: number;
  trend: number;
  risk: number;
  close: number;
  stop: number;
  state: "观察" | "可计划" | "回避";
  reason: string;
};

type Settings = {
  capital: number;
  maxDrawdown: number;
  riskPerTrade: number;
  equityCap: number;
};

type JournalItem = {
  id: number;
  date: string;
  asset: string;
  action: string;
  plan: string;
};

const candidates: Candidate[] = [
  { id: "csi300", name: "沪深300宽基", kind: "ETF", score: 82, quality: 88, valuation: 76, trend: 79, risk: 84, close: 4.18, stop: 3.94, state: "可计划", reason: "估值位于中低区间，中期趋势保持完整" },
  { id: "a500", name: "A500宽基", kind: "ETF", score: 78, quality: 84, valuation: 73, trend: 77, risk: 76, close: 1.13, stop: 1.06, state: "可计划", reason: "行业更分散，动量回升但尚未过热" },
  { id: "dividend", name: "红利低波", kind: "ETF", score: 75, quality: 80, valuation: 69, trend: 72, risk: 88, close: 1.29, stop: 1.23, state: "观察", reason: "波动较低，但近期趋势斜率放缓" },
  { id: "sample-mfg", name: "样本制造A", kind: "股票", score: 74, quality: 83, valuation: 72, trend: 75, risk: 63, close: 26.8, stop: 24.9, state: "观察", reason: "现金流质量良好，单股波动需降低仓位" },
  { id: "sample-consumer", name: "样本消费B", kind: "股票", score: 67, quality: 79, valuation: 61, trend: 62, risk: 66, close: 41.2, stop: 38.4, state: "观察", reason: "基本面稳定，价格尚未形成明确趋势" },
  { id: "sample-growth", name: "样本成长C", kind: "股票", score: 51, quality: 55, valuation: 42, trend: 68, risk: 39, close: 18.6, stop: 16.1, state: "回避", reason: "估值偏高且波动过大，盈利质量不足" },
];

const portfolio = [
  { name: "沪深300宽基", weight: 24, pnl: 3.8, risk: "低" },
  { name: "A500宽基", weight: 18, pnl: 1.6, risk: "中" },
  { name: "红利低波", weight: 13, pnl: 5.1, risk: "低" },
  { name: "债券 / 现金", weight: 35, pnl: 0.7, risk: "低" },
  { name: "策略增强仓", weight: 10, pnl: -1.2, risk: "高" },
];

const navItems: { key: View; label: string; short: string }[] = [
  { key: "dashboard", label: "今日决策", short: "决" },
  { key: "candidates", label: "候选池", short: "选" },
  { key: "risk", label: "组合风控", short: "控" },
  { key: "backtest", label: "策略回测", short: "测" },
  { key: "journal", label: "交易复盘", short: "记" },
];

const defaultSettings: Settings = {
  capital: 200000,
  maxDrawdown: 12,
  riskPerTrade: 0.5,
  equityCap: 70,
};

function money(value: number) {
  return new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 0 }).format(value);
}

function ScoreRing({ value }: { value: number }) {
  return (
    <div className="score-ring" style={{ "--score": `${value * 3.6}deg` } as CSSProperties}>
      <span>{value}</span>
    </div>
  );
}

function MetricBar({ label, value }: { label: string; value: number }) {
  return (
    <div className="metric-bar">
      <div><span>{label}</span><b>{value}</b></div>
      <div className="bar-track"><i style={{ width: `${value}%` }} /></div>
    </div>
  );
}

export default function Home() {
  const [view, setView] = useState<View>("dashboard");
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const [selectedId, setSelectedId] = useState(candidates[0].id);
  const [filter, setFilter] = useState<"all" | "ETF" | "股票">("all");
  const [journal, setJournal] = useState<JournalItem[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const savedSettings = localStorage.getItem("steady-alpha-settings");
    const savedJournal = localStorage.getItem("steady-alpha-journal");
    if (savedSettings) setSettings(JSON.parse(savedSettings));
    if (savedJournal) setJournal(JSON.parse(savedJournal));
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    localStorage.setItem("steady-alpha-settings", JSON.stringify(settings));
    localStorage.setItem("steady-alpha-journal", JSON.stringify(journal));
  }, [settings, journal, ready]);

  const selected = candidates.find((item) => item.id === selectedId) ?? candidates[0];
  const sizing = useMemo(() => {
    const riskBudget = settings.capital * (settings.riskPerTrade / 100);
    const riskPerShare = Math.max(selected.close - selected.stop, 0.01);
    const rawShares = Math.floor(riskBudget / riskPerShare / 100) * 100;
    const capShares = Math.floor((settings.capital * 0.08) / selected.close / 100) * 100;
    const shares = Math.max(0, Math.min(rawShares, capShares));
    const amount = shares * selected.close;
    return { riskBudget, shares, amount, weight: (amount / settings.capital) * 100 };
  }, [selected, settings]);

  const filtered = candidates.filter((item) => filter === "all" || item.kind === filter);

  function saveJournal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const asset = String(form.get("asset") ?? "").trim();
    const plan = String(form.get("plan") ?? "").trim();
    if (!asset || !plan) return;
    setJournal((items) => [{ id: Date.now(), date: new Date().toLocaleDateString("zh-CN"), asset, action: String(form.get("action")), plan }, ...items]);
    event.currentTarget.reset();
  }

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <button className="brand" onClick={() => setView("dashboard")} aria-label="返回首页">
          <span className="brand-mark">SA</span>
          <span><b>稳健阿尔法</b><small>STEADY ALPHA</small></span>
        </button>
        <nav aria-label="主导航">
          {navItems.map((item) => (
            <button key={item.key} className={view === item.key ? "active" : ""} onClick={() => setView(item.key)}>
              <span>{item.short}</span>{item.label}
            </button>
          ))}
        </nav>
        <div className="side-rule">
          <span>系统原则</span>
          <p>先控制回撤，<br />再追求收益。</p>
        </div>
        <div className="sidebar-foot">
          <i />本地演示模式
          <small>数据仅用于功能体验</small>
        </div>
      </aside>

      <section className="workspace">
        <header className="topbar">
          <div>
            <p className="eyebrow">2026.07.10 · 收盘后决策</p>
            <h1>{navItems.find((item) => item.key === view)?.label}</h1>
          </div>
          <div className="top-actions">
            <span className="data-pill"><i />演示快照</span>
            <button onClick={() => setView("journal")}>+记录交易计划</button>
          </div>
        </header>

        {view === "dashboard" && (
          <div className="page-grid">
            <section className="market-hero card">
              <div className="hero-copy">
                <p className="section-label">市场温度</p>
                <div className="regime"><span>中性</span><b>54</b><small>/ 100</small></div>
                <p className="muted">指数站上中期均线，但市场宽度尚未形成全面扩散。继续保留安全垫，不追高。</p>
                <div className="hero-decision">
                  <span>建议权益仓位</span>
                  <b>45–60%</b>
                  <small>你的仓位上限 {settings.equityCap}%</small>
                </div>
              </div>
              <div className="pulse-panel" aria-label="市场状态指标">
                <div className="pulse-bars">
                  {[38, 43, 35, 56, 48, 63, 52, 58, 61, 54, 67, 59, 64, 54].map((value, index) => <i key={index} style={{ height: `${value}%` }} />)}
                </div>
                <div className="pulse-stats">
                  <div><span>中期趋势</span><b>62</b><em className="up">+稳定</em></div>
                  <div><span>市场宽度</span><b>48</b><em>中性</em></div>
                  <div><span>波动风险</span><b>43</b><em className="up">可控</em></div>
                </div>
              </div>
            </section>

            <section className="discipline card">
              <div className="card-head"><div><p className="section-label">今日纪律</p><h2>三条就够了</h2></div><span className="seal">必须执行</span></div>
              <ol>
                <li><span>01</span><p><b>不追突然放量</b><small>买点失效就等下一次</small></p></li>
                <li><span>02</span><p><b>单笔风险 ≤ {settings.riskPerTrade}%</b><small>以总资产计算，不凭感觉下单</small></p></li>
                <li><span>03</span><p><b>等收盘再决定</b><small>盘中只观察，不修改计划</small></p></li>
              </ol>
            </section>

            <section className="candidate-card card">
              <div className="card-head"><div><p className="section-label">策略候选</p><h2>今日前三</h2></div><button className="text-button" onClick={() => setView("candidates")}>查看全部 →</button></div>
              <div className="candidate-list">
                {candidates.slice(0, 3).map((item, index) => (
                  <button key={item.id} onClick={() => { setSelectedId(item.id); setView("candidates"); }}>
                    <span className="rank">0{index + 1}</span>
                    <div><b>{item.name}</b><small>{item.kind} · {item.reason}</small></div>
                    <span className={`state ${item.state === "可计划" ? "positive" : ""}`}>{item.state}</span>
                    <strong>{item.score}</strong>
                  </button>
                ))}
              </div>
            </section>

            <section className="risk-snapshot card">
              <div className="card-head"><div><p className="section-label">组合仪表</p><h2>风险仍在红线内</h2></div><button className="text-button" onClick={() => setView("risk")}>详细分析 →</button></div>
              <div className="risk-numbers">
                <div><span>当前仓位</span><b>65%</b><small>目标 45–60%</small></div>
                <div><span>近期回撤</span><b className="danger">-4.6%</b><small>警戒线 -{settings.maxDrawdown}%</small></div>
                <div><span>单日 95% VaR</span><b>1.3%</b><small>估算值</small></div>
              </div>
              <div className="allocation"><i style={{ width: "24%" }} /><i style={{ width: "18%" }} /><i style={{ width: "13%" }} /><i className="cash" style={{ width: "35%" }} /><i className="satellite" style={{ width: "10%" }} /></div>
              <div className="allocation-legend"><span>宽基 42%</span><span>红利 13%</span><span>现金债券 35%</span><span>增强 10%</span></div>
            </section>
          </div>
        )}

        {view === "candidates" && (
          <div className="content-split">
            <section className="card table-card">
              <div className="card-head">
                <div><p className="section-label">规则化筛选</p><h2>候选资产池</h2></div>
                <div className="segmented">
                  {(["all", "ETF", "股票"] as const).map((kind) => <button key={kind} className={filter === kind ? "active" : ""} onClick={() => setFilter(kind)}>{kind === "all" ? "全部" : kind}</button>)}
                </div>
              </div>
              <div className="candidate-table">
                <div className="table-row table-head"><span>标的</span><span>类型</span><span>综合分</span><span>状态</span></div>
                {filtered.map((item) => (
                  <button key={item.id} className={`table-row ${selectedId === item.id ? "selected" : ""}`} onClick={() => setSelectedId(item.id)}>
                    <span><b>{item.name}</b><small>{item.reason}</small></span>
                    <span>{item.kind}</span><span><strong>{item.score}</strong>/100</span><span className={`state ${item.state === "可计划" ? "positive" : item.state === "回避" ? "negative" : ""}`}>{item.state}</span>
                  </button>
                ))}
              </div>
            </section>

            <aside className="detail-stack">
              <section className="card score-detail">
                <div className="card-head"><div><p className="section-label">评分拆解</p><h2>{selected.name}</h2></div><ScoreRing value={selected.score} /></div>
                <div className="metric-list">
                  <MetricBar label="质量" value={selected.quality} /><MetricBar label="估值" value={selected.valuation} /><MetricBar label="趋势" value={selected.trend} /><MetricBar label="风险" value={selected.risk} />
                </div>
                <div className="explain"><b>为什么入选</b><p>{selected.reason}。信号只用于制定计划，不代表未来一定上涨。</p></div>
              </section>

              <section className="card sizing-card">
                <div className="card-head"><div><p className="section-label">仓位计算</p><h2>先算最坏情况</h2></div></div>
                <div className="price-pair"><div><span>演示入场价</span><b>¥{selected.close.toFixed(2)}</b></div><div><span>计划失效价</span><b>¥{selected.stop.toFixed(2)}</b></div></div>
                <div className="sizing-result"><span>建议不超过</span><b>{sizing.shares.toLocaleString()} <small>股</small></b><p>约 ¥{money(sizing.amount)} · 占资产 {sizing.weight.toFixed(1)}%</p></div>
                <p className="fine-print">按单笔最大亏损 ¥{money(sizing.riskBudget)} 及单标8%上限双重约束。</p>
              </section>
            </aside>
          </div>
        )}

        {view === "risk" && (
          <div className="risk-layout">
            <section className="card settings-card">
              <div className="card-head"><div><p className="section-label">个人风控参数</p><h2>红线要在下单前画好</h2></div><span className="saved">{ready ? "已保存在本机" : "读取中"}</span></div>
              <div className="setting-grid">
                <label><span>可投资资金</span><div className="money-input"><i>¥</i><input type="number" min="10000" step="10000" value={settings.capital} onChange={(event) => setSettings({ ...settings, capital: Number(event.target.value) })} /></div></label>
                <label><span>组合最大回撤警戒</span><div className="range-line"><input type="range" min="5" max="25" value={settings.maxDrawdown} onChange={(event) => setSettings({ ...settings, maxDrawdown: Number(event.target.value) })} /><b>{settings.maxDrawdown}%</b></div></label>
                <label><span>单笔风险预算</span><div className="range-line"><input type="range" min="0.2" max="1.5" step="0.1" value={settings.riskPerTrade} onChange={(event) => setSettings({ ...settings, riskPerTrade: Number(event.target.value) })} /><b>{settings.riskPerTrade}%</b></div></label>
                <label><span>权益仓位硬上限</span><div className="range-line"><input type="range" min="30" max="100" step="5" value={settings.equityCap} onChange={(event) => setSettings({ ...settings, equityCap: Number(event.target.value) })} /><b>{settings.equityCap}%</b></div></label>
              </div>
              <button className="reset-button" onClick={() => setSettings(defaultSettings)}>恢复稳健默认值</button>
            </section>

            <section className="card stress-card">
              <div className="card-head"><div><p className="section-label">压力测试</p><h2>如果市场突然下跌</h2></div></div>
              <div className="stress-cases">
                <div><span>宽基下跌 5%</span><b>-¥{money(settings.capital * 0.021)}</b><small>组合估算 -2.1%</small></div>
                <div><span>高波动行业下跌 12%</span><b>-¥{money(settings.capital * 0.028)}</b><small>组合估算 -2.8%</small></div>
                <div><span>系统性冲击</span><b>-¥{money(settings.capital * 0.067)}</b><small>组合估算 -6.7%</small></div>
              </div>
              <p className="stress-note"><i />三种情景均未触及 -{settings.maxDrawdown}% 警戒线，但当前仓位略高于市场状态建议上限。</p>
            </section>

            <section className="card portfolio-card">
              <div className="card-head"><div><p className="section-label">持仓结构</p><h2>当前演示组合</h2></div><span className="seal warning">需减仓5%</span></div>
              <div className="portfolio-table">
                <div className="portfolio-row head"><span>资产</span><span>权重</span><span>浮动</span><span>风险</span></div>
                {portfolio.map((item) => <div className="portfolio-row" key={item.name}><span>{item.name}</span><span>{item.weight}%</span><span className={item.pnl < 0 ? "danger" : "up"}>{item.pnl > 0 ? "+" : ""}{item.pnl}%</span><span>{item.risk}</span></div>)}
              </div>
            </section>
          </div>
        )}

        {view === "backtest" && (
          <div className="backtest-layout">
            <section className="card backtest-main">
              <div className="card-head"><div><p className="section-label">样本外演示</p><h2>低频质量 × 趋势策略</h2></div><span className="data-pill"><i />已计交易成本</span></div>
              <div className="backtest-stats">
                <div><span>年化收益</span><b>9.8%</b><small>演示结果</small></div><div><span>最大回撤</span><b className="danger">-11.6%</b><small>2022.04</small></div><div><span>年化波动</span><b>13.2%</b><small>较基准低</small></div><div><span>胜率</span><b>46.3%</b><small>盈亏比 1.71</small></div>
              </div>
              <div className="chart-area">
                <div className="chart-labels"><span>+80%</span><span>+40%</span><span>0%</span><span>-20%</span></div>
                <div className="chart-bars" aria-label="演示策略净值变化">
                  {[22,24,23,28,31,29,35,39,37,45,43,48,55,52,58,63,61,68,72,70,77,83,81,89,94,91,99,106,104,112,118,121,127,132,130,138].map((v, i) => <i key={i} style={{ height: `${Math.min(v / 1.45, 96)}%` }}><span /></i>)}
                </div>
                <div className="chart-years"><span>2018</span><span>2020</span><span>2022</span><span>2024</span><span>2026</span></div>
              </div>
              <div className="chart-legend"><span><i className="strategy" />策略净值</span><span><i className="benchmark" />沪深300基准</span></div>
            </section>

            <aside className="detail-stack">
              <section className="card method-card"><p className="section-label">回测可信度清单</p><h2>先排除“漂亮假象”</h2><ul><li><i />使用当时可知财务数据</li><li><i />包含退市与历史成分股</li><li><i />计入印花税、佣金与滑点</li><li><i />执行涨跌停、停牌与 T+1</li><li><i />滚动样本外验证</li></ul></section>
              <section className="card warning-card"><span>!</span><div><b>回测不是预言</b><p>这里的数据用于展示评估方法，不是真实投资业绩。接入合法数据源后，才能进行真实回测。</p></div></section>
            </aside>
          </div>
        )}

        {view === "journal" && (
          <div className="journal-layout">
            <section className="card journal-form">
              <div className="card-head"><div><p className="section-label">下单前计划</p><h2>把冲动变成问题</h2></div></div>
              <form onSubmit={saveJournal}>
                <label><span>标的</span><input name="asset" placeholder="例：沪深300宽基" /></label>
                <label><span>动作</span><select name="action" defaultValue="观察"><option>观察</option><option>买入计划</option><option>减仓计划</option><option>退出计划</option></select></label>
                <label><span>计划与失效条件</span><textarea name="plan" rows={6} placeholder="我为什么买？哪个条件出现时，证明我错了？" /></label>
                <div className="preflight"><b>下单前确认</b><label><input type="checkbox" required />不是因为盘中急涨而追入</label><label><input type="checkbox" required />已计算单笔最坏亏损</label></div>
                <button className="primary-button" type="submit">保存计划</button>
              </form>
            </section>

            <section className="card journal-list">
              <div className="card-head"><div><p className="section-label">本机记录</p><h2>最近的决策</h2></div><span className="saved">{journal.length} 条</span></div>
              {journal.length === 0 ? <div className="empty-state"><span>空</span><b>还没有交易计划</b><p>先写计划，再打开券商软件。</p></div> : <div className="journal-items">{journal.map((item) => <article key={item.id}><div><span>{item.date}</span><button onClick={() => setJournal((items) => items.filter((entry) => entry.id !== item.id))}>删除</button></div><h3>{item.asset}<small>{item.action}</small></h3><p>{item.plan}</p></article>)}</div>}
            </section>
          </div>
        )}

        <footer className="footer-note">
          <span>稳健阿尔法 v0.1</span>
          <p>本工具是投资决策辅助原型，不构成证券推荐。演示信号与回测数据不代表真实收益。</p>
        </footer>
      </section>
    </main>
  );
}
