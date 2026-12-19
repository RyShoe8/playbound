"""Fixed launch contracts. Bootstrap runs inside the customer namespace, never as root."""
import json
import os
from pathlib import Path
import re
import shutil

SOURCE = {
    'fistful-of-frags': ('fof', 'srcds_linux64', ["fof_depot","fof_impact","fof_fistful","fof_cripplecreek","fof_desperados","fof_nest","fof_overtop","fof_revenge","fof_robertlee","fof_sweetwater","fof_winterlong","fof_nest_12","fof_robertlee_12","fof_sawmill_12","fof_sweetwater_12","fof_tortuga_12","fof_tramonto_12"]),
    'no-more-room-in-hell': ('nmrih', 'srcds_linux', ["nmo_broadway","nmo_cabin","nmo_anxiety","nmo_asylum","nmo_boardwalk","nmo_broadway2","nmo_brooklyn","nmo_chinatown","nmo_cleopas","nmo_fema","nmo_junction","nmo_lakeside","nmo_quarantine","nmo_rockpit","nmo_shelter","nmo_shoreline","nmo_suzhou","nmo_toxteth","nmo_toxtethdark","nmo_underground","nmo_zephyr","nms_arpley","nms_camilla","nms_campblood","nms_drugstore","nms_favela","nms_flooded","nms_isolated","nms_laundry","nms_midwest","nms_northway","nms_notld","nms_ransack","nms_silence"]),
}
UT_MAPS = ('DM-Deck16][','DM-Agony','DM-Codex','DM-Conveyor','DM-Barricade','CTF-Face','CTF-Coret','CTF-Gauntlet','CTF-LavaGiant','CTF-November')
LIMITS = {
    'valheim': (32456,32483,3,10),
    'sonic-robo-blast-2-kart': (5029,5049,1,16),
    'openspades': (32887,32905,2,32),
    'unreal-tournament': (27770,27788,2,16),
    'fistful-of-frags': (27650,27659,1,20),
    'no-more-room-in-hell': (27660,27669,1,8),
}

def encode(game, port, config):
    start,end,stride,cap = LIMITS[game]
    if type(port) is not int or not start<=port<=end or (port-start)%stride:
        raise ValueError('Invalid room port')
    keys = {'name','maxPlayers','map'}
    if game in SOURCE:
        keys.update(('mp_timelimit','rconPassword'))
    elif game=='openspades':
        keys.add('gameMode')
    if not isinstance(config,dict) or set(config)!=keys:
        raise ValueError('Unexpected room settings')
    if not isinstance(config['name'],str) or not re.fullmatch(r'[A-Za-z0-9 ._-]{1,30}',config['name']):
        raise ValueError('Invalid room name')
    if type(config['maxPlayers']) is not int or not 2<=config['maxPlayers']<=cap:
        raise ValueError('Invalid slots')
    if game == 'valheim' and config['maxPlayers'] != cap:
        raise ValueError('Valheim requires the full world allocation')
    if game in SOURCE:
        maps=SOURCE[game][2]
        if not isinstance(config['rconPassword'],str) or not re.fullmatch(r'[A-Za-z0-9_-]{24,64}',config['rconPassword']):
            raise ValueError('Missing private console credential')
        if type(config['mp_timelimit']) is not int or not 0<=config['mp_timelimit']<=600:
            raise ValueError('Invalid time limit')
    elif game=='openspades':
        maps=('classicgen','random')
        if config['gameMode'] not in ('ctf','tc'):
            raise ValueError('Invalid mode')
    else:
        maps=('default',) if game in ('valheim','sonic-robo-blast-2-kart') else UT_MAPS
    if config['map'] not in maps:
        raise ValueError('Unknown map')
    return json.dumps([game,port,config]).encode()

def mirror(source, dest, skip=()):
    dest.mkdir(mode=0o700)
    for entry in source.iterdir():
        if entry.name not in skip:
            (dest/entry.name).symlink_to(entry)

def launch(game,port,c,root,work):
    if game == 'valheim':
        c = c.copy()
        password = c.pop('privateToken', None)
        if not isinstance(password, str) or not re.fullmatch(r'[A-Za-z0-9_-]{8,32}', password):
            raise ValueError('Missing private world password')
    encode(game,port,c)
    name,level,slots=c['name'],c['map'],c['maxPlayers']
    env={'LANG':'C.UTF-8','PATH':'/usr/bin:/bin','HOME':'/server'}
    if game == 'valheim':
        env.update(SteamAppId='892970', LD_LIBRARY_PATH=str(root/'linux64'),
                   XDG_CONFIG_HOME='/server/.config', XDG_DATA_HOME='/server/.local/share')
        return root, [str(root/'valheim_server.x86_64'), '-nographics', '-batchmode',
                      '-name', name, '-public', '0', '-port', str(port), '-world', 'Dedicated',
                      '-savedir', '/server', '-password', password, '-logFile', '/server/server.log'], env
    if game=='sonic-robo-blast-2-kart':
        return root,[str(root/'srb2kart'),'-dedicated','-port',str(port),'-home','/server',
                     '+servername',name,'+maxplayers',str(slots),'+advertise','0'],env
    if game=='openspades':
        maps=work/'maps'
        maps.mkdir(mode=0o700)
        filename=level+'.txt'
        shutil.copyfile(root/'lib/piqueserver/config/maps'/filename,maps/filename)
        config=dict(name=name,network_interface='0.0.0.0',port=port,master=False,
                    ip_getter='',release_notifications=False,max_players=slots,
                    game_mode=c['gameMode'],rotation=[level],scripts=[],
                    status_server=dict(enabled=True,host='127.0.0.1',port=port-1,logging=False),
                    bans=dict(publish=False),ssh=dict(enabled=False),irc=dict(enabled=False))
        (work/'config.json').write_text(json.dumps(config))
        env['PYTHONPATH']=str(root/'lib')
        return work, ['/usr/bin/python3','-B','-S','-P','-m','piqueserver','-d',str(work)], env
    runtime=work/'runtime'
    if game=='unreal-tournament':
        if not (root/'Maps'/(level+'.unr')).is_file():
            raise ValueError('Missing UT map')
        mirror(root,runtime,('System',))
        system=runtime/'System'
        mirror(root/'System',system,('PlayBound.ini','UnrealTournament.log','ucc.log'))
        lines=[]
        for line in (root/'System/Default.ini').read_text('latin1').splitlines():
            if re.match(r'^(?:ServerActors=(?!IpServer\.UdpServerQuery$)|(?:AdminPassword|GamePassword|MaxPlayers|MinPlayers)=)',line,re.I):
                continue
            if line.lower().startswith('servername='): line='ServerName='+name
            if line.lower().startswith('port='): line='Port='+str(port)
            lines.append(line)
            if line.lower()=='[engine.gameinfo]': lines.extend(['MaxPlayers='+str(slots),'MinPlayers=0'])
        (system/'PlayBound.ini').write_text('\n'.join(lines)+'\n','latin1')
        mode='CTFGame' if level.startswith('CTF-') else 'DeathMatchPlus'
        env['LD_LIBRARY_PATH']=str(system)
        return system,[str(system/'ucc-bin'),'server',level+'.unr?game=Botpack.'+mode+'?MaxPlayers='+str(slots)+'?MinPlayers=0',
                       'ini=PlayBound.ini','-nohomedir','-multihome=0.0.0.0','-port='+str(port)],env
    folder,engine,_=SOURCE[game]
    if not (root/folder/'maps'/(level+'.bsp')).is_file():
        raise ValueError('Missing Source map')
    mirror(root,runtime,(folder,))
    mirror(root/folder,runtime/folder,('cfg','logs'))
    cfg=runtime/folder/'cfg'
    shutil.copytree(root/folder/'cfg',cfg)
    cfg.chmod(0o700)
    (runtime/folder/'logs').mkdir(mode=0o700)
    with (cfg/'playbound-private.cfg').open('x') as output:
        output.write('hostname "'+name+'"\nrcon_password "'+c['rconPassword']+'"\nsv_lan 0\nmp_timelimit '+str(c['mp_timelimit'])+'\n')
    env['LD_LIBRARY_PATH']=':'.join(map(str,[runtime,runtime/'bin/linux64',runtime/'bin']))
    return runtime,[str(runtime/engine),'-game',folder,'-strictportbind','-ip','0.0.0.0','-port',str(port),
                    '+clientport',str(port+1000),'-nohltv','+sv_lan','0','+servercfgfile','playbound-private.cfg',
                    '-maxplayers',str(slots),'+map',level],env

if __name__=='__main__':
    if os.getuid()==0:
        raise SystemExit('Only run in an isolated room')
    os.umask(0o077)
    cwd,args,env=launch(*json.loads(Path('/server/server.cfg').read_text()),Path('/game-data'),Path('/tmp'))
    os.chdir(cwd)
    if args[0] == '/game-data/valheim_server.x86_64':
        # Keep the supervisor addressable by its fixed command. The host
        # binding must never persist the engine's password-bearing argv.
        import signal
        import subprocess
        child = subprocess.Popen(args, env=env)
        def stop(*_):
            child.send_signal(signal.SIGINT)
        signal.signal(signal.SIGINT, stop)
        signal.signal(signal.SIGTERM, stop)
        raise SystemExit(child.wait())
    os.execve(args[0],args,env)
