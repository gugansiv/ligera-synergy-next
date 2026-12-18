#!/usr/bin/env python3
"""Copy then verify Blob assets in private Cloudflare R2. Never remove original Blob objects."""
import argparse, getpass, hashlib, json, re, tempfile, urllib.error, urllib.parse, urllib.request
MAX=250*1024*1024
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kw): return None
opener=urllib.request.build_opener(NoRedirect())
def fetch(request,timeout=120):
    return opener.open(request,timeout=timeout)
def json_post(origin,route,data,token=None):
    headers={'Content-Type':'application/json'}
    if token: headers['x-access-token']=token
    req=urllib.request.Request(origin+'/api/'+route,json.dumps(data).encode(),headers,method='POST')
    try:
        with fetch(req) as response: return json.load(response)
    except urllib.error.HTTPError as e: raise RuntimeError('Studio API '+route+' HTTP '+str(e.code)) from None
def main():
    p=argparse.ArgumentParser()
    p.add_argument('mode',choices=['copy','one','all'])
    p.add_argument('--account',required=True)
    p.add_argument('--bucket',default='ligera-media')
    args=p.parse_args()
    if not re.fullmatch('[0-9a-f]{32}',args.account) or not re.fullmatch('[a-z0-9][a-z0-9-]{1,61}[a-z0-9]',args.bucket):
        raise SystemExit('Invalid account or bucket')
    origin='https://signage.bonappetitcafe.co.uk'
    token=json_post(origin,'admin-session',{'password':getpass.getpass('Studio administrator password: ')}).get('token')
    if not token: raise SystemExit('No administrator session')
    call=lambda b:json_post(origin,'media-migration',b,token)
    counts={'verified':0,'switched':0,'alreadyR2':0,'failed':0}
    for studio in call({'action':'studios'})['studios']:
        for asset in call({'action':'list','studio':studio['id']})['assets']:
            if asset['storage']=='r2':
                counts['alreadyR2']+=1;continue
            ids={'studio':studio['id'],'id':asset['id']}
            try:
                source=call(dict(action='source',**ids)); u=urllib.parse.urlsplit(source['url'])
                if u.scheme!='https' or not u.hostname or not u.hostname.endswith('.blob.vercel-storage.com') or u.username or u.password or urllib.parse.unquote(u.path)!='/'+source['path']:
                    raise RuntimeError('Unexpected source')
                with tempfile.TemporaryFile() as f:
                    count=0;sha=hashlib.sha256()
                    try:
                        with fetch(urllib.request.Request(source['url'])) as r:
                            if r.status!=200 or r.headers.get_content_type()!=source['mime']: raise RuntimeError('Wrong source media type')
                            for chunk in iter(lambda:r.read(1024*1024),b''):
                                count+=len(chunk)
                                if count>MAX: raise RuntimeError('Media exceeds size limit')
                                sha.update(chunk);f.write(chunk)
                    except urllib.error.HTTPError as e: raise RuntimeError('Blob source unavailable: HTTP '+str(e.code)) from None
                    if count<1: raise RuntimeError('Empty source')
                    target=call(dict(action='prepare',size=count,**ids))
                    up=urllib.parse.urlsplit(target['uploadUrl'])
                    if up.scheme!='https' or up.hostname!=args.account+'.r2.cloudflarestorage.com' or up.username or up.password or urllib.parse.unquote(up.path)!='/'+args.bucket+'/'+source['path']:
                        raise RuntimeError('Unexpected R2 target')
                    f.seek(0)
                    req=urllib.request.Request(target['uploadUrl'],data=f,headers={'Content-Length':str(count),'Content-Type':source['mime'],'If-None-Match':'*'},method='PUT')
                    try:
                        with fetch(req) as r:
                            if not 200<=r.status<300: raise RuntimeError('R2 PUT failed')
                    except urllib.error.HTTPError as e:
                        if e.code!=412: raise RuntimeError('R2 PUT HTTP '+str(e.code)) from None
                    action='verify' if args.mode=='copy' else 'commit'
                    result=call(dict(action=action,size=count,sha256=sha.hexdigest(),**ids))
                    if not any(result.get(x) for x in ('verified','migrated','alreadyMigrated')): raise RuntimeError('Verification not confirmed')
                    counts['verified']+=1
                    if action=='commit': counts['switched']+=1
                    print('Verified:',asset['name'],flush=True)
                    if args.mode=='one':
                        print(json.dumps(counts));return 1 if counts['failed'] else 0
            except Exception as e:
                counts['failed']+=1
                print('Failed:',asset['name'],re.sub(r'https?://\S+','[URL hidden]',str(e)),flush=True)
    print(json.dumps(counts));return 1 if counts['failed'] else 0
if __name__=='__main__': raise SystemExit(main())
