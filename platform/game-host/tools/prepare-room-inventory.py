from pathlib import Path
import os,stat,hashlib,json,sys
families = ('sonic-robo-blast-2-kart','openspades','unreal-tournament','fistful-of-frags','no-more-room-in-hell')
def inventory(base,game):
    root=base/game
    if root.is_symlink() or not root.is_dir():
        raise ValueError('Missing or linked package '+game)
    items=[]
    for p in sorted(root.rglob('*')):
        info=p.lstat()
        if stat.S_ISDIR(info.st_mode):continue
        if not stat.S_ISREG(info.st_mode) or info.st_nlink!=1 or p.name in ('playbound-private.cfg','PlayBoundStaging.ini','.env'):
            raise ValueError('Unexpected package file '+str(p))
        with p.open('rb') as src:
            digest=hashlib.file_digest(src,'sha256').hexdigest()
        items.append(dict(path=p.relative_to(root).as_posix(),bytes=info.st_size,sha256=digest))
    manifest=json.dumps(dict(game=game,files=items),separators=(',',':')).encode()
    return manifest,hashlib.sha256(manifest).hexdigest()


# Run unprivileged to prepare the manifest. The operator compares this to
# the reviewed pins before copying and verifies every destination byte.
if __name__=='__main__':
    if not os.getuid(): raise ValueError('Prepare as the restore account')
    base=Path(sys.argv[1]).resolve(strict=True)
    for game in families:
        manifest,digest=inventory(base,game)
        with (base/(game+'.json')).open('xb') as out:out.write(manifest)
        print(game,digest,flush=True)
