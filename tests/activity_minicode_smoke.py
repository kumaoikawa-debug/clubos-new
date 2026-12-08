"""活动小程序码 smoke：降级模式生成 + 内容中心纳入 + 取图 + 幂等复用。"""
import os, sys, tempfile, shutil
ROOT = '/Users/jckuma/WorkBuddy/2026-09-24-13-41-05/clubos_handover/ClubOS_NEW_WorkBuddy_Handoff_v0.25.1/clubos-new'
sys.path.insert(0, ROOT)
dbd = tempfile.mkdtemp(prefix='minicode_')
os.environ['CLUBOS_DB_PATH'] = os.path.join(dbd, 't.db')
os.environ['CLUBOS_TEST_OPEN'] = '1'
for k in ('WECHAT_MINIPROGRAM_SECRET','WECHAT_MINIPROGRAM_SECRET_1'):os.environ.pop(k,None)
import db
db.init_db()
import app as A
from fastapi.testclient import TestClient
cl = TestClient(A.app)
ok=0;bad=0
def ck(cond,name,detail=''):
    global ok,bad
    print(('ok  ' if cond else 'FAIL'), name, detail)
    if cond: ok+=1
    else: bad+=1

with A.conn() as c:
    r=c.execute('SELECT id,club_id FROM activities LIMIT 1').fetchone()
    aid, cid = r[0], r[1]
print('using activity=%d club=%d'%(aid,cid))

r=cl.post('/api/club/%d/activities/%d/minicode'%(cid,aid))
ck(r.status_code==200,'生成端点 200',str(r.status_code))
d=r.json()
ck(d.get('mode')=='h5','无凭证降级为 H5 二维码','mode='+str(d.get('mode')))
ck(d.get('scene')=='a=%d'%aid,'scene 携带活动 id',d.get('scene',''))
ck(d.get('imageUrl','').startswith('/api/club/%d/minicode-image/'%cid),'图片走鉴权路由',d.get('imageUrl',''))
asset=d.get('assetId')

r=cl.get('/api/club/%d/content'%cid)
lst=r.json() if isinstance(r.json(),list) else (r.json().get('items') or [])
ck(bool([x for x in lst if x.get('id')==asset and x.get('channel')=='minicode']),'已进入宣传渠道内容中心')
r=cl.get('/api/club/%d/content/%d'%(cid,asset))
ck(r.status_code==200 and r.json().get('content',{}).get('mode')=='h5','内容详情可读出码元数据',str(r.status_code))

r=cl.get(d['imageUrl'])
ck(r.status_code==200,'鉴权取图 200',str(r.status_code))
ck('svg' in r.headers.get('content-type',''),'降级模式返回 SVG',r.headers.get('content-type',''))
ck(cl.get('/api/club/%d/minicode-image/act_999_deadbeef.png'%cid).status_code==404,'不存在的文件 404')

r2=cl.post('/api/club/%d/activities/%d/minicode'%(cid,aid))
ck(r2.status_code==200 and r2.json().get('reused') is True,'同活动重复生成走幂等复用',str(r2.json().get('reused')))
r=cl.get('/api/club/%d/content'%cid)
lst=r.json() if isinstance(r.json(),list) else (r.json().get('items') or [])
ck(len([x for x in lst if x.get('channel')=='minicode' and x.get('activity_id')==aid])==1,'内容中心只有一条 minicode 记录')
ck(cl.get('/api/club/999/minicode-image/'+d['fileName']).status_code in (403,404,'403','404'),'跨俱乐部取图被拒')

print('=== MINICODE SMOKE: %d PASS / %d FAIL ==='%(ok,bad))
shutil.rmtree(dbd,ignore_errors=True)
sys.exit(0 if bad==0 else 1)
