"use client";

import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import type { MarketBar, MarketCandidate, MarketRegime, Position, PositionPlan, Signal, SignalDirection } from "../lib/types";
import { buildDemoDataset, buildPositionPlan, calculatePositionSize, detectMarketRegime, parseMarketCsv, scanSignals } from "../lib/signal-engine.mjs";
import { parsePositionImport } from "../lib/position-import.mjs";
import { parseLiveSnapshot } from "../lib/live-data.mjs";

type View = "positions" | "signals" | "watchlist" | "journal" | "settings";
type SignalTab = "triggers" | "strategies";
type WatchItem = { id: string; symbol: string; name: string };
type JournalItem = { id: string; date: string; title: string; action: string; note: string; signalId?: string };
type Settings = { capital: number; riskPerTradePct: number; maxSinglePct: number; maxDrawdownPct: number };
type LiveSnapshot = { datasets: Map<string, MarketBar[]>; indexBars: MarketBar[]; candidates: MarketCandidate[]; dataAsOf: string; generatedAt: string; providers: string[]; warnings: string[] };

const demo = buildDemoDataset();
const defaultSettings: Settings = { capital: 200000, riskPerTradePct: 0.5, maxSinglePct: 8, maxDrawdownPct: 12 };
const strategyCatalog = [
  { key: "breakout-20", name: "20日放量突破", group: "买入观察", description: "突破前20日高点、量比≥1.5、MA20>MA60且RSI不过热。" },
  { key: "pullback", name: "缩量回踩转强", group: "买入观察", description: "上升趋势回踩MA20时缩量，随后放量收复前一日高点。" },
  { key: "squeeze", name: "波动收缩突破", group: "买入观察", description: "布林带宽度处于低分位，放量突破上轨。" },
  { key: "exhaustion", name: "形态走坏", group: "卖出纪律", description: "短期涨幅超出自身ATR波动，同时出现放量长上影。" },
  { key: "trend-break", name: "趋势走弱", group: "卖出纪律", description: "收盘同时跌破MA20与2.5倍ATR移动止盈线。" },
  { key: "support-break", name: "放量跌破支撑", group: "卖出纪律", description: "跌破20日支撑且量比≥1.2，风险进入退出级。" },
  { key: "time-stop", name: "时间止损", group: "风险预警", description: "持有超过5日仍未创新高且相对强度走弱。" },
  { key: "hard-stop", name: "用户硬止损", group: "风险预警", description: "跌破持仓中预先设置的失效价，直接进入退出级。" },
];
const allRuleKeys = strategyCatalog.map((rule) => rule.key);
const groupOrder = ["卖出纪律", "买入观察", "风险预警"] as const;
const bottomNav: Array<{ key: View; label: string; icon: string }> = [
  { key: "positions", label: "持仓", icon: "▣" }, { key: "signals", label: "信号", icon: "●" },
  { key: "watchlist", label: "自选", icon: "☆" }, { key: "journal", label: "复盘", icon: "▤" }, { key: "settings", label: "设置", icon: "⚙" },
];
const filterOptions: Array<{ key: "all" | SignalDirection; label: string }> = [
  { key: "all", label: "全部" }, { key: "buy", label: "买入观察" }, { key: "hold", label: "持有" }, { key: "reduce", label: "减仓" }, { key: "exit", label: "退出" },
];

function readStorage<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try { const value = localStorage.getItem(key); return value ? JSON.parse(value) as T : fallback; } catch { return fallback; }
}

function directionLabel(direction: SignalDirection) { return direction === "buy" ? "观察" : direction === "hold" ? "持有" : direction === "reduce" ? "减仓" : "退出"; }
function regimeCopy(regime: MarketRegime) {
  if (regime === "attack") return { label: "进攻", text: "指数趋势向上，允许评估进攻型信号", tone: "positive" };
  if (regime === "defensive") return { label: "防守", text: "市场波动或趋势走弱，已关闭追涨型买入信号", tone: "danger" };
  return { label: "中性", text: "均线与市场宽度尚未形成一致方向，控制仓位", tone: "warning" };
}

function PageHeader({ title, english, aside }: { title: string; english: string; aside?: string }) {
  return <header className="mobile-header"><div><i /><h1>{title}</h1><span>{english}</span></div><button aria-label="说明">{aside ?? "?"}</button></header>;
}

function SignalCard({ signal, expanded, read, favorite, onToggle, onRead, onFavorite, onJournal }: {
  signal: Signal; expanded: boolean; read: boolean; favorite: boolean;
  onToggle: () => void; onRead: () => void; onFavorite: () => void; onJournal: () => void;
}) {
  const metricEntries = Object.entries(signal.metrics);
  return (
    <article className={`signal-card ${read ? "is-read" : ""}`}>
      <div className="signal-card-top">
        <button className="signal-main" onClick={onToggle} aria-expanded={expanded}>
          <span className={`signal-icon direction-${signal.direction}`}>{signal.direction === "buy" ? "↗" : "△"}</span>
          <span className="signal-title"><b>{signal.name} · {signal.ruleName}</b><small>{signal.symbol}　{signal.detectedAt}</small></span>
          <span className={`action-tag direction-${signal.direction}`}>{directionLabel(signal.direction)}</span>
        </button>
        <button className={`star-button ${favorite ? "selected" : ""}`} onClick={onFavorite} aria-label={favorite ? "取消收藏" : "收藏"}>{favorite ? "★" : "☆"}</button>
      </div>
      <button className="signal-summary" onClick={onToggle}>{signal.summary}</button>
      <div className={`action-advice direction-${signal.direction}`}><span>灯</span><b>{signal.action}</b></div>
      <div className="price-strip"><span>触发价 <b>{signal.triggerPrice.toFixed(2)}</b></span><span>失效价 <b>{signal.invalidPrice.toFixed(2)}</b></span><span>风险分 <b>{signal.score}</b></span></div>
      {expanded && <div className="signal-detail">
        <div className="detail-title"><b>为何触发</b><span>规则 {signal.ruleVersion}</span></div>
        <ul>{signal.evidence.map((item) => <li key={item}>{item}</li>)}</ul>
        <div className="metric-grid">{metricEntries.map(([key, value]) => <div key={key}><span>{key}</span><b>{value}</b></div>)}</div>
        <p className="invalid-copy">当价格重新站回失效价并得到量能确认时，本次卖出预警失效；买入观察信号则在跌破失效价时取消。</p>
        <div className="card-actions"><button onClick={onRead}>{read ? "标为未读" : "标为已读"}</button><button onClick={onJournal}>转入复盘</button></div>
        <small className="data-stamp">数据截止 {signal.dataAsOf} · 收盘后规则扫描</small>
      </div>}
    </article>
  );
}

export default function Home() {
  const [view, setView] = useState<View>("signals");
  const [signalTab, setSignalTab] = useState<SignalTab>("triggers");
  const [filter, setFilter] = useState<"all" | SignalDirection>("all");
  const [positions, setPositions] = useState<Position[]>(demo.positions);
  const [watchlist, setWatchlist] = useState<WatchItem[]>(demo.watchlist);
  const [journal, setJournal] = useState<JournalItem[]>([]);
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const [enabledRules, setEnabledRules] = useState<string[]>(allRuleKeys);
  const [expandedIds, setExpandedIds] = useState<string[]>([]);
  const [readIds, setReadIds] = useState<string[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [collapsedGroups, setCollapsedGroups] = useState<string[]>([]);
  const [csvDatasets, setCsvDatasets] = useState<Map<string, MarketBar[]> | null>(null);
  const [csvIssues, setCsvIssues] = useState<{ errors: string[]; warnings: string[]; fileName?: string }>({ errors: [], warnings: [] });
  const [positionImportText, setPositionImportText] = useState("");
  const [positionImportErrors, setPositionImportErrors] = useState<string[]>([]);
  const [positionImportStatus, setPositionImportStatus] = useState("");
  const [liveSnapshot, setLiveSnapshot] = useState<LiveSnapshot | null>(null);
  const [liveStatus, setLiveStatus] = useState<"loading" | "ready" | "error">("loading");
  const [liveIssues, setLiveIssues] = useState<string[]>([]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    queueMicrotask(() => {
      setPositions(readStorage("steady-mobile-positions", demo.positions));
      setWatchlist(readStorage("steady-mobile-watchlist", demo.watchlist));
      setJournal(readStorage("steady-mobile-journal", []));
      setSettings(readStorage("steady-mobile-settings", defaultSettings));
      setEnabledRules(readStorage("steady-mobile-rules", allRuleKeys));
      setReadIds(readStorage("steady-mobile-read", []));
      setFavoriteIds(readStorage("steady-mobile-favorites", []));
      setHydrated(true);
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function loadLiveSnapshot() {
      setLiveStatus("loading");
      try {
        const response = await fetch(new URL("data/market-snapshot.json", window.location.href), { cache: "no-store" });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const result = parseLiveSnapshot(await response.json());
        if (!result.valid) throw new Error(result.errors.join("；"));
        if (!cancelled) {
          setLiveSnapshot({ datasets: result.datasets, indexBars: result.indexBars, candidates: result.candidates, dataAsOf: result.dataAsOf, generatedAt: result.generatedAt, providers: result.providers, warnings: result.warnings });
          setLiveIssues(result.warnings);
          setLiveStatus("ready");
        }
      } catch (error) {
        if (!cancelled) {
          setLiveSnapshot(null);
          setLiveIssues([`真实行情暂不可用：${error instanceof Error ? error.message : "未知错误"}`]);
          setLiveStatus("error");
        }
      }
    }
    void loadLiveSnapshot();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    localStorage.setItem("steady-mobile-positions", JSON.stringify(positions));
    localStorage.setItem("steady-mobile-watchlist", JSON.stringify(watchlist));
    localStorage.setItem("steady-mobile-journal", JSON.stringify(journal));
    localStorage.setItem("steady-mobile-settings", JSON.stringify(settings));
    localStorage.setItem("steady-mobile-rules", JSON.stringify(enabledRules));
    localStorage.setItem("steady-mobile-read", JSON.stringify(readIds));
    localStorage.setItem("steady-mobile-favorites", JSON.stringify(favoriteIds));
  }, [positions, watchlist, journal, settings, enabledRules, readIds, favoriteIds, hydrated]);

  const dataMap = csvDatasets ?? liveSnapshot?.datasets ?? demo.stocks;
  const indexBars = csvDatasets?.get("000300.SH") ?? csvDatasets?.get("399300.SZ") ?? liveSnapshot?.indexBars ?? demo.indexBars;
  const dataMode = csvDatasets ? "CSV真实数据" : liveSnapshot ? `每日真实行情 · ${liveSnapshot.dataAsOf}` : "演示数据";
  const regime = detectMarketRegime(indexBars);
  const regimeInfo = regimeCopy(regime);
  const allSignals = useMemo(() => {
    const scope = new Map<string, string>();
    positions.forEach((item) => scope.set(item.symbol, item.name));
    watchlist.forEach((item) => scope.set(item.symbol, item.name));
    const signals: Signal[] = [];
    for (const [symbol, name] of scope) {
      const bars = dataMap.get(symbol) ?? [];
      if (bars.length < 60) continue;
      signals.push(...scanSignals(bars, positions.find((item) => item.symbol === symbol) ?? null, regime, name));
    }
    return signals.filter((signal) => enabledRules.includes(signal.ruleKey)).sort((a, b) => b.score - a.score);
  }, [positions, watchlist, dataMap, regime, enabledRules]);
  const visibleSignals = allSignals.filter((signal) => filter === "all" || signal.direction === filter);
  const uncoveredPositions = liveSnapshot ? positions.filter((position) => !liveSnapshot.datasets.has(position.symbol)) : [];
  const positionPlans = useMemo(() => positions.map((position) => buildPositionPlan(dataMap.get(position.symbol) ?? [], position, regime, position.name)).filter((plan): plan is PositionPlan => plan !== null).sort((a, b) => (a.status === b.status ? b.score - a.score : a.status === "triggered" ? -1 : 1)), [positions, dataMap, regime]);

  function toggleList(value: string, list: string[], setter: (next: string[]) => void) { setter(list.includes(value) ? list.filter((item) => item !== value) : [...list, value]); }
  function addJournal(signal: Signal) {
    if (journal.some((item) => item.signalId === signal.id)) return;
    setJournal([{ id: `j-${signal.id}`, date: signal.dataAsOf, title: `${signal.name} · ${signal.ruleName}`, action: signal.action, note: signal.evidence.join("；"), signalId: signal.id }, ...journal]);
  }

  function submitPosition(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    const symbol = String(form.get("symbol") ?? "").trim().toUpperCase(); const name = String(form.get("name") ?? "").trim();
    if (!symbol || !name) return;
    const next: Position = { id: `p-${symbol}`, symbol, name, cost: Number(form.get("cost")), quantity: Number(form.get("quantity")), entryDate: String(form.get("entryDate")), stopPrice: Number(form.get("stopPrice")) || undefined };
    setPositions((items) => [next, ...items.filter((item) => item.symbol !== symbol)]); event.currentTarget.reset();
  }

  function importPositions(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = parsePositionImport(positionImportText);
    setPositionImportErrors(result.errors);
    setPositionImportStatus("");
    if (result.errors.length) return;
    setPositions(result.positions);
    setPositionImportText("");
    setPositionImportStatus(`已导入 ${result.positions.length} 项持仓，并替换原有列表`);
  }

  function submitWatch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    const symbol = String(form.get("symbol") ?? "").trim().toUpperCase(); const name = String(form.get("name") ?? "").trim();
    if (!symbol || !name) return;
    setWatchlist((items) => [{ id: `w-${symbol}`, symbol, name }, ...items.filter((item) => item.symbol !== symbol)]); event.currentTarget.reset();
  }

  async function importCsv(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; if (!file) return;
    const result = parseMarketCsv(await file.text());
    setCsvIssues({ errors: result.errors, warnings: result.warnings, fileName: file.name });
    if (result.errors.length || !result.datasets.size) return;
    setCsvDatasets(result.datasets);
    const currentScope = new Set([...positions.map((item) => item.symbol), ...watchlist.map((item) => item.symbol)]);
    if (![...result.datasets.keys()].some((symbol) => currentScope.has(symbol) && symbol !== "000300.SH")) {
      const additions = [...result.datasets.keys()].filter((symbol) => symbol !== "000300.SH").slice(0, 20).map((symbol, index) => ({ id: `csv-${index}-${symbol}`, symbol, name: symbol }));
      setWatchlist((items) => [...additions, ...items.filter((item) => !additions.some((added) => added.symbol === item.symbol))]);
    }
    setView("signals"); setSignalTab("triggers");
  }

  function resetDemo() {
    setPositions(demo.positions); setWatchlist(demo.watchlist); setJournal([]); setSettings(defaultSettings); setEnabledRules(allRuleKeys);
    setReadIds([]); setFavoriteIds([]); setCsvDatasets(null); setCsvIssues({ errors: [], warnings: [] }); setView("signals");
  }

  function pageTitle() {
    if (view === "positions") return ["持仓", "POSITIONS"];
    if (view === "watchlist") return ["自选", "WATCHLIST"];
    if (view === "journal") return ["复盘", "JOURNAL"];
    if (view === "settings") return ["设置", "SETTINGS"];
    return ["信号", "SIGNALS"];
  }
  const [title, english] = pageTitle();

  return <main className="screen-background"><section className="mobile-app">
    <PageHeader title={title} english={english} aside={view === "signals" ? `${allSignals.length}` : undefined} />

    {view === "signals" && <>
      <div className="top-tabs"><button className={signalTab === "triggers" ? "active" : ""} onClick={() => setSignalTab("triggers")}><span>♟</span>触发</button><button className={signalTab === "strategies" ? "active" : ""} onClick={() => setSignalTab("strategies")}><span>☷</span>策略</button></div>
      {signalTab === "triggers" ? <div className="signal-screen">
        <div className="scan-banner"><span>ⓘ</span><b>本次扫描触发 {allSignals.length} 条信号</b><small>{dataMode}</small></div>
        <div className={`live-data-strip ${liveStatus}`}><div><b>{liveStatus === "ready" ? "真实行情已校验" : liveStatus === "loading" ? "正在读取每日行情" : "已停止真实信号"}</b><small>{liveSnapshot ? `来源 ${liveSnapshot.providers.join("+") || "公开源"} · 截止 ${liveSnapshot.dataAsOf}` : "数据异常时自动退回演示模式，不产生真实建议"}</small></div><span>{liveStatus === "ready" ? "✓" : liveStatus === "loading" ? "…" : "!"}</span></div>
        {(liveIssues.length > 0 || uncoveredPositions.length > 0) && <div className="data-warning"><b>数据提示</b>{liveIssues.slice(0, 2).map((issue) => <span key={issue}>{issue}</span>)}{uncoveredPositions.length > 0 && <span>{uncoveredPositions.map((item) => item.name).join("、")} 暂无足够行情，不生成信号</span>}</div>}
        <div className={`market-regime ${regimeInfo.tone}`}><span>市场状态 · {regimeInfo.label}</span><p>{regimeInfo.text}</p></div>
        {liveSnapshot && <section className="position-plan-list"><div className="candidate-heading"><div><b>今日持仓卖出计划</b><small>逐项给出收盘触发条件，不做盘中自动交易</small></div><span>{positionPlans.length}/{positions.length}</span></div>
          {!positionPlans.length ? <div className="candidate-empty">当前持仓尚无足够真实日线，暂不生成卖出计划。</div> : positionPlans.map((plan) => <article className={`position-plan ${plan.status}`} key={plan.id}><div><b>{plan.name}</b><small>{plan.symbol} · {plan.status === "triggered" ? plan.ruleName : "纪律未触发"}</small></div><em>{plan.status === "triggered" ? directionLabel(plan.direction) : "持有"}</em><p>{plan.action}</p><span>减仓观察线 {plan.reducePrice.toFixed(2)}　退出线 {plan.exitPrice.toFixed(2)}</span><small>数据截止 {plan.dataAsOf} · {plan.evidence.slice(0, 2).join("；")}</small></article>)}</section>}
        {liveSnapshot && <section className="candidate-pool"><div className="candidate-heading"><div><b>短线观察池</b><small>全市场活跃池筛选 · 2–10交易日</small></div><span>{liveSnapshot.candidates.length}只</span></div>
          {!liveSnapshot.candidates.length ? <div className="candidate-empty">今日没有通过市场过滤和双重证据的进攻候选。</div> : liveSnapshot.candidates.slice(0, 5).map((candidate) => <article className="candidate-row" key={`${candidate.symbol}-${candidate.ruleKey}`}><div><b>{candidate.name}</b><small>{candidate.symbol} · {candidate.ruleName}</small></div><em>{candidate.score}分</em><p>{candidate.evidence.slice(0, 2).join("；")}</p><span>观察 {candidate.triggerPrice.toFixed(2)} · 失效 {candidate.invalidPrice.toFixed(2)}</span></article>)}</section>}
        <div className="filter-row">{filterOptions.map((item) => <button key={item.key} className={filter === item.key ? "active" : ""} onClick={() => setFilter(item.key)}>{item.label}</button>)}</div>
        {!visibleSignals.length ? <div className="no-signal"><span>✓</span><b>纪律未触发</b><p>当前筛选条件下没有满足至少两项证据的信号。没有信号也是一种结果。</p></div> : groupOrder.map((group) => {
          const groupSignals = visibleSignals.filter((signal) => signal.group === group); if (!groupSignals.length) return null;
          const collapsed = collapsedGroups.includes(group);
          return <section className="signal-group" key={group}>
            <button className="group-heading" onClick={() => toggleList(group, collapsedGroups, setCollapsedGroups)}><span><i />{group} <b>{groupSignals.length}</b><small>{group === "卖出纪律" ? "基于持仓纪律规则触发" : group === "买入观察" ? "已通过市场状态过滤" : "用户红线与持有效率"}</small></span><em>{collapsed ? "⌄" : "⌃"}</em></button>
            {!collapsed && groupSignals.map((signal) => <SignalCard key={signal.id} signal={signal} expanded={expandedIds.includes(signal.id)} read={readIds.includes(signal.id)} favorite={favoriteIds.includes(signal.id)}
              onToggle={() => toggleList(signal.id, expandedIds, setExpandedIds)} onRead={() => toggleList(signal.id, readIds, setReadIds)} onFavorite={() => toggleList(signal.id, favoriteIds, setFavoriteIds)} onJournal={() => addJournal(signal)} />)}
          </section>;
        })}
      </div> : <div className="strategy-screen">
        <div className="strategy-intro"><b>透明规则，不做黑箱预测</b><p>除用户硬止损外，每条信号至少由两项独立证据触发。关闭规则后，对应信号会立即从扫描结果中移除。</p></div>
        <div className="regime-rule"><span>市场过滤器</span><b>{regimeInfo.label}</b><p>防守状态会关闭突破、回踩和波动收缩三类进攻信号。</p></div>
        {strategyCatalog.map((rule) => <label className="strategy-row" key={rule.key}><span><small>{rule.group}</small><b>{rule.name}</b><p>{rule.description}</p></span><input type="checkbox" checked={enabledRules.includes(rule.key)} onChange={() => toggleList(rule.key, enabledRules, setEnabledRules)} /></label>)}
      </div>}
    </>}

    {view === "positions" && <div className="page-body">
      <section className="form-card import-card"><h2>批量导入持仓</h2><p>每行依次填写：代码、名称、成本、数量、建仓日期、止损价（可空）。支持逗号或制表符分隔；确认无误后会替换当前持仓。</p><form onSubmit={importPositions}>
        <label>持仓数据<textarea aria-label="持仓数据" value={positionImportText} onChange={(event) => setPositionImportText(event.target.value)} placeholder={"000725.SZ,京东方A,5.6498,300,2026-07-12\n159740.SZ,恒生科技ETF大成,1.9305,5900,2026-07-12"} rows={5} /></label>
        {positionImportErrors.length > 0 && <div className="import-errors" role="alert">{positionImportErrors.map((error) => <span key={error}>{error}</span>)}</div>}
        {positionImportStatus && <div className="import-success" role="status">{positionImportStatus}</div>}
        <button type="submit">检查并替换持仓</button>
      </form></section>
      <section className="form-card"><h2>录入持仓</h2><p>数据只保存在当前设备，不会上传。</p><form onSubmit={submitPosition} className="compact-form">
        <label>股票代码<input name="symbol" placeholder="如 600000.SH" required /></label><label>股票名称<input name="name" placeholder="名称" required /></label>
        <div><label>成本价<input name="cost" type="number" min="0.01" step="0.01" required /></label><label>数量<input name="quantity" type="number" min="100" step="100" required /></label></div>
        <div><label>建仓日期<input name="entryDate" type="date" required /></label><label>止损价<input name="stopPrice" type="number" min="0" step="0.01" /></label></div><button type="submit">保存持仓</button>
      </form></section>
      <section className="list-section"><div className="list-heading"><b>当前持仓</b><span>{positions.length} 只</span></div>
        {!positions.length ? <div className="small-empty">暂无持仓，录入后才能扫描卖出纪律。</div> : positions.map((position) => {
          const latest = dataMap.get(position.symbol)?.at(-1); const price = latest?.close; const pnl = price ? (price / position.cost - 1) * 100 : null;
          const sizing = price && position.stopPrice && price > position.stopPrice ? calculatePositionSize({ capital: settings.capital, riskPerTradePct: settings.riskPerTradePct, maxSinglePct: settings.maxSinglePct, entryPrice: price, stopPrice: position.stopPrice }) : null;
          return <article className="asset-row" key={position.id}><div><b>{position.name}</b><small>{position.symbol} · {position.quantity.toLocaleString()}股</small></div><div className="asset-metrics"><span>成本 {position.cost.toFixed(2)}</span><span className={pnl !== null && pnl < 0 ? "down" : "up"}>{pnl === null ? "待行情" : `${pnl >= 0 ? "+" : ""}${pnl.toFixed(1)}%`}</span></div><p>止损 {position.stopPrice?.toFixed(2) ?? "未设"}{sizing ? ` · 风险仓位上限 ${sizing.shares.toLocaleString()}股` : ""}</p><button onClick={() => setPositions((items) => items.filter((item) => item.id !== position.id))}>删除</button></article>;
        })}
      </section>
    </div>}

    {view === "watchlist" && <div className="page-body"><section className="form-card"><h2>添加自选</h2><p>自选股只扫描买入观察与一般风险信号。</p><form onSubmit={submitWatch} className="compact-form inline-form"><label>股票代码<input name="symbol" placeholder="如 603083.SH" required /></label><label>名称<input name="name" placeholder="名称" required /></label><button type="submit">添加</button></form></section>
      <section className="list-section"><div className="list-heading"><b>自选列表</b><span>{watchlist.length} 只</span></div>{watchlist.map((item) => {
        const signalCount = allSignals.filter((signal) => signal.symbol === item.symbol).length;
        return <article className="watch-row" key={item.id}><span>☆</span><div><b>{item.name}</b><small>{item.symbol}</small></div><em>{signalCount ? `${signalCount}条信号` : "纪律未触发"}</em><button onClick={() => setWatchlist((items) => items.filter((entry) => entry.id !== item.id))}>×</button></article>;
      })}</section></div>}

    {view === "journal" && <div className="page-body"><div className="journal-summary"><div><span>已转入</span><b>{journal.length}</b></div><div><span>已读信号</span><b>{readIds.length}</b></div><div><span>已收藏</span><b>{favoriteIds.length}</b></div></div>
      {!journal.length ? <div className="no-signal"><span>▤</span><b>还没有复盘记录</b><p>展开信号后点击“转入复盘”，系统会保存当时的规则证据与建议动作。</p></div> : <div className="journal-list">{journal.map((item) => <article key={item.id}><div><small>{item.date}</small><button onClick={() => setJournal((items) => items.filter((entry) => entry.id !== item.id))}>删除</button></div><h3>{item.title}</h3><b>{item.action}</b><p>{item.note}</p></article>)}</div>}
    </div>}

    {view === "settings" && <div className="page-body settings-body">
      <section className="form-card data-card"><h2>导入日线 CSV</h2><p>字段固定为 ts_code、trade_date、open、high、low、close、vol、amount、turnover_rate、adj_factor。</p><label className="file-button">选择 CSV 文件<input type="file" accept=".csv,text/csv" onChange={importCsv} /></label>
        {csvIssues.fileName && <div className={`import-result ${csvIssues.errors.length ? "error" : "success"}`}><b>{csvIssues.fileName}</b><span>{csvIssues.errors.length ? "导入失败" : `导入成功 · ${csvDatasets?.size ?? 0}个代码`}</span></div>}
        {[...csvIssues.errors, ...csvIssues.warnings].map((issue) => <p className="issue" key={issue}>• {issue}</p>)}
      </section>
      <section className="form-card"><h2>风险参数</h2><div className="setting-list">
        <label><span>可投资资金</span><input type="number" value={settings.capital} onChange={(event) => setSettings({ ...settings, capital: Number(event.target.value) })} /></label>
        <label><span>单笔风险预算</span><input type="range" min="0.2" max="1.5" step="0.1" value={settings.riskPerTradePct} onChange={(event) => setSettings({ ...settings, riskPerTradePct: Number(event.target.value) })} /><b>{settings.riskPerTradePct}%</b></label>
        <label><span>单股仓位上限</span><input type="range" min="3" max="20" step="1" value={settings.maxSinglePct} onChange={(event) => setSettings({ ...settings, maxSinglePct: Number(event.target.value) })} /><b>{settings.maxSinglePct}%</b></label>
        <label><span>组合回撤警戒</span><input type="range" min="5" max="25" step="1" value={settings.maxDrawdownPct} onChange={(event) => setSettings({ ...settings, maxDrawdownPct: Number(event.target.value) })} /><b>{settings.maxDrawdownPct}%</b></label>
      </div></section>
      <section className="form-card source-card"><h2>当前数据源</h2><p><b>{csvDatasets ? "CSV真实历史数据" : "内置演示数据"}</b></p><small>技术指标使用复权因子计算；交易价展示最后一个交易日的实际收盘价。数据不足60日不会生成信号。</small></section>
      <button className="reset-demo" onClick={resetDemo}>恢复演示数据与默认设置</button>
      <p className="legal-note">本工具只提供规则化信息整理，不构成证券推荐、收益承诺或自动交易指令。</p>
    </div>}

    <nav className="bottom-nav" aria-label="主导航">{bottomNav.map((item) => <button key={item.key} className={view === item.key ? "active" : ""} onClick={() => setView(item.key)}><span>{item.icon}</span><b>{item.label}</b>{item.key === "signals" && allSignals.length > 0 ? <i>{allSignals.length}</i> : null}</button>)}</nav>
  </section></main>;
}
