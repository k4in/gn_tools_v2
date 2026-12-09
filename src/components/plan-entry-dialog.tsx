// React
import { useEffect, useMemo, useRef, useState } from "react";

// Packages
import { ArrowLeftRight, RotateCcw } from "lucide-react";

// Types
import { type PlanEntry, type RoidLootOverride } from "@/lib/gn-data/plan.ts";
import { type TechTreeEntry } from "@/lib/gn-data/techtree.ts";
import { type Defense } from "@/lib/gn-data/defense.ts";
import { type Ship } from "@/lib/gn-data/ships.ts";
import { type Utility } from "@/lib/gn-data/utility.ts";

// Lib/Utils
import {
  ASTEROID_COST,
  ASTEROID_SLOT_CAPACITY,
  ATTACK_DURATION_MAX,
  ATTACK_DURATION_MIN,
  ATTACK_FLIGHT_TICKS,
  attackFirstCombatTick,
  attackRoidStartTick,
  attackTotalTicks,
  clampAttackRoidDuration,
  computeRoidLoot,
  trimRoidLootOverrides,
  extractorBatchCost,
  extractorUnitCost,
  CATASTROPHE_DURATION_MAX,
  CATASTROPHE_DURATION_MIN,
  clockLabel,
  formatAttackPlanLabel,
  formatCatastrophePlanLabel,
  formatRes,
  formatRoidPlanLabel,
  formatSnapshotPlanLabel,
  formatTradePlanLabel,
  maxAffordableExtractors,
  ROID_DURATION_MAX,
  ROID_DURATION_MIN,
  roidsOverlap,
  type StartConfig,
} from "@/lib/calculate-fastest-way-to-goal.ts";
import { cn } from "@/lib/utils/cn.ts";

// Shadcn components
import { Button } from "@/components/shadcn/button.tsx";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/shadcn/dialog.tsx";
import { Field, FieldLabel } from "@/components/shadcn/field.tsx";
import { RadioGroup, RadioGroupItem } from "@/components/shadcn/radio-group.tsx";
import { Input } from "@/components/shadcn/input.tsx";
import { Checkbox } from "@/components/shadcn/checkbox.tsx";
import { InputGroup, InputGroupInput } from "@/components/shadcn/input-group.tsx";
import { Combobox, ComboboxContent, ComboboxInput, ComboboxItem, ComboboxList } from "@/components/shadcn/combobox.tsx";

const ROID_DURATION_ITEMS = Array.from({ length: ROID_DURATION_MAX - ROID_DURATION_MIN + 1 }, (_, i) => String(ROID_DURATION_MIN + i));
const CATASTROPHE_DURATION_ITEMS = Array.from({ length: CATASTROPHE_DURATION_MAX - CATASTROPHE_DURATION_MIN + 1 }, (_, i) =>
  String(CATASTROPHE_DURATION_MIN + i)
);

export type PlanEntryDialogMode = "add" | "edit";

type TechTarget = {
  kind: "tech";
  tech: TechTreeEntry;
  defaultTick: number;
};

type CountableTarget = {
  kind: "unit" | "recon";
  name: string;
  ticks: number;
  cost: { met: number; kris: number };
  dependencies: string[];
  defaultTick: number;
  defaultCount: number;
  maxCount: number;
};

/** Unified asteroids + extractors dialog target. */
type EconomyTarget = {
  kind: "economy";
  defaultTick: number;
  defaultAsteroids: number;
  defaultExtractorsMet: number;
  defaultExtractorsKris: number;
  /** Free slots before this entry's own asteroids/extractors. */
  freeSlots: number;
  asteroidsOwned: number;
  alreadyBuilt: number;
  /** Whether Observatorium is available for asteroid part. */
  canAsteroids: boolean;
  /** Whether Extraktor tech is available. */
  canExtractors: boolean;
  costKrisPerAsteroid: number;
};

type CustomTarget = {
  kind: "custom";
  /** Rohstoff-Gewinn statt Ausgabe: gleiche Felder, die Beträge werden gutgeschrieben. */
  gain?: boolean;
  defaultTick: number;
  defaultLabel: string;
  defaultMet: number;
  defaultKris: number;
};

type TradeTarget = {
  kind: "trade";
  defaultTick: number;
  defaultGive: "met" | "kris";
  defaultGiveAmount: number;
  defaultReceiveAmount: number;
};

export type OccupiedRoid = {
  startTick: number;
  duration: number;
  targetMet: number;
  targetKris: number;
};

type RoidTarget = {
  kind: "roid";
  defaultTick: number;
  defaultTargetMet: number;
  defaultTargetKris: number;
  defaultDuration: number;
  defaultLootOverrides?: RoidLootOverride[];
  occupiedRoids: OccupiedRoid[];
};

type CatastropheTarget = {
  kind: "catastrophe";
  defaultTick: number;
  defaultDuration: number;
};

type AttackTarget = {
  kind: "attack";
  defaultTick: number;
  defaultDuration: number;
  defaultRoidDuration: number;
  defaultTargetMet: number;
  defaultTargetKris: number;
  defaultLootOverrides?: RoidLootOverride[];
  defaultNoReturn: boolean;
  /** Kampffenster anderer Roids (Start = erster Kampftick). */
  occupiedRoids: OccupiedRoid[];
};

type SnapshotTarget = {
  kind: "snapshot";
  defaultTick: number;
  defaultMet: number;
  defaultKris: number;
  defaultExtractorsMet: number;
  defaultExtractorsKris: number;
  defaultAsteroids: number;
};

export type PlanEntryDialogTarget =
  | TechTarget
  | CountableTarget
  | EconomyTarget
  | CustomTarget
  | TradeTarget
  | RoidTarget
  | CatastropheTarget
  | AttackTarget
  | SnapshotTarget;

export type PlanEntryDialogSubmit = {
  startTick: number;
  count?: number;
  asteroids?: number;
  extractorsMet?: number;
  extractorsKris?: number;
  label?: string;
  cost?: { met: number; kris: number };
  give?: "met" | "kris";
  giveAmount?: number;
  receiveAmount?: number;
  targetMet?: number;
  targetKris?: number;
  duration?: number;
  /** Nur Roid/Angriffsflug: manuell angepasste Beute pro Roid-Tick; fehlt = alles automatisch. */
  lootOverrides?: RoidLootOverride[];
  /** Nur Angriffsflug: kein Rückflug. */
  noReturn?: boolean;
  /** Nur Angriffsflug: Roid-Ticks (die letzten Kampfticks). */
  roidDuration?: number;
};

export type PlanEntryDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: PlanEntryDialogMode;
  target: PlanEntryDialogTarget | null;
  /** Für Uhrzeit-Anzeige von Start- und End-Tick. */
  startCfg: StartConfig;
  /** Existing entry when editing. */
  entry?: PlanEntry | null;
  onSubmit: (values: PlanEntryDialogSubmit) => void;
  onRemove?: () => void;
  /** Dynamic max/count when tick changes (units/recon). */
  resolveMaxCount?: (startTick: number) => number;
  resolveEconomyAtTick?: (startTick: number) => {
    freeSlots: number;
    asteroids: number;
    alreadyBuilt: number;
    /** Ressourcen am Tick (ggf. mit Edit-Refund des aktuellen Eintrags). */
    met: number;
    kris: number;
  };
};

export function PlanEntryDialog({
  open,
  onOpenChange,
  mode,
  target,
  startCfg,
  entry,
  onSubmit,
  onRemove,
  resolveMaxCount,
  resolveEconomyAtTick,
}: PlanEntryDialogProps) {
  /** Wert im Tick-Feld: Start- oder End-Tick, je nach `tickInputMode`. */
  const [tickInput, setTickInput] = useState(0);
  const [count, setCount] = useState(1);
  const [asteroidCount, setAsteroidCount] = useState(0);
  const [extractorMetCount, setExtractorMetCount] = useState(0);
  const [extractorKrisCount, setExtractorKrisCount] = useState(0);
  const [label, setLabel] = useState("");
  const [met, setMet] = useState(0);
  const [kris, setKris] = useState(0);
  const [give, setGive] = useState<"met" | "kris">("met");
  const [giveAmount, setGiveAmount] = useState(0);
  const [receiveAmount, setReceiveAmount] = useState(0);
  const [targetMet, setTargetMet] = useState(0);
  const [targetKris, setTargetKris] = useState(0);
  const [duration, setDuration] = useState(ROID_DURATION_MIN);
  const [lootOverrides, setLootOverrides] = useState<RoidLootOverride[]>([]);
  const [noReturn, setNoReturn] = useState(false);
  const [attackRoidDuration, setAttackRoidDuration] = useState(ROID_DURATION_MIN);
  /** Ob das Tick-Feld den Start- oder den End-Tick bearbeitet (bleibt zwischen Dialogen erhalten). */
  const [tickInputMode, setTickInputMode] = useState<"start" | "end">("start");
  // Nur beim Öffnen gelesen: Umschalten soll den Feldwert nicht neu setzen.
  const tickInputModeRef = useRef(tickInputMode);
  tickInputModeRef.current = tickInputMode;

  const entryDuration = target ? targetDuration(target, duration, noReturn) : 0;
  const editsEndTick = entryDuration > 0 && tickInputMode === "end";
  const startTick = editsEndTick ? Math.max(0, tickInput - entryDuration) : tickInput;
  const endTick = startTick + entryDuration;

  useEffect(() => {
    if (!open || !target) return;
    if (mode === "edit" && entry) {
      const entryDur =
        entry.kind === "roid" || entry.kind === "catastrophe" || entry.kind === "attack"
          ? targetDuration(target, entry.duration, entry.kind === "attack" && !!entry.noReturn)
          : targetDuration(target, 0, false);
      setTickInput(tickInputModeRef.current === "end" && entryDur > 0 ? entry.startTick + entryDur : entry.startTick);
      if (entry.kind === "economy") {
        setAsteroidCount(Math.max(0, entry.asteroids));
        setExtractorMetCount(Math.max(0, entry.extractorsMet));
        setExtractorKrisCount(Math.max(0, entry.extractorsKris));
        return;
      }
      if (entry.kind === "asteroids") {
        setAsteroidCount(Math.max(0, entry.count));
        setExtractorMetCount(0);
        setExtractorKrisCount(0);
        return;
      }
      if (entry.kind === "extractors") {
        setAsteroidCount(0);
        setExtractorMetCount(entry.resource === "met" ? Math.max(0, entry.count) : 0);
        setExtractorKrisCount(entry.resource === "kris" ? Math.max(0, entry.count) : 0);
        return;
      }
      if (entry.kind === "custom") {
        setLabel(entry.label);
        setMet(Math.max(0, entry.cost.met));
        setKris(Math.max(0, entry.cost.kris));
        return;
      }
      if (entry.kind === "gain") {
        setLabel(entry.label);
        setMet(Math.max(0, entry.amount.met));
        setKris(Math.max(0, entry.amount.kris));
        return;
      }
      if (entry.kind === "trade") {
        setGive(entry.give);
        setGiveAmount(Math.max(0, entry.giveAmount));
        setReceiveAmount(Math.max(0, entry.receiveAmount));
        return;
      }
      if (entry.kind === "roid" || entry.kind === "attack") {
        setTargetMet(Math.max(0, entry.targetMet));
        setTargetKris(Math.max(0, entry.targetKris));
        setDuration(Math.min(ROID_DURATION_MAX, Math.max(ROID_DURATION_MIN, entry.duration)));
        setNoReturn(entry.kind === "attack" && !!entry.noReturn);
        if (entry.kind === "attack") {
          setAttackRoidDuration(clampAttackRoidDuration(entry.roidDuration, entry.duration));
        }
        setLootOverrides(entry.lootOverrides?.map((o) => ({ ...o })) ?? []);
        return;
      }
      if (entry.kind === "catastrophe") {
        setDuration(Math.min(CATASTROPHE_DURATION_MAX, Math.max(CATASTROPHE_DURATION_MIN, entry.duration)));
        return;
      }
      if (entry.kind === "snapshot") {
        setMet(Math.max(0, entry.met));
        setKris(Math.max(0, entry.kris));
        setExtractorMetCount(Math.max(0, entry.extractorsMet));
        setExtractorKrisCount(Math.max(0, entry.extractorsKris));
        setAsteroidCount(Math.max(0, entry.asteroids));
        return;
      }
      if ("count" in entry) setCount(entry.count);
      return;
    }

    // Default ist immer der aktuelle/ausgewählte Tick, egal ob Start oder Ende.
    setTickInput(target.defaultTick);
    if (target.kind === "unit" || target.kind === "recon") {
      setCount(Math.max(1, target.defaultCount));
    } else if (target.kind === "economy") {
      setAsteroidCount(Math.max(0, target.defaultAsteroids));
      setExtractorMetCount(Math.max(0, target.defaultExtractorsMet));
      setExtractorKrisCount(Math.max(0, target.defaultExtractorsKris));
    } else if (target.kind === "custom") {
      setLabel(target.defaultLabel);
      setMet(Math.max(0, target.defaultMet));
      setKris(Math.max(0, target.defaultKris));
    } else if (target.kind === "trade") {
      setGive(target.defaultGive);
      setGiveAmount(Math.max(0, target.defaultGiveAmount));
      setReceiveAmount(Math.max(0, target.defaultReceiveAmount));
    } else if (target.kind === "snapshot") {
      setMet(Math.max(0, target.defaultMet));
      setKris(Math.max(0, target.defaultKris));
      setExtractorMetCount(Math.max(0, target.defaultExtractorsMet));
      setExtractorKrisCount(Math.max(0, target.defaultExtractorsKris));
      setAsteroidCount(Math.max(0, target.defaultAsteroids));
    } else if (target.kind === "catastrophe") {
      setDuration(Math.min(CATASTROPHE_DURATION_MAX, Math.max(CATASTROPHE_DURATION_MIN, target.defaultDuration)));
    } else if (target.kind === "roid" || target.kind === "attack") {
      setNoReturn(target.kind === "attack" && target.defaultNoReturn);
      if (target.kind === "attack") {
        setAttackRoidDuration(clampAttackRoidDuration(target.defaultRoidDuration, target.defaultDuration));
      }
      setTargetMet(Math.max(0, target.defaultTargetMet));
      setTargetKris(Math.max(0, target.defaultTargetKris));
      setDuration(Math.min(ROID_DURATION_MAX, Math.max(ROID_DURATION_MIN, target.defaultDuration)));
      setLootOverrides(target.defaultLootOverrides?.map((o) => ({ ...o })) ?? []);
    } else {
      setCount(1);
    }
  }, [open, target, mode, entry]);

  const liveMax = useMemo(() => {
    if (!target) return 1;
    if (resolveMaxCount) return Math.max(0, resolveMaxCount(startTick));
    if (target.kind === "unit" || target.kind === "recon") return target.maxCount;
    return 999;
  }, [target, startTick, resolveMaxCount]);
  // Einträge starten fest an ihrem Tick: mehr als bezahlbar zieht das Konto ins Minus. 1 Stück geht immer.
  const countLimit = Math.max(1, liveMax);

  const liveEconomy = useMemo(() => {
    if (!target || (target.kind !== "economy" && target.kind !== "catastrophe")) return null;
    if (resolveEconomyAtTick) return resolveEconomyAtTick(startTick);
    if (target.kind === "catastrophe") {
      return { freeSlots: 0, asteroids: 0, alreadyBuilt: 0, met: 0, kris: 0 };
    }
    return {
      freeSlots: target.freeSlots,
      asteroids: target.asteroidsOwned,
      alreadyBuilt: target.alreadyBuilt,
      met: 0,
      kris: 0,
    };
  }, [target, startTick, resolveEconomyAtTick]);

  const liveTradeRes = useMemo(() => {
    if (!target || target.kind !== "trade") return null;
    if (resolveEconomyAtTick) {
      const snap = resolveEconomyAtTick(startTick);
      return { met: snap.met, kris: snap.kris };
    }
    return { met: 0, kris: 0 };
  }, [target, startTick, resolveEconomyAtTick]);

  const unitTotalCost = useMemo(() => {
    if (!target || (target.kind !== "unit" && target.kind !== "recon")) return null;
    const n = Math.max(0, count);
    return {
      met: target.cost.met * n,
      kris: target.cost.kris * n,
    };
  }, [target, count]);

  const economyCosts = useMemo(() => {
    if (!target || target.kind !== "economy" || !liveEconomy) return null;
    const a = Math.max(0, asteroidCount);
    const e = Math.max(0, extractorMetCount + extractorKrisCount);
    const costPerAst = target.costKrisPerAsteroid || ASTEROID_COST.kris;
    const slotsFromNew = a * ASTEROID_SLOT_CAPACITY;
    const freeAfterAst = liveEconomy.freeSlots + slotsFromNew;
    const alreadyBuilt = liveEconomy.alreadyBuilt;
    const totalKris = a * costPerAst;
    // Asteroiden zuerst zahlen → restliches Metall bestimmt Max-Extraktoren.
    const krisAfterAst = Math.max(0, liveEconomy.kris - totalKris);
    const maxExtractors = maxAffordableExtractors({
      met: liveEconomy.met,
      kris: krisAfterAst,
      alreadyBuilt,
      asteroids: liveEconomy.asteroids + a,
      slots: alreadyBuilt + freeAfterAst,
      allowBuyAsteroids: false,
    });
    const nextCost = e > 0 ? extractorUnitCost(alreadyBuilt + 1) : 0;
    const totalMet = extractorBatchCost(alreadyBuilt, e);
    return {
      alreadyBuilt,
      freeAfterAst,
      nextCost,
      totalMet,
      totalKris,
      maxExtractors,
    };
  }, [target, liveEconomy, asteroidCount, extractorMetCount, extractorKrisCount]);

  // Beim Angriffsflug wird nur in den letzten `roidTicks` Kampfticks geroidet.
  const roidTicks = target?.kind === "attack" ? Math.min(attackRoidDuration, duration) : duration;

  // Automatisch berechnete Beute pro Roid-Tick, als ob wir alleine angreifen.
  const autoLoot = useMemo(() => computeRoidLoot(targetMet, targetKris, roidTicks), [targetMet, targetKris, roidTicks]);
  const submittedLootOverrides = trimRoidLootOverrides(lootOverrides, roidTicks);

  /** Setzt einen Tick-Wert manuell; gleich dem automatischen Wert = wieder automatisch. */
  function setLootCell(index: number, res: "met" | "kris", value: number) {
    setLootOverrides((prev) => {
      const next = Array.from({ length: Math.max(prev.length, index + 1) }, (_, i) => prev[i] ?? { met: null, kris: null });
      next[index] = { ...next[index], [res]: value === autoLoot[index]?.[res] ? null : value };
      return next;
    });
  }

  if (!target) return null;

  // Erster Roid-Tick; beim Angriffsflug zählt nur ein Kampf mit Ziel-Exen als Roid.
  const roidStartTick = target.kind === "attack" ? attackRoidStartTick(startTick, duration, roidTicks) : startTick;

  const timeRows =
    entryDuration > 0 ? (
      <>
        <dt className="text-muted-foreground">Start</dt>
        <dd className="tabular-nums">{clockLabel(startCfg, startTick)}</dd>
        {target.kind === "attack" && (
          <>
            <dt className="text-muted-foreground">Ankunft</dt>
            <dd className="tabular-nums">{clockLabel(startCfg, startTick + ATTACK_FLIGHT_TICKS)}</dd>
            <dt className="text-muted-foreground">Kampf</dt>
            <dd className="tabular-nums">
              {clockLabel(startCfg, attackFirstCombatTick(startTick))} – {clockLabel(startCfg, startTick + ATTACK_FLIGHT_TICKS + duration)}{" "}
              (Tick {attackFirstCombatTick(startTick)}–{startTick + ATTACK_FLIGHT_TICKS + duration})
            </dd>
            {(targetMet > 0 || targetKris > 0) && (
              <>
                <dt className="text-muted-foreground">Roid</dt>
                <dd className="tabular-nums">
                  {clockLabel(startCfg, roidStartTick)} – {clockLabel(startCfg, startTick + ATTACK_FLIGHT_TICKS + duration)} (Tick{" "}
                  {roidStartTick}–{startTick + ATTACK_FLIGHT_TICKS + duration})
                </dd>
              </>
            )}
          </>
        )}
        <dt className="text-muted-foreground">{target.kind === "attack" && !noReturn ? "Rückkehr" : "Ende"}</dt>
        <dd className="tabular-nums">{clockLabel(startCfg, endTick)}</dd>
      </>
    ) : (
      <>
        <dt className="text-muted-foreground">Zeitpunkt</dt>
        <dd className="tabular-nums">{clockLabel(startCfg, startTick)}</dd>
      </>
    );

  function lengthField(labelText: string, value: number, max: number, apply: (n: number) => void) {
    const items = ROID_DURATION_ITEMS.slice(0, max);
    return (
      <Field className="w-32">
        <FieldLabel>{labelText}</FieldLabel>
        <Combobox
          items={items}
          value={String(value)}
          onValueChange={(v) => {
            if (v == null) return;
            const n = Number(v);
            if (n >= 1 && n <= max) apply(n);
          }}
        >
          <ComboboxInput showTrigger className="w-32" />
          <ComboboxContent>
            <ComboboxList>
              {items.map((item) => (
                <ComboboxItem key={item} value={item}>
                  {item} {item === "1" ? "Tick" : "Ticks"}
                </ComboboxItem>
              ))}
            </ComboboxList>
          </ComboboxContent>
        </Combobox>
      </Field>
    );
  }

  const tickField = (
    <Field className={target.kind === "economy" ? "w-full" : "w-auto"}>
      <FieldLabel htmlFor="plan-start-tick">{editsEndTick ? "End-Tick" : "Start-Tick"}</FieldLabel>
      <div className="flex items-center gap-2">
        <InputGroup className={target.kind === "economy" ? undefined : "w-28"}>
          <InputGroupInput
            id="plan-start-tick"
            type="number"
            min={0}
            value={tickInput}
            onChange={(e) => {
              const n = Number(e.target.value);
              if (!Number.isFinite(n)) return;
              setTickInput(Math.max(0, Math.floor(n)));
            }}
            className="tabular-nums"
          />
        </InputGroup>
        {entryDuration > 0 && (
          <>
            <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
              {editsEndTick ? `Start: Tick ${startTick}` : `Ende: Tick ${endTick}`}
            </span>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              title={editsEndTick ? "Start-Tick angeben" : "End-Tick angeben"}
              aria-label={editsEndTick ? "Start-Tick angeben" : "End-Tick angeben"}
              onClick={() => setTickInputMode(editsEndTick ? "start" : "end")}
            >
              <ArrowLeftRight />
            </Button>
          </>
        )}
      </div>
    </Field>
  );

  const title = (() => {
    if (target.kind === "tech") return target.tech.name;
    if (target.kind === "unit" || target.kind === "recon") return target.name;
    if (target.kind === "custom") return label.trim() || (target.gain ? "Rohstoff-Gewinn" : "Custom-Ausgabe");
    if (target.kind === "trade") {
      return giveAmount > 0 || receiveAmount > 0 ? formatTradePlanLabel(give, giveAmount, receiveAmount) : "Trade";
    }
    if (target.kind === "roid") {
      return targetMet > 0 || targetKris > 0 ? formatRoidPlanLabel(targetMet, targetKris) : "Roid";
    }
    if (target.kind === "catastrophe") {
      return formatCatastrophePlanLabel(duration);
    }
    if (target.kind === "attack") {
      return formatAttackPlanLabel({ duration, targetMet, targetKris });
    }
    if (target.kind === "snapshot") {
      return formatSnapshotPlanLabel({
        met,
        kris,
        extractorsMet: extractorMetCount,
        extractorsKris: extractorKrisCount,
        asteroids: asteroidCount,
      });
    }
    return "Asteroiden & Extraktoren";
  })();

  const checksRoidOverlap = target.kind === "roid" || (target.kind === "attack" && (targetMet > 0 || targetKris > 0));
  const overlappingRoid =
    checksRoidOverlap && (target.kind === "roid" || target.kind === "attack")
      ? (target.occupiedRoids.find((r) => roidsOverlap(roidStartTick, roidTicks, r.startTick, r.duration)) ?? null)
      : null;

  const canSubmit = (() => {
    if (startTick < 0) return false;
    if (target.kind === "tech") return true;
    if (target.kind === "unit" || target.kind === "recon") {
      return count >= 1 && count <= countLimit;
    }
    if (target.kind === "economy") {
      const a = Math.max(0, asteroidCount);
      const metEx = Math.max(0, extractorMetCount);
      const krisEx = Math.max(0, extractorKrisCount);
      if (a <= 0 && metEx <= 0 && krisEx <= 0) return false;
      if (a > 0 && !target.canAsteroids) return false;
      if ((metEx > 0 || krisEx > 0) && !target.canExtractors) return false;
      return true;
    }
    if (target.kind === "custom") {
      return label.trim().length > 0 && met >= 0 && kris >= 0;
    }
    if (target.kind === "trade") {
      return giveAmount > 0 || receiveAmount > 0;
    }
    if (target.kind === "roid") {
      if (targetMet <= 0 && targetKris <= 0) return false;
      if (duration < ROID_DURATION_MIN || duration > ROID_DURATION_MAX) return false;
      return !overlappingRoid;
    }
    if (target.kind === "catastrophe") {
      return duration >= CATASTROPHE_DURATION_MIN && duration <= CATASTROPHE_DURATION_MAX;
    }
    if (target.kind === "attack") {
      if (duration < ATTACK_DURATION_MIN || duration > ATTACK_DURATION_MAX) return false;
      return !overlappingRoid;
    }
    if (target.kind === "snapshot") {
      return met >= 0 && kris >= 0 && extractorMetCount >= 0 && extractorKrisCount >= 0 && asteroidCount >= 0;
    }
    return false;
  })();

  function handleSubmit() {
    if (!canSubmit || !target) return;
    if (target.kind === "tech") {
      onSubmit({ startTick });
    } else if (target.kind === "economy") {
      onSubmit({
        startTick,
        asteroids: Math.max(0, asteroidCount),
        extractorsMet: Math.max(0, extractorMetCount),
        extractorsKris: Math.max(0, extractorKrisCount),
      });
    } else if (target.kind === "custom") {
      onSubmit({
        startTick,
        label: label.trim(),
        cost: { met: Math.max(0, met), kris: Math.max(0, kris) },
      });
    } else if (target.kind === "trade") {
      onSubmit({
        startTick,
        give,
        giveAmount: Math.max(0, giveAmount),
        receiveAmount: Math.max(0, receiveAmount),
      });
    } else if (target.kind === "roid") {
      onSubmit({
        startTick,
        targetMet: Math.max(0, targetMet),
        targetKris: Math.max(0, targetKris),
        duration,
        lootOverrides: submittedLootOverrides,
      });
    } else if (target.kind === "attack") {
      onSubmit({
        startTick,
        targetMet: Math.max(0, targetMet),
        targetKris: Math.max(0, targetKris),
        duration,
        roidDuration: roidTicks,
        lootOverrides: submittedLootOverrides,
        noReturn,
      });
    } else if (target.kind === "catastrophe") {
      onSubmit({ startTick, duration });
    } else if (target.kind === "snapshot") {
      onSubmit({
        startTick,
        cost: { met: Math.max(0, met), kris: Math.max(0, kris) },
        extractorsMet: Math.max(0, extractorMetCount),
        extractorsKris: Math.max(0, extractorKrisCount),
        asteroids: Math.max(0, asteroidCount),
      });
    } else {
      onSubmit({ startTick, count: Math.max(1, count) });
    }
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={target.kind === "roid" || target.kind === "attack" ? "sm:max-w-2xl" : "sm:max-w-md"}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{mode === "edit" ? "Plan-Eintrag bearbeiten" : "Zum Plan hinzufügen"}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3 text-sm">
          {target.kind !== "tech" && target.kind !== "unit" && target.kind !== "recon" && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">{timeRows}</dl>
          )}

          {target.kind === "tech" && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
              {timeRows}
              <dt className="text-muted-foreground">Typ</dt>
              <dd>{target.tech.type === "building" ? "Gebäude" : "Forschung"}</dd>
              <dt className="text-muted-foreground">Dauer</dt>
              <dd className="tabular-nums">{target.tech.ticks} Ticks</dd>
              <dt className="text-muted-foreground">Kosten</dt>
              <dd className="tabular-nums">
                {formatRes(target.tech.cost.met)} M · {formatRes(target.tech.cost.kris)} K
              </dd>
              <dt className="text-muted-foreground">Voraussetzungen</dt>
              <dd>{target.tech.dependencies.length ? target.tech.dependencies.join(", ") : "—"}</dd>
            </dl>
          )}

          {(target.kind === "unit" || target.kind === "recon") && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
              {timeRows}
              <dt className="text-muted-foreground">Dauer / Stück</dt>
              <dd className="tabular-nums">{target.ticks} Ticks</dd>
              <dt className="text-muted-foreground">Kosten / Stück</dt>
              <dd className="tabular-nums">
                {formatRes(target.cost.met)} M · {formatRes(target.cost.kris)} K
              </dd>
              {unitTotalCost && (
                <>
                  <dt className="text-muted-foreground">Gesamtkosten</dt>
                  <dd className="font-medium text-foreground tabular-nums">
                    {formatRes(unitTotalCost.met)} M · {formatRes(unitTotalCost.kris)} K
                  </dd>
                </>
              )}
              <dt className="text-muted-foreground">Voraussetzungen</dt>
              <dd>{target.dependencies.length ? target.dependencies.join(", ") : "—"}</dd>
            </dl>
          )}

          {target.kind === "economy" && (
            <div className="space-y-2 text-xs text-muted-foreground">
              <p className="tabular-nums">
                Besitzt: {liveEconomy?.asteroids ?? 0} Asteroiden · {liveEconomy?.alreadyBuilt ?? 0} Extraktoren ·{" "}
                {liveEconomy?.freeSlots ?? 0} freie Slots
              </p>
              {economyCosts && (
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                  <dt>Asteroiden-Kosten</dt>
                  <dd className="font-medium text-foreground tabular-nums">{formatRes(economyCosts.totalKris)} K</dd>
                  <dt>Extraktor-Kosten</dt>
                  <dd className="font-medium text-foreground tabular-nums">
                    {formatRes(economyCosts.totalMet)} M
                    {extractorMetCount + extractorKrisCount > 0 ? ` (nächster ${formatRes(economyCosts.nextCost)} M)` : ""}
                  </dd>
                  <dt>Slots nach Asteroiden</dt>
                  <dd className="font-medium text-foreground tabular-nums">{economyCosts.freeAfterAst}</dd>
                </dl>
              )}
              {extractorMetCount + extractorKrisCount > 0 &&
                economyCosts &&
                extractorMetCount + extractorKrisCount > economyCosts.maxExtractors && (
                  <p className="text-amber-500">
                    Mehr Extraktoren als Slots/Metall bei diesem Tick — was das Metall nicht hergibt, wird in den Folgeticks gebaut. Ohne
                    Asteroidenplatz liefern sie keine Rohstoffe.
                  </p>
                )}
              {asteroidCount > 0 && !target.canAsteroids && <p className="text-amber-500">Observatorium fehlt im Plan.</p>}
              {(extractorMetCount > 0 || extractorKrisCount > 0) && !target.canExtractors && (
                <p className="text-amber-500">Extraktor-Tech fehlt im Plan.</p>
              )}
            </div>
          )}

          {target.kind === "custom" && (
            <Field className="w-full">
              <FieldLabel htmlFor="plan-custom-label">Label</FieldLabel>
              <Input
                id="plan-custom-label"
                type="text"
                value={label}
                placeholder={target.gain ? "z.B. Spende, Event" : "z.B. Scans, Umzug"}
                onChange={(e) => setLabel(e.target.value)}
              />
            </Field>
          )}

          {target.kind === "snapshot" && (
            <p className="text-xs text-muted-foreground">
              Ab diesem Tick gelten diese Werte statt der berechneten Rohstoffe und Extraktoren. Einkommen der neuen Exen startet im
              nächsten Tick.
            </p>
          )}

          {target.kind === "catastrophe" && (
            <div className="flex flex-col gap-2 text-xs text-muted-foreground">
              <p>
                Pro Tick 10% der restlichen eigenen Extraktoren (immer abgerundet). Bestand bei Tick {startTick}:{" "}
                {liveEconomy?.alreadyBuilt ?? "—"} Extraktoren.
              </p>
            </div>
          )}

          {(target.kind === "roid" || target.kind === "attack") && (
            <div className="flex flex-col gap-2 text-xs text-muted-foreground">
              <p>
                Pro Tick 10% der restlichen Ziel-Exen (immer abgerundet). Ertrag ab dem nächsten Tick, Asteroidenplätze werden gebraucht.
              </p>
              {overlappingRoid && (
                <p className="text-amber-500">
                  Überlappt mit {formatRoidPlanLabel(overlappingRoid.targetMet, overlappingRoid.targetKris)}.
                </p>
              )}
            </div>
          )}

          <div
            className={
              target.kind === "economy" ||
              target.kind === "trade" ||
              target.kind === "snapshot" ||
              target.kind === "roid" ||
              target.kind === "attack"
                ? "flex flex-col gap-3"
                : "flex flex-wrap items-end gap-3"
            }
          >
            {target.kind !== "trade" && target.kind !== "roid" && target.kind !== "attack" && tickField}

            {(target.kind === "unit" || target.kind === "recon") && (
              <Field className="w-28">
                <FieldLabel htmlFor="plan-count">Anzahl</FieldLabel>
                <InputGroup>
                  <InputGroupInput
                    id="plan-count"
                    type="number"
                    min={1}
                    max={countLimit}
                    value={count}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      if (!Number.isFinite(n)) return;
                      setCount(Math.max(1, Math.floor(n)));
                    }}
                    className="tabular-nums"
                  />
                </InputGroup>
              </Field>
            )}

            {target.kind === "trade" && (
              <>
                <div className="flex w-full flex-wrap items-end gap-3">
                  {tickField}
                  <Field className="min-w-40 flex-1">
                    <FieldLabel>Rohstoff</FieldLabel>
                    <RadioGroup
                      value={give}
                      onValueChange={(value) => {
                        if (value === "met" || value === "kris") setGive(value);
                      }}
                      className="flex h-7 items-center gap-4"
                    >
                      <label className="flex items-center gap-2 text-sm">
                        <RadioGroupItem value="met" />
                        Metall
                      </label>
                      <label className="flex items-center gap-2 text-sm">
                        <RadioGroupItem value="kris" />
                        Kristall
                      </label>
                    </RadioGroup>
                  </Field>
                </div>
                <div className="flex w-full flex-wrap items-end gap-3">
                  <Field className="min-w-28 flex-1">
                    <FieldLabel htmlFor="plan-trade-from">Menge</FieldLabel>
                    <InputGroup>
                      <InputGroupInput
                        id="plan-trade-from"
                        type="number"
                        min={0}
                        value={giveAmount}
                        onChange={(e) => {
                          const n = Number(e.target.value);
                          if (!Number.isFinite(n)) return;
                          setGiveAmount(Math.max(0, Math.floor(n)));
                        }}
                        className="tabular-nums"
                      />
                    </InputGroup>
                  </Field>
                  <Field className="min-w-28 flex-1">
                    <FieldLabel htmlFor="plan-trade-to">Nach Rohstoff ({give === "met" ? "Kristall" : "Metall"})</FieldLabel>
                    <InputGroup>
                      <InputGroupInput
                        id="plan-trade-to"
                        type="number"
                        min={0}
                        value={receiveAmount}
                        onChange={(e) => {
                          const n = Number(e.target.value);
                          if (!Number.isFinite(n)) return;
                          setReceiveAmount(Math.max(0, Math.floor(n)));
                        }}
                        className="tabular-nums"
                      />
                    </InputGroup>
                  </Field>
                </div>
              </>
            )}

            {target.kind === "custom" && (
              <>
                <Field className="w-28">
                  <FieldLabel htmlFor="plan-custom-met">Metall</FieldLabel>
                  <InputGroup>
                    <InputGroupInput
                      id="plan-custom-met"
                      type="number"
                      min={0}
                      value={met}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        if (!Number.isFinite(n)) return;
                        setMet(Math.max(0, Math.floor(n)));
                      }}
                      className="tabular-nums"
                    />
                  </InputGroup>
                </Field>
                <Field className="w-28">
                  <FieldLabel htmlFor="plan-custom-kris">Kristall</FieldLabel>
                  <InputGroup>
                    <InputGroupInput
                      id="plan-custom-kris"
                      type="number"
                      min={0}
                      value={kris}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        if (!Number.isFinite(n)) return;
                        setKris(Math.max(0, Math.floor(n)));
                      }}
                      className="tabular-nums"
                    />
                  </InputGroup>
                </Field>
              </>
            )}

            {target.kind === "snapshot" && (
              <div className="grid grid-cols-2 gap-3">
                <Field>
                  <FieldLabel htmlFor="plan-snap-met">Metall</FieldLabel>
                  <InputGroup>
                    <InputGroupInput
                      id="plan-snap-met"
                      type="number"
                      min={0}
                      value={met}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        if (!Number.isFinite(n)) return;
                        setMet(Math.max(0, Math.floor(n)));
                      }}
                      className="tabular-nums"
                    />
                  </InputGroup>
                </Field>
                <Field>
                  <FieldLabel htmlFor="plan-snap-met-ex">Met-Exen</FieldLabel>
                  <InputGroup>
                    <InputGroupInput
                      id="plan-snap-met-ex"
                      type="number"
                      min={0}
                      value={extractorMetCount}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        if (!Number.isFinite(n)) return;
                        setExtractorMetCount(Math.max(0, Math.floor(n)));
                      }}
                      className="tabular-nums"
                    />
                  </InputGroup>
                </Field>
                <Field>
                  <FieldLabel htmlFor="plan-snap-kris">Kristall</FieldLabel>
                  <InputGroup>
                    <InputGroupInput
                      id="plan-snap-kris"
                      type="number"
                      min={0}
                      value={kris}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        if (!Number.isFinite(n)) return;
                        setKris(Math.max(0, Math.floor(n)));
                      }}
                      className="tabular-nums"
                    />
                  </InputGroup>
                </Field>
                <Field>
                  <FieldLabel htmlFor="plan-snap-kris-ex">Kris-Exen</FieldLabel>
                  <InputGroup>
                    <InputGroupInput
                      id="plan-snap-kris-ex"
                      type="number"
                      min={0}
                      value={extractorKrisCount}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        if (!Number.isFinite(n)) return;
                        setExtractorKrisCount(Math.max(0, Math.floor(n)));
                      }}
                      className="tabular-nums"
                    />
                  </InputGroup>
                </Field>
                <Field className="col-span-2">
                  <FieldLabel htmlFor="plan-snap-ast">Asteroiden</FieldLabel>
                  <InputGroup>
                    <InputGroupInput
                      id="plan-snap-ast"
                      type="number"
                      min={0}
                      value={asteroidCount}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        if (!Number.isFinite(n)) return;
                        setAsteroidCount(Math.max(0, Math.floor(n)));
                      }}
                      className="tabular-nums"
                    />
                  </InputGroup>
                </Field>
              </div>
            )}

            {target.kind === "catastrophe" && (
              <Field className="w-32">
                <FieldLabel>Angriffslänge</FieldLabel>
                <Combobox
                  items={CATASTROPHE_DURATION_ITEMS}
                  value={String(duration)}
                  onValueChange={(value) => {
                    if (value == null) return;
                    const n = Number(value);
                    if (n >= CATASTROPHE_DURATION_MIN && n <= CATASTROPHE_DURATION_MAX) {
                      setDuration(n);
                    }
                  }}
                >
                  <ComboboxInput showTrigger className="w-32" />
                  <ComboboxContent>
                    <ComboboxList>
                      {CATASTROPHE_DURATION_ITEMS.map((item) => (
                        <ComboboxItem key={item} value={item}>
                          {item} {item === "1" ? "Tick" : "Ticks"}
                        </ComboboxItem>
                      ))}
                    </ComboboxList>
                  </ComboboxContent>
                </Combobox>
              </Field>
            )}

            {(target.kind === "roid" || target.kind === "attack") && (
              <>
                <div className="flex flex-wrap items-end gap-3">
                  {tickField}
                  {target.kind === "roid" && lengthField("Angriffslänge", duration, ROID_DURATION_MAX, setDuration)}
                  {target.kind === "attack" && (
                    <label className="flex h-7 items-center gap-2 text-xs">
                      <Checkbox checked={noReturn} onCheckedChange={(checked) => setNoReturn(checked)} />
                      Ohne Rückflug
                    </label>
                  )}
                </div>
                {target.kind === "attack" && (
                  <div className="flex flex-wrap items-end gap-3">
                    {lengthField("Angriffslänge", duration, ATTACK_DURATION_MAX, setDuration)}
                    {lengthField("Roidlänge", roidTicks, duration, setAttackRoidDuration)}
                  </div>
                )}
                <div className="flex flex-wrap items-end gap-3">
                  <Field className="w-28">
                    <FieldLabel htmlFor="plan-roid-met">Target M-Exen</FieldLabel>
                    <InputGroup>
                      <InputGroupInput
                        id="plan-roid-met"
                        type="number"
                        min={0}
                        value={targetMet}
                        onChange={(e) => {
                          const n = Number(e.target.value);
                          if (!Number.isFinite(n)) return;
                          setTargetMet(Math.max(0, Math.floor(n)));
                        }}
                        className="tabular-nums"
                      />
                    </InputGroup>
                  </Field>
                  <Field className="w-28">
                    <FieldLabel htmlFor="plan-roid-kris">Target K-Exen</FieldLabel>
                    <InputGroup>
                      <InputGroupInput
                        id="plan-roid-kris"
                        type="number"
                        min={0}
                        value={targetKris}
                        onChange={(e) => {
                          const n = Number(e.target.value);
                          if (!Number.isFinite(n)) return;
                          setTargetKris(Math.max(0, Math.floor(n)));
                        }}
                        className="tabular-nums"
                      />
                    </InputGroup>
                  </Field>
                </div>
                <RoidLootTable
                  firstTick={roidStartTick}
                  auto={autoLoot}
                  overrides={lootOverrides}
                  startCfg={startCfg}
                  onChange={setLootCell}
                  onReset={() => setLootOverrides([])}
                />
              </>
            )}

            {target.kind === "economy" && (
              <div className="grid grid-cols-3 gap-3">
                <Field>
                  <FieldLabel htmlFor="plan-asteroids">Asteroiden</FieldLabel>
                  <InputGroup>
                    <InputGroupInput
                      id="plan-asteroids"
                      type="number"
                      min={0}
                      disabled={!target.canAsteroids}
                      value={asteroidCount}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        if (!Number.isFinite(n)) return;
                        setAsteroidCount(Math.max(0, Math.floor(n)));
                      }}
                      className="tabular-nums"
                    />
                  </InputGroup>
                </Field>
                <Field>
                  <FieldLabel htmlFor="plan-extractors-met">Met-Exen</FieldLabel>
                  <InputGroup>
                    <InputGroupInput
                      id="plan-extractors-met"
                      type="number"
                      min={0}
                      disabled={!target.canExtractors}
                      value={extractorMetCount}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        if (!Number.isFinite(n)) return;
                        setExtractorMetCount(Math.max(0, Math.floor(n)));
                      }}
                      className="tabular-nums"
                    />
                  </InputGroup>
                </Field>
                <Field>
                  <FieldLabel htmlFor="plan-extractors-kris">Kris-Exen</FieldLabel>
                  <InputGroup>
                    <InputGroupInput
                      id="plan-extractors-kris"
                      type="number"
                      min={0}
                      disabled={!target.canExtractors}
                      value={extractorKrisCount}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        if (!Number.isFinite(n)) return;
                        setExtractorKrisCount(Math.max(0, Math.floor(n)));
                      }}
                      className="tabular-nums"
                    />
                  </InputGroup>
                </Field>
              </div>
            )}
          </div>

          {(target.kind === "unit" || target.kind === "recon") && (
            <p className={cn("text-[11px] tabular-nums", count > countLimit ? "text-destructive" : "text-muted-foreground")}>
              Max. bei Tick {startTick}: {liveMax}
              {count > countLimit ? " · Mehr als die Rohstoffe an diesem Tick erlauben." : null}
            </p>
          )}

          {target.kind === "economy" && economyCosts && (
            <p className="text-[11px] text-muted-foreground tabular-nums">
              Max. Extraktoren bei Tick {startTick} (Slots + Metall, nach Asteroiden-Kosten): {economyCosts.maxExtractors}
              {" · "}Slots: {economyCosts.freeAfterAst}
            </p>
          )}
          {target.kind === "trade" && liveTradeRes && giveAmount > (give === "met" ? liveTradeRes.met : liveTradeRes.kris) && (
            <p className="text-amber-500">
              Mehr {give === "met" ? "Metall" : "Kristall"} als bei Tick {startTick} verfügbar (
              {formatRes(give === "met" ? liveTradeRes.met : liveTradeRes.kris)}).
            </p>
          )}
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          {mode === "edit" && onRemove ? (
            <Button type="button" variant="destructive" onClick={onRemove}>
              Entfernen
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Abbrechen
            </Button>
            <Button type="button" disabled={!canSubmit} onClick={handleSubmit}>
              {mode === "edit" ? "Speichern" : "Hinzufügen"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Dauer eines Eintrags in Ticks (0 = sofort); `duration` nur für Roid/Katastrophe. */
function targetDuration(target: PlanEntryDialogTarget, duration: number, noReturn: boolean): number {
  if (target.kind === "tech") return target.tech.ticks;
  if (target.kind === "unit" || target.kind === "recon") return target.ticks;
  if (target.kind === "roid") {
    return Math.min(ROID_DURATION_MAX, Math.max(ROID_DURATION_MIN, duration));
  }
  if (target.kind === "catastrophe") {
    return Math.min(CATASTROPHE_DURATION_MAX, Math.max(CATASTROPHE_DURATION_MIN, duration));
  }
  if (target.kind === "attack") return attackTotalTicks(duration, noReturn);
  return 0;
}

/** Beute pro Roid-Tick als horizontale Tabelle; jede Zelle lässt sich manuell überschreiben. */
function RoidLootTable({
  firstTick,
  auto,
  overrides,
  startCfg,
  onChange,
  onReset,
}: {
  firstTick: number;
  auto: { met: number; kris: number }[];
  overrides: RoidLootOverride[];
  startCfg: StartConfig;
  onChange: (index: number, res: "met" | "kris", value: number) => void;
  onReset: () => void;
}) {
  const values = auto.map((loot, i) => ({
    met: overrides[i]?.met ?? loot.met,
    kris: overrides[i]?.kris ?? loot.kris,
  }));
  const total = values.reduce((sum, v) => ({ met: sum.met + v.met, kris: sum.kris + v.kris }), { met: 0, kris: 0 });
  const hasOverrides = overrides.slice(0, auto.length).some((o) => o.met !== null || o.kris !== null);

  function cell(i: number, res: "met" | "kris") {
    const overridden = overrides[i]?.[res] != null;
    return (
      <Input
        type="number"
        min={0}
        value={values[i][res]}
        aria-label={`${res === "met" ? "Metall" : "Kristall"}-Exen Roid-Tick ${i + 1}`}
        title={overridden ? `Manuell (automatisch: ${auto[i][res]})` : "Automatisch berechnet"}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (!Number.isFinite(n)) return;
          onChange(i, res, Math.max(0, Math.floor(n)));
        }}
        className={cn("h-7 min-w-0 px-1 text-center tabular-nums", overridden && "border-amber-500 text-amber-500")}
      />
    );
  }

  return (
    <div className="flex basis-full flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium">Beute pro Tick</span>
        <Button type="button" variant="ghost" size="sm" disabled={!hasOverrides} onClick={onReset}>
          <RotateCcw data-icon="inline-start" />
          Automatisch
        </Button>
      </div>
      <div className="overflow-x-auto">
        <div
          className="grid items-center gap-1 text-xs"
          style={{ gridTemplateColumns: `auto repeat(${auto.length}, minmax(3rem, 1fr)) auto` }}
        >
          <span />
          {auto.map((_, i) => (
            <span key={i} className="text-center text-muted-foreground tabular-nums" title={clockLabel(startCfg, firstTick + i)}>
              T{firstTick + i}
            </span>
          ))}
          <span className="pl-1 text-muted-foreground">Summe</span>

          <span className="pr-1 text-muted-foreground">M-Exen</span>
          {auto.map((_, i) => (
            <div key={i}>{cell(i, "met")}</div>
          ))}
          <span className="pl-1 font-medium tabular-nums">{total.met}</span>

          <span className="pr-1 text-muted-foreground">K-Exen</span>
          {auto.map((_, i) => (
            <div key={i}>{cell(i, "kris")}</div>
          ))}
          <span className="pl-1 font-medium tabular-nums">{total.kris}</span>
        </div>
      </div>
      <p className="text-[11px] text-muted-foreground">
        Automatisch berechnet für einen alleinigen Angriff. Bei mehreren Angreifern die Werte pro Tick anpassen (
        <span className="text-amber-500">manuell</span>).
      </p>
    </div>
  );
}

/** Helper to build tech dialog target from TechTreeEntry. */
export function techDialogTarget(tech: TechTreeEntry, defaultTick: number): TechTarget {
  return { kind: "tech", tech, defaultTick };
}

export function shipDialogTarget(ship: Ship | Defense, defaultTick: number, defaultCount: number, maxCount: number): CountableTarget {
  return {
    kind: "unit",
    name: ship.name,
    ticks: ship.ticks,
    cost: ship.cost,
    dependencies: ship.dependencies,
    defaultTick,
    defaultCount,
    maxCount,
  };
}

export function reconDialogTarget(item: Utility, defaultTick: number, defaultCount: number, maxCount: number): CountableTarget {
  return {
    kind: "recon",
    name: item.name,
    ticks: item.ticks,
    cost: item.cost,
    dependencies: item.dependencies,
    defaultTick,
    defaultCount,
    maxCount,
  };
}
