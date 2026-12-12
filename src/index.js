import { GameRoom } from "./room.js";
export { GameRoom };
export default {
  async fetch(request,env){
    const url=new URL(request.url);
    if(url.pathname==="/api/health") return Response.json({ok:true,game:"باصرتنا!"});
    if(url.pathname.startsWith("/room/")){
      const roomId=url.pathname.split("/")[2]||"lobby";
      const id=env.ROOMS.idFromName(roomId);
      return env.ROOMS.get(id).fetch(request);
    }
    return env.ASSETS.fetch(request);
  }
};