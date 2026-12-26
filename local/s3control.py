"""Local only. Terraform asks S3 for bucket tags at http://<account>.localhost, which the emulator's
certificate does not cover. This takes that request in plain HTTP and passes it on over verified HTTPS."""
import http.client
import http.server
import ssl

CA = '/creds/.aws/emulator/9297/ca.pem'


class Forward(http.server.BaseHTTPRequestHandler):
    def forward(self):
        body = self.rfile.read(int(self.headers.get('content-length') or 0))
        up = http.client.HTTPSConnection('localhost', 9297, context=ssl.create_default_context(cafile=CA), timeout=20)
        up.putrequest(self.command, self.path, skip_host=True, skip_accept_encoding=True)
        for key, value in self.headers.items():
            up.putheader(key, value)
        up.endheaders(body)
        reply = up.getresponse()
        data = reply.read()
        self.send_response(reply.status)
        for key, value in reply.getheaders():
            if key.lower() not in ('content-length', 'transfer-encoding', 'connection'):
                self.send_header(key, value)
        self.send_header('content-length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    do_GET = do_POST = do_PUT = do_DELETE = do_HEAD = forward

    def log_message(self, *args):
        pass


http.server.ThreadingHTTPServer(('127.0.0.1', 9298), Forward).serve_forever()
