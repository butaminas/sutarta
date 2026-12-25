// @ts-check
// The fake agent CLI's two entry points, one Node process each, as an adapter has them:
//   node run.mjs event        an event on stdin, what the engine answers on stdout
//   node run.mjs cli <args>   the sutarta command
// Two settings, for the tests about them: FAKE_ASKS=1, this CLI can put a question to the person;
// FAKE_JUDGE=<shell command>, who is asked in the background whether a message holds a rule.
import fs from 'node:fs';
import { withoutToken } from '../../../core/approval.js';
import * as engine from '../../../core/session.js';
import { main as command } from '../../../core/cli.js';
import { MARKS } from '../../../adapters/index.js';
import { createHost } from './host.mjs';

/** @import { Ctx } from '../../../core/session.js' */
/** @import { Result } from '../../../core/enforce.js' */
/** @import { ToolCall } from '../../../core/host.js' */
/** @typedef {{ event: string, cwd: string, session: string, turn: string|null, helper: string|null, source: string, text: string, call: ToolCall, scheduled: string[] }} FakeEvent */

/** @type {Record<string, (ctx: Ctx, e: FakeEvent) => Result|null>} */
const events = {
  start: (ctx, e) => engine.sessionStart(ctx, { source: e.source }),
  message: (ctx, e) => engine.prompt(ctx, e.text),
  before: (ctx, e) => engine.beforeTool(ctx, e.call),
  after: (ctx, e) => engine.afterTool(ctx, e.call),
  failed: (ctx, e) => engine.toolFailed(ctx, e.call),
  end: (ctx, e) => engine.turnEnd(ctx, { scheduled: e.scheduled }),
};

const [mode, ...args] = process.argv.slice(2);
const host = createHost({ env: process.env });
if (process.env.FAKE_ASKS) host.asks = true;
if (host.dataRoot === process.env.FAKE_DATA) host.givenData = host.dataRoot; // the CLI gave it, and no variable another
if (mode === 'cli') process.exitCode = await command(args, { host, marks: MARKS });
else {
  /** @type {FakeEvent} */
  const e = JSON.parse(fs.readFileSync(0, 'utf8'));
  // A command that ran comes back with its approval in it: taken out before anything reads it.
  if (e.event !== 'before' && e.call?.command) e.call.command = withoutToken(e.call.command);
  const { FAKE_JUDGE } = process.env;
  if (FAKE_JUDGE) host.judges = () => [{ by: 'fake', shell: FAKE_JUDGE }];
  const ctx = engine.context(host, { cwd: e.cwd, sessionId: e.session, turnId: e.turn, helper: e.helper });
  const r = engine.after(ctx, events[e.event](ctx, e));
  process.stdout.write(JSON.stringify(r || {}));
}
