// Synthetic server output. The tests supply slot-to-account mappings separately.
export const dayzIds=["A".repeat(43)+"=","B".repeat(43)+"="];
export function dayzReport(start:number, intervals:number, step=520, gap=25){
  const rows:string[]=[];
  for(let i=0;i<=intervals;i++){
    const prefix=new Date(start+i*300000).toISOString().slice(11,19)+" | ";
    rows.push(prefix+"##### PlayerList log: 2 players");
    dayzIds.forEach((id,j)=>rows.push(prefix+'Player "Survivor" (id='+id+' pos=<'+(1000+i*step)+', '+(4000+j*gap)+'.2, 23.0>)'));
    rows.push(prefix+"#####");
  }
  return rows.join("\r\n")+"\r\n";
}
export const utMatch="2023.11.14.22.13.20.000.0.0";
export function flagLog(){
  return [
    "0.00 info Log_Standard ngLog","0.00 info Log_Version 1.2","0.00 info Game_Version 469",
    "0.00 info Absolute_Time "+utMatch,"0.00 map Name CTF-Face.unr","0.00 game GameClass Botpack.CTFGame",
    "0.00 game GameVersion 469","0.00 game TeamGame True","0.00 game GoalTeamScore 1",
    ...[0,1].flatMap(i=>["1.00 player Teamchange "+i+" "+i,"1.00 player Connect Pilot "+i+" False",
      "1.00 player Team "+i+" "+i,"1.00 player IsABot "+i+" False"]),
    "2.00 game_start","5.00 flag_captured 0 1","5.00 game_end teamscorelimit",
  ].join("\n").replaceAll(" ","\t")+"\n";
}

export function swatReport(overrides:Record<string,string>={}){
  return new URLSearchParams({
    "0":"entry-a","5":"SWAT 4","6":"1.1","8":"CO-OP","9":"A-Bomb Nightclub",
    "11":"2","15":"5","16":"5","22":"10","25.0.0":"26","25.0.1":"1",
    "27.0.0":"0","27.0.6":"0","27.0.7":"5","27.0.38":"2",
    "27.1.0":"1","27.1.6":"2","27.1.7":"5","27.1.38":"3",
    ...overrides,
  }).toString();
}
