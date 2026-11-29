"""V3 asset check: every asset in assets/manifest.js answers HTTP 200, decodes in the browser with the
size recorded in the manifest, and every url(...)/src referenced by index.html exists."""
import json, re, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright
from _harness import serve, launch, open_game, ROOT
js=(ROOT/'assets'/'manifest.js').read_text(encoding='utf-8')
M=json.loads(js[js.index('=')+1:].strip().rstrip(';'))
files=[a['file'] for a in M['assets']]
html=(ROOT/'index.html').read_text(encoding='utf-8')
refs=sorted(set(re.findall(r'url\((assets/[^)]+)\)',html))|set(re.findall(r'(?:src|href)="(assets/[^"]+)"',html)))
with sync_playwright() as p:
    httpd,url=serve();base=url.rsplit('/',1)[0]+'/'
    total=0;bad=[]
    for f in files:
        with urllib.request.urlopen(base+'assets/'+f) as r:
            body=r.read();total+=len(body)
            if r.status!=200 or not body: bad.append(f)
    assert not bad,bad
    print(f'PASS HTTP 200 for all {len(files)} manifest assets, {total} bytes ({total/1024/1024:.2f} MB)')
    missing=[r for r in refs if not (ROOT/r).exists()]
    assert not missing,missing
    print(f'PASS all {len(refs)} files referenced by index.html (CSS url()/src/href) exist')
    browser=launch(p);page=browser.new_page(viewport={'width':1280,'height':720});errors=[];failed=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('response',lambda r:failed.append((r.status,r.url)) if r.status>=400 else None)
    open_game(page,url)
    result=page.evaluate("""()=>{const out={count:0,undecoded:[],wrongSize:[]};
      for(const a of TB_MANIFEST.assets){const im=IMG[a.id];out.count++;
        if(!im||!im.complete||!im.naturalWidth)out.undecoded.push(a.file);
        else if(im.naturalWidth!==a.file_size[0]||im.naturalHeight!==a.file_size[1])out.wrongSize.push([a.file,im.naturalWidth,im.naturalHeight,a.file_size]);}
      out.errors=TB_ASSET_ERRORS.slice();return out;}""")
    assert result['count']==len(files) and not result['undecoded'] and not result['wrongSize'] and not result['errors'],result
    print(f"PASS browser decoded all {result['count']} images at their manifest sizes; loading screen hidden after load")
    assert page.evaluate("getComputedStyle(document.getElementById('loadOv')).display")=='none'
    page.locator('.dBtn-e').click();page.wait_for_timeout(500)
    for sel in ['#mathSide','#c0','#bS','#midTitle','#pauseBtn']:
        src=page.evaluate("(s)=>getComputedStyle(document.querySelector(s),'::before').borderImageSource+'|'+getComputedStyle(document.querySelector(s)).backgroundImage",sel)
        assert 'webp' in src,(sel,src)
    assert not failed,failed
    assert not errors,errors
    print('PASS 9-slice/UI images applied, no HTTP errors, no JavaScript errors')
    browser.close();httpd.shutdown()
