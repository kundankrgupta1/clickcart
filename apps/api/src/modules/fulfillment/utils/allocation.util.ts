/**
 * Split-order allocation (pure, no I/O).
 *
 * Goal: fulfil every line, preferring (1) as few shipments as possible, then
 * (2) the nearest / highest-priority warehouse.
 *
 *  Pass 1 - if one warehouse can ship the whole cart, use the best-ranked such warehouse.
 *  Pass 2 - otherwise, lines with the fewest options go first; each line goes to a
 *           warehouse already in the plan if it can serve the full quantity, else to its
 *           best-ranked warehouse that can. A line no single warehouse can cover is split
 *           across warehouses (already-chosen first, then by rank).
 */

export interface AllocationCandidate {
  inventoryId: string;
  warehouseId: string;
  available: number;
  /** Position of the warehouse in the proximity ranking (0 = best). */
  rank: number;
}

export interface AllocationLine {
  key: string;
  quantity: number;
  candidates: AllocationCandidate[];
}

export interface Allocation {
  inventoryId: string;
  warehouseId: string;
  quantity: number;
}

export interface AllocationResult {
  allocations: Map<string, Allocation[]>;
  shortfalls: Array<{ key: string; requested: number; available: number }>;
}

export function allocateLines(lines: AllocationLine[]): AllocationResult {
  const allocations = new Map<string, Allocation[]>();
  const shortfalls: AllocationResult['shortfalls'] = [];
  const byRank = (a: AllocationCandidate, b: AllocationCandidate) => a.rank - b.rank;

  // Pass 1: a single warehouse that can ship everything.
  const fullSets = lines.map(
    (l) => new Map(l.candidates.filter((c) => c.available >= l.quantity).map((c) => [c.warehouseId, c])),
  );
  if (lines.length > 0) {
    const common = [...fullSets[0].values()]
      .filter((c) => fullSets.every((set) => set.has(c.warehouseId)))
      .sort(byRank);
    if (common.length > 0) {
      const warehouseId = common[0].warehouseId;
      lines.forEach((line, i) => {
        const c = fullSets[i].get(warehouseId)!;
        allocations.set(line.key, [{ inventoryId: c.inventoryId, warehouseId, quantity: line.quantity }]);
      });
      return { allocations, shortfalls };
    }
  }

  // Pass 2: consolidate greedily.
  const chosen = new Set<string>();
  const ordered = lines
    .map((line, i) => ({ line, fullCount: fullSets[i].size }))
    .sort((a, b) => a.fullCount - b.fullCount);

  for (const { line } of ordered) {
    const ranked = [...line.candidates].sort(byRank);
    const full = ranked.filter((c) => c.available >= line.quantity);

    if (full.length > 0) {
      const pick = full.find((c) => chosen.has(c.warehouseId)) ?? full[0];
      chosen.add(pick.warehouseId);
      allocations.set(line.key, [
        { inventoryId: pick.inventoryId, warehouseId: pick.warehouseId, quantity: line.quantity },
      ]);
      continue;
    }

    const totalAvailable = ranked.reduce((s, c) => s + c.available, 0);
    if (totalAvailable < line.quantity) {
      shortfalls.push({ key: line.key, requested: line.quantity, available: totalAvailable });
      continue;
    }

    // Split one line across warehouses: already-chosen first, then by rank.
    const splitOrder = [
      ...ranked.filter((c) => chosen.has(c.warehouseId)),
      ...ranked.filter((c) => !chosen.has(c.warehouseId)),
    ];
    let remaining = line.quantity;
    const parts: Allocation[] = [];
    for (const c of splitOrder) {
      if (remaining === 0) break;
      const take = Math.min(c.available, remaining);
      parts.push({ inventoryId: c.inventoryId, warehouseId: c.warehouseId, quantity: take });
      chosen.add(c.warehouseId);
      remaining -= take;
    }
    allocations.set(line.key, parts);
  }

  return { allocations, shortfalls };
}
