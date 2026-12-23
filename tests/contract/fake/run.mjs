// @ts-check
// The fake agent CLI's two entry points, one Node process each, as an adapter has them:
//   node run.mjs event        an event on stdin, what the engine answers on stdout
//   node run.mjs cli <args>   the sutarta command
import fs from 'node:fs';
import * as engine from '../../../core/session.js';
import { main as command } from '../../../core/cli.js';
import { createHost } from './host.mjs';

/** @import { Ctx } from '../../../core/session.js' */
/** @import { Result } from '../../../core/enforce.js' */
/** @import { ToolCall } from '../../../core/host.js' */
/** @typedef {{ event: string, cwd: string, session: string, turn: string|null, source: string, text: string, call: ToolCall, again: boolean, reply: string|null }} FakeEvent */

/** @type {Record<string, (ctx: Ctx, e: FakeEvent) => Result|null>} */
const events = {
  start: (ctx, e) => engine.sessionStart(ctx, { source: e.source }),
  message: (ctx, e) => engine.prompt(ctx, e.text),
  before: (ctx, e) => engine.beforeTool(ctx, e.call),
  after: (ctx, e) => engine.afterTool(ctx, e.call),
  failed: (ctx, e) => engine.toolFailed(ctx, e.call),
  end: (ctx, e) => engine.turnEnd(ctx, { quiet: e.again, reply: e.reply }),
};

const [mode, ...args] = process.argv.slice(2);
const host = createHost({ env: process.env });
if (mode === 'cli') process.exitCode = await command(args, { host });
else {
  /** @type {FakeEvent} */
  const e = JSON.parse(fs.readFileSync(0, 'utf8'));
  const ctx = engine.context(host, { cwd: e.cwd, sessionId: e.session, turnId: e.turn });
  let r = events[e.event](ctx, e);
  engine.after(ctx);
  // This CLI can't put a question to the person: what waits for their approval is refused.
  if (r?.ask) r = { deny: r.ask };
  process.stdout.write(JSON.stringify(r || {}));
}
