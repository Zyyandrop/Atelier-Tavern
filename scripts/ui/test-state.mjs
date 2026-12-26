// The flow of a chat, through the state layer alone.
import assert from "node:assert/strict";
import { offline, openAtelier } from "./kit.mjs";

const { page, state, until, call, errors, close } = await openAtelier({ size: "laptop" });
await offline(page);
const lastId = () => state("s.messages.at(-1).id");
const roles = () => state("s.messages.map(m => m.role[0]).join('')");
try {
  await call("sessions", "openSession", "s-fox");
  assert.equal(await roles(), "auaua");
  await call("autopilot", "sendFromPlayer", "我扶住相框。");
  assert.equal(await roles(), "auauaua");
  await call("generation", "regenerate", await lastId());
  assert.deepEqual(await state("[s.messages.at(-1).swipes.length, s.messages.at(-1).activeSwipeIndex]"), [2, 1]);
  const before = await state("s.messages.at(-1).swipes[1].content.length");
  await call("generation", "continueReply", await lastId());
  assert.ok((await state("s.messages.at(-1).swipes[1].content.length")) > before, "continuing makes the reply longer");
  assert.equal(await roles(), "auauaua");

  // A drafted line goes into the field, without the choices of a reply
  await call("generation", "draftLine");
  assert.match(await state("s.composer"), /灯塔/);
  await call("autopilot", "typeInComposer", "");

  // The autopilot: each move, until its rounds are used up
  const play = async (move, expected) => {
    await call("autopilot", "saveAutopilot", { move, maxRounds: 1, delaySeconds: 1 });
    await call("autopilot", "setAutopilot", true);
    await until("s.autopilot.phase === 'paused'");
    assert.equal(await state("s.autopilot.pausedFor"), "rounds");
    assert.ok((await roles()).endsWith(expected), `${move}: ${await roles()}`);
    await call("autopilot", "setAutopilot", false);
  };
  await play("choose", "aua");
  await play("continue", "uaa");
  await play("write", "aaua");

  // Typing calls it off. Stopping keeps what is written
  await call("autopilot", "saveAutopilot", { move: "continue", maxRounds: 3, delaySeconds: 1 });
  await call("autopilot", "setAutopilot", true);
  await call("autopilot", "typeInComposer", "等");
  assert.deepEqual(await state("[s.autopilot.phase, s.autopilot.pausedFor]"), ["paused", "typing"]);
  await call("autopilot", "typeInComposer", "");
  await call("autopilot", "resumeAutopilot");
  await until("s.stream && s.stream.text.length > 10");
  await call("autopilot", "stopFromPlayer");
  await until("!s.stream");
  assert.equal(await state("s.autopilot.pausedFor"), "player");
  assert.ok((await state("s.messages.at(-1).swipes[0].content.length")) >= 10);

  // Saves and branches
  const count = await state("s.messages.length");
  await call("sessions", "saveCheckpoint", "雨夜");
  await call("messages", "deleteMessage", await lastId());
  await call("sessions", "loadCheckpoint", await state("s.sessions.find(x => x.id === 's-fox').checkpoints[0].id"));
  assert.equal(await state("s.messages.length"), count);
  await call("sessions", "branchFromMessage", await state("s.messages[2].id"));
  assert.equal(await state("s.messages.length"), 3);

  // An error and an empty reply are told, and the player's line stays
  await call("sessions", "openSession", "s-bear");
  await call("autopilot", "sendFromPlayer", "出错误给我看");
  assert.match(await state("s.generationError.message"), /429/);
  await call("messages", "deleteMessage", await lastId());
  await call("autopilot", "sendFromPlayer", "空");
  assert.ok(await state("s.generationError.message"));

  // Another chat opened while a reply is written: the reply lands where it belongs
  await call("messages", "deleteMessage", await lastId());
  call("autopilot", "sendFromPlayer", "继续").catch(() => {});
  await until("s.stream && s.stream.text.length > 5");
  await call("sessions", "openSession", "s-group");
  assert.equal(await state("s.messages.length"), 3);
  await until("!s.stream");
  assert.equal(await state("s.activeSessionId"), "s-group");
  await call("sessions", "openSession", "s-bear");
  assert.equal(await roles(), "aua");

  // In a group the next one speaks
  await call("sessions", "openSession", "s-group");
  await call("autopilot", "sendFromPlayer", "“往外退？”");
  assert.equal(await state("s.messages.at(-1).speakerName"), "守灯的老狼");
  assert.deepEqual(errors, []);
} finally {
  await close();
}
