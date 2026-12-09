import { ConvexError, v } from "convex/values";

import { mutation, query } from "./_generated/server.ts";
import { requireUserByKey } from "./lib/userKey.ts";
import { NOTE_MAX_LENGTH } from "./lib/validators.ts";

/** Die Notiz des Nutzers; ein leerer Text, solange er noch keine gespeichert hat. */
export const get = query({
  args: { key: v.string() },
  returns: v.string(),
  handler: async (ctx, { key }) => {
    const user = await requireUserByKey(ctx, key);
    const note = await ctx.db
      .query("notes")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .unique();
    return note?.text ?? "";
  },
});

/** Überschreibt die Notiz des Nutzers; legt sie beim ersten Speichern an. */
export const save = mutation({
  args: { key: v.string(), text: v.string() },
  returns: v.null(),
  handler: async (ctx, { key, text }) => {
    if (text.length > NOTE_MAX_LENGTH) {
      throw new ConvexError(`Die Notiz darf höchstens ${NOTE_MAX_LENGTH.toLocaleString("de-DE")} Zeichen lang sein.`);
    }

    const user = await requireUserByKey(ctx, key);
    const note = await ctx.db
      .query("notes")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .unique();

    if (note) {
      await ctx.db.patch(note._id, { text });
    } else {
      await ctx.db.insert("notes", { userId: user._id, text });
    }
    return null;
  },
});
