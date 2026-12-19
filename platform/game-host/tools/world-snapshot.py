"""Read-only per-room snapshots. Always run unprivileged under the room UID."""
import contextlib
import datetime
import io
import json
import math
import os
import re
import sqlite3
import stat
import struct
import sys
import xml.etree.ElementTree as ET
import zlib

# Fixed relative paths under the identity's data directory. Never accept a client path.
# Extensions and file names are deliberately narrow. No chat, tokens or config dumps.
ROOTS = {
    "terraria": ("Worlds", r"world\.wld"),
    "project-zomboid": ("Saves/Multiplayer/PlayBound", r"players\.db"),
    "luanti": ("world", r"players\.sqlite"),
    "7-days-to-die": ("data/Saves/Navezgane/PlayBound", r"players\.xml"),
    "satisfactory": (".config/Epic/FactoryGame/Saved/SaveGames/server", r"(?!ServerSettings).*\.sav"),
    "valheim": ("worlds_local", r".*\.(?:fwl|db)2?"),
    "factorio": ("saves", r"(?!playbound-creating).*\.zip"),
    "mindustry": (".", r".*\.msav"),
    "core-keeper": ("data", r"(?:ServerConfig\.json|\d+\.(?:world|worldinfo|pugworld))"),
    "palworld": ("Pal/Saved/SaveGames", r"(?:Level|LevelMeta|[a-f0-9]{32})\.sav"),
    "enshrouded": ("savegame", r"[0-9a-f]{8}(?:-\d+)?(?:_info)?"),
    "dont-starve-together": ("PlayBound/Cluster_1/Master/save/session", r"\d{6,10}"),
    "barotrauma": ("runtime/Data/Multiplayer", r".*\.save"),
    "necesse": ("saves", r".*\.zip"),
    "openttd": (".", r".*\.sav"),
    "freeciv": ("saves", r".*\.sav(?:\.(?:gz|bz2|xz|zst))?"),
    "unturned": ("Level", r"(?:Level|Barricades|Structures|Vehicles|Animals|Items|Objects)\.dat"),
}
MiB = 1 << 20
def check(ok):
    if not ok:
        raise ValueError("Unreadable snapshot")

def iso(ns):
    return datetime.datetime.fromtimestamp(ns / 1e9, datetime.timezone.utc).isoformat()

def safe(text):
    return " ".join(str(text or "").split())[:100]

def marker(name, kind, group, *details, pos=None):
    row = dict(name=safe(name), type=safe(kind), group=safe(group),
               details=[safe(x) for x in details if x])
    if pos:
        x, y = pos
        check(all(math.isfinite(n) and abs(n)<1e8 for n in pos))
        row.update(x=x, y=y, position=f"X {x:g} · Y {y:g}")
    return row

class Stream:
    def __init__(self, raw):
        self.file = io.BytesIO(raw)
    def take(self,n):
        check(0 <= n <= 2*MiB)
        b = self.file.read(n)
        check(len(b)==n)
        return b
    def number(self, fmt="<i"):
        return struct.unpack(fmt,self.take(struct.calcsize(fmt)))[0]
    def byte(self):
        return self.take(1)[0]
    def string(self):
        length = 0
        for shift in (0,7,14):
            v = self.byte()
            length |= (v&127)<<shift
            if not v&128:
                check(length<=4096)
                return self.take(length).decode()
        raise ValueError()
    def unreal(self):
        n=self.number()
        check(abs(n)<=16384)
        return self.take(abs(n)*(2 if n<0 else 1)).decode("utf-16-le" if n<0 else "utf-8").rstrip("\x00")

# Desktop WLD layout: TEdit World.FileV2, section pointers and NPC header.
def terraria(raw, at):
    b=Stream(raw)
    version=b.number()
    check(209<=version<=399 and b.take(8)==b"relogic\x02")
    b.take(12)
    count=b.number("<H")
    check(6<=count<=32)
    ptr=[b.number() for _ in range(count)]
    check(26+4*count<=ptr[0]<ptr[1]<=len(raw))
    b.file.seek(ptr[0])
    title=b.string()
    b.string()  # Do not expose seeds.
    b.take(44)
    height,width,mode=b.number(),b.number(),b.number()
    check(0<height<100000 and 0<width<100000 and 0<=mode<=3)
    b.take(sum(version>=gate for gate in (222,227,238,239,241,249,266,267,302)))
    b.take(8+(8 if version>=284 else 0)+1+17*4)
    spawn=(b.number(),b.number())
    b.take(31)
    dungeon=(b.number(),b.number())
    crimson=b.byte()
    flags=b.take(11)
    check(b.file.tell()<=ptr[1] and all(v<=1 for v in flags))
    rows=[marker("Spawn",title,"Landmarks",f"{width} × {height} tiles",["Classic","Expert","Master","Journey"][mode],pos=spawn),
          marker("Dungeon","Entrance","Landmarks",pos=dungeon)]
    if ptr[4]<ptr[5]<=len(raw):
        b.file.seek(ptr[4])
        if version>=268:
            b.take(b.number()*4)
        while b.byte():
            check(len(rows)<512 and b.file.tell()<ptr[5])
            kind=b.number()
            name=b.string()
            x,y=b.number("<f")/16,b.number("<f")/16
            homeless=b.byte()
            hx,hy=b.number(),b.number()
            if version>=213 and b.byte()&1:b.take(4)
            if version>=315:b.take(1)
            rows.append(marker(name or "Town NPC",f"NPC #{kind}","Residents","Needs housing" if homeless else f"Home {hx}, {hy}",pos=(round(x),round(y))))
    for r in rows:
        r.update(x=r["x"]*100/width,y=r["y"]*100/height)
        check(0<=r["x"]<=100 and 0<=r["y"]<=100)
    bosses=["Eye of Cthulhu","Brain of Cthulhu" if crimson else "Eater of Worlds","Skeletron","Queen Bee","The Destroyer","The Twins","Skeletron Prime",None,"Plantera","Golem","King Slime"]
    return rows,[dict(group="Defeated" if v else "Remaining",message=name,at=at) for name,v in zip(bosses,flags) if name]

def players(raw, game):
    # Deserialize a private copy. Never open a DB path supplied by a room.
    check(raw[:16]==b"SQLite format 3\x00" and len(raw)>=100)
    with contextlib.closing(sqlite3.connect(":memory:")) as conn:
        conn.deserialize(raw)
        conn.execute("PRAGMA trusted_schema=OFF")
        conn.execute("PRAGMA query_only=ON")
        conn.setlimit(sqlite3.SQLITE_LIMIT_LENGTH, 4*MiB)
        conn.set_progress_handler(lambda:1,2000000)
        pz=game=="project-zomboid"
        table="networkPlayers" if pz else "player"
        check(conn.execute("SELECT type FROM pragma_table_list WHERE name=?",(table,)).fetchone()==("table",))
        query=("SELECT substr(name,1,80),x,y,z,isDead FROM networkPlayers LIMIT 500" if pz
               else "SELECT substr(name,1,80),posX,posZ,posY,hp FROM player LIMIT 500")
        rows=[]
        for name,x,y,z,status in conn.execute(query):
            if not isinstance(status,int) or not isinstance(name,str) or not all(isinstance(a,(int,float)) and math.isfinite(a) for a in (x,y,z)):continue
            if pz:
                r=marker(name,"Survivor","Dead" if status else "Alive",f"Floor {int(z)}",pos=(round(x),round(y)))
            else:
                r=marker(name,"Player","Players",f"HP {status}",f"Height {round(z/10)}",pos=(round(x/10),-round(y/10)))
                r["position"]=f"X {round(x/10)} · Z {round(y/10)}"
            rows.append(r)
        return rows

def claims(raw):
    check(b"<!" not in raw and b"\x00" not in raw)
    doc=ET.fromstring(raw)
    rows=[]
    for player in doc.iter("player"):
        name=player.get("playername") or player.get("name") or "Survivor"
        for node in player:
            label={"bedroll":"Bedroll","lpblock":"Land claim","landprotectionblock":"Land claim"}.get(node.tag.lower())
            if not label:continue
            coord=node.get("position","")
            if not re.fullmatch(r"-?\d{1,6},\s*-?\d{1,6},\s*-?\d{1,6}",coord):continue
            x,y,z=map(int,coord.split(","))
            r=marker(name,label,label,f"Elevation {y}",pos=(x,-z))
            r["position"]=f"X {x} · Z {z}"
            rows.append(r)
            if len(rows)>=500:return rows
    return rows

def fit(rows):
    for key in ("x","y"):
        values=[r[key] for r in rows]
        if not values:continue
        low,high=min(values),max(values)
        for r in rows:r[key]=50 if low==high else 6+88*(r[key]-low)/(high-low)

# Probe length-prefixed global key strings. Report evidence, not a kill count:
# a key can also come from an imported world or an administrator.
BOSSES = {'eikthyr':'Eikthyr','gdking':'The Elder','bonemass':'Bonemass',
          'dragon':'Moder','goblinking':'Yagluth','queen':'The Queen','fader':'Fader'}

def valheim_keys(raw):
    found=[]
    for suffix,label in BOSSES.items():
        key=('defeated_'+suffix).encode()
        if bytes([len(key)])+key in raw:
            found.append(label)
    return found

def factory(raw):
    b=Stream(raw)
    hdr=b.number()
    check(6<=hdr<=20)
    b.number()
    build=b.number()
    if hdr>=14:b.unreal()
    world=b.unreal()
    b.unreal()
    session=b.unreal()
    sec=b.number()
    check(0<=sec and build>0)
    return [session,world,f"{sec//3600}h {sec//60%60}m played",f"Build {build}"]

def mindustry(raw):
    data=zlib.decompressobj().decompress(raw,MiB)
    b=Stream(data)
    check(b.take(4)==b"MSAV")
    b.take(8)
    count=b.number(">H")
    check(count<=512)
    fields={}
    for _ in range(count):
        k=b.take(b.number(">H")).decode("utf-8","replace")
        v=b.take(b.number(">H")).decode("utf-8","replace")
        if k in ("mapname","wave","build","width","height"):fields[k]=v
    return [fields.get("mapname"),"Wave "+fields.get("wave","?"),"Build "+fields.get("build","?")]

# Descend using open directory handles only. A running game may rotate saves.
FLAGS=os.O_NOFOLLOW|os.O_RDONLY|os.O_NONBLOCK
@contextlib.contextmanager
def directory(fd,part):
    check(part not in ("","..") and "/" not in part)
    child=os.open(part,FLAGS|os.O_DIRECTORY,dir_fd=fd)
    try:
        check(os.fstat(child).st_uid==os.getuid())
        yield child
    finally:os.close(child)

def snapshot(root,game):
    folder,pattern=ROOTS[game]
    rows,events,warnings=[],[],[]
    files=[]
    visited=0
    budget=96*MiB
    def scan(fd,parts,depth):
        nonlocal visited
        if depth>6:return
        with os.scandir(fd) as entries:
            for e in entries:
                visited+=1
                if visited>12000:return
                name=e.name
                if name.startswith(".") or name.lower() in ("logs","backups","backup","runtime","playersaves"):continue
                try:
                    st=e.stat(follow_symlinks=False)
                    if st.st_uid!=os.getuid():continue
                    if stat.S_ISDIR(st.st_mode):
                        with directory(fd,name) as child:scan(child,parts+[name],depth+1)
                    elif stat.S_ISREG(st.st_mode) and st.st_nlink==1 and re.fullmatch(pattern,name,re.I):
                        files.append((st.st_mtime_ns,parts+[name],st))
                except OSError:continue
    def read(parts,st,limit,partial=False):
        nonlocal budget
        with contextlib.ExitStack() as stack:
            fd=root
            for part in parts[:-1]:fd=stack.enter_context(directory(fd,part))
            f=os.open(parts[-1],FLAGS,dir_fd=fd)
            stack.callback(os.close,f)
            def verify():
                s=os.fstat(f)
                check(stat.S_ISREG(s.st_mode) and s.st_nlink==1 and s.st_uid==os.getuid() and
                      (s.st_dev,s.st_ino,s.st_size,s.st_mtime_ns)==(st.st_dev,st.st_ino,st.st_size,st.st_mtime_ns))
            verify()
            n=min(limit,st.st_size) if partial else st.st_size
            check(n<=limit and n<=budget)
            budget-=n
            raw=os.read(f,n)
            check(len(raw)==n)
            verify()
            return raw
    try:
        with contextlib.ExitStack() as stack:
            fd=root
            parts=[] if folder=="." else folder.split("/")
            for part in parts:fd=stack.enter_context(directory(fd,part))
            scan(fd,parts,0)
    except FileNotFoundError:pass
    if visited>12000:warnings.append("Large world. Only the first 12,000 entries were inspected.")
    files.sort(key=lambda t:t[0],reverse=True)
    if not files:warnings.append("No supported save found yet. Refresh after the game saves.")
    if len(files)>500:warnings.append("Showing up to 500 recent records.")
    if game=="core-keeper":files.sort(key=lambda t:t[1][-1]!="ServerConfig.json")
    for stamp,parts,st in files[:500]:
        name=parts[-1]
        at=iso(stamp)
        size=f"{st.st_size/MiB:.2f} MiB"
        try:
            if game=="terraria":
                rows,events=terraria(read(parts,st,64*MiB),at)
                break
            if game in ("project-zomboid","luanti"):
                rows=players(read(parts,st,64*MiB),game)
                fit(rows)
                warnings.append("Positions are from the saved database. Uncommitted changes may be missing.")
                break
            if game=="7-days-to-die":
                rows=claims(read(parts,st,2*MiB))
                fit(rows)
                break
            if game=="core-keeper" and name=="ServerConfig.json":
                cfg=json.loads(read(parts,st,16384))
                world=cfg.get("world")
                if isinstance(world,int) and isinstance(cfg.get("worldName"),str):
                    rows.append(marker(cfg["worldName"],f"World slot {world}","Selected world"))
                continue
            kind="Save"
            details=[]
            if "autosave" in name.lower():kind="Automatic"
            if game=="satisfactory":details=factory(read(parts,st,128*1024,True))
            if game=="mindustry":details=mindustry(read(parts,st,MiB,True))
            if game=="valheim":
                metadata=name.endswith((".fwl",".fwl2"))
                kind="World metadata" if metadata else "World data"
                probe=None
                if metadata:
                    fwl=Stream(read(parts,st,MiB,True))
                    fwl.take(8)
                    pair=name.replace(".fwl",".db")
                    details=[fwl.string(), "Data file present" if any(p==parts[:-1]+[pair] for _,p,_ in files) else "Missing paired "+os.path.splitext(pair)[1]]
                    if name.endswith(".fwl2"):
                        fwl.string()
                        fwl.take(12)
                        probe=fwl.file.read()
                elif name.endswith(".db"):
                    if st.st_size<=min(64*MiB,budget):
                        probe=read(parts,st,64*MiB)
                    else:
                        details.append("Progress scan skipped for size")
                if probe is not None:
                    found=valheim_keys(probe)
                    details.append("Boss keys found: "+", ".join(found) if found else "No recognized boss keys detected")
                    if found:
                        events.append(dict(group="Boss keys",message=safe(name)+" · "+", ".join(found),at=at))
            if game=="palworld":
                kind="Pal trainers" if parts[-2].lower()=="players" else "World"
                if kind=="Pal trainers":name="Trainer save"
                elif name.lower() not in ("level.sav","levelmeta.sav"):continue
            if game=="dont-starve-together":
                kind="World" if len(parts)==7 else "Survivors"
                name="Snapshot "+name
            if game=="unturned":kind="Level data"
            if game=="enshrouded":kind="World metadata" if name.endswith("_info") else "World data"
            if game=="core-keeper":kind="World metadata" if "info" in name else "World data"
            detail=marker(name,size,kind,*details)
            detail.update(at=at,bytes=st.st_size)
            rows.append(detail)
            events.append(dict(group=kind,message=safe(name)+" · "+size,at=at))
        except (ValueError,IndexError,TypeError,OSError,sqlite3.Error,struct.error,ET.ParseError,zlib.error,OverflowError):
            if not any(w.startswith("Some files") for w in warnings):warnings.append("Some files are incomplete, too large or unsupported. Refresh after saving.")
    if game=="core-keeper" and not any(r["group"]!="Selected world" for r in rows):warnings.append("No saved world files found.")
    return dict(markers=rows,events=events,warnings=warnings,saved=iso(max(r[0] for r in files)) if files else None)

if __name__=="__main__":
    server_id,game=sys.argv[1:]
    check(re.fullmatch("[a-f0-9]{24}",server_id) and game in ROOTS and os.getuid()!=0)
    fd=os.open("/var/lib/playbound-customer-runtime/"+server_id+"/data",FLAGS|os.O_DIRECTORY)
    try:
        check(os.fstat(fd).st_uid==os.getuid())
        print(json.dumps(dict(ok=True, result=snapshot(fd,game))))
    finally:os.close(fd)
