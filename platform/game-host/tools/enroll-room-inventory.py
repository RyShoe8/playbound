"""Promote reviewed offline room assets without trusting any paths in the restore tree."""
import hashlib,json,os,stat,sys,tempfile
from pathlib import Path
import importlib.machinery

def read_relative(root, name):
    parts=name.split('/')
    if any(p in ('','.','..') for p in parts):raise ValueError('Invalid asset path')
    directory=os.open(root,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW)
    try:
        for part in parts[:-1]:
            child=os.open(part,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW,dir_fd=directory)
            os.close(directory)
            directory=child
        return os.fdopen(os.open(parts[-1],os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK,dir_fd=directory),'rb')
    finally:
        os.close(directory)

def promote(base, game, digest):
    target=Path('/usr/local/libexec/playbound-isolated-'+game+'-data-v1')
    with read_relative(base,game+'.json') as file:
        content=file.read(1024**2)
    if hashlib.sha256(content).hexdigest()!=digest:raise ValueError('Unapproved package')
    if target.exists() or target.is_symlink():raise FileExistsError(target)
    with tempfile.TemporaryDirectory(dir=target.parent) as tmp:
        tree=Path(tmp)/'tree'
        tree.mkdir()
        for row in json.loads(content)['files']:
            with read_relative(base,game+'/'+row['path']) as src:
                info=os.fstat(src.fileno())
                if not stat.S_ISREG(info.st_mode) or info.st_size!=row['bytes']:raise ValueError('Wrong source type or size')
                path=tree/row['path']
                path.parent.mkdir(parents=True,exist_ok=True)
                h=hashlib.sha256()
                with path.open('xb') as dst:
                    while block:=src.read(1024*1024):
                        dst.write(block)
                        h.update(block)
                        if dst.tell()>row['bytes']:raise ValueError('Changed size')
                if h.hexdigest()!=row['sha256']:raise ValueError('Asset digest mismatch')
                path.chmod(0o555 if path.name in ('srcds_linux','srcds_linux64','ucc-bin') else 0o444)
        (tree/'profile.json').write_bytes(content)
        (tree/'profile.json').chmod(0o444)
        for path in tree.rglob('*'):
            if path.is_dir():path.chmod(0o555)
        tree.chmod(0o555)
        tree.rename(target)
        print('Enrolled',game,flush=True)

if __name__=='__main__':
    if os.getuid()!=0:raise ValueError('Requires operator enrollment')
    verifier=importlib.machinery.SourceFileLoader('assets','/usr/local/libexec/playbound-customer-xonotic-assets').load_module()
    for key,pin in verifier.ROOM_PINS.items():promote(Path(sys.argv[1]),key,pin)
