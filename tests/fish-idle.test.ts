import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import WebSocket from "ws";
import { FishSessions } from "../server/fish-live.ts";

test("Fish keeps two clean sessions for 45 seconds and cancels expiry on checkout", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const pool = new FishSessions();
  const socket = () =>
    Object.assign(new EventEmitter(), {
      readyState: WebSocket.OPEN,
      close: t.mock.fn(),
    });
  const lead = socket(),
    analyst = socket(),
    excess = socket();
  for (const ws of [lead, analyst, excess])
    pool.keep(ws as unknown as WebSocket);
  assert.equal(excess.close.mock.callCount(), 1);
  t.mock.timers.tick(44_999);
  assert.equal(analyst.close.mock.callCount(), 0);
  assert.equal(pool.take(), lead);
  t.mock.timers.tick(1);
  assert.equal(analyst.close.mock.callCount(), 1);
  assert.equal(lead.close.mock.callCount(), 0);
  pool.close();
});
