import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import json
import dispatch as d


class DispatchTest(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root=Path(tmp.name)
        paths=patch.multiple(d,ROOT=root,STATE=root)
        paths.start()
        self.addCleanup(paths.stop)
        (root/'protection').write_text('{"at":100000,"valid":true}')
        (root/'roster').write_text('{"at":100000}')

    def test_idle_and_expired(self):
        with patch.object(d,'send') as send:
            d.drain(100000)
            send.assert_not_called()
            d.drain(100160)
            self.assertEqual({x['code'] for x in send.call_args.args[0]}, {'NETWORK_OFFLINE','MONITOR_FAILED'})
            d.drain(100161)
            self.assertEqual(send.call_count,1)

    def test_lease_replacement_is_not_an_outage(self):
        path=d.ROOT/'roster'
        path.write_text('{}')
        with patch.object(d.time,'sleep',side_effect=lambda _:path.write_text('{"at":100001}')) as wait:
            self.assertEqual(list(d.queue(100000)),[])
            wait.assert_called_once()

    def test_stuck_marker_missing_file_and_stale_lease_still_alert(self):
        path=d.ROOT/'roster'
        for value in ['{}',None,'{"at":99874}']:
            if value is None:path.unlink()
            else:path.write_text(value)
            with patch.object(d.time,'sleep') as wait:
                self.assertEqual([e['code'] for e in d.queue(100000)],['NETWORK_OFFLINE'])
                self.assertEqual(wait.call_count,10 if value=='{}' else 0)

    def test_retry_and_redaction(self):
        (d.ROOT/'history').write_text(json.dumps([dict(at=99900,code='block',key='admin'),
            dict(at=99901,code='PORT_CONFLICT',detail='private')]))
        (d.ROOT/'events').write_text(json.dumps([dict(at=99999,level='elevated',private='secret')]))
        with patch.object(d,'send',side_effect=[TimeoutError(),None]) as send:
            with self.assertRaises(TimeoutError):d.drain(100000)
            d.drain(100001)
            d.drain(100002)
            self.assertEqual(send.call_count,2)
            self.assertEqual(send.call_args.args[0],[dict(at=99999,level='elevated'),dict(at=99901,code='PORT_CONFLICT')])

    def test_bounded_catchup(self):
        (d.ROOT/'events').write_text(json.dumps([dict(at=t,level='normal') for t in range(99920,100000)]))
        with patch.object(d,'send') as send:
            for _ in range(4):d.drain(100000)
            self.assertEqual([len(c.args[0]) for c in send.call_args_list],[32,32,16])
