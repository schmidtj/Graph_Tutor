# Graph Tutor

A local, single-user AI tutor based on [amosblomqvist/learn](https://github.com/amosblomqvist/learn). It finds the edge of what you know with graded quizzes, plans a path from your foundations to your goal, then teaches one step at a time. Everything you learn is saved to a knowledge graph that later lessons build on, and spaced reviews keep it fresh.

## Run it

Requires Bun, Node 22 or later, and `OPENROUTER_API_KEY` in your environment.

```bash
bun install
bun run build
bun run start -- -p 3010
```

Open http://localhost:3010. For development, use `bun run dev -- -p 3010`.

Data lives in `./data` (`app.db` for sessions, quizzes, and reviews, and `graph.lbug` for the knowledge graph). Delete that folder to start fresh. Set `DATA_DIR` to use a different location.

## Models

Settings has one OpenRouter model per role: tutor, researcher, canonicalizer, visual, and vision. The default tutor is `anthropic/claude-sonnet-5.5`, which starts a turn in about 5 to 9 seconds. `moonshotai/kimi-k3` also teaches well, but its long hidden reasoning can make a turn take several minutes.

## Checks

```bash
bunx next typegen && bun run typecheck && bun run lint && bun run test
SMOKE_BASE_URL=http://localhost:3010 bun scripts/smoke-session.ts
```

The smoke script plays a learner end to end over HTTP. It also asserts that no quiz answer reaches the browser before grading. It writes a real session into whatever data directory the server uses.

Scripts that open both databases directly, such as `scripts/smoke-graph.ts`, must run under Node (`node --experimental-strip-types --import ./scripts/register-alias.mjs <script>`). Bun crashes when it loads both native modules.
