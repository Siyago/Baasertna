function fillCardFace(root, card) {
  root.classList.add("card-face");
  if (card.rank === "JOKER") {
    root.classList.add("joker-card");
    const word=document.createElement("span"); word.className="joker-word"; word.textContent="JOKER";
    const star=document.createElement("span"); star.className="joker-star"; star.textContent="★";
    const arabic=document.createElement("small"); arabic.textContent="جوكر";
    root.append(word,star,arabic); return;
  }
  const corner=(bottom=false)=>{const el=document.createElement("span");el.className="card-corner"+(bottom?" bottom":"");const rank=document.createElement("b");rank.textContent=card.rank;const suit=document.createElement("i");suit.textContent=card.suit;el.append(rank,suit);return el;};
  const center=document.createElement("span"); center.className="card-center";
  const pip=document.createElement("b"); pip.textContent=card.suit;
  const flourish=document.createElement("small"); flourish.textContent=card.rank==="A"?"✦":card.rank==="J"?"♜":card.rank==="Q"?"❧":card.rank==="K"?"♛":card.rank;
  center.append(flourish,pip);
  if(card.suit==="♦"||card.suit==="♥") root.classList.add("red");
  if(["J","Q","K"].includes(card.rank)) root.classList.add("court-card");
  root.append(corner(),center,corner(true));
}

let soundOn = false;
let audioContext = null;
let lastSoundHistory = 0;
function playSound(kind) {
  if (!soundOn) return;
  try {
    audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audioContext.state === "suspended") audioContext.resume();
    const frequencies = kind === "capture" ? [520,660,780] : kind === "basra" ? [660,880,1100] : [440];
    const now = audioContext.currentTime;
    frequencies.forEach((hz,i) => { const osc=audioContext.createOscillator(); const gain=audioContext.createGain(); osc.type="sine"; osc.frequency.value=hz; gain.gain.setValueAtTime(.055,now+i*.07); gain.gain.exponentialRampToValueAtTime(.001,now+i*.07+.15); osc.connect(gain).connect(audioContext.destination); osc.start(now+i*.07); osc.stop(now+i*.07+.16); });
  } catch {}
}

const $ = selector => document.querySelector(selector);
const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
let socket = null;
let credentials = null;
let latestState = null;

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
  credentials = { roomId: data.roomId, playerId: data.playerId, token: data.token };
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
      target: Number($("#target").value)
    });
    saveCredentials(data);
    showGame(code);
  } catch (error) {
    setStatus(error.message, true);
  }
}

async function joinRoom() {
  const name = $("#playerName").value.trim();
  const code = $("#roomCode").value.trim().toUpperCase();
  if (!name) return setStatus("اكتب اسمك أولًا", true);
  if (!code) return setStatus("اكتب رمز الغرفة", true);
  try {
    setStatus("جاري الانضمام...");
    const data = await requestRoom(code, { action: "join", name });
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
  if (socket) socket.close();
  const protocol = location.protocol === "https:" ? "wss:" : "ws:";
  const query = new URLSearchParams({
    playerId: String(credentials.playerId),
    token: credentials.token
  });
  socket = new WebSocket(`${protocol}//${location.host}/room/${encodeURIComponent(credentials.roomId)}?${query}`);
  socket.addEventListener("message", event => {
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
  socket.addEventListener("open", () => {
    $("#hint").textContent = "اتصلت بالغرفة";
  });
  socket.addEventListener("close", () => {
    if (credentials) $("#hint").textContent = "انقطع الاتصال. حدّث الصفحة لإعادة الاتصال.";
  });
  socket.addEventListener("error", () => {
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
    const name = document.createElement("strong");
    name.textContent = player.name;
    const detail = document.createElement("small");
    if (gamePlayer && game?.players.length === 4) {
      detail.textContent = `${gamePlayer.hand.length} أوراق`;
    } else {
      detail.textContent = gamePlayer ? `${gamePlayer.hand.length} أوراق` : "بانتظار بدء اللعب";
    }
    item.append(name, detail);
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

function render(state) {
  latestState = state;
  const game = state.game;
  if (game && game.history?.length > lastSoundHistory) { const move=game.history.at(-1); playSound(move?.basra ? "basra" : move?.captured ? "capture" : "card"); }
  lastSoundHistory = game?.history?.length || 0;
  renderPlayers(state, game);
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
  if (game.status === "playing") { $("#hint").textContent = game.turn === credentials.playerId ? "دورك! اختر ورقة من يدك." : `بانتظار ${current?.name || "اللاعب"}...`; $("#roundModal").classList.add("hidden"); return; }
  const result = game.result;
  const winner = result?.winner !== null && result?.winner !== undefined ? (result.type === "team" ? `الفريق ${result.winner + 1}` : game.players[result.winner]?.name) : null;
  $("#hint").textContent = winner ? `انتهى التحدي! الفائز: ${winner}` : "انتهت الجولة";
  $("#roundModalTitle").textContent = winner ? "انتهى التحدي!" : `نتيجة الجولة ${game.round}`;
  $("#roundSummary").textContent = winner ? `الفائز: ${winner}` : "تم احتساب نقاط الجولة. استعدوا للجولة التالية.";
  const scores=$("#roundScores"); scores.replaceChildren();
  if(game.players.length===4) (result?.totals||[]).forEach((total,index)=>{const line=document.createElement("p");line.textContent=`الفريق ${index+1}: ${total} نقطة`;scores.append(line);});
  else game.players.forEach(player=>{const line=document.createElement("p");line.textContent=`${player.name}: ${player.score} نقطة`;scores.append(line);});
  $("#nextRound").textContent=winner?"إغلاق النتائج":"ابدأ الجولة التالية";
  $("#roundModal").classList.remove("hidden");
}
$("#create").addEventListener("click", createRoom);
$("#soundToggle").addEventListener("click", () => { soundOn=!soundOn; $("#soundToggle").textContent=soundOn?"الصوت: يعمل":"الصوت: مكتوم"; if(soundOn) playSound("card"); });
$("#join").addEventListener("click", joinRoom);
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
$("#nextRound").addEventListener("click", () => {
  if (latestState?.game?.result?.winner !== null && latestState?.game?.result?.winner !== undefined) { $("#roundModal").classList.add("hidden"); return; }
  if (socket?.readyState === WebSocket.OPEN) { $("#roundModal").classList.add("hidden"); socket.send(JSON.stringify({ type: "NEXT_ROUND" })); }
});
$("#leave").addEventListener("click", () => {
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
