#!/usr/bin/env python3
"""Ligera media origin: loopback HTTP behind a trusted HTTPS reverse proxy."""
import argparse, hashlib, hmac, http.server, os, re, secrets, shutil, threading, time, urllib.parse
from pathlib import Path

MAX = 250 * 1024 * 1024
RESERVE = 5 * 1024**3
UUID = r'[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}'
TYPES = dict(jpg='image/jpeg', png='image/png', webp='image/webp', gif='image/gif',
             avif='image/avif', mp4='video/mp4', webm='video/webm')
PATH = re.compile(r'^media/(?:' + UUID + r'/)?' + UUID + r'\.(' + '|'.join(TYPES) + r')$')
ORIGINS = {'https://signage.bonappetitcafe.co.uk','https://ligera-synergy-next.vercel.app'}
SCOPE = re.compile(r'^media/(?:' + UUID + r'/)?$')
LOCK = threading.Lock()
WRITING = set()
RESERVED = 0
LIMIT = threading.BoundedSemaphore(12)

def signature(key, method, path, mime, size, expiry):
    return hmac.new(key, '\n'.join([method,path,mime,str(size),str(expiry)]).encode(), hashlib.sha256).hexdigest()

def sha256(file):
    with file.open('rb') as stream:
        return hashlib.file_digest(stream,'sha256').hexdigest() if hasattr(hashlib,'file_digest') else _hash(stream)

def _hash(stream):
    h=hashlib.sha256()
    for block in iter(lambda: stream.read(1024*1024), b''): h.update(block)
    return h.hexdigest()

class Server(http.server.ThreadingHTTPServer):
    daemon_threads=True
    allow_reuse_address=True
    request_queue_size=24

class Handler(http.server.BaseHTTPRequestHandler):
    protocol_version='HTTP/1.1'
    def log_message(self, fmt, *args):
        # Never log signed query strings or secrets.
        return
    def setup(self):
        super().setup()
        self.connection.settimeout(45)
    def respond(self,status,headers=None,body=b''):
        self.send_response(status)
        self.send_header('Cache-Control','private, no-store')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Referrer-Policy','no-referrer')
        self.send_header('Connection','close')
        origin=self.headers.get('Origin')
        if origin in ORIGINS:
            self.send_header('Access-Control-Allow-Origin', origin)
            self.send_header('Vary','Origin')
            self.send_header('Access-Control-Expose-Headers','Content-Length, Content-Range, X-Media-Sha256, Accept-Ranges')
        headers=headers or {}
        if 'Content-Length' not in headers: self.send_header('Content-Length',str(len(body)))
        for k,v in headers.items(): self.send_header(k,str(v))
        self.end_headers()
        self.close_connection=True
        if body and self.command!='HEAD': self.wfile.write(body)
    def do_OPTIONS(self):
        try:
            path=urllib.parse.urlsplit(self.path).path.lstrip('/')
            if self.headers.get('Origin') not in ORIGINS or not PATH.fullmatch(path):
                return self.respond(403)
            return self.respond(204,{'Access-Control-Allow-Methods':'GET, HEAD, PUT, OPTIONS',
                'Access-Control-Allow-Headers':'Content-Type, Range',
                'Access-Control-Max-Age':'600'})
        except (ValueError, OSError): self.close_connection=True
    def do_GET(self): self.handle_media()
    def do_HEAD(self): self.handle_media()
    def do_PUT(self): self.handle_media()
    def do_DELETE(self): self.handle_media()
    def handle_media(self):
        if not LIMIT.acquire(False): return self.respond(503)
        try: self._handle()
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            self.close_connection=True
        except (OSError, ValueError):
            self.close_connection=True
            try: self.respond(503)
            except OSError: pass
        finally: LIMIT.release()
    def _handle(self):
        global RESERVED
        origin=self.headers.get('Origin')
        if origin and origin not in ORIGINS: return self.respond(403)
        u=urllib.parse.urlsplit(self.path)
        p=u.path.lstrip('/')
        if self.command in ('GET','HEAD') and u.path=='/delivery-health' and not u.query:
            return self.respond(200,{'Content-Type':'application/json'},b'{"service":"ligera-oracle-media","status":"ready"}')
        method='PURGE' if self.command=='DELETE' else self.command
        match=PATH.fullmatch(p)
        if method=='PURGE':
            if not SCOPE.fullmatch(p): return self.respond(403)
            mime=''
        elif not match or method not in ('PUT','GET','HEAD'): return self.respond(403)
        else: mime=TYPES[match.group(1)]
        try:
            q=urllib.parse.parse_qs(u.query,strict_parsing=True,keep_blank_values=True,max_num_fields=4)
            if set(q)!=set('mnes') or any(len(v)!=1 for v in q.values()): return self.respond(403)
            if q['m'][0]!=mime or not re.fullmatch(r'\d{1,12}',q['n'][0]) or not re.fullmatch(r'\d{1,12}',q['e'][0]) or not re.fullmatch(r'[a-f0-9]{64}',q['s'][0]): return self.respond(403)
            size=int(q['n'][0]); expiry=int(q['e'][0]); sig=q['s'][0]
        except (ValueError, KeyError): return self.respond(403)
        now=int(time.time())
        if not now<=expiry<=now+3600 or not 0<=size<=MAX or (method=='PUT')!=(size>0): return self.respond(403)
        valid=lambda verb:hmac.compare_digest(sig,signature(self.server.key,verb,p,mime,size,expiry))
        if not valid(method) and not (method=='HEAD' and valid('GET')): return self.respond(403)
        target=self.server.root / p
        if method=='PURGE':
            with LOCK:
                if WRITING: return self.respond(409)
                if target.is_dir():
                    for entry in target.iterdir():
                        if entry.is_file() and not entry.is_symlink() and PATH.fullmatch(p+entry.name):
                            entry.unlink()
            return self.respond(204)
        if method=='PUT':
            if self.headers.get('Transfer-Encoding') or self.headers.get('Content-Type')!=mime or self.headers.get('Content-Length')!=str(size): return self.respond(400)
            with LOCK:
                if target in WRITING or target.exists(): return self.respond(409)
                if shutil.disk_usage(self.server.root).free-RESERVED-size<RESERVE: return self.respond(507)
                WRITING.add(target); RESERVED+=size
            temp=None
            try:
                target.parent.mkdir(parents=True,exist_ok=True,mode=0o750)
                if target.parent.is_symlink(): return self.respond(403)
                temp=self.server.root/'uploads'/(secrets.token_hex(18)+'.part')
                h=hashlib.sha256(); remaining=size
                with temp.open('xb') as dst:
                    while remaining:
                        block=self.rfile.read(min(1024*1024,remaining))
                        if not block: return self.respond(400)
                        dst.write(block); h.update(block); remaining-=len(block)
                    dst.flush(); os.fsync(dst.fileno())
                os.link(temp,target) # never overwrite
                return self.respond(201,{'X-Media-Sha256':h.hexdigest()})
            except FileExistsError: return self.respond(409)
            finally:
                if temp: temp.unlink(missing_ok=True)
                with LOCK: WRITING.discard(target); RESERVED-=size
        if not target.is_file() or target.is_symlink(): return self.respond(404)
        with target.open('rb') as stream:
            total=os.fstat(stream.fileno()).st_size
            if total<1: return self.respond(404)
            headers={'Content-Type':mime,'Content-Length':total,'Accept-Ranges':'bytes'}
            if method=='HEAD':
                headers['X-Media-Sha256']=_hash(stream)
                return self.respond(200,headers)
            start,end,status=0,total-1,200
            if self.headers.get('Range'):
                m=re.fullmatch(r'bytes=(\d*)-(\d*)',self.headers['Range'])
                if not m or not (m[1] or m[2]): return self.respond(416,{'Content-Range':f'bytes */{total}'})
                if not m[1]:
                    if int(m[2])<1: return self.respond(416,{'Content-Range':f'bytes */{total}'})
                    start=max(0,total-int(m[2]))
                else:
                    start=int(m[1]); end=min(end,int(m[2])) if m[2] else end
                if start>=total or end<start: return self.respond(416,{'Content-Range':f'bytes */{total}'})
                status=206
                headers.update({'Content-Range':f'bytes {start}-{end}/{total}','Content-Length':end-start+1})
            self.respond(status,headers)
            stream.seek(start); remaining=end-start+1
            while remaining:
                chunk=stream.read(min(1024*1024,remaining))
                if not chunk: break
                self.wfile.write(chunk); remaining-=len(chunk)

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--root',required=True); ap.add_argument('--key-file',required=True)
    ap.add_argument('--port',type=int,default=18766)
    args=ap.parse_args()
    root=Path(args.root).resolve()
    root.mkdir(mode=0o750,parents=True,exist_ok=True)
    for name in ('media','uploads'):
        d=root/name; d.mkdir(mode=0o750,exist_ok=True)
        if d.is_symlink(): raise SystemExit('Invalid storage directory')
    key=Path(args.key_file).read_text().strip()
    if not re.fullmatch(r'[a-f0-9]{64}',key): raise SystemExit('Invalid signing key')
    server=Server(('127.0.0.1',args.port),Handler)
    server.key=bytes.fromhex(key); server.root=root
    print('Ligera Oracle media ready on loopback',flush=True)
    server.serve_forever()
if __name__=='__main__': main()
