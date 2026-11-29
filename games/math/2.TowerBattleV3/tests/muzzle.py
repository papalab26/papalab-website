"""Projectile and laser visuals start at the art muzzle (anchors_fx), including recoil and enemy flip.

Tolerance is 4 design pixels in the 1920×1080 screen space (scene * SCN.S, before devicePixelRatio).
The idle pose (fireAnim 0, artTick 0, standing attack) must match the anchor with no animation,
so this does not only compare two calls of the same helper.
"""
import os
from PIL import Image
from playwright.sync_api import sync_playwright
from _harness import serve, launch, open_game
OUT=os.environ.get('TB_SCREENS','/tmp/tower-battle-v3-muzzle/');os.makedirs(OUT,exist_ok=True)
TOL=4  # design px on the 1920×1080 stage
SETUP="""([type,side,pt])=>{
  units=[];projs=[];efx=[];
  spawn(type,side);
  const u=units[0];
  u.id=0;u.x=side==='player'?420:520;u.state='attack';u.artTick=0;u.fireAnim=0;u.animTick=0;
  const idle=muzzleScene(u);
  const feet=unitFeet(u);
  const anchor=muzzleAnchor(type);
  const sgn=side==='player'?1:-1;
  const expect=[feet[0]+sgn*anchor[0]/3, feet[1]+anchor[1]/3];
  u.fireAnim=12;
  const fired=muzzleScene(u);
  let drawn,sim;
  if(type==='robot'){
    const x1=side==='player'?u.x+u.sz:u.x,y1=u.y+u.sz*(u.foy??0.5);
    const x2=side==='player'?x1+160:x1-160,y2=y1;
    efx.push({k:'laser',x1,y1,x2,y2,life:14,max:14,side});
    const L=laserScene(efx[0]);
    drawn=[L.x1,L.y1];sim=[wx(x1),wy(y1)];
  }else{
    const tx=side==='player'?u.x+220:u.x-220,ty=type==='airplane'?u.y+u.sz:u.y+u.sz*0.5;
    const p=fire(u,tx,ty,pt||undefined);
    projs.push(p);
    drawn=projScene(p);sim=[wx(p.x),wy(p.y)];
  }
  render();
  const screen=pt=>sceneToScreen(pt);
  const dist=(a,b)=>Math.hypot(screen(a)[0]-screen(b)[0],screen(a)[1]-screen(b)[1]);
  return {idle,expect,fired,drawn,sim,
    idleErr:dist(idle,expect),fireErr:dist(drawn,fired),simErr:dist(drawn,sim),
    recoilX:(fired[0]-idle[0])*(side==='player'?1:-1)};
}"""
with sync_playwright() as p:
    browser=launch(p);httpd,url=serve()
    page=browser.new_page(viewport={'width':1920,'height':1080});errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    open_game(page,url)
    page.evaluate("difficulty='easy';startLevel(3);prepPhase=false;paused=true")
    cases=[('soldier','player',None),('soldier','cpu',None),('tank','player',None),('tank','cpu',None),
           ('airplane','player',None),('airplane','cpu',None),('airplane','player','missile'),('airplane','cpu','missile'),
           ('robot','player',None),('robot','cpu',None)]
    for type,side,pt in cases:
        r=page.evaluate(SETUP,[type,side,pt])
        label=f'{type}/{side}'+(f'/{pt}' if pt else '')
        assert r['idleErr']<=1.5,(label,'idle anchor',r)
        assert r['fireErr']<=TOL,(label,'fired origin',r)
        assert r['simErr']>6,(label,'origin still on the sim point',r)
        if type in ('soldier','tank','robot'):
            assert r['recoilX']< -2,(label,'recoil should pull the muzzle backward',r)
        print(f'PASS {label} muzzle  idle {r["idleErr"]:.2f}px  fire {r["fireErr"]:.2f}px  off-sim {r["simErr"]:.1f}px  recoil {r["recoilX"]:.1f} scene')
    # Close-ups: one firing frame per unit and side, projectile sitting on the muzzle.
    page.set_viewport_size({'width':1920,'height':1080})
    for type,side in [('soldier','player'),('soldier','cpu'),('tank','player'),('tank','cpu'),('airplane','player'),('airplane','cpu'),('robot','player'),('robot','cpu')]:
        info=page.evaluate("""([type,side])=>{
          units=[];projs=[];efx=[];
          spawn(type,side);const u=units[0];
          u.id=0;u.x=side==='player'?640:300;u.state='attack';u.artTick=4;u.fireAnim=12;
          const tx=side==='player'?u.x+180:u.x-180;
          if(type==='robot'){
            const x1=side==='player'?u.x+u.sz:u.x,y1=u.y+u.sz*0.5;
            efx.push({k:'laser',x1,y1,x2:tx,y2:y1,life:14,max:14});
          }else{
            const p=fire(u,tx,type==='airplane'?u.y+10:u.y+u.sz*0.4);
            projs=[p];
          }
          render();
          const m=sceneToScreen(muzzleScene(u));
          return {x:m[0],y:m[1]};
        }""",[type,side])
        raw=page.locator('#cv').screenshot()
        im=Image.open(__import__('io').BytesIO(raw)).convert('RGB')
        # Canvas CSS pixels match the 1920 stage here (desktop, dpr 1).
        scale=im.width/1920
        cx,cy=info['x']*scale,info['y']*scale
        box=160 if type!='airplane' else 220
        l=max(0,int(cx-box));t=max(0,int(cy-box*0.55));r=min(im.width,int(cx+box));b=min(im.height,int(cy+box*0.7))
        crop=im.crop((l,t,r,b))
        crop.save(OUT+f'muzzle_{type}_{side}.png')
    assert not errors,errors
    print('PASS muzzle crops',OUT)
    browser.close();httpd.shutdown()
