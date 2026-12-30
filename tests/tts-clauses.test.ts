import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { FishAudio } from "../server/fish.ts";
import { FishBudget } from "../server/fish-budget.ts";
import { SpeechCache, readLine, voices } from "../server/tts.ts";
import type { VoiceClause } from "../src/broadcast/voice-line.ts";
import { PACKET_BYTES } from "../src/broadcast/live-packet.ts";

const flat = {
  lang: "en",
  speaker: "lead",
  mood: "calm",
  text: "Hold the river now.",
} as const;
const clauses: VoiceClause[] = [
  { text: "Hold the", mood: "tense", cue: "whisper" },
  { text: "river now.", mood: "hype" },
];
const variants: (VoiceClause[] | undefined)[] = [
  undefined,
  clauses,
  [{ ...clauses[0], cue: "urgent" }, clauses[1]],
  [
    { ...clauses[0], text: "Hold" },
    { ...clauses[1], text: "the river now." },
  ],
  [clauses[0], { ...clauses[1], mood: "dry" }],
];

test("readLine derives static copy or verifies supplied copy and preserves clause direction", () => {
  const expected = { ...flat, clauses };
  assert.deepEqual(readLine({ lang: "en", clauses }), expected);
  assert.deepEqual(
    readLine({ ...expected, text: " Hold   the river now. " }),
    expected,
  );
  const three = [
    clauses[0],
    { text: "river", mood: "dry" },
    { text: "now.", mood: "shock" },
  ];
  const line = { ...flat, speaker: "cohost", mood: "tense", clauses: three };
  assert.deepEqual(readLine(line), line);
  for (const invalid of [
    { ...expected, text: "Hold the river later." },
    { ...expected, text: null },
    { ...expected, cue: "fast" },
    { ...expected, clauses: null },
    { ...expected, clauses: [clauses[0]] },
    { ...expected, clauses: [{ ...clauses[0], cue: "unknown" }, clauses[1]] },
    { ...expected, clauses: [clauses[0], { ...clauses[1], voice: "other" }] },
  ])
    assert.equal(readLine(invalid), undefined);
});

function frames(size: number, header: number[], marker: number) {
  const bytes = Buffer.alloc(size * 3, marker);
  for (let offset = 0; offset < bytes.length; offset += size)
    bytes.set(header, offset);
  return bytes;
}

function fixture() {
  const calls: unknown[] = [];
  const edge: string[][] = [];
  const fish = new FishAudio(
    {
      apiKey: "fixture",
      voice: "a".repeat(32),
      model: "s3-pro",
      latency: "normal",
    },
    async () => assert.fail("unexpected HTTP"),
    1000,
    new FishBudget({}),
    () => assert.fail("unexpected socket"),
  );
  fish.request = async (lang, text, _signal, mood, speaker, beats) => {
    const marker = calls.push(["say", text, beats]);
    return {
      voice: fish.label(lang, mood, text, speaker),
      bytes: frames(417, [0xff, 0xfb, 0x90, 0], marker),
    };
  };
  fish.stream = async (_lang, text, _signal, _mood, _speaker, emit, beats) => {
    const marker = calls.push(["live", text, beats]);
    const packet = Buffer.alloc(PACKET_BYTES, marker);
    packet[0] = 0xf8;
    emit(packet, 312);
  };
  const cache = (directory?: string) =>
    new SpeechCache(
      async (voice, text) => {
        edge.push([voice, text]);
        return frames(144, [0xff, 0xf3, 0x64, 0xc4], 99);
      },
      1000,
      12,
      1 << 20,
      fish,
      directory,
    );
  return { calls, edge, cache, fish };
}

for (const method of ["say", "live"] as const) {
  test(
    method +
      " separates static deliveries with identical copy in memory and across restarts",
    async (t) => {
      const directory = await mkdtemp(join(tmpdir(), "tts-clauses-"));
      t.after(() => rm(directory, { recursive: true, force: true }));
      const { cache, calls, edge } = fixture();
      async function check(speech: SpeechCache, index: number) {
        const beats = variants[index];
        const line = beats
          ? { ...flat, clauses: structuredClone(beats) }
          : flat;
        if (method === "say") {
          assert.equal((await speech.say(line)).bytes[4], index + 1);
        } else {
          const markers: number[] = [];
          await speech.live(line, AbortSignal.timeout(3000), {
            start() {},
            packet(bytes) {
              markers.push(bytes[1]);
            },
          });
          assert.deepEqual(markers, [index + 1]);
        }
      }
      const speech = cache(directory);
      for (const index of variants.keys()) await check(speech, index);
      for (const index of variants.keys()) await check(speech, index);
      await speech.flush();
      const restarted = cache(directory);
      for (const index of [...variants.keys()].reverse())
        await check(restarted, index);
      await restarted.flush();
      assert.deepEqual(
        calls,
        variants.map((beats) => [method, flat.text, beats]),
      );
      assert.deepEqual(edge, []);
    },
  );
}

test("Edge-only and Fish failure both deliver exactly the joined plain copy", async (t) => {
  t.mock.method(console, "warn", () => {});
  const { cache, calls, edge, fish } = fixture();
  const line = { ...flat, clauses };
  const speech = cache();
  await speech.say(flat);
  await speech.say(line, true);
  assert.deepEqual(calls, [["say", flat.text, undefined]]);
  assert.deepEqual(edge, [[voices.en, flat.text]]);

  const failure = t.mock.method(fish, "request", async () => {
    throw Error("fixture failure");
  });
  await cache().say(line);
  assert.equal(failure.mock.callCount(), 1);
  assert.deepEqual(edge, [
    [voices.en, flat.text],
    [voices.en, flat.text],
  ]);
});
