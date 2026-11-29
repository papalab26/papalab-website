"""Play all four V3 levels through the real page: lose each level (no answers / no purchases), press
retry, then win it by answering and buying, press next. Rendering runs during play so the V3
renderer is exercised in every level; screenshots go to /workspace/tower_war_v3/v3_build_screens/."""
import os
from playwright.sync_api import sync_playwright
from _harness import serve, launch, open_game
OUT=os.environ.get('TB_SCREENS','/workspace/tower_war_v3/v3_build_screens/')
os.makedirs(OUT,exist_ok=True)
LOSE="""()=>{let f=0;for(;f<90000&&running;f++){stepFrame();if(f%15===0)render();}return {frames:f,pHP,cHP,running,level:currentLevel};}"""
WIN="""(limit)=>{let f=0;for(;f<limit&&running;f++){
   if(!curQ.locked)choose(curQ.choices.indexOf(curQ.ans));
   if(!prepPhase){for(const type of ['robot','airplane','tank','soldier'])if(playerUnlocked(type)&&pPts>=UDEFS[type].cost){buy(type);break;}}
   stepFrame();if(f%15===0)render();}
   return {frames:f,pHP,cHP,running,level:currentLevel,units:units.length};}"""
with sync_playwright() as p:
    browser=launch(p);httpd,url=serve()
    page=browser.new_page(viewport={'width':1920,'height':1080});errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    open_game(page,url);page.locator('.dBtn-e').click()
    for level in range(4):
        assert page.evaluate('currentLevel')==level and page.evaluate('running&&prepPhase')
        r=page.evaluate(LOSE)
        assert r['pHP']==0 and r['cHP']>0 and not r['running'],r
        page.wait_for_timeout(900)
        assert page.locator('#ov').is_visible() and '電腦勝利' in page.locator('#ovtitle').inner_text()
        assert page.locator('#restBtn').inner_text()=='🔄 重新挑戰本關'
        page.screenshot(path=OUT+f'play_level{level+1}_lose.png')
        page.locator('#restBtn').click()
        assert page.evaluate("currentLevel")==level and page.evaluate("pHP===levelCastleHP()&&cHP===levelCastleHP('cpu')&&units.length===0&&pPts===[3,6,9,12][currentLevel]")
        print(f'PASS level {level+1} lose -> retry',r)
        mid=page.evaluate(WIN,1800+600)  # prep (30 s) + 10 s of fighting, then a mid-battle screenshot
        page.evaluate('render()');page.screenshot(path=OUT+f'play_level{level+1}_battle.png')
        r=page.evaluate(WIN,60000)
        assert r['cHP']==0 and r['pHP']>0 and not r['running'],r
        page.wait_for_timeout(900)
        title=page.locator('#ovtitle').inner_text()
        assert page.locator('#ov').is_visible() and ('勝利' in title or '全部通過' in title),title
        page.screenshot(path=OUT+f'play_level{level+1}_win.png')
        expected='🔄 再玩四關' if level==3 else '下一關 →'
        assert page.locator('#restBtn').inner_text()==expected
        page.locator('#restBtn').click()
        assert page.evaluate('currentLevel')==(level+1)%4
        print(f'PASS level {level+1} win -> {"replay from level 1" if level==3 else "next level"}',{'mid':mid,'end':r},title)
    assert not errors,errors
    print('PASS all four levels: defeat, retry, victory, next/replay with V3 rendering; no JavaScript errors')
    browser.close();httpd.shutdown()
