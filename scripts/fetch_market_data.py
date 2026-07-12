#!/usr/bin/env python3
"""Fetch a bounded, public EOD universe with AKShare and BaoStock fallback."""

from __future__ import annotations

import argparse
import json
import math
import time
from datetime import date, timedelta
from pathlib import Path

import akshare as ak
import baostock as bs


def finite(value):
    try:
        number = float(value)
        return number if math.isfinite(number) else None
    except (TypeError, ValueError):
        return None


def exchange_symbol(code: str) -> str:
    return f"{code}.SH" if code.startswith(("5", "6", "9")) else f"{code}.SZ"


def normalize_frame(frame, symbol: str, name: str, provider: str):
    aliases = {
        "日期": "date", "date": "date", "开盘": "open", "open": "open",
        "最高": "high", "high": "high", "最低": "low", "low": "low",
        "收盘": "close", "close": "close", "成交量": "volume", "volume": "volume",
        "成交额": "amount", "amount": "amount", "换手率": "turnoverRate", "turn": "turnoverRate",
    }
    renamed = frame.rename(columns={column: aliases.get(str(column), str(column)) for column in frame.columns})
    bars = []
    for _, row in renamed.iterrows():
        values = {key: finite(row.get(key)) for key in ("open", "high", "low", "close", "volume")}
        if any(value is None or value <= 0 for value in values.values()):
            continue
        if values["high"] < values["low"]:
            continue
        raw_date = str(row.get("date", ""))[:10]
        if len(raw_date) != 10:
            continue
        bars.append({
            "symbol": symbol, "name": name, "date": raw_date,
            **values, "amount": finite(row.get("amount")) or 0,
            "turnoverRate": finite(row.get("turnoverRate")) or 0,
            "adjFactor": 1, "provider": provider,
        })
    bars.sort(key=lambda item: item["date"])
    return bars


def fetch_akshare(item, start_date: str, end_date: str):
    code = item["symbol"][:6]
    if item["type"] == "etf":
        frame = ak.fund_etf_hist_em(symbol=code, period="daily", start_date=start_date, end_date=end_date, adjust="qfq")
    else:
        frame = ak.stock_zh_a_hist(symbol=code, period="daily", start_date=start_date, end_date=end_date, adjust="qfq")
    return normalize_frame(frame, item["symbol"], item["name"], "akshare")


def fetch_baostock(item, start_date: str, end_date: str):
    code = item["symbol"][:6]
    bs_code = f"sh.{code}" if item["symbol"].endswith(".SH") else f"sz.{code}"
    result = bs.query_history_k_data_plus(
        bs_code, "date,open,high,low,close,volume,amount,turn",
        start_date=f"{start_date[:4]}-{start_date[4:6]}-{start_date[6:]}",
        end_date=f"{end_date[:4]}-{end_date[4:6]}-{end_date[6:]}",
        frequency="d", adjustflag="2",
    )
    rows = []
    while result.error_code == "0" and result.next():
        rows.append(result.get_row_data())
    if not rows:
        return []
    import pandas as pd
    return normalize_frame(pd.DataFrame(rows, columns=result.fields), item["symbol"], item["name"], "baostock")


def discover_dynamic(config):
    discovered = []
    warnings = []
    try:
        stocks = ak.stock_zh_a_spot_em().copy()
        stocks["成交额"] = stocks["成交额"].apply(lambda value: finite(value) or 0)
        stocks = stocks[~stocks["名称"].astype(str).str.contains("ST|退", regex=True)]
        for _, row in stocks.sort_values("成交额", ascending=False).head(config["dynamicStockLimit"]).iterrows():
            code = str(row["代码"]).zfill(6)
            discovered.append({"symbol": exchange_symbol(code), "name": str(row["名称"]), "type": "stock"})
    except Exception as error:  # source changes must degrade honestly
        warnings.append(f"AKShare股票活跃池获取失败: {type(error).__name__}")
    try:
        etfs = ak.fund_etf_spot_em().copy()
        etfs["成交额"] = etfs["成交额"].apply(lambda value: finite(value) or 0)
        for _, row in etfs.sort_values("成交额", ascending=False).head(config["dynamicEtfLimit"]).iterrows():
            code = str(row["代码"]).zfill(6)
            discovered.append({"symbol": exchange_symbol(code), "name": str(row["名称"]), "type": "etf"})
    except Exception as error:
        warnings.append(f"AKShare ETF活跃池获取失败: {type(error).__name__}")
    return discovered, warnings


def fetch_index(start_date: str, end_date: str):
    frame = ak.index_zh_a_hist(symbol="000300", period="daily", start_date=start_date, end_date=end_date)
    return normalize_frame(frame, "000300.SH", "沪深300", "akshare")


def fetch_baostock_index(start_date: str, end_date: str):
    result = bs.query_history_k_data_plus(
        "sh.000300", "date,open,high,low,close,volume,amount",
        start_date=f"{start_date[:4]}-{start_date[4:6]}-{start_date[6:]}",
        end_date=f"{end_date[:4]}-{end_date[4:6]}-{end_date[6:]}",
        frequency="d", adjustflag="3",
    )
    rows = []
    while result.error_code == "0" and result.next():
        rows.append(result.get_row_data())
    if not rows:
        return []
    import pandas as pd
    return normalize_frame(pd.DataFrame(rows, columns=result.fields), "000300.SH", "沪深300", "baostock")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--config", default="config/market-universe.json")
    parser.add_argument("--output", default=".market-cache/raw-market.json")
    args = parser.parse_args()
    config = json.loads(Path(args.config).read_text(encoding="utf-8"))
    end = date.today()
    start = end - timedelta(days=config["historyDays"] * 2)
    start_date, end_date = start.strftime("%Y%m%d"), end.strftime("%Y%m%d")
    dynamic, warnings = discover_dynamic(config)
    universe = {item["symbol"]: item for item in [*config["coverage"], *dynamic]}
    datasets = {}
    providers = set()
    login = bs.login()
    baostock_ready = login.error_code == "0"
    try:
        for position, item in enumerate(universe.values(), start=1):
            bars = []
            try:
                bars = fetch_akshare(item, start_date, end_date)
            except Exception as error:
                warnings.append(f"{item['symbol']} AKShare失败: {type(error).__name__}")
            if len(bars) < 60 and baostock_ready:
                try:
                    fallback = fetch_baostock(item, start_date, end_date)
                    if len(fallback) > len(bars):
                        bars = fallback
                except Exception as error:
                    warnings.append(f"{item['symbol']} BaoStock失败: {type(error).__name__}")
            if len(bars) >= 60:
                datasets[item["symbol"]] = {"name": item["name"], "type": item["type"], "bars": bars[-config["historyDays"]:]}
                providers.add(bars[-1]["provider"])
            else:
                warnings.append(f"{item['symbol']}有效日线不足60日，已排除")
            if position % 20 == 0:
                time.sleep(0.5)
        try:
            index_bars = fetch_index(start_date, end_date)[-config["historyDays"]:]
        except Exception as error:
            index_bars = []
            warnings.append(f"沪深300指数获取失败: {type(error).__name__}")
        if len(index_bars) < 60 and baostock_ready:
            fallback_index = fetch_baostock_index(start_date, end_date)
            if len(fallback_index) > len(index_bars):
                index_bars = fallback_index[-config["historyDays"]:]
                providers.add("baostock")
    finally:
        if baostock_ready:
            bs.logout()
    payload = {
        "schemaVersion": 1,
        "generatedAt": f"{date.today().isoformat()}T16:30:00+08:00",
        "providers": sorted(providers),
        "warnings": warnings[:100],
        "indexBars": index_bars,
        "datasets": datasets,
    }
    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"wrote {len(datasets)} symbols to {output}")


if __name__ == "__main__":
    main()
