import { type PlanEntry } from "@/lib/gn-data/plan.ts";

/** Manuelle Stände halten fest, was ingame wirklich da war, und bleiben deshalb liegen. */
function isShiftable(entry: PlanEntry, fromTick: number) {
  return entry.kind !== "snapshot" && entry.startTick >= fromTick;
}

/** Einträge, die ab `fromTick` starten und beim Verschieben mitwandern. */
export function shiftableEntries(plan: PlanEntry[], fromTick: number): PlanEntry[] {
  return plan.filter((entry) => isShiftable(entry, fromTick));
}

/** Kleinste erlaubte Verschiebung: kein Eintrag darf vor Tick 0 rutschen. */
export function minPlanShift(plan: PlanEntry[], fromTick: number): number {
  const starts = shiftableEntries(plan, fromTick).map((entry) => entry.startTick);
  return starts.length > 0 ? -Math.min(...starts) : 0;
}

/**
 * Verschiebt alle Einträge, die ab `fromTick` starten, pauschal um `by` Ticks. Früher gestartete
 * Einträge (auch laufende) und manuelle Stände bleiben unverändert; neu berechnet wird nichts.
 */
export function shiftPlanEntries(plan: PlanEntry[], fromTick: number, by: number): PlanEntry[] {
  if (by === 0) return plan;
  return plan.map((entry) => (isShiftable(entry, fromTick) ? { ...entry, startTick: Math.max(0, entry.startTick + by) } : entry));
}
