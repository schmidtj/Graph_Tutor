"use client";

import { useState } from "react";
import { AlertTriangleIcon, Loader2Icon } from "lucide-react";
import { toast } from "sonner";
import { LoadError } from "@/components/EmptyState";
import { ModelPicker } from "@/components/settings/ModelPicker";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import type { ModelOption } from "@/lib/api-types";
import { MODEL_ROLES, type ModelRole, type Settings } from "@/lib/domain";
import { sendJson, useJson } from "@/lib/ui/api";

const ROLE_COPY: Record<ModelRole, { title: string; description: string }> = {
  tutor: { title: "Tutor", description: "Teaches you, writes the questions, and decides what comes next. Pick the smartest model you can." },
  researcher: { title: "Fact-checker", description: "Looks things up on the web before a lesson plan is made, so lessons stay accurate." },
  canonicalizer: { title: "Tidier", description: "Spots when two names mean the same idea, so your graph stays clean. A fast, inexpensive model is fine." },
  visual: { title: "Illustrator", description: "Draws diagrams to go with lessons." },
  vision: { title: "Diagram checker", description: "Looks at each diagram to make sure it's right. It has to be able to see images." },
};

function Form({ initial, models }: { initial: Settings; models: ModelOption[] | null }) {
  const [draft, setDraft] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const visionModel = models?.find((m) => m.id === draft.models.vision);

  async function save() {
    setSaving(true);
    try {
      const next = await sendJson<Settings>("/api/settings", "PUT", draft);
      setSaved(next);
      setDraft(next);
      toast.success("Settings saved");
    } catch {
      toast.error("Couldn't save your settings. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-10"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <section aria-labelledby="models-title" className="space-y-5">
        <div>
          <h2 id="models-title" className="text-lg font-medium">
            Models
          </h2>
          <p className="text-sm text-muted-foreground">Each part of your tutor can use a different model from OpenRouter.</p>
        </div>
        {models === null ? <LoadError what="the list of models" /> : null}
        <div className="divide-y rounded-2xl border bg-card">
          {MODEL_ROLES.map((role) => (
            <div key={role} className="grid gap-3 p-5 sm:grid-cols-[1fr_minmax(0,20rem)] sm:items-start sm:gap-6">
              <div>
                <p id={`${role}-label`} className="font-medium">
                  {ROLE_COPY[role].title}
                </p>
                <p id={`${role}-desc`} className="text-sm text-muted-foreground">
                  {ROLE_COPY[role].description}
                </p>
              </div>
              <div className="space-y-2">
                {models ? (
                  <ModelPicker
                    id={`${role}-model`}
                    models={models}
                    value={draft.models[role]}
                    onChange={(id) => setDraft((d) => ({ ...d, models: { ...d.models, [role]: id } }))}
                    labelledBy={`${role}-label`}
                    describedBy={`${role}-desc`}
                  />
                ) : (
                  <p className="rounded-lg border px-3 py-2 font-mono text-sm">{draft.models[role]}</p>
                )}
                {role === "vision" && visionModel && !visionModel.supportsImages ? (
                  <p role="alert" className="flex items-start gap-2 text-sm text-amber-700 dark:text-amber-300">
                    <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
                    {visionModel.name} can&apos;t see images, so diagrams won&apos;t be checked. Pick a model with the image icon.
                  </p>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="philosophy-title" className="space-y-3">
        <div>
          <h2 id="philosophy-title" className="text-lg font-medium">
            How you learn best
          </h2>
          <p id="philosophy-help" className="text-sm text-muted-foreground">
            Appended to the tutor&apos;s instructions. Describe how you learn best: pictures or proofs, lots of examples or few, a gentle pace or a brisk one.
          </p>
        </div>
        <Textarea
          aria-labelledby="philosophy-title"
          aria-describedby="philosophy-help"
          value={draft.learningPhilosophy}
          onChange={(e) => setDraft((d) => ({ ...d, learningPhilosophy: e.target.value }))}
          placeholder="For example: I like to see a picture first, then the formal definition. Push me to explain things back in my own words."
          className="min-h-32 max-w-[70ch] bg-card text-[0.95rem] leading-6"
        />
      </section>

      <div className="sticky bottom-0 -mx-1 flex items-center justify-end gap-3 bg-linear-to-t from-background from-60% px-1 pt-6 pb-4">
        {dirty ? <span className="text-sm text-muted-foreground">You have unsaved changes</span> : null}
        <Button type="button" variant="ghost" disabled={!dirty || saving} onClick={() => setDraft(saved)}>
          Discard
        </Button>
        <Button type="submit" disabled={!dirty || saving}>
          {saving ? <Loader2Icon className="animate-spin" /> : null}
          Save
        </Button>
      </div>
    </form>
  );
}

export function SettingsForm() {
  const settings = useJson<Settings>("/api/settings");
  const models = useJson<ModelOption[]>("/api/models");
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-muted-foreground">Choose the models behind your tutor, and tell it how you like to learn.</p>
      </header>
      {settings.status === "loading" || (settings.status === "ready" && models.status === "loading") ? (
        <div className="space-y-3" role="status" aria-label="Loading settings">
          <Skeleton className="h-24 w-full rounded-2xl" />
          <Skeleton className="h-24 w-full rounded-2xl" />
          <Skeleton className="h-32 w-full rounded-2xl" />
        </div>
      ) : null}
      {settings.status === "error" ? <LoadError what="your settings" onRetry={settings.reload} /> : null}
      {settings.status === "ready" && models.status !== "loading" ? (
        <Form initial={settings.data} models={models.status === "ready" ? models.data : null} />
      ) : null}
    </div>
  );
}
