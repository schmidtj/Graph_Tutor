"use client";

import { memo, useMemo } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { Mermaid, MermaidSource } from "@/components/Mermaid";
import { fenceIsClosed, fenceLanguage, hastText, splitUnclosedMath } from "@/lib/ui/markdown";
import { cn } from "@/lib/utils";

const remarkPlugins = [remarkGfm, remarkMath];
const rehypePlugins: Parameters<typeof ReactMarkdown>[0]["rehypePlugins"] = [
  [rehypeKatex, { throwOnError: false, strict: "ignore", errorColor: "currentColor" }],
];

type MarkdownProps = {
  children: string;
  streaming?: boolean;
  inline?: boolean;
  className?: string;
};

function MarkdownImpl({ children, streaming = false, inline = false, className }: MarkdownProps) {
  const { settled, pending } = streaming ? splitUnclosedMath(children) : { settled: children, pending: null };
  const components = useMemo<Components>(
    () => ({
      pre({ node, children: rendered, ...rest }) {
        if (node && fenceLanguage(node) === "mermaid") {
          const source = hastText(node).trimEnd();
          const start = node.position?.start.offset;
          const end = node.position?.end.offset;
          const complete = start === undefined || end === undefined || fenceIsClosed(settled.slice(start, end));
          if (streaming && !complete) return <MermaidSource source={source} />;
          return <Mermaid source={source} />;
        }
        return <pre {...rest}>{rendered}</pre>;
      },
      a({ node, ...rest }) {
        void node;
        return <a {...rest} target="_blank" rel="noreferrer noopener" />;
      },
    }),
    [settled, streaming],
  );

  return (
    <div className={cn("lesson", inline && "lesson-inline max-w-none", className)}>
      <ReactMarkdown remarkPlugins={remarkPlugins} rehypePlugins={rehypePlugins} components={components}>
        {settled}
      </ReactMarkdown>
      {pending ? (
        <pre aria-label="Equation still being written" className="border-dashed bg-transparent whitespace-pre-wrap text-muted-foreground">
          {pending}
        </pre>
      ) : null}
    </div>
  );
}

export const Markdown = memo(MarkdownImpl);
