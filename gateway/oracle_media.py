#!/usr/bin/env python3
"""Private, signed media gateway. Expose only behind a trusted HTTPS reverse proxy."""
import hashlib, hmac, os, re, shutil, tempfile, time, threading, json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit, parse_qs
KEY = bytes.fromhex(os.environ["GATEWAY_KEY"])
if len(KEY) < 32:
    raise ValueError("GATEWAY_KEY must be at least 32 random bytes in hex")
ROOT = Path(os.environ["GATEWAY_DATA"]).resolve()
ROOT.mkdir(mode=0o700, parents=True, exist_ok=True)
ORIGINS = set(os.environ.get("GATEWAY_ORIGINS", "").split(","))
MIME = {"jpg":"image/jpeg","png":"image/png","webp":"image/webp","gif":"image/gif","avif":"image/avif","mp4":"video/mp4","webm":"video/webm"}
UUID = r"[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}"
MEDIA = re.compile(r"media/(?:"+UUID+r"/)?"+UUID+r"\.("+"|".join(MIME)+r")\Z")
MAX = 250 * 1024 * 1024
RESERVE = 1024**3
LOCK = threading.Lock()
RESERVED = 0
class Server(ThreadingHTTPServer):
    daemon_threads = True
    slots = threading.BoundedSemaphore(12)
    def process_request(self, request, address):
        if not self.slots.acquire(False):
            request.close()
            return
        try:
            super().process_request(request, address)
        except BaseException:
            self.slots.release()
            raise
    def process_request_thread(self, request, address):
        try:
            super().process_request_thread(request, address)
        finally:
            self.slots.release()
class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def setup(self):
        super().setup()
        self.connection.settimeout(45)
    def log_message(self, fmt, *args):
        # Never log query strings containing signed capabilities.
        pass
    def response_headers(self, code, size, mime=None, extra=()):
        self.send_response(code)
        self.send_header("Content-Length", str(size))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Cache-Control", "private, no-store")
        self.send_header("Connection", "close")
        self.close_connection = True
        origin = self.headers_in.get("Origin")
        if origin and origin in ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Expose-Headers", "Content-Length, Content-Range, Accept-Ranges, Content-Type")
        if mime:
            self.send_header("Content-Type", mime)
        for k,v in extra:
            self.send_header(k,v)
        self.end_headers()
    def reply(self, code, message):
        data=json.dumps({"message":message}).encode()
        self.response_headers(code,len(data),"application/json")
        if self.command!="HEAD":
            self.wfile.write(data)
    def authorized(self):
        p=urlsplit(self.path)
        pathname=p.path.lstrip("/")
        m=MEDIA.fullmatch(pathname)
        if not m or p.path!="/"+pathname:
            self.reply(404,"Unknown media");return None
        q=parse_qs(p.query, keep_blank_values=True)
        try:
            if set(q)!={"exp","size","mime","sig"} or any(len(v)!=1 for v in q.values()):
                raise ValueError()
            exp=int(q["exp"][0]);size=int(q["size"][0]);mime=q["mime"][0]
            now=int(time.time())
            if exp<now or exp>now+86400 or mime!=MIME[m[1]] or not 0<=size<=MAX:
                raise ValueError()
            if self.command=="PUT" and not size:
                raise ValueError()
            if self.command!="PUT" and size:
                raise ValueError()
            canonical="\n".join((self.command,pathname,str(exp),str(size),mime))
            expected=hmac.new(KEY,canonical.encode(),hashlib.sha256).hexdigest()
            if not hmac.compare_digest(expected,q["sig"][0]):
                raise ValueError()
            if self.headers_in.get("Origin") and self.headers_in["Origin"] not in ORIGINS:
                raise ValueError()
        except (ValueError,KeyError):
            self.reply(403,"Invalid or expired capability");return None
        file=(ROOT/pathname).resolve()
        if ROOT not in file.parents:
            self.reply(403,"Invalid path");return None
        return file,size,mime
    @property
    def headers_in(self):
        return self.headers
    def respond(self,code,size,mime=None,extra=()):
        # HTTP handler stores incoming headers in self.headers.
        Handler.response_headers(self,code,size,mime,extra)
    def do_OPTIONS(self):
        origin=self.headers.get("Origin")
        if origin not in ORIGINS:
            self.reply(403,"Origin denied");return
        self.respond(204,0,extra=(("Access-Control-Allow-Methods","GET, HEAD, PUT, OPTIONS"),("Access-Control-Allow-Headers","Content-Type, Range"),("Access-Control-Max-Age","600")))
    def do_PUT(self):
        global RESERVED
        auth=self.authorized()
        if not auth:return
        file,size,mime=auth
        if self.headers.get("Transfer-Encoding") or self.headers.get("Content-Length")!=str(size) or self.headers.get("Content-Type")!=mime:
            self.reply(400,"Length or content type mismatch");return
        with LOCK:
            if shutil.disk_usage(ROOT).free-RESERVED-size<RESERVE:
                self.reply(507,"Storage capacity exhausted");return
            RESERVED+=size
        tmp=None
        try:
            file.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
            if file.exists():
                self.reply(409,"File already exists");return
            with tempfile.NamedTemporaryFile(dir=file.parent,prefix=".upload-",delete=False) as out:
                tmp=Path(out.name);remaining=size
                while remaining:
                    block=self.rfile.read(min(remaining,128*1024))
                    if not block:raise IOError("Incomplete upload")
                    out.write(block);remaining-=len(block)
                out.flush();os.fsync(out.fileno())
            try:
                os.link(tmp,file)
            except FileExistsError:
                self.reply(409,"File already exists");return
            self.reply(201,"Stored")
        except OSError:
            try:self.reply(503,"Storage write failed")
            except OSError:pass
        finally:
            if tmp:tmp.unlink(missing_ok=True)
            with LOCK:RESERVED-=size
    def send_media(self):
        if self.path=="/health":
            self.reply(200,"Ready");return
        auth=self.authorized()
        if not auth:return
        file,_,mime=auth
        try:f=file.open("rb")
        except FileNotFoundError:self.reply(404,"Media not found");return
        with f:
            length=os.fstat(f.fileno()).st_size
            start,end=0,length-1
            range_header=self.headers.get("Range")
            code=200;extra=[("Accept-Ranges","bytes")]
            if range_header:
                m=re.fullmatch(r"bytes=(\d*)-(\d*)",range_header)
                try:
                    if not m or not (m[1] or m[2]):raise ValueError()
                    if not m[1]:
                        n=int(m[2])
                        if n<=0:raise ValueError()
                        start=max(0,length-n)
                    else:
                        start=int(m[1])
                        end=min(end,int(m[2])) if m[2] else end
                    if start>=length or start>end:raise ValueError()
                except ValueError:
                    self.respond(416,0,extra=(("Content-Range","bytes */"+str(length)),));return
                code=206;extra.append(("Content-Range",f"bytes {start}-{end}/{length}"))
            count=end-start+1
            self.respond(code,count,mime,extra)
            if self.command=="HEAD":return
            f.seek(start)
            try:
                while count:
                    chunk=f.read(min(count,128*1024))
                    if not chunk:break
                    self.wfile.write(chunk);count-=len(chunk)
            except OSError:pass
    do_GET=send_media
    do_HEAD=send_media
    def do_DELETE(self):
        auth=self.authorized()
        if not auth:return
        file,_,_=auth
        file.unlink(missing_ok=True)
        self.respond(204,0)
if __name__=="__main__":
    Server(("127.0.0.1",int(os.environ.get("GATEWAY_PORT","8766"))),Handler).serve_forever()
