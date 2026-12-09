import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";

import { api } from "@convex/_generated/api.ts";
import { NOTE_MAX_LENGTH } from "@convex/lib/validators.ts";

import { useUserKey } from "@/hooks/useUserKey.tsx";
import { Textarea } from "@/components/shadcn/textarea.tsx";
import { PageLoading } from "@/components/page-loading.tsx";

/** Wartezeit nach dem letzten Tastendruck, bevor gespeichert wird. */
const SAVE_DELAY_MS = 600;

function logSaveError(error: unknown) {
  console.error("Konnte Notiz nicht speichern", error);
}

/** Freie Notizen des Nutzers, in Convex gespeichert und damit zwischen Geräten synchron. */
export function NotesPage() {
  const { userKey } = useUserKey();
  const note = useQuery(api.notes.get, userKey ? { key: userKey } : "skip");

  if (!userKey || note === undefined) return <PageLoading />;

  return <NotesEditor userKey={userKey} remoteText={note} />;
}

type NotesEditorProps = {
  userKey: string;
  remoteText: string;
};

function NotesEditor({ userKey, remoteText }: NotesEditorProps) {
  const saveNote = useMutation(api.notes.save);
  const [text, setText] = useState(remoteText);
  /** Der zuletzt an Convex geschickte (oder von dort geladene) Stand. */
  const [savedText, setSavedText] = useState(remoteText);
  const [prevRemoteText, setPrevRemoteText] = useState(remoteText);
  /** Ungespeicherter Text, damit er beim Verlassen der Seite noch geschickt werden kann. */
  const pendingTextRef = useRef<string | null>(null);

  // Änderungen von einem anderen Gerät übernehmen, aber nur, solange hier nichts Ungespeichertes steht.
  if (remoteText !== prevRemoteText) {
    setPrevRemoteText(remoteText);
    if (text === savedText) {
      setText(remoteText);
      setSavedText(remoteText);
    }
  }

  const isDirty = text !== savedText;

  useEffect(() => {
    pendingTextRef.current = isDirty ? text : null;
    if (!isDirty) return;

    const timeout = setTimeout(() => {
      setSavedText(text);
      void saveNote({ key: userKey, text }).catch(logSaveError);
    }, SAVE_DELAY_MS);
    return () => clearTimeout(timeout);
  }, [isDirty, text, saveNote, userKey]);

  // Beim Wechsel auf einen anderen Reiter den letzten Stand nicht verlieren.
  useEffect(() => {
    return () => {
      const pendingText = pendingTextRef.current;
      if (pendingText !== null) {
        void saveNote({ key: userKey, text: pendingText }).catch(logSaveError);
      }
    };
  }, [saveNote, userKey]);

  return (
    <main className="flex min-w-0 flex-1 flex-col gap-3 overflow-hidden bg-background px-6 py-8 text-foreground max-md:px-3 max-md:py-4">
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="font-heading text-xl font-semibold tracking-tight">Notizen</h1>
        <span className="text-xs text-muted-foreground" aria-live="polite">
          {isDirty ? "Speichert …" : "Gespeichert"}
        </span>
      </div>
      <Textarea
        value={text}
        onChange={(event) => setText(event.target.value)}
        maxLength={NOTE_MAX_LENGTH}
        placeholder="Beliebiger Text, wird automatisch gespeichert und zwischen deinen Geräten synchronisiert."
        aria-label="Notizen"
        className="field-sizing-fixed min-h-0 flex-1 font-mono md:text-sm/relaxed"
      />
    </main>
  );
}
