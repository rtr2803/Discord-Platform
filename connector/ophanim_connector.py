"""Read-only OPHANIM adapter. No network access other than local browser requests."""
import argparse
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
import secrets
import sys
import time
from urllib.parse import urlsplit, parse_qs

HOST, PORT = '127.0.0.1', 8765
IDENTIFIERS = {'ticket', 'order', 'position_id', 'position_by_id', 'identifier', 'magic', 'login', 'external_id'}


def record(v):
    # Preserve every property, including future fields; avoid JS integer rounding.
    return {k: str(x) if x is not None and (k in IDENTIFIERS or isinstance(x, int) and abs(x) > 2**53-1) else x
            for k, x in v._asdict().items()}


def account(mt):
    a = mt.account_info()
    if a is None:
        raise ValueError('No connected terminal account.')
    return record(a)


def history(mt, start, end, include_positions):
    if not (0 <= start < end <= int(time.time())+2 and end-start <= 31*86400):
        raise ValueError('Choose a history window of no more than 31 days ending no later than now.')
    a = account(mt)
    begin, finish = (datetime.fromtimestamp(v, timezone.utc) for v in (start, end))
    orders, deals = mt.history_orders_get(begin, finish), mt.history_deals_get(begin, finish)
    positions = mt.positions_get() if include_positions else ()
    if orders is None or deals is None or positions is None:
        raise ValueError('The terminal could not read the complete requested range.')
    if len(orders)+len(deals)+len(positions) > 20000:
        raise ValueError('Too many records in this window. Choose a shorter date range.')
    check = account(mt)
    if (a['login'], a['server']) != (check['login'], check['server']):
        raise ValueError('Account changed during reading. No data returned.')
    return {'version': 1, 'account': a, 'from': start, 'through': end,
            'orders': [record(x) for x in orders], 'deals': [record(x) for x in deals],
            'positions': [record(x) for x in positions] if include_positions else None}


def trusted(origin):
    u = urlsplit(origin)
    return not u.username and not u.password and u.path == '' and not u.query and not u.fragment and bool(u.netloc) and (u.scheme == 'https' or u.scheme == 'http' and u.hostname in ('localhost','127.0.0.1'))


def handler(mt, origin, code):
    if not trusted(origin):
        raise ValueError('Use the exact HTTPS application origin without a trailing slash.')
    state = {'code': code, 'token': None, 'expires': 0, 'attempts': 0}

    class LocalAPI(BaseHTTPRequestHandler):
        server_version = 'OPHANIM/1'
        timeout = 10
        def log_message(self, *_):
            pass  # Never log tokens, accounts, or trading records.
        def local(self):
            return self.client_address[0] == HOST and self.headers.get('Host') == f'{HOST}:{PORT}' and self.headers.get('Origin') == origin
        def reply(self, status, value=None):
            data = b'' if value is None else json.dumps(value, allow_nan=False, separators=(',', ':')).encode()
            self.send_response(status)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('X-Content-Type-Options', 'nosniff')
            if self.local():
                self.send_header('Access-Control-Allow-Origin', origin)
                self.send_header('Vary', 'Origin')
                self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
                self.send_header('Access-Control-Allow-Headers', 'Authorization, Content-Type')
                self.send_header('Access-Control-Allow-Private-Network', 'true')
            self.send_header('Content-Length', str(len(data)))
            self.end_headers()
            if data:
                self.wfile.write(data)
        def do_OPTIONS(self):
            self.reply(204 if self.local() else 403)
        def do_POST(self):
            if not self.local():
                return self.reply(403, {'error':'Origin denied.'})
            if self.path != '/v1/pair':
                return self.reply(404)
            if not state['code'] or state['attempts'] >= 6:
                return self.reply(403, {'error':'Restart the connector to pair again.'})
            try:
                n = int(self.headers.get('Content-Length', '0'))
                if not 0 < n <= 512 or self.headers.get('Content-Type') != 'application/json':
                    return self.reply(400)
                body = json.loads(self.rfile.read(n))
                state['attempts'] += 1
                if set(body) != {'code'} or not isinstance(body['code'], str) or not secrets.compare_digest(body['code'].encode(), state['code'].encode()):
                    return self.reply(403, {'error':'Invalid pairing code.'})
                state.update(code=None, token=secrets.token_urlsafe(32), expires=time.monotonic()+1800)
                self.reply(200, {'token':state['token'], 'expires_in':1800})
            except (ValueError, TypeError):
                self.reply(400, {'error':'Invalid pairing request.'})
        def do_GET(self):
            if not self.local():
                return self.reply(403, {'error':'Origin denied.'})
            given = self.headers.get('Authorization', '')
            if not state['token'] or time.monotonic() >= state['expires'] or not secrets.compare_digest(given.encode(), ('Bearer '+state['token']).encode()):
                return self.reply(401, {'error':'Pair with the connector first.'})
            u = urlsplit(self.path)
            try:
                if u.path == '/v1/account' and not u.query:
                    return self.reply(200, account(mt))
                if u.path == '/v1/history':
                    q = parse_qs(u.query, strict_parsing=True)
                    if set(q) != {'from','to','positions'} or any(len(v)!=1 for v in q.values()) or q['positions'][0] not in ('0','1'):
                        return self.reply(400)
                    return self.reply(200, history(mt, int(q['from'][0]), int(q['to'][0]), q['positions'][0]=='1'))
                self.reply(404)
            except (ValueError, OverflowError, OSError):
                self.reply(400, {'error':'History read failed. Check the terminal, date range and account, then retry.'})
    return LocalAPI


def main():
    parser = argparse.ArgumentParser(description='OPHANIM read-only local connector')
    parser.add_argument('--origin', help='Exact OPHANIM HTTPS origin')
    parser.add_argument('--terminal', help='Optional absolute path to terminal64.exe')
    args = parser.parse_args()
    if sys.platform != 'win32':
        raise SystemExit('The official MT5 integration requires Windows and an installed terminal.')
    origin = args.origin or input('Exact OPHANIM application origin: ').strip()
    if not trusted(origin):
        raise SystemExit('An exact trusted origin is required.')
    import MetaTrader5 as mt
    if not mt.initialize(*([args.terminal] if args.terminal else []), timeout=10000):
        raise SystemExit('Terminal not found. Open MT5, sign in, or specify --terminal.')
    try:
        account(mt)
        code = secrets.token_urlsafe(24)
        with HTTPServer((HOST,PORT),handler(mt,origin,code)) as server:
            server.timeout = 10
            print(f'Read-only connector ready for {origin}\nOne-time pairing code: {code}\nClose this window to disconnect.')
            server.serve_forever()
    finally:
        mt.shutdown()

if __name__ == '__main__':
    main()
