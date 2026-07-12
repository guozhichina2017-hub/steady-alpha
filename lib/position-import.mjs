const SYMBOL_PATTERN = /^\d{6}\.(SH|SZ)$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function parsePositionImport(text) {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const positions = [];
  const errors = [];
  const seen = new Set();

  for (let index = 0; index < lines.length; index += 1) {
    const cells = lines[index].split(lines[index].includes("\t") ? "\t" : ",").map((cell) => cell.trim());
    const [rawSymbol, name, rawCost, rawQuantity, entryDate, rawStopPrice = ""] = cells;
    const symbol = (rawSymbol ?? "").toUpperCase();
    const cost = Number(rawCost);
    const quantity = Number(rawQuantity);
    const stopPrice = rawStopPrice === "" ? undefined : Number(rawStopPrice);
    const lineNumber = index + 1;

    if (cells.length < 5) { errors.push(`第${lineNumber}行字段不足`); continue; }
    if (!SYMBOL_PATTERN.test(symbol)) { errors.push(`第${lineNumber}行股票代码无效`); continue; }
    if (!name) { errors.push(`第${lineNumber}行股票名称为空`); continue; }
    if (!Number.isFinite(cost) || cost <= 0) { errors.push(`第${lineNumber}行成本价无效`); continue; }
    if (!Number.isInteger(quantity) || quantity <= 0 || quantity % 100 !== 0) { errors.push(`第${lineNumber}行数量应为100的整数倍`); continue; }
    if (!DATE_PATTERN.test(entryDate) || Number.isNaN(Date.parse(entryDate))) { errors.push(`第${lineNumber}行建仓日期无效`); continue; }
    if (stopPrice !== undefined && (!Number.isFinite(stopPrice) || stopPrice <= 0)) { errors.push(`第${lineNumber}行止损价无效`); continue; }
    if (seen.has(symbol)) { errors.push(`第${lineNumber}行代码重复: ${symbol}`); continue; }
    seen.add(symbol);
    positions.push({ id: `p-${symbol}`, symbol, name, cost, quantity, entryDate, ...(stopPrice ? { stopPrice } : {}) });
  }

  if (!lines.length) errors.push("请粘贴至少一行持仓数据");
  return { positions, errors };
}
