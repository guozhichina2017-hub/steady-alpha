import type { Position } from "./types";

export function parsePositionImport(text: string): { positions: Position[]; errors: string[] };
