import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { build } from "esbuild";

const here = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(here, "../..");

const EXPECTED_ANNOTATIONS = {
  meeting_open_panel: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  meeting_start: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  meeting_stop: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  meeting_status: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  meeting_get: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  meeting_list: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  meeting_search: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  meeting_save_result: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  app_poll_live: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  app_request_permission: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  app_get_meeting: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  app_rename_meeting: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  app_set_participants: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  app_save_meeting_text: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  app_cleanup_audio: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  app_delete_meeting: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  app_set_settings: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  app_setup_runtime: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  app_set_mic_mute: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  app_notes_job: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
};

const HINT_KEYS = ["readOnlyHint", "destructiveHint", "idempotentHint", "openWorldHint"];

function extractText(result) {
  return (result?.content ?? [])
    .filter((part) => part?.type === "text" && typeof part.text === "string")
    .map((part) => part.text)
    .join("\n");
}

async function callOk(client, name, args = {}) {
  const result = await client.callTool({ name, arguments: args });
  assert.notEqual(result.isError, true, `${name} returned unexpected error: ${extractText(result)}`);
  assert.ok(result.structuredContent && typeof result.structuredContent === "object", `${name} missing structuredContent`);
  return result.structuredContent;
}

async function callExpectError(client, name, args = {}) {
  const result = await client.callTool({ name, arguments: args });
  assert.equal(result.isError, true, `${name} expected isError=true, got: ${JSON.stringify(result)}`);
  const text = extractText(result);
  assert.ok(text.trim().length > 0, `${name} error result missing text`);
  return text;
}

async function callExpectSchemaRejection(client, name, args) {
  try {
    const result = await client.callTool({ name, arguments: args });
    assert.equal(result.isError, true, `${name} expected schema rejection, got: ${JSON.stringify(result)}`);
    const text = extractText(result);
    assert.match(text, /(-32602|Invalid arguments|Input validation error)/i);
    return text;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    assert.match(msg, /(-32602|Invalid arguments|Input validation error)/i);
    return msg;
  }
}

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "meeting-notes-mcp-test-"));
const dataDir = path.join(tempRoot, "data");
const pluginRoot = path.join(tempRoot, "plugin");
const socketPath = path.join(dataDir, "run", "recorder.sock");
const tempBundlePath = path.join(tempRoot, "meeting-mcp-server.mjs");

fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(path.join(pluginRoot, "ui"), { recursive: true });
fs.writeFileSync(path.join(pluginRoot, "ui", "app.html"), "<html><body>test</body></html>", "utf8");

let client = null;
const results = [];

async function runCase(name, fn) {
  try {
    await fn();
    results.push({ name, passed: true });
    console.log(`PASS: ${name}`);
  } catch (err) {
    results.push({ name, passed: false, error: err });
    console.error(`FAIL: ${name}\n${err instanceof Error ? err.stack ?? err.message : String(err)}`);
  }
}

try {
  await build({
    entryPoints: [path.join(rootDir, "mcp-server/src/index.ts")],
    bundle: true,
    platform: "node",
    target: ["node22"],
    format: "esm",
    outfile: tempBundlePath,
    banner: {
      js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
    },
  });

  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [
      tempBundlePath,
      `--data-dir=${dataDir}`,
      `--plugin-root=${pluginRoot}`,
      `--socket=${socketPath}`,
    ],
    stderr: "pipe",
  });

  client = new Client({ name: "mcp-tools-test", version: "1.0.0" });
  await client.connect(transport);

  await runCase("1. Tool inventory, 4-hint annotations, and inputSchema contract (tools/list)", async () => {
    const { tools } = await client.listTools();
    const expectedNames = Object.keys(EXPECTED_ANNOTATIONS).sort();
    const actualNames = tools.map((t) => t.name).sort();
    assert.deepEqual(actualNames, expectedNames);

    const problems = [];
    for (const tool of tools) {
      const expected = EXPECTED_ANNOTATIONS[tool.name];
      for (const key of HINT_KEYS) {
        const actual = tool.annotations?.[key];
        if (typeof actual !== "boolean" || actual !== expected[key]) {
          problems.push(`${tool.name}.annotations.${key}: expected ${expected[key]}, got ${JSON.stringify(actual)}`);
        }
      }
      if (
        !tool.inputSchema ||
        tool.inputSchema.type !== "object" ||
        typeof tool.inputSchema.properties !== "object" ||
        tool.inputSchema.properties === null ||
        typeof tool.inputSchema.$schema !== "string"
      ) {
        problems.push(`${tool.name}.inputSchema incomplete: ${JSON.stringify(tool.inputSchema)}`);
      }
    }

    assert.equal(problems.length, 0, `tools/list contract failures (${problems.length}):\n  - ${problems.join("\n  - ")}`);
  });

  await runCase("2. Zod oversized-array short-circuit & MCP maxToolInputElements boundary", async () => {
    const problems = [];

    const { z } = await import("zod");
    const parsed = z.array(z.string().max(100)).max(100).safeParse(Array.from({ length: 2000 }, () => 123));
    if (parsed.success) {
      problems.push("zod safeParse unexpectedly succeeded for 2000 invalid elements");
    } else if (parsed.error.issues.length !== 1) {
      problems.push(`zod GHSA-mrhx-c7xc-m3w5: expected 1 issue for 2000 invalid items, got ${parsed.error.issues.length}`);
    }

    const oversizedParticipants = Array.from({ length: 1500 }, (_, i) => `p${i}`);
    try {
      const res = await client.callTool({
        name: "app_set_participants",
        arguments: { meetingId: "20261203_100000_test01", participants: oversizedParticipants },
      });
      const text = extractText(res);
      if (res.isError !== true || !/maximum of 1000 elements/i.test(text)) {
        problems.push(`MCP maxToolInputElements boundary: expected 'maximum of 1000 elements' rejection, got: ${JSON.stringify(res)}`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!/maximum of 1000 elements/i.test(msg)) {
        problems.push(`MCP maxToolInputElements boundary: expected 'maximum of 1000 elements' error, got: ${msg}`);
      }
    }

    assert.equal(problems.length, 0, `Oversized input boundary failures (${problems.length}):\n  - ${problems.join("\n  - ")}`);
  });

  await runCase("3. End-to-end disk-backed MCP tool lifecycle (14 tools)", async () => {
    const meetingId = "20261203_100000_test01";
    const meetingDir = path.join(dataDir, "meetings", meetingId);
    fs.mkdirSync(path.join(meetingDir, "chunks"), { recursive: true });
    const audioBytes = Buffer.from("dummy-m4a-audio-bytes-001", "utf8");
    fs.writeFileSync(path.join(meetingDir, "chunks", "chunk_001.m4a"), audioBytes);
    fs.writeFileSync(
      path.join(meetingDir, "manifest.json"),
      JSON.stringify(
        {
          schemaVersion: 1,
          id: meetingId,
          title: "Architecture Kickoff",
          mode: "mic",
          appTarget: "mic_only",
          status: "recorded",
          createdAt: "2026-12-03T10:00:00Z",
          endedAt: "2026-12-03T10:01:00Z",
          totalDurationSec: 60,
          chunks: [
            {
              index: 0,
              id: "chunk_001",
              audioPath: "chunks/chunk_001.m4a",
              audioRangeSec: [0, 60],
              responsibleRangeSec: [0, 60],
              durationSec: 60,
              byteSize: audioBytes.byteLength,
              committedAt: "2026-12-03T10:01:00Z",
            },
          ],
          gaps: [],
          audioCleaned: false,
        },
        null,
        2,
      ),
      "utf8",
    );

    const panel = await callOk(client, "meeting_open_panel", { view: "history", meetingId });
    assert.equal(panel.requestedView, "history");
    assert.equal(panel.requestedMeetingId, meetingId);
    assert.equal(panel.totalMeetings, 1);
    assert.equal(panel.snapshot, null);

    const list1 = await callOk(client, "meeting_list", { limit: 10, offset: 0 });
    assert.equal(list1.total, 1);
    assert.equal(list1.items[0].id, meetingId);
    assert.equal(list1.items[0].missingChunkCount, 1);

    const got = await callOk(client, "meeting_get", { meetingId });
    assert.equal(got.manifest.id, meetingId);
    assert.equal(got.totalChunks, 1);
    assert.deepEqual(got.missingChunkIds, ["chunk_001"]);
    assert.equal(got.chunks[0].fileExists, true);

    const saveChunk = await callOk(client, "meeting_save_result", {
      meetingId,
      kind: "chunk_transcript",
      chunkId: "chunk_001",
      content: "[00:05] Alice: Initial chunk transcript.",
    });
    assert.equal(saveChunk.kind, "chunk_transcript");
    assert.equal(saveChunk.chunkId, "chunk_001");
    assert.equal(fs.existsSync(saveChunk.savedPath), true);

    const saveFull = await callOk(client, "meeting_save_result", {
      meetingId,
      kind: "full_transcript",
      content: "[00:05] Alice: Initial full transcript with KeywordAlpha.",
    });
    assert.equal(saveFull.kind, "full_transcript");
    assert.match(fs.readFileSync(path.join(meetingDir, "transcript.md"), "utf8"), /KeywordAlpha/);

    const saveNotes = await callOk(client, "meeting_save_result", {
      meetingId,
      kind: "notes",
      content: "# Architecture Kickoff\n\n- KeywordBeta decided",
    });
    assert.equal(saveNotes.kind, "notes");
    assert.match(fs.readFileSync(path.join(meetingDir, "notes.md"), "utf8"), /KeywordBeta/);

    const saveBundle = await callOk(client, "meeting_save_result", {
      meetingId,
      kind: "bundle",
      chunkId: "chunk_001",
      chunkTranscript: "[00:05] Alice: Bundled chunk transcript.",
      fullTranscript: "[00:05] Alice: Bundled full transcript with MisspelledName and KeywordAlpha.",
      notes: "# Bundled Notes\n\nOwner: MisspelledName\nDecision: KeywordBeta",
      title: "Architecture Kickoff v2",
    });
    assert.equal(saveBundle.kind, "bundle");
    assert.equal(fs.existsSync(saveBundle.savedPaths.chunkTranscriptPath), true);
    assert.equal(fs.existsSync(saveBundle.savedPaths.transcriptPath), true);
    assert.equal(fs.existsSync(saveBundle.savedPaths.notesPath), true);

    const searchNotes = await callOk(client, "meeting_search", { query: "KeywordBeta" });
    assert.equal(searchNotes.hits.length, 1);
    assert.equal(searchNotes.hits[0].id, meetingId);
    assert.ok(searchNotes.hits[0].matchedIn.includes("notes"));

    const view1 = await callOk(client, "app_get_meeting", { meetingId });
    assert.equal(view1.manifest.title, "Architecture Kickoff v2");
    assert.deepEqual(view1.transcribedChunkIds, ["chunk_001"]);
    assert.deepEqual(view1.missingChunkIds, []);
    assert.match(view1.transcript, /MisspelledName/);

    const renamed = await callOk(client, "app_rename_meeting", { meetingId, title: "Renamed Kickoff" });
    assert.equal(renamed.manifest.title, "Renamed Kickoff");

    const partRes = await callOk(client, "app_set_participants", {
      meetingId,
      participants: ["Alice", "Bob", "Alice"],
    });
    assert.deepEqual(partRes.participants, ["Alice", "Bob"]);
    assert.deepEqual(partRes.rememberedParticipants, ["Alice", "Bob"]);

    const editRes = await callOk(client, "app_save_meeting_text", {
      meetingId,
      kind: "notes",
      content: "# Bundled Notes\n\nOwner: CorrectedName\nDecision: KeywordBeta",
      syncReplacements: [{ find: "MisspelledName", replace: "CorrectedName" }],
    });
    assert.equal(editRes.kind, "notes");
    assert.equal(editRes.siblingReplacementsCount, 1);
    const updatedTranscript = fs.readFileSync(path.join(meetingDir, "transcript.md"), "utf8");
    assert.match(updatedTranscript, /CorrectedName/);
    assert.doesNotMatch(updatedTranscript, /MisspelledName/);

    const claimed = await callOk(client, "app_notes_job", {
      action: "claim",
      meetingId,
      clientJobId: "job_001",
    });
    assert.equal(claimed.claimed, true);
    assert.equal(claimed.job.clientJobId, "job_001");

    const contested = await callOk(client, "app_notes_job", {
      action: "claim",
      meetingId,
      clientJobId: "job_002",
    });
    assert.equal(contested.claimed, false);

    const released = await callOk(client, "app_notes_job", {
      action: "release",
      meetingId,
      clientJobId: "job_001",
    });
    assert.equal(released.released, true);

    const settingsRes = await callOk(client, "app_set_settings", {
      audioRetentionPolicy: "after_notes",
      uiLanguage: "zh",
    });
    assert.equal(settingsRes.settings.audioRetentionPolicy, "after_notes");
    assert.equal(settingsRes.settings.uiLanguage, "zh");

    const pollRes = await callOk(client, "app_poll_live", {
      autoLaunch: false,
      selectedMeetingId: meetingId,
    });
    assert.equal(pollRes.daemonRunning, false);
    assert.equal(pollRes.daemonError, null);
    assert.equal(pollRes.totalMeetings, 1);
    assert.equal(pollRes.selectedMeeting.summary.id, meetingId);

    const cleaned = await callOk(client, "app_cleanup_audio", { meetingId });
    assert.equal(cleaned.meetingId, meetingId);
    assert.equal(cleaned.freedBytes, audioBytes.byteLength);
    assert.equal(fs.existsSync(path.join(meetingDir, "chunks", "chunk_001.m4a")), false);
    assert.match(fs.readFileSync(path.join(meetingDir, "notes.md"), "utf8"), /CorrectedName/);

    const deleted = await callOk(client, "app_delete_meeting", { meetingId });
    assert.equal(deleted.deleted, true);
    assert.equal(fs.existsSync(meetingDir), false);

    const list2 = await callOk(client, "meeting_list", { limit: 10, offset: 0 });
    assert.equal(list2.total, 0);
    assert.deepEqual(list2.items, []);
  });

  await runCase("4. Isolated daemon/runtime tool error handling & schema validation (6 tools)", async () => {
    await callExpectError(client, "meeting_start", { mode: "mic", title: "Should fail cleanly" });
    await callExpectError(client, "meeting_stop", {});
    await callExpectError(client, "meeting_status", {});
    await callExpectError(client, "app_request_permission", { kind: "mic", openSettings: false });
    await callExpectError(client, "app_set_mic_mute", { muted: true });
    await callExpectError(client, "app_setup_runtime", {});

    await callExpectSchemaRejection(client, "meeting_start", { mode: "invalid" });
    await callExpectSchemaRejection(client, "app_set_mic_mute", { muted: "yes" });
    await callExpectSchemaRejection(client, "app_request_permission", { kind: "camera" });

    const listAfter = await callOk(client, "meeting_list", { limit: 10, offset: 0 });
    assert.equal(listAfter.total, 0);
  });
} finally {
  if (client) {
    await client.close().catch(() => {});
  }
  fs.rmSync(tempRoot, { recursive: true, force: true });
}

const failed = results.filter((r) => !r.passed);
console.log(`\nSummary: ${results.length - failed.length}/${results.length} passed, ${failed.length} failed.`);
if (failed.length > 0) {
  process.exit(1);
}
