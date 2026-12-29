from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import re
from urllib.parse import urlsplit, urlencode
from api.records import handler

class Local(SimpleHTTPRequestHandler):
    def __init__(self, *args):
        super().__init__(*args, directory='public')

    def do_GET(self):
        path = urlsplit(self.path).path.rstrip('/')
        if path == '/transparency':
            self.send_response(308)
            self.send_header('Location','/legislation')
            self.end_headers()
            return
        if re.fullmatch(r'/(?:legislation|about|(?:members|learn)(?:/[^/]+)?|bill/[^/]+/[^/]+/[^/]+|sitemap(?:-[a-z]+)?\.xml)',path):
            self.path = '/api/records?' + urlencode({'page':path})
        if urlsplit(self.path).path == '/api/records':
            return handler.do_GET(self)
        if self.command == 'HEAD':
            return super().do_HEAD()
        super().do_GET()

    do_HEAD = do_GET

if __name__ == '__main__':
    print('Open http://127.0.0.1:8000')
    ThreadingHTTPServer(('127.0.0.1',8000),Local).serve_forever()
