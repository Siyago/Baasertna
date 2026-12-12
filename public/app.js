function cardElement(tag, className, text) {
  const node=document.createElement(tag);
  if(className) node.className=className;
  if(text!==undefined) node.textContent=text;
  return node;
}
function courtFigure(rank, suit) {
  const figure=cardElement("span","court-figure "+(rank==="Q"?"queen":rank==="K"?"king":"jack"));
  const crown=cardElement("span","court-crown",rank==="Q"?"♕":rank==="K"?"♛":"♔");
  const head=cardElement("span","court-head");
  const hair=cardElement("span","court-hair");
  const face=cardElement("span","court-face");
  const eyes=cardElement("span","court-eyes","• •");
  const nose=cardElement("span","court-nose");
  const beard=cardElement("span","court-beard");
  face.append(eyes,nose);
  if(rank==="K") face.append(beard);
  head.append(hair,face);
  const collar=cardElement("span","court-collar");
  const body=cardElement("span","court-body");
  const jewel=cardElement("span","court-jewel",suit);
  body.append(collar,jewel);
  figure.append(crown,head,body);
  return figure;
}
function fillCardFace(root, card) {
  root.classList.add("card-face");
  if (card.rank === "JOKER") {
    root.classList.add("joker-card");
    const word=cardElement("span","joker-word","JOKER");
    const art=cardElement("span","joker-art");
    const hat=cardElement("span","joker-hat","♠");
    const face=cardElement("span","joker-face");
    face.append(cardElement("i","joker-eyes","•  •"),cardElement("i","joker-smile","⌣"));
    const collar=cardElement("span","joker-collar","✦");
    art.append(hat,face,collar);
    const arabic=cardElement("small","joker-label","جوكر");
    root.append(word,art,arabic); return;
  }
  const corner=(bottom=false)=>{const el=cardElement("span","card-corner"+(bottom?" bottom":""));const rank=cardElement("b","",card.rank);const suit=cardElement("i","",card.suit);el.append(rank,suit);return el;};
  if(card.suit==="♦"||card.suit==="♥") root.classList.add("red");
  if(["J","Q","K"].includes(card.rank)) {
    root.classList.add("court-card");
    const center=cardElement("span","card-center court-center");
    const upper=courtFigure(card.rank,card.suit);
    const lower=courtFigure(card.rank,card.suit); lower.classList.add("inverted");
    center.append(upper,cardElement("span","court-divider"),lower);
    root.append(corner(),center,corner(true));
    return;
  }
  const center=cardElement("span","card-center");
  const pip=cardElement("b","",card.suit);
  const flourish=cardElement("small","",card.rank==="A"?"✦":card.rank);
  center.append(flourish,pip);
  root.append(corner(),center,corner(true));
}

let soundOn = false;
let audioContext = null;
let lastSoundHistory = 0;
function noiseBurst(start, duration, volume, frequency, sweep=0) {
  const length=Math.max(1,Math.floor(audioContext.sampleRate*duration));
  const buffer=audioContext.createBuffer(1,length,audioContext.sampleRate);
  const data=buffer.getChannelData(0);
  for(let i=0;i<length;i++) data[i]=(Math.random()*2-1)*(1-i/length*.35);
  const source=audioContext.createBufferSource(); source.buffer=buffer;
  const filter=audioContext.createBiquadFilter(); filter.type="bandpass";
  filter.frequency.setValueAtTime(frequency,start);
  filter.frequency.linearRampToValueAtTime(Math.max(100,frequency+sweep),start+duration);
  filter.Q.value=.65;
  const gain=audioContext.createGain(); gain.gain.setValueAtTime(.0001,start);
  gain.gain.linearRampToValueAtTime(volume,start+.025);
  gain.gain.exponentialRampToValueAtTime(.0001,start+duration);
  source.connect(filter).connect(gain).connect(audioContext.destination);
  source.start(start); source.stop(start+duration);
}
function softTap(start, frequency=150, volume=.11) {
  const osc=audioContext.createOscillator(), gain=audioContext.createGain();
  osc.type="triangle"; osc.frequency.setValueAtTime(frequency,start);
  osc.frequency.exponentialRampToValueAtTime(65,start+.09);
  gain.gain.setValueAtTime(volume,start); gain.gain.exponentialRampToValueAtTime(.0001,start+.12);
  osc.connect(gain).connect(audioContext.destination); osc.start(start); osc.stop(start+.13);
}
function playSound(kind) {
  if (!soundOn) return;
  try {
    audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audioContext.state === "suspended") audioContext.resume();
    const now=audioContext.currentTime+.015;
    if(kind==="capture") {
      // A short, layered paper shuffle: several card slides, edge flicks, then a soft stack landing.
      noiseBurst(now,.34,.13,1050,-560);
      noiseBurst(now+.07,.28,.095,1550,-850);
      noiseBurst(now+.16,.25,.075,850,-420);
      noiseBurst(now+.25,.18,.055,1900,-1100);
      [0,.09,.19,.29].forEach((offset,i)=>softTap(now+offset,205-i*22,.045));
      softTap(now+.43,112,.13);
    } else if(kind==="basra") {
      noiseBurst(now,.22,.075,1250,500);
      [660,880,1100].forEach((hz,i)=>{const osc=audioContext.createOscillator(),gain=audioContext.createGain();osc.type="sine";osc.frequency.value=hz;gain.gain.setValueAtTime(.0001,now+i*.1);gain.gain.linearRampToValueAtTime(.045,now+i*.1+.025);gain.gain.exponentialRampToValueAtTime(.0001,now+i*.1+.28);osc.connect(gain).connect(audioContext.destination);osc.start(now+i*.1);osc.stop(now+i*.1+.3);});
    } else {
      noiseBurst(now,.13,.045,1700,-900);
      softTap(now+.015,240,.035);
    }
  } catch {}
}

const $ = selector => document.querySelector(selector);
const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
let socket = null;
let credentials = null;
let latestState = null;
let reconnectDelay = 900;
let manualClose = false;

function makeRoomCode() {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, value => alphabet[value % alphabet.length]).join("");
}

function setStatus(message, isError = false) {
  const node = $("#setupStatus");
  node.textContent = message;
  node.classList.toggle("error", isError);
}

async function requestRoom(code, body) {
  const response = await fetch("/room/" + encodeURIComponent(code), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "تعذر تنفيذ الطلب");
  return data;
}

function saveCredentials(data) {
  credentials = { roomId: data.roomId, playerId: data.playerId, token: data.token, role: data.role || "player" };
  sessionStorage.setItem("baasertna-room", JSON.stringify(credentials));
  connect();
}

async function createRoom() {
  const name = $("#playerName").value.trim();
  if (!name) return setStatus("اكتب اسمك أولًا", true);
  const code = makeRoomCode();
  try {
    setStatus("جاري إنشاء الغرفة...");
    const data = await requestRoom(code, {
      action: "create",
      name,
      playerCount: Number($("#playerCount").value),
      target: Number($("#target").value),
      avatar: $("#playerAvatar").value
    });
    saveCredentials(data);
    showGame(code);
  } catch (error) {
    setStatus(error.message, true);
  }
}

async function watchRoom() {
  const code = $("#roomCode").value.trim().toUpperCase();
  if (!code) return setStatus("اكتب رمز الغرفة", true);
  try {
    setStatus("جاري فتح المشاهدة...");
    const data = await requestRoom(code, { action: "watch" });
    saveCredentials(data);
    showGame(code);
  } catch (error) { setStatus(error.message, true); }
}

async function joinRoom() {
  const name = $("#playerName").value.trim();
  const code = $("#roomCode").value.trim().toUpperCase();
  if (!name) return setStatus("اكتب اسمك أولًا", true);
  if (!code) return setStatus("اكتب رمز الغرفة", true);
  try {
    setStatus("جاري الانضمام...");
    const data = await requestRoom(code, { action: "join", name, avatar: $("#playerAvatar").value });
    saveCredentials(data);
    showGame(code);
  } catch (error) {
    setStatus(error.message, true);
  }
}

function showGame(code) {
  $("#setup").classList.add("hidden");
  $("#gameArea").classList.remove("hidden");
  $("#roomLabel").textContent = code;
}

function connect() {
  if (!credentials) return;
  manualClose = false;
  if (socket) socket.close();
  const protocol = location.protocol === "https:" ? "wss:" : "ws:";
  const query = new URLSearchParams({
    playerId: String(credentials.playerId),
    token: credentials.token
  });
  const ws = new WebSocket(`${protocol}//${location.host}/room/${encodeURIComponent(credentials.roomId)}?${query}`);
  socket = ws;
  ws.addEventListener("message", event => {
    let message;
    try { message = JSON.parse(event.data); } catch { return; }
    if (message.type === "STATE") render(message.state);
    if (message.type === "ERROR") $("#hint").textContent = message.message;
    if (message.type === "LEFT" || message.type === "CLOSED") {
      const note = message.message || "غادرت الغرفة";
      credentials = null;
      sessionStorage.removeItem("baasertna-room");
      socket = null;
      $("#gameArea").classList.add("hidden");
      $("#setup").classList.remove("hidden");
      setStatus(note);
    }
  });
  ws.addEventListener("open", () => {
    reconnectDelay = 900;
    $("#hint").textContent = "اتصلت بالغرفة";
  });
  ws.addEventListener("close", () => {
    if (credentials && socket === ws && !manualClose) {
      $("#hint").textContent = "انقطع الاتصال… نحاول نرجعك للطاولة تلقائيًا";
      const wait = reconnectDelay;
      reconnectDelay = Math.min(12000, reconnectDelay * 1.7);
      setTimeout(() => { if (credentials && socket === ws) connect(); }, wait);
    }
  });
  ws.addEventListener("error", () => {
    $("#hint").textContent = "تعذر الاتصال بالغرفة";
  });
}

function cardLabel(card) {
  if (!card || card.hidden) return "؟";
  return card.rank === "JOKER" ? "جوكر" : card.rank + card.suit;
}

function isRed(card) {
  return card && (card.suit === "♦" || card.suit === "♥");
}

function renderPlayers(state, game) {
  const root = $("#players");
  root.replaceChildren();
  for (const player of state.players) {
    const gamePlayer = game?.players?.[player.id];
    const item = document.createElement("div");
    item.className = "player-chip" + (game && game.turn === player.id && game.status === "playing" ? " active" : "");
    const avatar = document.createElement("span"); avatar.className = "player-avatar"; avatar.textContent = player.avatar || "♠";
    const name = document.createElement("strong");
    name.textContent = player.name;
    const detail = document.createElement("small");
    if (gamePlayer && game?.players.length === 4) {
      detail.textContent = `${gamePlayer.hand.length} أوراق`;
    } else {
      detail.textContent = gamePlayer ? `${gamePlayer.hand.length} أوراق` : "بانتظار بدء اللعب";
    }
    const stats = document.createElement("small"); stats.className = "player-stats";
    stats.textContent = "فوز " + (player.stats?.wins || 0) + " · باصرة " + (player.stats?.basras || 0) + " · أخذ " + (player.stats?.captures || 0);
    item.append(avatar, name, detail, stats);
    root.append(item);
  }
}

function renderPile(game) {
  const root = $("#pile");
  root.replaceChildren();
  const pile = game.table || [];
  if (!pile.length) {
    const empty = document.createElement("span");
    empty.className = "empty-pile";
    empty.textContent = "الأرض فاضية";
    root.append(empty);
    return;
  }
  const hiddenCount = pile[0]?.hiddenCount || 0;
  if (hiddenCount) {
    const backs = document.createElement("span");
    backs.className = "stack-count";
    backs.textContent = `+${hiddenCount}`;
    root.append(backs);
  }
  for (const card of pile.slice(1)) {
    const face = document.createElement("div");
    face.className = "playing-card stack-card";
    fillCardFace(face, card);
    root.append(face);
  }
}

function renderHand(game) {
  const root = $("#hand");
  root.replaceChildren();
  const me = game.players[credentials.playerId];
  if (!me) return;
  const myTurn = game.status === "playing" && game.turn === credentials.playerId;
  for (const card of me.hand) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "hand-card";
    fillCardFace(button, card);
    button.disabled = !myTurn;
    button.addEventListener("click", () => {
      if (socket?.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: "PLAY", cardId: card.id }));
      }
    });
    root.append(button);
  }
}

function renderHistory(game) {
  const list = $("#historyList"); list.replaceChildren();
  const history = game?.history || [];
  history.slice(-30).forEach(move => {
    const li = document.createElement("li");
    const action = move.basra ? (move.jokerBasra ? "حقق باصرة جوكر!" : "حقق باصرة!") : move.captured ? "أخذ " + move.captured + " ورقة" : "لعب ورقة";
    li.textContent = (game.players[move.playerId]?.name || "لاعب") + ": " + cardLabel(move.card) + " — " + action;
    list.append(li);
  });
  const last = history.at(-1);
  $("#lastMove").textContent = last ? (game.players[last.playerId]?.name || "لاعب") + " لعب " + cardLabel(last.card) + (last.basra ? " وحقق باصرة!" : last.captured ? " وأخذ " + last.captured + " ورقة" : "") : "ما بدأت الجولة بعد";
  const key = "baasertna-daily-" + new Date().toISOString().slice(0,10);
  const count = history.filter(move => move.basra && move.playerId === Number(credentials?.playerId)).length;
  const best = Math.max(Number(localStorage.getItem(key) || 0), count);
  localStorage.setItem(key, String(best));
  $("#dailyProgress").textContent = best ? "اكتمل التحدي! 1 / 1" : "التقدم: 0 / 1";
}
function render(state) {
  latestState = state;
  const game = state.game;
  const spectator = state.viewerRole === "spectator";
  $("#reactions").classList.toggle("hidden", spectator);
  $("#dailyPanel").classList.toggle("hidden", spectator);
  if (game && game.history?.length > lastSoundHistory) { const move=game.history.at(-1); playSound(move?.basra ? "basra" : move?.captured > 0 ? "capture" : "card"); }
  lastSoundHistory = game?.history?.length || 0;
  renderPlayers(state, game);
  renderHistory(game);
  if (state.reactions?.length) { const latest = state.reactions.at(-1); if (latest) $("#reactionFeed").textContent = latest.name + ": " + latest.value; }
  if (state.status === "lobby") {
    $("#round").textContent = "الغرفة جاهزة";
    $("#turn").textContent = `${state.players.length} من ${state.playerCount} لاعبين`;
    $("#pile").innerHTML = '<span class="back">باصرتنا!</span>';
    $("#hand").replaceChildren();
    $("#hint").textContent = `أرسل رمز الغرفة لأصدقائك. ننتظر ${state.playerCount - state.players.length} لاعب.`;
    $("#roundModal").classList.add("hidden"); return;
  }
  $("#round").textContent = `الجولة ${game.round}`;
  const current = game.players[game.turn];
  $("#turn").textContent = game.status === "playing" ? `الدور: ${current?.name || "—"}` : "انتهت الجولة";
  renderPile(game); renderHand(game);
  if (game.status === "playing") { $("#hint").textContent = spectator ? "وضع المشاهدة — لا يمكنك لعب الأوراق" : game.turn === credentials.playerId ? "دورك! اختر ورقة من يدك." : `بانتظار ${current?.name || "اللاعب"}...`; $("#roundModal").classList.add("hidden"); return; }
  if (spectator) { $("#roundModal").classList.add("hidden"); $("#hint").textContent = "انتهت المباراة — أنت في وضع المشاهدة"; return; }
  const result = game.result;
  const winner = result?.winner !== null && result?.winner !== undefined ? (result.type === "team" ? `الفريق ${result.winner + 1}` : game.players[result.winner]?.name) : null;
  $("#hint").textContent = winner ? `انتهى التحدي! الفائز: ${winner}` : "انتهت الجولة";
  $("#roundModalTitle").textContent = winner ? "انتهى التحدي!" : `نتيجة الجولة ${game.round}`;
  $("#roundSummary").textContent = winner ? `الفائز: ${winner}` : "تم احتساب نقاط الجولة. استعدوا للجولة التالية.";
  const scores=$("#roundScores"); scores.replaceChildren();
  if(game.players.length===4) (result?.totals||[]).forEach((total,index)=>{const line=document.createElement("p");line.textContent=`الفريق ${index+1}: ${total} نقطة`;scores.append(line);});
  else game.players.forEach(player=>{const line=document.createElement("p");line.textContent=`${player.name}: ${player.score} نقطة`;scores.append(line);});
  const breakdown=$("#roundBreakdown"); breakdown.replaceChildren();
  (result?.breakdown || []).forEach(item => { const line=document.createElement("p"); line.textContent=game.players[item.playerId]?.name + ": أوراق " + item.cards + " · بواسر " + item.basra + " · ميخر " + item.makhar; breakdown.append(line); });
  $("#nextRound").textContent=winner?"إغلاق النتائج":"ابدأ الجولة التالية";
  $("#nextRound").classList.toggle("hidden",Boolean(winner) || spectator);
  $("#rematch").classList.toggle("hidden",!winner || spectator);
  $("#roundModal").classList.remove("hidden");
}
$("#create").addEventListener("click", createRoom);
$("#playerName").value = localStorage.getItem("baasertna-name") || "";
$("#playerAvatar").value = localStorage.getItem("baasertna-avatar") || "♠";
$("#playerName").addEventListener("change", () => localStorage.setItem("baasertna-name", $("#playerName").value.trim()));
$("#playerAvatar").addEventListener("change", () => localStorage.setItem("baasertna-avatar", $("#playerAvatar").value));
$("#historyToggle").addEventListener("click", () => $("#historyPanel").classList.toggle("hidden"));
$("#settingsToggle").addEventListener("click", () => $("#settingsPanel").classList.toggle("hidden"));
$("#motionToggle").checked = localStorage.getItem("baasertna-fast") === "true";
document.body.classList.toggle("fast-motion", $("#motionToggle").checked);
$("#motionToggle").addEventListener("change", event => { localStorage.setItem("baasertna-fast", String(event.target.checked)); document.body.classList.toggle("fast-motion", event.target.checked); });
$("#soundSetting").checked = soundOn;
$("#soundSetting").addEventListener("change", event => { soundOn=event.target.checked; $("#soundToggle").textContent=soundOn?"الصوت: يعمل":"الصوت: مكتوم"; });
document.querySelectorAll("[data-reaction]").forEach(button => button.addEventListener("click", () => { if(socket?.readyState===WebSocket.OPEN) socket.send(JSON.stringify({type:"REACTION",value:button.dataset.reaction})); }));
$("#soundToggle").addEventListener("click", () => { soundOn=!soundOn; $("#soundToggle").textContent=soundOn?"الصوت: يعمل":"الصوت: مكتوم"; $("#soundSetting").checked=soundOn; if(soundOn) playSound("card"); });
$("#join").addEventListener("click", joinRoom);
$("#watch").addEventListener("click", watchRoom);
$("#roomCode").addEventListener("input", event => {
  event.target.value = event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "");
});
$("#copyCode").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText($("#roomLabel").textContent);
    $("#copyCode").textContent = "تم النسخ";
    setTimeout(() => { $("#copyCode").textContent = "نسخ الرمز"; }, 1400);
  } catch {
    $("#hint").textContent = "انسخ رمز الغرفة يدويًا";
  }
});
$("#rematch").addEventListener("click", () => { if(socket?.readyState===WebSocket.OPEN) { $("#roundModal").classList.add("hidden"); socket.send(JSON.stringify({type:"REMATCH"})); } });
$("#nextRound").addEventListener("click", () => {
  if (latestState?.game?.result?.winner !== null && latestState?.game?.result?.winner !== undefined) { $("#roundModal").classList.add("hidden"); return; }
  if (socket?.readyState === WebSocket.OPEN) { $("#roundModal").classList.add("hidden"); socket.send(JSON.stringify({ type: "NEXT_ROUND" })); }
});
$("#leave").addEventListener("click", () => {
  manualClose = true;
  if (socket?.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({ type: "LEAVE" }));
  } else {
    $("#hint").textContent = "انتظر حتى يتصل الخادم ثم حاول المغادرة";
  }
});

const saved = sessionStorage.getItem("baasertna-room");
if (saved) {
  try {
    credentials = JSON.parse(saved);
    showGame(credentials.roomId);
    connect();
  } catch {
    sessionStorage.removeItem("baasertna-room");
  }
}
