import test from "node:test";
import assert from "node:assert/strict";
import { GameRoom } from "../src/room.js";

function makeContext() {
  const values = new Map();
  return {
    storage: {
      async get(key) { return values.get(key); },
      async put(key, value) { values.set(key, structuredClone(value)); },
      async delete(key) { return values.delete(key); }
    }
  };
}

function post(url, body) {
  return new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
}

test("room creation, joining, persistence and private hands work", async () => {
  const ctx = makeContext();
  const room = new GameRoom(ctx, {});
  const createdResponse = await room.fetch(post("https://game.test/room/ABC234", {
    action: "create", name: "أحمد", playerCount: 2, target: 100
  }));
  assert.equal(createdResponse.status, 200);
  const created = await createdResponse.json();
  assert.equal(created.roomId, "ABC234");
  assert.equal(created.playerId, 0);
  assert.ok(created.token);

  const joinedResponse = await room.fetch(post("https://game.test/room/ABC234", {
    action: "join", name: "خالد"
  }));
  assert.equal(joinedResponse.status, 200);
  const joined = await joinedResponse.json();
  assert.equal(joined.status, "playing");
  assert.equal(joined.playerId, 1);

  const restored = new GameRoom(ctx, {});
  const stateResponse = await restored.fetch(new Request(
    `https://game.test/room/ABC234/state?playerId=0&token=${created.token}`
  ));
  assert.equal(stateResponse.status, 200);
  const state = await stateResponse.json();
  assert.equal(state.status, "playing");
  assert.equal(state.game.players[0].hand.every(card => !card.hidden), true);
  assert.equal(state.game.players[1].hand.every(card => card.hidden), true);
  assert.equal(state.game.deck, undefined);
});

test("room rejects invalid player tokens and extra players", async () => {
  const ctx = makeContext();
  const room = new GameRoom(ctx, {});
  await room.fetch(post("https://game.test/room/ROOM99", {
    action: "create", name: "أ", playerCount: 2, target: 100
  }));
  await room.fetch(post("https://game.test/room/ROOM99", { action: "join", name: "ب" }));

  const invalid = await room.fetch(new Request(
    "https://game.test/room/ROOM99/state?playerId=0&token=wrong"
  ));
  assert.equal(invalid.status, 401);

  const extra = await room.fetch(post("https://game.test/room/ROOM99", {
    action: "join", name: "ج"
  }));
  assert.equal(extra.status, 409);
});


test("spectators can join a live room with a read-only authenticated view", async () => {
  const ctx = makeContext();
  const room = new GameRoom(ctx, {});
  const created = await (await room.fetch(post("https://game.test/room/WATCH1", {
    action: "create", name: "أحمد", playerCount: 2, target: 100
  }))).json();
  await room.fetch(post("https://game.test/room/WATCH1", { action: "join", name: "خالد" }));
  const watched = await room.fetch(post("https://game.test/room/WATCH1", { action: "watch" }));
  assert.equal(watched.status, 200);
  const spectator = await watched.json();
  const stateResponse = await room.fetch(new Request(
    `https://game.test/room/WATCH1/state?playerId=${encodeURIComponent(spectator.playerId)}&token=${spectator.token}`
  ));
  const state = await stateResponse.json();
  assert.equal(state.viewerRole, "spectator");
  assert.equal(state.game.players.every(player => player.hand.every(card => card.hidden)), true);
  assert.equal(state.spectatorCount, 1);
});
