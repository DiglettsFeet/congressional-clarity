from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import re
from urllib.parse import urlsplit
from api.records import handler

class Local(SimpleHTTPRequestHandler):
    def __init__(self, *args):
        super().__init__(*args, directory='public')

    def send_head(self):
        if re.fullmatch(r'/(?:legislation|transparency|about|(?:members|learn)(?:/[^/]+)?|bill/[^/]+/[^/]+/[^/]+)/?', urlsplit(self.path).path):
            self.path = '/index.html'
        return super().send_head()

    def do_GET(self):
        if urlsplit(self.path).path == '/api/records':
            return handler.do_GET(self)
        super().do_GET()

if __name__ == '__main__':
    print('Open http://127.0.0.1:8000')
    ThreadingHTTPServer(('127.0.0.1',8000),Local).serve_forever()
