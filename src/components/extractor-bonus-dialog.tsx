import { useEffect, useMemo, useState } from "react";
import { Pickaxe } from "lucide-react";
import { Button } from "@/components/shadcn/button.tsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/shadcn/dialog.tsx";
import { Input } from "@/components/shadcn/input.tsx";
import {
  EXTRACTOR_BONUS_LEVELS,
  extractorBonusAt,
  extractorBonusTick,
  normalizeExtractorBonus,
  type ExtractorBonus,
  type ExtractorBonusLevel,
} from "@/lib/calculate-fastest-way-to-goal.ts";
import { cn } from "@/lib/utils/cn.ts";

export type ExtractorBonusDialogProps = {
  bonus: ExtractorBonus | undefined;
  currentTick: number;
  onApply: (bonus: ExtractorBonus) => void;
};

type Draft = Record<ExtractorBonusLevel, string>;

function toDraft(bonus: ExtractorBonus): Draft {
  return { 2: String(bonus.p2), 4: String(bonus.p4), 6: String(bonus.p6) };
}

function parseTick(value: string): number | null {
  const raw = value.trim();
  if (!raw) return 0;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : null;
}

function parseDraft(draft: Draft): { ok: true; bonus: ExtractorBonus } | { ok: false; error: string } {
  const p2 = parseTick(draft[2]);
  const p4 = parseTick(draft[4]);
  const p6 = parseTick(draft[6]);
  if (p2 === null || p4 === null || p6 === null) {
    return { ok: false, error: "Tick muss eine ganze Zahl ab 0 sein (0 = nicht aktiv)." };
  }
  return { ok: true, bonus: { p2, p4, p6 } };
}

function levelStatus(tick: number, currentTick: number) {
  if (tick <= 0) return "nicht aktiv";
  // Wie bei Steuern greift der Bonus ab dem Tick nach der Angabe.
  return tick < currentTick + 1 ? `aktiv seit T${tick + 1}` : `ab T${tick + 1}`;
}

export function ExtractorBonusDialog({ bonus, currentTick, onApply }: ExtractorBonusDialogProps) {
  const normalized = useMemo(() => normalizeExtractorBonus(bonus), [bonus]);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>(() => toDraft(normalized));

  useEffect(() => {
    if (!open) return;
    setDraft(toDraft(normalized));
  }, [open, normalized]);

  const parsed = parseDraft(draft);
  // Angezeigt wird, was fürs nächste Einkommen gilt.
  const currentPercent = extractorBonusAt(normalized, currentTick + 1);
  const dirty = parsed.ok && JSON.stringify(parsed.bonus) !== JSON.stringify(normalized);
  const previewBonus = parsed.ok ? parsed.bonus : normalized;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button
            type="button"
            variant="outline"
            title="Extraktor-Produktionsbonus"
            aria-label={`Extraktor-Produktionsbonus: +${currentPercent}%`}
          />
        }
      >
        <Pickaxe data-icon="inline-start" />
        <span className={cn("tabular-nums", currentPercent > 0 ? "text-foreground" : "text-muted-foreground")}>+{currentPercent}%</span>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Extraktor-Bonus</DialogTitle>
          <DialogDescription>Aktuelle Stufe des Extraktor-Produktionsbonus.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-[4rem_6rem_minmax(0,1fr)] items-center gap-2 text-[10px] font-medium tracking-wider text-muted-foreground uppercase">
            <span>Bonus</span>
            <span>Ab Tick</span>
            <span>Status</span>
          </div>
          <div className="grid grid-cols-[4rem_6rem_minmax(0,1fr)] items-center gap-2">
            <span className="text-sm font-medium tabular-nums">+0%</span>
            <Input value="Start" disabled />
            <span className="text-xs text-muted-foreground">immer ab Rundenstart</span>
          </div>
          {EXTRACTOR_BONUS_LEVELS.map((level) => {
            const tick = extractorBonusTick(previewBonus, level);
            const active = tick > 0 && tick < currentTick + 1;
            return (
              <div key={level} className="grid grid-cols-[4rem_6rem_minmax(0,1fr)] items-center gap-2">
                <span className="text-sm font-medium tabular-nums">+{level}%</span>
                <Input
                  type="number"
                  min={0}
                  step={1}
                  inputMode="numeric"
                  aria-label={`+${level}% ab Tick`}
                  value={draft[level]}
                  className="tabular-nums"
                  onChange={(event) => setDraft((prev) => ({ ...prev, [level]: event.target.value }))}
                />
                <span className={cn("text-xs tabular-nums", active ? "text-green-500" : "text-muted-foreground")}>
                  {levelStatus(tick, currentTick)}
                </span>
              </div>
            );
          })}
        </div>
        <p className={cn("text-xs", parsed.ok ? "text-muted-foreground" : "text-destructive")}>
          {parsed.ok ? `Aktuell: +${currentPercent}% (aktueller Tick ${currentTick}).` : parsed.error}
        </p>
        <DialogFooter>
          <Button
            type="button"
            disabled={!parsed.ok || !dirty}
            onClick={() => {
              if (!parsed.ok) return;
              onApply(parsed.bonus);
              setOpen(false);
            }}
          >
            Übernehmen
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
