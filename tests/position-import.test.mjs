import assert from "node:assert/strict";
import test from "node:test";
import { parsePositionImport } from "../lib/position-import.mjs";

test("批量持仓导入支持逗号和制表符并保留可选止损", () => {
  const result = parsePositionImport("000725.SZ,京东方A,5.6498,300,2026-07-12\n159740.SZ\t恒生科技ETF大成\t1.9305\t5900\t2026-07-12\t0.55");
  assert.deepEqual(result.errors, []);
  assert.equal(result.positions.length, 2);
  assert.equal(result.positions[1].stopPrice, 0.55);
});

test("批量持仓导入拒绝错误代码、重复代码和异常数量", () => {
  const result = parsePositionImport("000725,京东方A,5.6,300,2026-07-12\n000725.SZ,京东方A,5.6,350,2026-07-12\n000725.SZ,京东方A,5.6,300,2026-07-12\n000725.SZ,京东方A,5.6,300,2026-07-12");
  assert.equal(result.positions.length, 1);
  assert.equal(result.errors.length, 3);
});
