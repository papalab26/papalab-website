"""V3 phase A must not change gameplay: compare V3 against the live V2 page (games/math/2.TowerBattle/index.html)
value-by-value and function-by-function (Function.prototype.toString)."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright
from _harness import serve, launch, open_game, ROOT
V2=ROOT.parent/'2.TowerBattle'/'index.html'
CONSTS="JSON.stringify({UDEFS,LEVELS,UNLOCK,W,H,GY,CW,CH,P_CX,C_CX,P_SPAWN,C_SPAWN,MAX_HP,PREP_DUR,S_COLS,S_TPF,S_DIE_COLS,BG_MELODY})"
SAME=['update','stepFrame','cpuAI','refillCpuPlan','nextCpuQuestion','tickCpuQuestion','cpuSolveSeconds','cpuSpendDelay','buy','spawn','nearest',
      'fire','boom','castleHit','spawnSmoke','choose','newQ','makeChoices','questionBank','shuffle','startGame','startLevel','resultAction',
      'playerUnlocked','cpuUnlocked','levelCastleHP','togglePause','resumeGame','quitToMenu','clearRoundTimers','createFWBurst','startVictoryFW',
      'getAC','sfx','startBgMusic','stopBgMusic','_bgLoop','trackBgSource','ri']
# Functions that V3 touched; each allowed edit is listed exactly (render/HUD hooks only).
EDITED={
 'showDiff':[("debrisArr=[];resetVisuals();","debrisArr=[];")],
 'init':[("debrisArr=[];resetVisuals();","debrisArr=[];")],
 'toggleMute':[(";document.getElementById('muteBtn').classList.toggle('is-muted',muted);",";")],
 'gameOver':[("const ov=document.getElementById('ov');ov.dataset.result=pWin?'won':'lost';","const ov=document.getElementById('ov');")],
 'loop':[("lastFrame=timestamp;if(!paused)sceneT+=elapsed;","lastFrame=timestamp;")],
 'redraw':[("  pb.dataset.tone=pHP<levelCastleHP()*.3?'red':pHP<levelCastleHP()*.6?'orange':'blue'; // V3：換血條素材顏色（門檻同 V2）",
            "  if(pHP<levelCastleHP()*.3)pb.style.background='linear-gradient(90deg,#B71C1C,#EF9A9A)';\n  else if(pHP<levelCastleHP()*.6)pb.style.background='linear-gradient(90deg,#E65100,#FFCC80)';\n  else pb.style.background='linear-gradient(90deg,#48a8d7,#8ddce4)';"),
           ("const UNIT_COST_LBL={soldier:'1 點',tank:'3 點',airplane:'5 點',robot:'10 點'}; // V3：錢幣改用圖示","const UNIT_COST_LBL={soldier:'💰1點',tank:'💰3點',airplane:'💰5點',robot:'💰10點'};"),
           ("\n  updateV3Hud();\n}","\n}")],
}
SRC="(names)=>Object.fromEntries(names.map(n=>[n,typeof window[n]==='function'?window[n].toString():eval(n).toString()]))"
with sync_playwright() as p:
    browser=launch(p);httpd,url=serve()
    v2=browser.new_page();v2.set_content(V2.read_text(encoding='utf-8'))
    v3=browser.new_page();open_game(v3,url)
    c2,c3=json.loads(v2.evaluate(CONSTS)),json.loads(v3.evaluate(CONSTS))
    assert c2==c3,(c2,c3)
    print('PASS identical gameplay constants:',', '.join(c2.keys()))
    print('     costs',{k:v['cost'] for k,v in c3['UDEFS'].items()},'ranges',{k:v['range'] for k,v in c3['UDEFS'].items()},
          'start points',[l['startPoints'] for l in c3['LEVELS']],'answer points',[l['answerPoints'] for l in c3['LEVELS']])
    names=SAME+list(EDITED)
    s2,s3=v2.evaluate(SRC,names),v3.evaluate(SRC,names)
    diff=[n for n in SAME if s2[n]!=s3[n]]
    assert not diff,diff
    print(f'PASS {len(SAME)} game-logic functions are byte-identical to V2 (update, CPU AI, buy/spawn, projectiles, questions, levels, audio ...)')
    for n,edits in EDITED.items():
        t=s3[n]
        for new,old in edits:
            assert new in t,(n,new);t=t.replace(new,old)
        assert t==s2[n],(n,t,s2[n])
    print(f'PASS {len(EDITED)} functions differ from V2 only by the listed render/HUD hooks:',', '.join(EDITED))
    browser.close();httpd.shutdown()
