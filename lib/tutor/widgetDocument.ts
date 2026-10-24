export const STAGE_WIDTH = 640;
export const STAGE_HEIGHT = 400;
export const WIDGET_MESSAGE = "graph-tutor-widget";

/** Blocks every network request; the widget can only run its own inline code. */
export const WIDGET_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:";

const STYLE = `
*{box-sizing:border-box}
html{overflow:hidden}
html,body{margin:0;background:#fff;color:#111;font-family:system-ui,-apple-system,"Segoe UI",sans-serif}
#stage{position:relative;width:100%;aspect-ratio:${STAGE_WIDTH}/${STAGE_HEIGHT};overflow:hidden;background:#fff;touch-action:none}
#stage>canvas,#stage>svg{position:absolute;inset:0;width:100%;height:100%;display:block}
#controls{display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;padding:10px 12px;border-top:1px solid #e5e7eb;font-size:14px}
#controls:empty{display:none}
#controls button{font:inherit;padding:4px 12px;border:1px solid #d1d5db;border-radius:8px;background:#f9fafb;color:#111;cursor:pointer}
#controls button:focus-visible,#controls input:focus-visible{outline:2px solid #2563eb;outline-offset:2px}
#controls label{display:flex;align-items:center;gap:8px}
#controls output{min-width:3ch;font-variant-numeric:tabular-nums}
#error{position:absolute;inset:auto 12px 12px 12px;padding:8px 12px;border-radius:8px;background:#fef2f2;color:#991b1b;font-size:14px}
`;

/** The `viz` helper every widget is written against. Kept small so the maker can hold all of it in mind. */
const RUNTIME = `
(() => {
  const W = ${STAGE_WIDTH}, H = ${STAGE_HEIGHT};
  const stage = document.getElementById("stage");
  const controls = document.getElementById("controls");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const post = (data) => parent.postMessage({ type: "${WIDGET_MESSAGE}", ...data }, "*");

  function showError(message) {
    if (document.getElementById("error")) return;
    const box = document.createElement("div");
    box.id = "error";
    box.textContent = "This visual hit an error: " + message;
    stage.appendChild(box);
    post({ error: String(message) });
  }
  addEventListener("error", (e) => showError(e.message));
  addEventListener("unhandledrejection", (e) => showError(e.reason && e.reason.message ? e.reason.message : String(e.reason)));

  function button(text, onClick) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = text;
    b.addEventListener("click", onClick);
    controls.appendChild(b);
    return b;
  }

  window.viz = {
    width: W,
    height: H,
    stage,
    reducedMotion,
    canvas() {
      const c = document.createElement("canvas");
      const scale = Math.min(3, (devicePixelRatio || 1) * 1.5);
      c.width = W * scale;
      c.height = H * scale;
      stage.appendChild(c);
      const ctx = c.getContext("2d");
      ctx.scale(scale, scale);
      return ctx;
    },
    svg() {
      const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      s.setAttribute("viewBox", "0 0 " + W + " " + H);
      stage.appendChild(s);
      return s;
    },
    toStage(event) {
      const r = stage.getBoundingClientRect();
      return { x: ((event.clientX - r.left) * W) / r.width, y: ((event.clientY - r.top) * H) / r.height };
    },
    slider({ label, min, max, step = (max - min) / 100, value = min, format = (v) => String(v) }, onChange) {
      const wrap = document.createElement("label");
      const input = document.createElement("input");
      const out = document.createElement("output");
      Object.assign(input, { type: "range", min, max, step, value });
      wrap.append(label, input, out);
      controls.appendChild(wrap);
      const read = () => Number(input.value);
      const update = () => {
        out.textContent = format(read());
        if (onChange) onChange(read());
      };
      input.addEventListener("input", update);
      out.textContent = format(read());
      return { get value() { return read(); } };
    },
    button,
    animate(draw, { duration = null, loop = duration === null } = {}) {
      window.__vizAnimated = true;
      let t = 0, last = null, playing = !reducedMotion, frame = 0;
      const toggle = button(playing ? "Pause" : "Play", () => (playing ? pause() : play()));
      button("Replay", () => { t = 0; draw(0); play(); });
      function tick(now) {
        if (last !== null) t += Math.min(0.1, (now - last) / 1000);
        last = now;
        if (duration !== null && t >= duration) {
          if (loop) t = t % duration;
          else { t = duration; draw(t); pause(); return; }
        }
        draw(t);
        frame = requestAnimationFrame(tick);
      }
      function play() { if (playing && frame) return; playing = true; last = null; toggle.textContent = "Pause"; frame = requestAnimationFrame(tick); }
      function pause() { playing = false; cancelAnimationFrame(frame); frame = 0; toggle.textContent = "Play"; }
      draw(0);
      if (playing) { playing = false; play(); }
      return { play, pause, get time() { return t; } };
    },
  };

  const postHeight = () => post({ height: Math.ceil(document.body.getBoundingClientRect().height) });
  new ResizeObserver(postHeight).observe(document.body);
  addEventListener("message", (e) => {
    if (e.source === parent && e.data && e.data.type === "${WIDGET_MESSAGE}" && e.data.request === "height") postHeight();
  });
})();
`;

/** A complete, self-contained page: CSP, the `viz` runtime, then the maker's code. */
export function widgetDocument(code: string, title: string): string {
  const safeCode = code.replace(/<\/script/gi, "<\\/script");
  const safeTitle = title.replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${WIDGET_CSP}">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${safeTitle}</title>
<style>${STYLE}</style>
</head>
<body>
<div id="stage"></div>
<div id="controls"></div>
<script>${RUNTIME}</script>
<script>
${safeCode}
</script>
</body>
</html>`;
}
