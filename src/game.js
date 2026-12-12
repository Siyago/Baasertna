export const SUITS = ["♦", "♥", "♣", "♠"];
export const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];

export function makeDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) deck.push({ rank, suit, id: rank + suit });
  }
  deck.push(
    { rank: "JOKER", suit: "★", id: "JOKER-1" },
    { rank: "JOKER", suit: "★", id: "JOKER-2" }
  );
  return deck;
}

// Uses cryptographically secure random bytes and rejection sampling to avoid modulo bias.
function secureIndex(maxExclusive) {
  if (!globalThis.crypto?.getRandomValues) throw new Error("مصدر العشوائية الآمن غير متاح");
  const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
  const value = new Uint32Array(1);
  do {
    globalThis.crypto.getRandomValues(value);
  } while (value[0] >= limit);
  return value[0] % maxExclusive;
}

export function shuffle(cards, randomIndex = secureIndex) {
  const result = [...cards];
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    if (!Number.isInteger(j) || j < 0 || j > i) throw new Error("مصدر الخلط أعاد قيمة غير صالحة");
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function cardPoints(card) {
  if (card.rank === "JOKER") return 10;
  if (card.rank === "A" || card.rank === "J") return 1;
  if (card.rank === "10" && card.suit === "♦") return 3;
  if (card.rank === "2" && card.suit === "♣") return 2;
  return 0;
}

export function scoreCapture(cards, basra = false, jokerBasra = false, makhar = false) {
  return cards.reduce((total, card) => total + cardPoints(card), 0)
    + (basra ? (jokerBasra ? 100 : 10) : 0)
    + (makhar ? 3 : 0);
}

function makePlayers(names, teams, previousScores = []) {
  return names.map((name, id) => ({
    id,
    name,
    hand: [],
    captured: [],
    score: previousScores[id] || 0,
    team: teams.findIndex(team => team.includes(id))
  }));
}

export function newGame(playerNames, target = 100, dealerIndex = 0, previousScores = [], round = 1) {
  if (![2, 3, 4].includes(playerNames.length)) throw new Error("عدد اللاعبين يجب أن يكون 2 أو 3 أو 4");
  if (!playerNames.every(name => typeof name === "string" && name.trim())) throw new Error("أسماء اللاعبين مطلوبة");
  if (![100, 200, 300, 400, 500].includes(Number(target))) throw new Error("هدف التحدي غير صالح");
  const teams = playerNames.length === 4 ? [[0, 2], [1, 3]] : playerNames.map((_, index) => [index]);
  const deck = shuffle(makeDeck());
  const players = makePlayers(playerNames, teams, previousScores);
  const table = deck.splice(0, 6);
  table.slice(0, 5).forEach(card => { card.concealed = true; });
  for (const player of players) player.hand = deck.splice(0, 4);
  const dealer = ((dealerIndex % players.length) + players.length) % players.length;
  return {
    players, teams, deck, table, turn: (dealer + 1) % players.length,
    dealerIndex: dealer, lastTaker: null, lastPlayer: null,
    target: Number(target), round, history: [], status: "playing",
    result: null, unclaimedTable: [], roundStartingScores: players.map(player => player.score)
  };
}

function finishRound(game) {
  if (game.table.length && game.lastTaker !== null) {
    const remaining = game.table.splice(0);
    const taker = game.players[game.lastTaker];
    taker.captured.push(...remaining);
    taker.score += scoreCapture(remaining, false, false, true);
  } else if (game.table.length) {
    // No player captured during the round; retain these cards explicitly rather than silently losing them.
    game.unclaimedTable = game.table.splice(0);
  }

  const breakdown = game.players.map(player => {
    const cards = player.captured.reduce((sum, card) => sum + cardPoints(card), 0);
    const basra = game.history.filter(move => move.playerId === player.id && move.basra).reduce((sum, move) => sum + (move.jokerBasra ? 100 : 10), 0);
    const roundScore = player.score - (game.roundStartingScores?.[player.id] || 0);
    return { playerId: player.id, cards, basra, makhar: Math.max(0, roundScore - cards - basra) };
  });
  const totals = game.teams.map(team => team.reduce((sum, id) => sum + game.players[id].score, 0));
  const winnerTeam = totals.findIndex(total => total >= game.target);
  const winnerPlayer = game.teams.length === game.players.length
    ? game.players.findIndex(player => player.score >= game.target)
    : -1;
  game.status = "finished";
  game.result = winnerTeam >= 0
    ? { type: game.players.length === 4 ? "team" : "player", winner: game.players.length === 4 ? winnerTeam : game.teams[winnerTeam][0], totals, breakdown }
    : winnerPlayer >= 0
      ? { type: "player", winner: winnerPlayer, totals, breakdown }
      : { type: "round", winner: null, totals, breakdown };
}

export function playCard(game, playerId, cardId) {
  if (game.status !== "playing") throw new Error("الجولة غير نشطة");
  const player = game.players[game.turn];
  if (!player || player.id !== playerId) throw new Error("ليس دور هذا اللاعب");
  const handIndex = player.hand.findIndex(card => card.id === cardId);
  if (handIndex < 0) throw new Error("الورقة غير موجودة بيد اللاعب");

  const [played] = player.hand.splice(handIndex, 1);
  const previousTable = [...game.table];
  const top = previousTable.at(-1);
  const matches = Boolean(top && played.rank === top.rank);
  let captured = [];

  if (previousTable.length && (played.rank === "J" || matches)) {
    captured = [...previousTable, played];
    game.table = [];
  } else {
    game.table.push(played);
  }

  const basra = matches && previousTable.length === 1;
  const jokerBasra = basra && top.rank === "JOKER";
  if (captured.length) {
    player.captured.push(...captured);
    player.score += scoreCapture(captured, basra, jokerBasra);
    game.lastTaker = player.id;
  }

  game.lastPlayer = player.id;
  game.history.push({
    playerId, card: played, captured: captured.length,
    basra, jokerBasra, tableCountBefore: previousTable.length
  });
  game.turn = (game.turn + 1) % game.players.length;

  if (game.players.every(current => current.hand.length === 0)) {
    if (game.deck.length) {
      for (const current of game.players) current.hand = game.deck.splice(0, 4);
    } else {
      finishRound(game);
    }
  }
  return game;
}

export function nextRound(game) {
  if (game.status !== "finished") throw new Error("لا يمكن بدء جولة جديدة قبل انتهاء الحالية");
  if (game.result?.winner !== null) throw new Error("انتهى التحدي بالفعل");
  const nextDealer = (game.dealerIndex + 1) % game.players.length;
  return newGame(
    game.players.map(player => player.name),
    game.target,
    nextDealer,
    game.players.map(player => player.score),
    game.round + 1
  );
}

export function publicGameState(game, viewerId) {
  return {
    ...game,
    deck: undefined,
    players: game.players.map(player => ({
      ...player,
      hand: player.id === viewerId ? player.hand : player.hand.map(() => ({ hidden: true }))
    })),
    table: game.table.length ? (() => {
      const visible = game.table.filter(card => !card.concealed);
      const shown = visible.slice(-7).map(({ concealed, ...card }) => card);
      return [{ hiddenCount: game.table.length - visible.length + Math.max(0, visible.length - 7) }, ...shown];
    })() : [],
    unclaimedTable: game.unclaimedTable.length
  };
}
