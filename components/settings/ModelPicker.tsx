"use client";

import { useMemo } from "react";
import { Combobox } from "@base-ui/react/combobox";
import { CheckIcon, ChevronsUpDownIcon, ImageIcon } from "lucide-react";
import type { ModelOption } from "@/lib/api-types";

function matches(model: ModelOption, query: string): boolean {
  const q = query.trim().toLowerCase();
  return q === "" || model.name.toLowerCase().includes(q) || model.id.toLowerCase().includes(q);
}

export type ModelPickerProps = {
  id: string;
  models: ModelOption[];
  value: string;
  onChange: (modelId: string) => void;
  labelledBy: string;
  describedBy?: string;
};

export function ModelPicker({ id, models, value, onChange, labelledBy, describedBy }: ModelPickerProps) {
  const options = useMemo(
    () => (models.some((m) => m.id === value) ? models : [{ id: value, name: value, supportsImages: false }, ...models]),
    [models, value],
  );
  const items = useMemo(() => Combobox.createItems(options, { getValue: (m) => m.id, getLabel: (m) => m.name }), [options]);

  return (
    <Combobox.Root items={items} value={value} onValueChange={(v) => v && onChange(v)} filter={matches} autoHighlight limit={80}>
      <Combobox.InputGroup className="relative flex h-9 w-full items-center rounded-lg border border-input bg-transparent transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30">
        <Combobox.Input
          id={id}
          aria-labelledby={labelledBy}
          aria-describedby={describedBy}
          placeholder="Search models"
          className="h-full min-w-0 flex-1 bg-transparent pr-9 pl-3 text-sm outline-none placeholder:text-muted-foreground"
        />
        <Combobox.Trigger aria-label="Show models" className="absolute right-1 flex size-7 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50">
          <ChevronsUpDownIcon className="size-4" />
        </Combobox.Trigger>
      </Combobox.InputGroup>
      <Combobox.Portal>
        <Combobox.Positioner sideOffset={6} className="z-50 outline-none">
          <Combobox.Popup className="w-(--anchor-width) max-w-(--available-width) origin-(--transform-origin) overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-lg transition-[scale,opacity] duration-100 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0">
            <Combobox.Empty className="px-3 py-4 text-sm text-muted-foreground empty:hidden">No models match.</Combobox.Empty>
            <Combobox.List className="max-h-[min(22rem,var(--available-height))] scroll-py-1 overflow-y-auto overscroll-contain p-1 data-empty:p-0">
              {(m: ModelOption) => (
                <Combobox.Item
                  key={m.id}
                  value={m.id}
                  className="grid cursor-default grid-cols-[1rem_1fr_auto] items-center gap-2 rounded-lg px-2 py-1.5 text-sm outline-none select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground"
                >
                  <Combobox.ItemIndicator className="col-start-1">
                    <CheckIcon className="size-4" />
                  </Combobox.ItemIndicator>
                  <span className="col-start-2 min-w-0">
                    <span className="block truncate">{m.name}</span>
                    <span className="block truncate font-mono text-[0.7rem] text-muted-foreground">{m.id}</span>
                  </span>
                  {m.supportsImages ? <ImageIcon className="size-3.5 text-muted-foreground" aria-label="Can see images" /> : <span />}
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}
