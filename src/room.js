import { newGame, playCard, nextRound, publicGameState } from "./game.js";

const json = (data, status = 200) => Response.json(data, { status });

export class GameRoom {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.room = null;
    this.sockets = new Map();
  }

  async load() {
    if (this.room === null) this.room = await this.ctx.storage.get("room") || false;
    if (this.room === false) this.room = null;
  }

  async save() {
    if (this.room) await this.ctx.storage.put("room", this.room);
  }

  async fetch(request) {
    await this.load();
    const url = new URL(request.url);
    this.roomId = url.pathname.split("/")[2] || "";

    if (request.headers.get("Upgrade") === "websocket") {
      return this.connect(url);
    }

    if (request.method === "POST") {
      let body;
      try { body = await request.json(); }
      catch { return json({ error: "بيانات الطلب غير صالحة" }, 400); }
      if (body.action === "create") return this.createRoom(body);
      if (body.action === "join") return this.joinRoom(body);
      if (body.action === "watch") return this.joinSpectator(body);
      return json({ error: "الطلب غير معروف" }, 400);
    }

    if (request.method === "GET" && url.pathname.endsWith("/state")) {
      const player = this.authenticate(url.searchParams.get("playerId"), url.searchParams.get("token"));
      if (!player) return json({ error: "بيانات الدخول غير صحيحة" }, 401);
      return json(this.viewFor(player.id));
    }

    return json({ ok: true, service: "Baasertna room", status: this.room?.status || "empty" });
  }

  async createRoom({ name, playerCount, target, avatar }) {
    if (this.room) return json({ error: "رمز الغرفة مستخدم، اختر رمزًا آخر" }, 409);
    const cleanName = this.cleanName(name);
    const count = Number(playerCount);
    const points = Number(target);
    if (!cleanName) return json({ error: "اكتب اسم اللاعب" }, 400);
    if (![2, 3, 4].includes(count)) return json({ error: "عدد اللاعبين غير صالح" }, 400);
    if (![100, 200, 300, 400, 500].includes(points)) return json({ error: "هدف التحدي غير صالح" }, 400);

    const player = this.makePlayer(0, cleanName, avatar);
    this.room = {
      status: "lobby",
      playerCount: count,
      target: points,
      players: [player],
      game: null,
      reactions: [],
      stats: {},
      spectators: []
    };
    await this.save();
    return json({ roomId: this.roomId, playerId: player.id, token: player.token, status: "lobby" });
  }

  async joinRoom({ name, avatar }) {
    if (!this.room) return json({ error: "الغرفة غير موجودة" }, 404);
    if (this.room.status !== "lobby") return json({ error: "اللعبة بدأت، لا يمكن الانضمام الآن" }, 409);
    if (this.room.players.length >= this.room.playerCount) return json({ error: "الغرفة مكتملة" }, 409);
    const cleanName = this.cleanName(name);
    if (!cleanName) return json({ error: "اكتب اسم اللاعب" }, 400);
    if (this.room.players.some(player => player.name.toLocaleLowerCase() === cleanName.toLocaleLowerCase())) {
      return json({ error: "هذا الاسم مستخدم في الغرفة" }, 409);
    }

    const player = this.makePlayer(this.room.players.length, cleanName, avatar);
    this.room.players.push(player);
    if (this.room.players.length === this.room.playerCount) {
      this.room.game = newGame(
        this.room.players.map(item => item.name),
        this.room.target,
        0
      );
      this.room.status = "playing";
    }
    await this.save();
    this.broadcast();
    return json({
      roomId: this.roomId,
      playerId: player.id,
      token: player.token,
      status: this.room.status,
      players: this.room.players.map(({ id, name }) => ({ id, name }))
    });
  }

  async joinSpectator() {
    if (!this.room) return json({ error: "الغرفة غير موجودة" }, 404);
    this.room.spectators ||= [];
    const spectator = { id: "s-" + crypto.randomUUID(), name: "متفرج", token: crypto.randomUUID() };
    this.room.spectators.push(spectator);
    await this.save();
    return json({ roomId: this.roomId, playerId: spectator.id, token: spectator.token, status: this.room.status, role: "spectator" });
  }

  cleanName(value) {
    return typeof value === "string" ? value.trim().replace(/[<>]/g, "").slice(0, 18) : "";
  }

  makePlayer(id, name, avatar = "♠") {
    const allowed = ["♠", "♥", "♦", "♣", "👑", "🃏", "🐪", "⭐"];
    return { id, name, avatar: allowed.includes(avatar) ? avatar : "♠", token: crypto.randomUUID() };
  }

  authenticate(playerId, token) {
    if (!this.room || typeof token !== "string") return null;
    if (/^[0-3]$/.test(String(playerId))) return this.room.players.find(player => player.id === Number(playerId) && player.token === token) || null;
    return (this.room.spectators || []).find(item => item.id === playerId && item.token === token) || null;
  }

  viewFor(playerId) {
    if (!this.room) return { status: "empty" };
    return {
      status: this.room.status,
      viewerRole: typeof playerId === "string" ? "spectator" : "player",
      spectatorCount: (this.room.spectators || []).length,
      playerCount: this.room.playerCount,
      target: this.room.target,
      players: this.room.players.map(({ id, name, bot, avatar }) => ({ id, name, bot: Boolean(bot), avatar: avatar || "♠", stats: this.room.stats?.[id] || { wins: 0, basras: 0, captures: 0 } })),
      reactions: (this.room.reactions || []).slice(-4),
      game: this.room.game ? publicGameState(this.room.game, playerId) : null
    };
  }

  async connect(url) {
    const player = this.authenticate(url.searchParams.get("playerId"), url.searchParams.get("token"));
    if (!player) return json({ error: "بيانات الدخول غير صحيحة" }, 401);
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();
    this.sockets.set(server, player.id);
    server.addEventListener("message", event => this.onMessage(server, event.data));
    server.addEventListener("close", () => this.sockets.delete(server));
    server.addEventListener("error", () => this.sockets.delete(server));
    server.send(JSON.stringify({ type: "STATE", state: this.viewFor(player.id) }));
    return new Response(null, { status: 101, webSocket: client });
  }

  async onMessage(socket, raw) {
    const playerId = this.sockets.get(socket);
    if (playerId === undefined || !this.room) return;
    let message;
    try { message = JSON.parse(raw); }
    catch {
      socket.send(JSON.stringify({ type: "ERROR", message: "رسالة غير صالحة" }));
      return;
    }

    try {
      if (message.type === "PING") {
        socket.send(JSON.stringify({ type: "PONG" }));
        return;
      }
      if (typeof playerId !== "number") {
        if (message.type === "LEAVE") {
          this.room.spectators = (this.room.spectators || []).filter(item => item.id !== playerId);
          this.sockets.delete(socket);
          socket.send(JSON.stringify({ type: "LEFT" }));
          socket.close();
          await this.save();
          return;
        }
        throw new Error("المتفرج لا يستطيع تنفيذ حركات اللعب");
      }
      if (message.type === "REACTION") {
        const allowed = ["😂", "🔥", "👏", "😮", "❤️", "يا ساتر!"];
        if (!allowed.includes(message.value)) throw new Error("التفاعل غير متاح");
        this.room.reactions ||= [];
        this.room.reactions.push({ playerId, name: this.room.players[playerId]?.name || "لاعب", value: message.value });
        this.room.reactions = this.room.reactions.slice(-8);
        await this.save();
        this.broadcast();
        return;
      }
      if (message.type === "PLAY") {
        if (this.room.status !== "playing") throw new Error("اللعبة ليست في حالة لعب");
        playCard(this.room.game, playerId, message.cardId);
        if (this.room.game.status === "finished") {
          this.room.status = "finished";
          this.updateStats();
        }
        if (this.room.game.status === "playing") await this.runBots();
        if (this.room.game.status === "finished") { this.room.status = "finished"; this.updateStats(); }
        await this.save();
        this.broadcast();
        return;
      }
      if (message.type === "LEAVE") {
        if (this.room.status !== "lobby") {
          const leaving = this.room.players.find(item => item.id === playerId);
          if (!leaving) throw new Error("اللاعب غير موجود");
          leaving.bot = true;
          leaving.token = null;
          leaving.name = "الذكاء الاصطناعي";
          if (this.room.game?.players[playerId]) this.room.game.players[playerId].name = leaving.name;
          for (const [client, connectedId] of this.sockets) {
            if (connectedId === playerId) {
              try { client.send(JSON.stringify({ type: "LEFT", message: "استلم الذكاء الاصطناعي مقعدك" })); client.close(); } catch {}
              this.sockets.delete(client);
            }
          }
          if (this.room.status === "playing") await this.runBots();
          await this.save();
          this.broadcast();
          return;
        }
        if (playerId === 0) {
          for (const [client] of this.sockets) {
            try { client.send(JSON.stringify({ type: "CLOSED", message: "أغلق منشئ الغرفة الجلسة" })); client.close(); } catch {}
          }
          this.sockets.clear();
          this.room = null;
          await this.ctx.storage.delete("room");
          return;
        }
        if (playerId !== this.room.players.length - 1) {
          throw new Error("حاليًا يقدر آخر لاعب انضم للغرفة يغادرها قبل بدء اللعب");
        }
        this.room.players.pop();
        await this.save();
        socket.send(JSON.stringify({ type: "LEFT" }));
        this.sockets.delete(socket);
        socket.close();
        this.broadcast();
        return;
      }
      if (message.type === "REMATCH") {
        if (this.room.status !== "finished") throw new Error("لا يمكن إعادة المباراة قبل انتهائها");
        this.room.game = newGame(this.room.players.map(item => item.name), this.room.target, 0);
        for (const player of this.room.players) if (player.bot) this.room.game.players[player.id].name = "الذكاء الاصطناعي";
        this.room.status = "playing";
        this.room.reactions = [];
        await this.runBots();
        if (this.room.game.status === "finished") { this.room.status = "finished"; this.updateStats(); }
        await this.save();
        this.broadcast();
        return;
      }
      if (message.type === "NEXT_ROUND") {
        if (this.room.status !== "finished") throw new Error("الجولة الحالية لم تنتهِ");
        this.room.game = nextRound(this.room.game);
        for (const player of this.room.players) {
          if (player.bot) this.room.game.players[player.id].name = "الذكاء الاصطناعي";
        }
        this.room.status = "playing";
        await this.runBots();
        if (this.room.game.status === "finished") { this.room.status = "finished"; this.updateStats(); }
        await this.save();
        this.broadcast();
        return;
      }
      throw new Error("الأمر غير معروف");
    } catch (error) {
      socket.send(JSON.stringify({ type: "ERROR", message: error.message || "تعذر تنفيذ الحركة" }));
    }
  }


  updateStats() {
    const game = this.room?.game;
    if (!game?.result || game.statsRecorded) return;
    game.statsRecorded = true;
    this.room.stats ||= {};
    for (const player of game.players) {
      const stats = this.room.stats[player.id] ||= { wins: 0, basras: 0, captures: 0 };
      stats.basras += game.history.filter(move => move.playerId === player.id && move.basra).length;
      stats.captures += game.history.filter(move => move.playerId === player.id && move.captured > 0).length;
      const winner = game.result.winner;
      const won = winner !== null && (game.result.type === "team" ? game.teams[winner]?.includes(player.id) : winner === player.id);
      if (won) stats.wins++;
    }
  }

  async runBots() {
    if (!this.room?.game || this.room.status !== "playing") return;
    let moves = 0;
    while (this.room.game.status === "playing" && moves < 40) {
      const game = this.room.game;
      const playerId = game.turn;
      if (!this.room.players[playerId]?.bot) break;
      const hand = game.players[playerId].hand;
      if (!hand.length) break;
      const top = game.table.at(-1);
      let choice = top ? hand.find(card => card.rank === top.rank) : null;
      if (!choice) choice = hand.find(card => card.rank === "J");
      if (!choice) {
        const random = new Uint32Array(1);
        crypto.getRandomValues(random);
        choice = hand[random[0] % hand.length];
      }
      playCard(game, playerId, choice.id);
      moves++;
    }
    if (this.room.game.status === "finished") this.room.status = "finished";
  }

  broadcast() {
    for (const [socket, playerId] of this.sockets) {
      try {
        socket.send(JSON.stringify({ type: "STATE", state: this.viewFor(playerId) }));
      } catch {
        this.sockets.delete(socket);
      }
    }
  }
}
