/** True when a fenced code block's raw source ends with its closing fence, so it is safe to render. */
export function fenceIsClosed(source: string): boolean {
  return /\n[ \t]*(`{3,}|~{3,})[ \t]*$/.test(source.trimEnd());
}

/**
 * Splits streamed markdown at an unclosed `$$` so the partial equation doesn't swallow the rest.
 * Fenced code is skipped, and fences inside open math are not fences.
 */
export function splitUnclosedMath(markdown: string): { settled: string; pending: string | null } {
  let state: "text" | "fence" | "math" = "text";
  let openAt = -1;
  let offset = 0;
  for (const line of markdown.split("\n")) {
    if (state !== "math" && /^[ \t]*(`{3,}|~{3,})/.test(line)) {
      state = state === "fence" ? "text" : "fence";
    } else if (state !== "fence") {
      for (let i = line.indexOf("$$"); i !== -1; i = line.indexOf("$$", i + 2)) {
        if (state === "math") state = "text";
        else {
          state = "math";
          openAt = offset + i;
        }
      }
    }
    offset += line.length + 1;
  }
  if (state !== "math") return { settled: markdown, pending: null };
  return { settled: markdown.slice(0, openAt), pending: markdown.slice(openAt) };
}

type HastLike = { type: string; value?: string; tagName?: string; children?: HastLike[]; properties?: Record<string, unknown> };

export function hastText(node: HastLike): string {
  if (node.type === "text") return node.value ?? "";
  return (node.children ?? []).map(hastText).join("");
}

/** The fenced language of a `<pre><code class="language-x">` hast node, or null. */
export function fenceLanguage(pre: HastLike): string | null {
  const code = pre.children?.find((c) => c.type === "element" && c.tagName === "code");
  const className = code?.properties?.className;
  const classes = Array.isArray(className) ? className : [];
  const lang = classes.find((c): c is string => typeof c === "string" && c.startsWith("language-"));
  return lang ? lang.slice("language-".length) : null;
}
