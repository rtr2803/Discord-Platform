import ast
import json
import unittest
import time
import threading
from collections import namedtuple
from http.client import HTTPConnection
from http.server import HTTPServer
from pathlib import Path
from ophanim_connector import history, handler, trusted

class MT:
    def account_info(self):
        return namedtuple('A','login server currency equity')(9007199254740995,'Test','EUR',2000)
    def history_orders_get(self,*_):
        return ()
    def history_deals_get(self,*_):
        D=namedtuple('D','ticket order position_id time_msc profit volume commission comment')
        return [D(9007199254740998+i,998,10,1234567890000+i,3,.1,-.2,'partial') for i in range(2)]
    def positions_get(self):
        return ()

class ConnectorTests(unittest.TestCase):
    def test_preserves_partial_fills_and_large_ids(self):
        end=int(time.time()); r=history(MT(),end-3600,end,True)
        self.assertEqual(len(r['deals']),2);self.assertEqual(r['deals'][0]['ticket'],'9007199254740998')
        self.assertEqual(r['deals'][1]['time_msc'],1234567890001);self.assertEqual(r['deals'][0]['commission'],-.2)
    def test_pairing_and_origin(self):
        origin='https://workspace.example';server=HTTPServer(('127.0.0.1',0),handler(MT(),origin,'test-pair-code'))
        thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
        def req(method,path,headers,body=None):
            c=HTTPConnection('127.0.0.1',server.server_port,timeout=3);c.request(method,path,body,headers);r=c.getresponse();v=r.read();c.close();return r.status,v
        try:
            h={'Origin':origin,'Host':'127.0.0.1:8765','Content-Type':'application/json'}
            self.assertEqual(req('GET','/v1/account',h)[0],401)
            self.assertEqual(req('OPTIONS','/v1/pair',{**h,'Origin':'https://other.example'})[0],403)
            self.assertEqual(req('GET','/v1/account',{**h,'Host':'untrusted.example'})[0],403)
            status,payload=req('POST','/v1/pair',h,json.dumps({'code':'test-pair-code'}));self.assertEqual(status,200)
            self.assertEqual(req('POST','/v1/pair',h,json.dumps({'code':'test-pair-code'}))[0],403)
            self.assertEqual(req('GET','/v1/account',{**h,'Authorization':'Bearer '+json.loads(payload)['token']})[0],200)
        finally:
            server.shutdown();server.server_close();thread.join()
    def test_only_read_only_sdk_calls(self):
        tree=ast.parse(Path(__file__).with_name('ophanim_connector.py').read_text())
        attrs={n.attr for n in ast.walk(tree) if isinstance(n,ast.Attribute) and isinstance(n.value,ast.Name) and n.value.id=='mt'}
        self.assertLessEqual(attrs,{'initialize','shutdown','account_info','history_orders_get','history_deals_get','positions_get'})
        self.assertFalse(trusted('http://remote.example'));self.assertFalse(trusted('https://a.example/path'))
