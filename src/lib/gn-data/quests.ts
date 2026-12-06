// wir berücksichtigen hier erstmal nur alle quests die bis zu extraktoren relevant sind. Andere quests folgen später. Quests sind besondere Aufgaben die Rohstoffe als Questbelohnung bei Erfüllung ausschütten. Selten auch Einheiten, aber das ist für uns erstmal nicht relevant.

export type QuestReward = { kind: "res"; met: number; kris: number } | { kind: "extractors"; resource: "met" | "kris"; count: number };

export type QuestContext = {
  completed: ReadonlySet<string>;
  asteroids: number;
  extractorsMet: number;
  extractorsKris: number;
  scanverstaerker: number;
  tick: number;
  /** Erster Angriffstick des ersten Roids, sonst null. */
  firstRoidStartTick: number | null;
  /** Fertiggestellte Cancri (kumulativ). */
  cancri: number;
};

export type QuestDef = {
  id: string;
  /** Kurzlabel für die Quest-Spalte im Tick-Protokoll. */
  label: string;
  /** Anzeigename in der Quest-Übersicht. */
  title: string;
  /** Bedingung in Worten. */
  description: string;
  reward: QuestReward;
  /**
   * `baseline` ist der Stand, als die Quest aktiv wurde. Zählen nur Fortschritte danach (z. B. neu
   * gebaute Einheiten), vergleicht die Bedingung mit ihm; sonst zählt auch, was vorher schon da war.
   */
  isComplete: (ctx: QuestContext, baseline: QuestContext) => boolean;
  /** Quests (ids), die erst abgeschlossen sein müssen, bevor diese Quest aktiv wird. */
  requires?: string[];
  /** Deaktiviert: bleibt definiert, zählt aber weder in der Simulation noch in der Quest-Übersicht. */
  disabled?: boolean;
};

export function hasAll(completed: ReadonlySet<string>, names: string[]) {
  return names.every((n) => completed.has(n));
}

export function hasAny(completed: ReadonlySet<string>, names: string[]) {
  return names.some((n) => completed.has(n));
}

function resLabel(met: number, kris: number): string {
  const parts: string[] = [];
  if (met) parts.push(`+${met}M`);
  if (kris) parts.push(`+${kris}K`);
  return parts.join(", ");
}

function resQuest(id: string, title: string, description: string, met: number, kris: number, isComplete: QuestDef["isComplete"]): QuestDef {
  return {
    id,
    label: resLabel(met, kris),
    title,
    description,
    reward: { kind: "res", met, kris },
    isComplete,
  };
}

export const QUESTS: QuestDef[] = [
  resQuest("koloniezentrum", "Koloniezentrum", "Koloniezentrum bauen", 1000, 0, (ctx) => ctx.completed.has("Koloniezentrum")),
  resQuest("basic-mines", "Erste Minen", "Metallmine und Kristallmine bauen", 0, 2000, (ctx) =>
    hasAll(ctx.completed, ["Metallmine", "Kristallmine"])
  ),
  resQuest("deep-mines", "Tiefe Minen", "Tiefe Metallminen und Tiefe Kristallminen bauen", 6000, 4000, (ctx) =>
    hasAll(ctx.completed, ["Tiefe Metallminen", "Tiefe Kristallminen"])
  ),
  resQuest("auto-mines", "Vollautomatisierte Minen", "Vollautomatisierte Metall- und Kristallmine bauen", 10000, 20000, (ctx) =>
    hasAll(ctx.completed, ["Vollautomatisierte Metallmine", "Vollautomatisierte Kristallmine"])
  ),
  resQuest("extraktor-research", "Extraktor", "Extraktor erforschen", 10000, 10000, (ctx) => ctx.completed.has("Extraktor")),
  resQuest("raumstation", "Raumstation", "Raumstation bauen", 12000, 5000, (ctx) => ctx.completed.has("Raumstation")),
  // Erst nach „Erster Scanverstärker“ aktiv; schon vorher erforscht zählt sofort beim Freischalten.
  {
    ...resQuest("sektorscan", "Sektorscan", "Sektorscan erforschen", 10000, 20000, (ctx) => ctx.completed.has("Sektorscan")),
    requires: ["first-scanverstaerker"],
  },
  resQuest(
    "einheiten-oder-geschuetzscan",
    "Einheiten- oder Geschützscan",
    "Einheitenscan oder Geschützscan erforschen",
    25000,
    20000,
    (ctx) => hasAny(ctx.completed, ["Einheitenscan", "Geschützscan"])
  ),
  // Erst nach „Extraktor“ aktiv; nur Scanverstärker, die danach fertig werden, zählen.
  {
    ...resQuest(
      "first-scanverstaerker",
      "Erster Scanverstärker",
      "Mindestens 1 Scanverstärker bauen",
      10000,
      25000,
      (ctx, baseline) => ctx.scanverstaerker - baseline.scanverstaerker >= 1
    ),
    requires: ["extraktor-research"],
  },
  {
    id: "asteroid-met-extractors",
    label: "+10 K-Exen",
    title: "Zehn Metall-Extraktoren",
    description: "Mindestens 1 Asteroid und 10 Metall-Extraktoren",
    reward: { kind: "extractors", resource: "kris", count: 10 },
    isComplete: (ctx) => ctx.asteroids >= 1 && ctx.extractorsMet >= 10,
  },
  // 2. Angriffstick des ersten Roids; bei Dauer 1 der Tick danach.
  resQuest(
    "first-roid",
    "Erster Extraktor",
    "Ersten Extraktor erobern (2. Angriffstick)",
    60000,
    80000,
    (ctx) => ctx.firstRoidStartTick !== null && ctx.tick >= ctx.firstRoidStartTick + 1
  ),
  resQuest("cancri-100", "100 Cancri", "100 Cancri bauen", 50000, 75000, (ctx) => ctx.cancri >= 100),
];

/** Quests, die im Planer zählen (ohne deaktivierte). */
export const ACTIVE_QUESTS: QuestDef[] = QUESTS.filter((q) => !q.disabled);

export function questById(id: string): QuestDef | undefined {
  return QUESTS.find((q) => q.id === id);
}

/**
 * Verfolgt über eine Simulation, welche Quests aktiv und abgeschlossen sind. Eine Quest wird aktiv,
 * sobald alle `requires` abgeschlossen sind; dabei merkt sie sich den Stand als `baseline`.
 */
export function createQuestTracker() {
  const claimed = new Set<string>();
  const baselines = new Map<string, QuestContext>();

  /** Quests, die jetzt erfüllt sind; auch solche, die erst durch eine Quest im selben Aufruf aktiv wurden. */
  function claimReady(ctx: QuestContext): QuestDef[] {
    const ready: QuestDef[] = [];
    let changed = true;
    while (changed) {
      changed = false;
      for (const quest of ACTIVE_QUESTS) {
        if (claimed.has(quest.id)) continue;
        let baseline = baselines.get(quest.id);
        if (!baseline) {
          if (!(quest.requires ?? []).every((id) => claimed.has(id))) continue;
          baseline = { ...ctx, completed: new Set(ctx.completed) };
          baselines.set(quest.id, baseline);
        }
        if (!quest.isComplete(ctx, baseline)) continue;
        claimed.add(quest.id);
        ready.push(quest);
        changed = true;
      }
    }
    return ready;
  }

  return { claimReady };
}

export function formatQuestReward(reward: QuestReward): string {
  if (reward.kind === "extractors") {
    return reward.resource === "met" ? `+${reward.count} Met-Ext` : `+${reward.count} Kris-Ext`;
  }
  return resLabel(reward.met, reward.kris) || "—";
}
