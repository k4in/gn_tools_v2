import { useState } from "react";
import { MoveRight } from "lucide-react";
import { Button } from "@/components/shadcn/button.tsx";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/shadcn/dialog.tsx";
import { Field, FieldDescription, FieldLabel } from "@/components/shadcn/field.tsx";
import { Input } from "@/components/shadcn/input.tsx";
import { type PlanEntry } from "@/lib/gn-data/plan.ts";
import { minPlanShift, shiftableEntries } from "@/lib/utils/shift-plan-entries.ts";

export type ShiftPlanDialogProps = {
  plan: PlanEntry[];
  currentTick: number;
  onShift: (fromTick: number, by: number) => void;
};

function parseInteger(value: string): number | null {
  const n = Number(value.trim());
  return value.trim() !== "" && Number.isInteger(n) ? n : null;
}

/** Verschiebt alle Einträge ab einem Tick pauschal um x Ticks, z. B. nach einem verpassten Tick. */
export function ShiftPlanDialog({ plan, currentTick, onShift }: ShiftPlanDialogProps) {
  const [open, setOpen] = useState(false);
  const [fromInput, setFromInput] = useState(String(currentTick));
  const [byInput, setByInput] = useState("1");

  const fromTick = parseInteger(fromInput);
  const by = parseInteger(byInput);
  const affected = fromTick !== null && fromTick >= 0 ? shiftableEntries(plan, fromTick) : [];
  const minShift = fromTick !== null ? minPlanShift(plan, fromTick) : 0;
  const byValid = by !== null && by !== 0 && by >= minShift;
  const canShift = fromTick !== null && fromTick >= 0 && byValid && affected.length > 0;

  const starts = affected.map((entry) => entry.startTick);
  const preview =
    affected.length === 0
      ? "Ab diesem Tick startet kein Eintrag."
      : `${affected.length} ${affected.length === 1 ? "Eintrag wird" : "Einträge werden"} verschoben (Tick ${Math.min(...starts)}–${Math.max(...starts)}${
          byValid ? ` → ${Math.min(...starts) + by}–${Math.max(...starts) + by}` : ""
        }).`;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setFromInput(String(currentTick));
          setByInput("1");
        }
      }}
    >
      <DialogTrigger render={<Button type="button" variant="outline" />}>
        <MoveRight data-icon="inline-start" />
        Verschieben
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Plan verschieben</DialogTitle>
          <DialogDescription>
            Alle Einträge, die ab diesem Tick starten, wandern pauschal um die angegebenen Ticks. Was früher startet oder schon läuft,
            bleibt liegen, ebenso manuelle Stände und Steuern. Neu berechnet wird nichts.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <Field data-invalid={fromTick === null || fromTick < 0 || undefined}>
            <FieldLabel htmlFor="shift-from-tick">Ab Tick</FieldLabel>
            <Input
              id="shift-from-tick"
              type="number"
              min={0}
              value={fromInput}
              onChange={(event) => setFromInput(event.target.value)}
              className="tabular-nums"
            />
          </Field>
          <Field data-invalid={!byValid || undefined}>
            <FieldLabel htmlFor="shift-by">Um Ticks</FieldLabel>
            <Input
              id="shift-by"
              type="number"
              min={minShift}
              value={byInput}
              onChange={(event) => setByInput(event.target.value)}
              className="tabular-nums"
            />
          </Field>
        </div>
        <FieldDescription>
          {preview} Negative Werte schieben zurück, z. B. um ein Verschieben rückgängig zu machen
          {minShift < 0 ? ` (höchstens ${minShift})` : ""}.
        </FieldDescription>
        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" />}>Abbrechen</DialogClose>
          <Button
            type="button"
            disabled={!canShift}
            onClick={() => {
              if (!canShift || fromTick === null || by === null) return;
              onShift(fromTick, by);
              setOpen(false);
            }}
          >
            Verschieben
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
