import test from "node:test";
import assert from "node:assert/strict";
import { makeDeck, shuffle, cardPoints, newGame, playCard, scoreCapture, publicGameState, nextRound } from "../src/game.js";

test("deck has exactly 54 unique cards, including two distinct jokers", () => {
  const deck = makeDeck();
  assert.equal(deck.length, 54);
  assert.equal(new Set(deck.map(card => card.id)).size, 54);
  assert.equal(deck.filter(card => card.rank === "JOKER").length, 2);
});

test("Fisher-Yates shuffle preserves every card exactly once", () => {
  const deck = makeDeck();
  const shuffled = shuffle(deck, max => max - 1);
  assert.equal(shuffled.length, 54);
  assert.deepEqual(new Set(shuffled.map(card => card.id)), new Set(deck.map(card => card.id)));
  assert.notEqual(shuffled, deck);
});

test("shuffle rejects an invalid random source", () => {
  assert.throws(() => shuffle([1, 2, 3], () => 9));
});

test("special card scoring follows the agreed values", () => {
  assert.equal(cardPoints({ rank: "10", suit: "♦" }), 3);
  assert.equal(cardPoints({ rank: "2", suit: "♣" }), 2);
  assert.equal(cardPoints({ rank: "A", suit: "♠" }), 1);
  assert.equal(cardPoints({ rank: "J", suit: "♥" }), 1);
  assert.equal(cardPoints({ rank: "JOKER", suit: "★" }), 10);
  assert.equal(scoreCapture([], true), 10);
  assert.equal(scoreCapture([], true, true), 100);
  assert.equal(scoreCapture([], false, false, true), 3);
});

test("new game deals six table cards and four cards to each player without duplicates", () => {
  for (const count of [2, 3, 4]) {
    const game = newGame(Array.from({ length: count }, (_, i) => "Player " + i));
    const all = [
      ...game.table,
      ...game.deck,
      ...game.players.flatMap(player => player.hand)
    ];
    assert.equal(all.length, 54);
    assert.equal(new Set(all.map(card => card.id)).size, 54);
    assert.equal(game.table.length, 6);
    assert.ok(game.players.every(player => player.hand.length === 4));
    assert.equal(game.turn, 1);
  }
});

test("four-player teams are opposite seats", () => {
  const game = newGame(["A", "B", "C", "D"]);
  assert.deepEqual(game.teams, [[0, 2], [1, 3]]);
});

test("matching captures the whole pile and the played card", () => {
  const game = {
    status: "playing", turn: 0, players: [
      { id: 0, hand: [{ id: "7♠", rank: "7", suit: "♠" }], captured: [], score: 0 },
      { id: 1, hand: [{ id: "3♣", rank: "3", suit: "♣" }], captured: [], score: 0 }
    ],
    table: [{ id: "7♥", rank: "7", suit: "♥" }], deck: [], teams: [[0], [1]],
    lastTaker: null, lastPlayer: null, history: [], target: 100, dealerIndex: 0, round: 1
  };
  playCard(game, 0, "7♠");
  assert.equal(game.table.length, 0);
  assert.equal(game.players[0].captured.length, 2);
  assert.equal(game.players[0].score, 10);
  assert.equal(game.lastTaker, 0);
});

test("a jack takes the pile; a joker only matches another joker", () => {
  const base = () => ({
    status: "playing", turn: 0, players: [
      { id: 0, hand: [{ id: "J♥", rank: "J", suit: "♥" }], captured: [], score: 0 },
      { id: 1, hand: [{ id: "3♣", rank: "3", suit: "♣" }], captured: [], score: 0 }
    ],
    table: [{ id: "4♣", rank: "4", suit: "♣" }], deck: [], teams: [[0], [1]],
    lastTaker: null, lastPlayer: null, history: [], target: 100, dealerIndex: 0, round: 1
  });
  const jackGame = base();
  playCard(jackGame, 0, "J♥");
  assert.equal(jackGame.table.length, 0);
  assert.equal(jackGame.players[0].captured.length, 2);

  const jokerGame = base();
  jokerGame.players[0].hand = [{ id: "JOKER-1", rank: "JOKER", suit: "★" }];
  playCard(jokerGame, 0, "JOKER-1");
  assert.equal(jokerGame.table.length, 2);
  assert.equal(jokerGame.players[0].captured.length, 0);
});

test("basra applies only when a single matching card is on the table", () => {
  const make = table => ({
    status: "playing", turn: 0, players: [
      { id: 0, hand: [{ id: "9♠", rank: "9", suit: "♠" }], captured: [], score: 0 },
      { id: 1, hand: [], captured: [], score: 0 }
    ],
    table, deck: [], teams: [[0], [1]], lastTaker: null, lastPlayer: null,
    history: [], target: 100, dealerIndex: 0, round: 1
  });
  const single = make([{ id: "9♥", rank: "9", suit: "♥" }]);
  playCard(single, 0, "9♠");
  assert.equal(single.history[0].basra, true);
  assert.equal(single.players[0].score, 10);

  const pile = make([
    { id: "2♣", rank: "2", suit: "♣" },
    { id: "9♥", rank: "9", suit: "♥" }
  ]);
  playCard(pile, 0, "9♠");
  assert.equal(pile.history[0].basra, false);
  assert.equal(pile.players[0].score, 2);
});

test("public state hides other hands and the remaining deck", () => {
  const game = newGame(["A", "B"]);
  const view = publicGameState(game, 0);
  assert.equal(view.players[0].hand.every(card => !card.hidden), true);
  assert.equal(view.players[1].hand.every(card => card.hidden), true);
  assert.equal(view.deck, undefined);
});

test("cards remain unique through every deal until the round ends", () => {
  const game = newGame(["A", "B"]);
  let moves = 0;
  while (game.status === "playing" && moves < 60) {
    const player = game.players[game.turn];
    playCard(game, player.id, player.hand[0].id);
    const all = [
      ...game.deck,
      ...game.table,
      ...game.unclaimedTable,
      ...game.players.flatMap(item => [...item.hand, ...item.captured])
    ];
    assert.equal(all.length, 54);
    assert.equal(new Set(all.map(card => card.id)).size, 54);
    moves++;
  }
  assert.equal(game.status, "finished");
  assert.ok(moves > 8);
  assert.equal(game.result.breakdown.length, 2);
  assert.ok(game.result.breakdown.every(item => item.cards >= 0 && item.basra >= 0 && item.makhar >= 0));
});

test("next round rotates dealer and starts with the recipient", () => {
  let game = newGame(["A", "B", "C", "D"], 200, 0);
  game.status = "finished";
  game.result = { type: "round", winner: null };
  game.players[0].score = 12;
  const following = nextRound(game);
  assert.equal(following.round, 2);
  assert.equal(following.dealerIndex, 1);
  assert.equal(following.turn, 2);
  assert.equal(following.players[0].score, 12);
});
