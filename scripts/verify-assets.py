"""Compare the published static files with the compiled browser build."""
import hashlib
from pathlib import Path
import time
from urllib.request import Request, urlopen

root=Path('dist')
origin='https://doc-weave-kit.github.io/SchemaDiff/'
assets={p.relative_to(root).as_posix():p.read_bytes() for p in root.rglob('*') if p.is_file() and not p.name.endswith('.d.ts')}
assert 'index.html' in assets and 'ui/worker.js' in assets
pending=dict(assets)
for attempt in range(4):
    if attempt:
        time.sleep(12)
    for path,data in list(pending.items()):
        url=origin+path+'?revision='+hashlib.sha256(data).hexdigest()[:16]
        request=Request(url,headers={'Cache-Control':'no-cache'})
        try:
            with urlopen(request,timeout=12) as response:
                if response.status==200 and response.read()==data:
                    del pending[path]
        except OSError as err:
            print(path,err)
    if not pending:
        break
    print('Awaiting published bytes for',list(pending))
if pending:
    raise RuntimeError('Unverified assets '+str(list(pending)))
print('Verified identical published content for',len(assets),'static files')
