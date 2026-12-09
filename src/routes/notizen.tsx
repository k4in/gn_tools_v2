import { createFileRoute } from "@tanstack/react-router";

import { NotesPage } from "@/components/notes-page.tsx";

export const Route = createFileRoute("/notizen")({ component: NotesPage });
