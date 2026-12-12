export class GameRoom {
  constructor(ctx, env){this.ctx=ctx;this.env=env;this.state=null;this.sockets=new Set();}
  async fetch(request){
    const url=new URL(request.url);
    if(request.headers.get("Upgrade")!=="websocket") return Response.json({ok:true,service:"Baasertna room"});
    const pair=new WebSocketPair(); const [client,server]=Object.values(pair);
    server.accept(); this.sockets.add(server);
    server.addEventListener("message",event=>this.onMessage(server,event.data));
    server.addEventListener("close",()=>this.sockets.delete(server));
    server.send(JSON.stringify({type:"STATE",state:this.state}));
    return new Response(null,{status:101,webSocket:client});
  }
  onMessage(socket,raw){
    let msg; try{msg=JSON.parse(raw)}catch{return socket.send(JSON.stringify({type:"ERROR",message:"رسالة غير صالحة"}))}
    if(msg.type==="PING") return socket.send(JSON.stringify({type:"PONG"}));
    if(msg.type==="STATE") socket.send(JSON.stringify({type:"STATE",state:this.state}));
    // Game actions are validated by the server API before being enabled in production.
  }
  broadcast(data){const payload=JSON.stringify(data);for(const ws of this.sockets){try{ws.send(payload)}catch{this.sockets.delete(ws)}}}
}