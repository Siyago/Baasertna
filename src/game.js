export const SUITS = ["♦","♥","♣","♠"];
export function makeDeck() {
  const deck = [];
  for (const suit of SUITS) for (const rank of ["A","2","3","4","5","6","7","8","9","10","J","Q","K"]) deck.push({rank,suit,id:rank+suit});
  deck.push({rank:"JOKER",suit:"★",id:"JOKER-1"},{rank:"JOKER",suit:"★",id:"JOKER-2"});
  return deck;
}
export function shuffle(cards, random=Math.random) {
  const a=[...cards];
  for(let i=a.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}
  return a;
}
export function cardPoints(card) {
  if(card.rank==="JOKER") return 10;
  if(card.rank==="A"||card.rank==="J") return 1;
  if(card.rank==="10"&&card.suit==="♦") return 3;
  if(card.rank==="2"&&card.suit==="♣") return 2;
  return 0;
}
export function scoreCapture(cards, basra=false, jokerBasra=false, makhar=false) {
  return cards.reduce((n,c)=>n+cardPoints(c),0)+(basra?(jokerBasra?100:10):0)+(makhar?3:0);
}
export function newGame(playerNames, target=100) {
  if(![2,3,4].includes(playerNames.length)) throw new Error("عدد اللاعبين يجب أن يكون 2 أو 3 أو 4");
  const teams=playerNames.length===4?[[0,2],[1,3]]:playerNames.map((_,i)=>[i]);
  const deck=shuffle(makeDeck());
  const players=playerNames.map((name,index)=>({id:index,name,hand:[],captured:[],score:0,team:teams.findIndex(t=>t.includes(index))}));
  const table=deck.splice(0,6);
  for(const p of players) p.hand=deck.splice(0,4);
  return {players,teams,deck,table,turn:0,lastTaker:null,target,round:1,history:[],status:"playing"};
}
export function playCard(game, playerId, cardId) {
  if(game.status!=="playing") throw new Error("الجولة غير نشطة");
  const player=game.players[game.turn];
  if(player.id!==playerId) throw new Error("ليس دور هذا اللاعب");
  const at=player.hand.findIndex(c=>c.id===cardId);
  if(at<0) throw new Error("الورقة غير موجودة بيد اللاعب");
  const [card]=player.hand.splice(at,1);
  let captured=[];
  const top=game.table.at(-1);
  if(card.rank==="J" && game.table.length) captured=game.table.splice(0);
  else if(game.table.length && (card.rank===top.rank)) captured=game.table.splice(0);
  let basra=false, jokerBasra=false;
  if(captured.length===1 && captured[0].id===top?.id) {
    basra=true; jokerBasra=top.rank==="JOKER";
  }
  if(captured.length){player.captured.push(...captured);player.score+=scoreCapture(captured,basra,jokerBasra);game.lastTaker=player.id;}
  else game.table.push(card);
  game.history.push({playerId,card,captured:captured.length,basra,jokerBasra});
  game.turn=(game.turn+1)%game.players.length;
  if(game.players.every(p=>p.hand.length===0)) {
    if(game.deck.length) {
      for(const p of game.players) p.hand=game.deck.splice(0,4);
    } else {
      if(game.table.length && game.lastTaker!==null) {
        const winner=game.players[game.lastTaker]; winner.captured.push(...game.table);
        winner.score+=scoreCapture(game.table,false,false,true); game.table=[];
      }
      game.status="finished";
    }
  }
  return game;
}
