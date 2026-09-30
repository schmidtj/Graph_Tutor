"use client";

import katex from "katex";
import { memo, useMemo } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { Mermaid, MermaidSource } from "@/components/Mermaid";
import { fenceIsClosed, fenceLanguage, hastText, splitUnclosedMath } from "@/lib/ui/markdown";
import { cn } from "@/lib/utils";

const remarkPlugins = [remarkGfm, remarkMath];

// rehype-katex bundles its own older KaTeX, whose markup doesn't match the stylesheet the layout loads.
function renderMath(tex: string, displayMode: boolean): { __html: string } {
  return { __html: katex.renderToString(tex, { displayMode, throwOnError: false, strict: "ignore", errorColor: "currentColor" }) };
}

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
        if (node && fenceLanguage(node) === "math") return <div className="math math-display" dangerouslySetInnerHTML={renderMath(hastText(node), true)} />;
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
      code({ node, className: codeClass, children: rendered, ...rest }) {
        if (node && codeClass?.split(" ").includes("math-inline")) {
          return <span className="math math-inline" dangerouslySetInnerHTML={renderMath(hastText(node), false)} />;
        }
        return (
          <code className={codeClass} {...rest}>
            {rendered}
          </code>
        );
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
      <ReactMarkdown remarkPlugins={remarkPlugins} components={components}>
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
