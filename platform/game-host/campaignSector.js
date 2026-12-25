// These are real campaign sectors. A wave win on a survival map is not a capture.
export function sectorInput(spec,port) {
  if(!Number.isInteger(port)||port<1||port>65535)throw Error("Invalid game port");
  const script=`(function(){
    var room=${JSON.stringify({attempt:spec.attempt,route:spec.route,map:spec.map,stage:spec.stage,seats:spec.seats})};
    var sector=SectorPresets.${spec.map}.sector, bound=[], playing=false, done=false, ticks=0;
    var states=Packages.mindustry.core.GameState.State;
    room.stats=room.seats.map(function(){return [0,0,0];});
    function full(){
      var ids=[];
      Groups.player.each(cons(function(p){if(p.team()==Team.sharded)ids.push(String(p.uuid()));}));
      return ids.length===room.seats.length && room.seats.every(function(_,i){return ids.indexOf(bound[i])>=0;});
    }
    function sync(){
      if(done)return;
      var active=full();
      if(active!==playing){
        playing=active;
        Vars.state.set(active?states.playing:states.paused);
      }
    }
    function finish(value){
      if(done||!playing||!full()||!sector.equals(Vars.state.rules.sector)||ticks<60)return;
      room.seconds=Math.ceil(ticks/60); room.value=value;
      Core.files.local("pb-final.json").writeString(JSON.stringify(room));
      done=true;Call.sendMessage("Mission complete. Return to PlayBound.");
    }
    function count(unit,col){
      if(!playing||done||unit==null||!unit.isPlayer())return;
      var i=bound.indexOf(String(unit.getPlayer().uuid()));
      if(i>=0)room.stats[i][col]++;
    }
    Vars.netServer.clientCommands.register("pb","<code>","Join your campaign seat",new Packages.arc.util.CommandHandler.CommandRunner({accept:function(args,p){
      var i=room.seats.indexOf(String(args[0])),uuid=String(p.uuid());
      if(i<0||p.team()!=Team.sharded||bound[i]&&bound[i]!==uuid||bound.indexOf(uuid)>=0&&bound.indexOf(uuid)!==i){
        p.sendMessage("Check your PlayBound seat code.");return;
      }
      bound[i]=uuid;p.sendMessage("Campaign seat connected.");sync();
    }}));
    Events.on(BlockBuildEndEvent,cons(function(e){count(e.unit,e.breaking?1:0);}));
    Events.on(UnitDestroyEvent,cons(function(e){count(e.unit,2);}));
    Events.on(SectorCaptureEvent,cons(function(e){if(sector.equals(e.sector))finish(1);}));
    Events.on(GameOverEvent,cons(function(e){if(e.winner!=Team.sharded)finish(0);}));
    Vars.logic.reset();Vars.world.loadSector(sector);Vars.logic.play();
    Vars.state.rules.waveSending=false;
    Vars.state.set(states.paused);
    Events.run(Trigger.update,run(function(){
      if(!Vars.state.isGame()||done)return;
      sync();
      if(playing)ticks+=Time.delta;
      else if(!Vars.state.isPaused())Vars.state.set(states.paused);
    }));
    Vars.netServer.openServer();
    Core.files.local("pb-ready").writeString("ok");
  })()`.replace(/\s+/g," ");
  return ["config port "+port,"config name PlayBound campaign","config enableVotekick false","config autoPause false",
    "playerlimit "+spec.seats.length,"js "+script,""].join("\n");
}
