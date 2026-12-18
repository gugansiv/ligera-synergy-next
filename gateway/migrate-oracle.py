#!/usr/bin/env python3
"""Copy existing Blob assets to Oracle and verify each before optional cutover."""
import argparse, getpass, hashlib, hmac, http.client, json, os, re, shutil, tempfile, time
import urllib.error, urllib.parse, urllib.request
from pathlib import Path

MAX=250*1024*1024
ORIGIN='https://signage.bonappetitcafe.co.uk'
TARGET='media.bonappetitcafe.co.uk'

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs): return None
OPENER=urllib.request.build_opener(NoRedirect())

def fetch(req,timeout=60):
    return OPENER.open(req,timeout=timeout)

def json_post(route,data,token=None):
    headers={'Content-Type':'application/json'}
    if token: headers['x-access-token']=token
    req=urllib.request.Request(ORIGIN+'/api/'+route,json.dumps(data).encode(),headers,method='POST')
    try:
        with fetch(req,120) as response: return json.load(response)
    except urllib.error.HTTPError as e: raise RuntimeError('Studio API '+route+' returned '+str(e.code)) from None

def signed_head(path,mime,key):
    expiry=int(time.time())+120
    sig=hmac.new(bytes.fromhex(key),'\n'.join(['HEAD',path,mime,'0',str(expiry)]).encode(),hashlib.sha256).hexdigest()
    return '/'+path+'?'+urllib.parse.urlencode(dict(m=mime,n=0,e=expiry,s=sig))

def local_request(method,path,port,body=None,headers=None):
    conn=http.client.HTTPConnection('127.0.0.1',port,timeout=120)
    try:
        conn.request(method,path,body=body,headers=headers or {})
        response=conn.getresponse()
        out=(response.status,dict((k.lower(),v) for k,v in response.getheaders()))
        response.read(); return out
    finally: conn.close()

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('mode',choices=['copy','one','all'],default='copy',nargs='?')
    ap.add_argument('--root',default='/var/lib/ligera-media')
    ap.add_argument('--key-file',default='/etc/ligera-media/key')
    ap.add_argument('--port',type=int,default=18766)
    args=ap.parse_args()
    key=Path(args.key_file).read_text().strip()
    if not re.fullmatch('[a-f0-9]{64}',key): raise SystemExit('Invalid key.')
    password=getpass.getpass('Existing Studio administrator password: ')
    token=json_post('admin-session',{'password':password}).get('token')
    del password
    if not token: raise SystemExit('No administrator session.')
    call=lambda body:json_post('media-migration',body,token)
    totals=dict(copied=0,switched=0,failed=0,alreadyOracle=0)
    for studio in call({'action':'studios'})['studios']:
        for asset in call({'action':'list','studio':studio['id']})['assets']:
            if asset['storage']=='oracle':
                totals['alreadyOracle']+=1; continue
            identifiers={'studio':studio['id'],'id':asset['id']}
            try:
                source=call(dict(action='source',**identifiers))
                u=urllib.parse.urlsplit(source['url'])
                if u.scheme!='https' or not u.hostname or not u.hostname.endswith('.blob.vercel-storage.com') or u.username or u.password or urllib.parse.unquote(u.path)!='/'+source['path']:
                    raise RuntimeError('Unexpected media source.')
                if shutil.disk_usage(args.root).free < 5*1024**3+2*MAX: raise RuntimeError('Insufficient free disk.')
                with tempfile.TemporaryFile(dir=args.root) as tmp:
                    digest=hashlib.sha256(); size=0
                    try:
                        with fetch(urllib.request.Request(source['url']),120) as r:
                            if r.status!=200 or r.headers.get_content_type()!=source['mime']: raise RuntimeError('Original media type does not match.')
                            for chunk in iter(lambda:r.read(1024*1024),b''):
                                size+=len(chunk)
                                if size>MAX: raise RuntimeError('Media exceeds configured limit.')
                                digest.update(chunk);tmp.write(chunk)
                    except urllib.error.HTTPError as e: raise RuntimeError('Blob source unavailable: HTTP '+str(e.code)) from None
                    if size<1: raise RuntimeError('Empty source.')
                    sha=digest.hexdigest(); path=source['path']; mime=source['mime']
                    head_url=signed_head(path,mime,key)
                    status,h=local_request('HEAD',head_url,args.port)
                    if status==404:
                        target=call(dict(action='prepare',size=size,**identifiers))
                        up=urllib.parse.urlsplit(target['uploadUrl'])
                        if up.scheme!='https' or up.hostname!=TARGET or up.path!='/'+path or up.username or up.password: raise RuntimeError('Unexpected upload target.')
                        tmp.seek(0)
                        status,_=local_request('PUT',up.path+'?'+up.query,args.port,tmp,{'Content-Type':mime,'Content-Length':str(size)})
                        if status not in (201,409): raise RuntimeError('Oracle PUT returned '+str(status))
                        status,h=local_request('HEAD',head_url,args.port)
                    if status!=200 or int(h.get('content-length','-1'))!=size or h.get('x-media-sha256')!=sha:
                        raise RuntimeError('Oracle checksum verification failed. Original retained.')
                    totals['copied']+=1
                    print('Verified copy:',asset['name'],flush=True)
                    if args.mode!='copy':
                        result=call(dict(action='commit',size=size,sha256=sha,**identifiers))
                        if not (result.get('migrated') or result.get('alreadyMigrated')): raise RuntimeError('Studio did not confirm cutover.')
                        totals['switched']+=1
                        print('Switched:',asset['name'],flush=True)
                    if args.mode=='one' and totals['switched']:
                        print(json.dumps(totals)); return 1 if totals['failed'] else 0
            except Exception as e:
                totals['failed']+=1
                # Do not expose query strings (signed URLs).
                msg=re.sub(r'https?://\S+','[URL hidden]',str(e))
                print('Failed:',asset['name'],msg,flush=True)
    print(json.dumps(totals))
    return 1 if totals['failed'] else 0
if __name__=='__main__': raise SystemExit(main())
