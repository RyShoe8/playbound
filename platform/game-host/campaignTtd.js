// OpenTTD reports every client, company and balance sheet on its admin port.
// A campaign room listens there and compares the two companies on closing day.
import net from "node:net";
import {createHash} from "node:crypto";

/** The name each seat plays under. launcher/services/ttdSeat.js makes the same one from its ticket. */
export const ttdSeat=code=>"pb-"+createHash("sha256").update("playbound-ttd-seat:"+code).digest("hex").slice(0,12);
/** The admin port's password. The tickets are private, so it is too. */
export const ttdPassword=seats=>createHash("sha256").update("playbound-ttd-admin:"+seats).digest("hex").slice(0,32);

const YEARS=2;
/** One known world for each match. */
export const ttdWorlds={
  temperate:{seed:1951,year:1950},
  arctic:{seed:1961,year:1960},
  tropic:{seed:1971,year:1970},
};
/** Days since year 0, which is how the game counts. */
export const ttdDate=year=>{const y=year-1;return year*365+Math.floor(y/4)-Math.floor(y/100)+Math.floor(y/400)+1;};

/** The clock only runs while both players have a company, so nobody gets a head start. */
export const ttdConfig=(map,port,password)=>`[network]
server_name = PlayBound campaign
client_name = PlayBound
server_game_type = local
server_admin_port = ${port}
admin_password = ${password}
allow_insecure_admin_login = true
max_clients = 5
max_companies = 4
min_active_clients = 2
autoclean_companies = false
[difficulty]
max_no_competitors = 0
number_towns = 2
industry_density = 4
max_loan = 300000
vehicle_breakdowns = 0
disasters = false
economy = false
[game_creation]
landscape = ${map}
starting_year = ${ttdWorlds[map].year}
map_x = 7
map_y = 7
[economy]
inflation = false
bribe = false
exclusive_rights = false
give_money = false
`;

const text=value=>Buffer.from(value+"\0");
export const packet=(type,...parts)=>{
  const body=Buffer.concat(parts),head=Buffer.alloc(3);
  head.writeUInt16LE(body.length+3);
  head[2]=type;
  return Buffer.concat([head,body]);
};
const words=(...list)=>Buffer.from(Uint16Array.from(list).buffer);
const JOIN=0,UPDATES=2,POLL=3,CONSOLE=5;
const DATE=107,CLIENT=109,CLIENT_MOVED=110,CLIENT_LEFT=111,CLIENT_FAILED=112,COMPANY_GONE=116,ECONOMY=117;
/** Signs in and asks for the date each day and for every change to players and companies. */
export const hello=password=>Buffer.concat([packet(JOIN,text(password),text("PlayBound"),text("1")),
  packet(UPDATES,words(0,2)),packet(UPDATES,words(1,64)),packet(UPDATES,words(2,64)),
  packet(POLL,Buffer.from([1,255,255,255,255]))]);

/**
 * Follows one room's reports. `order` runs a server command, `ask` requests
 * both balance sheets and `save` gets the winner, the length and the values.
 */
export function ttdReferee(seats,year,{order,ask,save},now=Date.now){
  const names=seats.map(ttdSeat),close=ttdDate(year+YEARS);
  const held=new Map(),companies=[null,null],spare=new Map(),values=new Map();
  let began=null,done=false;
  function finish(winner,seconds=Math.min(7200,Math.max(1,Math.ceil((now()-began)/1000)))){
    done=true;
    // Scores are in thousands. The winner comes from the full amounts.
    save(winner,seconds,companies.map(c=>({score:Math.round((values.get(c)??0)/1000),kills:0,deaths:0})));
  }
  const closeSpare=client=>{
    if(spare.has(client))order("reset_company "+(spare.get(client)+1));
    spare.delete(client);
  };
  function placed(client,name,company){
    if(client===1)return;
    const playing=company<15;
    if(!held.has(client)){
      const seat=names.indexOf(name);
      if(seat<0||[...held.values()].includes(seat)){
        if(playing)spare.set(client,company);
        return order("kick "+client+" \"This room is reserved\"");
      }
      held.set(client,seat);
    }
    const seat=held.get(client);
    if(!playing)return;
    if(companies[seat]===null&&!companies.includes(company))companies[seat]=company;
    else if(companies[seat]!==null&&companies[seat]!==company){
      // Somebody who comes back gets a new company first. Hand them their own again.
      if(!companies.includes(company))spare.set(client,company);
      order("move "+client+" "+(companies[seat]+1));
    }else if(companies[seat]===company)closeSpare(client);
    if(began===null&&!companies.includes(null))began=now();
  }
  return (type,body)=>{
    if(done)return;
    const string=at=>{const end=body.indexOf(0,at);return [body.toString("utf8",at,end),end+1];};
    if(type===CLIENT){
      const [,name]=string(4),[player,rest]=string(name);
      placed(body.readUInt32LE(0),player,body[rest+5]);
    }else if(type===CLIENT_MOVED){
      const [player,rest]=string(4);
      placed(body.readUInt32LE(0),player,body[rest]);
    }else if(type===CLIENT_LEFT||type===CLIENT_FAILED){
      held.delete(body.readUInt32LE(0));
      closeSpare(body.readUInt32LE(0));
    }else if(type===COMPANY_GONE){
      const seat=companies.indexOf(body[0]);
      // Going broke loses the match. Any other end leaves it open.
      if(seat>=0&&body[1]===2&&began!==null)finish(1-seat);
      else if(seat>=0)companies[seat]=null;
    }else if(type===DATE){
      // The books close at midnight, so read them the next day.
      if(began!==null&&body.readUInt32LE(0)>close){values.clear();ask();}
    }else if(type===ECONOMY&&began!==null){
      // The value at the end of the last quarter comes after today's numbers.
      if(companies.includes(body[0]))values.set(body[0],Number(body.readBigInt64LE(27)));
      const [a,b]=companies.map(c=>values.get(c));
      if(a!==undefined&&b!==undefined&&a!==b)finish(a>b?0:1);
    }
  };
}

/** Listens to one room's admin port for as long as the room runs. Returns a function that stops. */
export function openTtd({port,map,seats,save}){
  let socket,timer,closed=false;
  const send=data=>socket?.writable&&socket.write(data);
  const referee=ttdReferee(seats,ttdWorlds[map].year,{save,
    order:line=>send(packet(CONSOLE,text(line))),ask:()=>send(packet(POLL,Buffer.from([3,0,0,0,0])))});
  function connect(){
    let pending=Buffer.alloc(0);
    socket=net.connect(port,"127.0.0.1",()=>send(hello(ttdPassword(seats))));
    socket.on("error",()=>{});
    socket.on("data",data=>{
      pending=Buffer.concat([pending,data]);
      while(pending.length>=3){
        const size=pending.readUInt16LE(0);
        if(size<3)return socket.destroy();
        if(pending.length<size)break;
        try{referee(pending[2],pending.subarray(3,size));}catch(e){if(!(e instanceof RangeError))throw e;}
        pending=pending.subarray(size);
      }
    });
    // The world may still be taking shape.
    socket.on("close",()=>{if(!closed)timer=setTimeout(connect,500);});
  }
  connect();
  return ()=>{closed=true;clearTimeout(timer);socket.destroy();};
}
