import struct
import unittest
from director import direct, Shot
from brief import bind_duel, clean, plan
from worker import footer, object_url, read_file, ingest
from unittest.mock import patch
from urllib.error import HTTPError
from et_fixture import View, check_motion, commands, direct as direct_et, encode, oasis_captions
import os
from pathlib import Path
import tempfile


class DirectorTest(unittest.TestCase):
    def test_battle(self):
        rows = [[1,4000,8000,0,0,0,0,1,-1], [1,2000,5000,0,0,0,0,2,-1],
                [3000,1,2,200,200,10,0,1,2], [4000,1000,2000,0,0,1000,1,2,1],
                [4050,1200,2200,210,210,1000,1,1,2], [6999,700,701,900,901,2,0,1,2]]
        shots = direct(rows, 7100, 40)
        self.assertEqual([s.label for s in shots], ["Deployment  /  4x"]*2+
                         ["First contact","Main engagement","Closing exchange"])
        self.assertTrue(all(a.end <= b.start for a,b in zip(shots,shots[1:])))
        self.assertEqual(sum(s.frames() for s in shots),1050)
        self.assertEqual(shots,direct(rows,7100,40))

    def test_duel_story_is_local_to_the_shot(self):
        players=[dict(seat=0,team="North",name="Alice",outcome="Won"),
                 dict(seat=1,team="South",name="Bob",outcome="Lost")]
        metadata=b"Player@0:\n\tClientIndex: 3\n\tOutcome: Won\nPlayer@1:\n\tClientIndex: 9\n\tOutcome: Lost\n"
        with tempfile.TemporaryDirectory() as tmp, patch("framing.footer",return_value=metadata):
            root=Path(tmp)
            (root/"input.orarep").touch()
            (root/"events.csv").write_text("24,10,10,0,0,1,1,9,3\n"
                                           "25,21000,0,0,0,1,1,3,9\n"
                                           "201,0,0,0,0,1,1,3,9\n")
            cut=plan(root,[Shot(1,201,0,0,190,1,"First contact")],40,
                     dict(theme="northline",mission=1,chapter="Blitz",roster=players),30)
            self.assertEqual(cut["lead"],270)
            self.assertEqual(cut["frames"],(9+8+8)*30)
            self.assertEqual(cut["clips"][0]["caption"],"North lands the only final hit here.")
            self.assertEqual(cut["roster"][1]["hits"],2)

    def test_campaign_scores(self):
        from soundtrack import SCORES, score_edit
        scores=Path(__file__).with_name("scores")
        self.assertEqual(set(SCORES),{"dead-letter","northline","series-factorio","series-mindustry","series-valorant"})
        for key,(length,_) in SCORES.items():
            self.assertTrue((scores/(key+".flac")).is_file())
            self.assertEqual(score_edit(key,length),"[0:a]anull[music];")
        for key in ("dead-letter","northline"):
            for duration in (25,60):
                self.assertIn("acrossfade",score_edit(key,duration))
        with self.assertRaises(KeyError):
            score_edit("../other",31)

    def test_rejects_misaligned_sound(self):
        from soundtrack import compose
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            (root/"effects.s16").write_bytes(bytes(200))
            with self.assertRaisesRegex(ValueError,"drifted"):
                compose(root/"out.wav",dict(score="northline",fps=30,frames=750,lead=270,gameplay=240,et=False))

    def test_no_highlights(self):
        self.assertEqual(direct([],1000,40),[])
        self.assertEqual(direct([[5,50,20,300,0,8,0,0,0]],300,40),[])

    def test_short_mission(self):
        shots=direct([[34,1000,2000,300,0,80,0,0,1]],360,40)
        self.assertEqual(len(shots),1)
        self.assertLessEqual(shots[0].end,360)

    @unittest.skipUnless(hasattr(os,"O_NOFOLLOW"), "Linux transfer broker only")
    def test_guarded_reads(self):
        with tempfile.TemporaryDirectory() as tmp:
            media = Path(tmp)/"poster.jpg"
            media.write_bytes(b"private")
            self.assertEqual(read_file(media,7), b"private")
            with self.assertRaises(ValueError):
                read_file(media,6)
            link = Path(tmp)/"link"
            link.symlink_to(media)
            with self.assertRaises(OSError):
                read_file(link,10)

    @unittest.skipUnless(hasattr(os,"O_NOFOLLOW"), "Linux transfer broker only")
    def test_uncertain_upload_reconciles_before_removal(self):
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ,PLAYBOUND_RECAP_SPOOL=tmp):
            meta=b"Root:"
            f=Path(tmp)/("1"*24+"-"+"2"*32+".orarep")
            f.write_bytes(b"game"+struct.pack("<iii",-1,1,len(meta))+meta+struct.pack("<ii",len(meta)+4,-2))
            offer=dict(id="job",put="https://storage.invalid")
            with patch("worker.api",side_effect=[offer,offer,dict(done=True)]) as api, \
                    patch("worker.put",side_effect=[TimeoutError(),HTTPError("x",412,"exists",{},None)]):
                ingest()
                self.assertTrue(f.is_file())
                ingest()
                self.assertFalse(f.exists())
                self.assertEqual(api.call_args.args,("stored",))

    def test_et_cameras(self):
        clips=direct_et(["0 ClientUserinfoChanged: 4 n\\Duke\\t\\1",
                         "10000 DEMO: Recording server-side demo a",
                         "26000 Repair: 1", "26001 say: 4 Kill: 4 2 8:",
                         "38000 Kill: 4 2 8: private name", "39000 Kill: 4 6 8: duplicate",
                         "44000 DEMO: Stopped recording"])
        self.assertEqual([s.label for s in clips],["Engineers","Duke"])
        self.assertLessEqual(clips[0].end, clips[1].start)
        self.assertGreaterEqual(clips[0].end,26000+1250+2000)

    def test_oasis_story_uses_only_announcements_inside_the_take(self):
        shots = [View(10000,15000,1,"Engineers"), View(19000,27000,2,"First person"),
                 View(30000,35000,3,"First person")]
        oasis_captions(shots, "\n".join([
            "  12000 Allies have built the Oasis Water Pump!\x1b[0m",
            "  15000 Allies capture the Old City!",
            "  19000 Axis reclaim the Old City!",
            "  21000 Allies capture the Old City!",
            "  26000 Axis reclaim the Old City!",
            "  31000 say: Allies capture the Old City!",
        ]))
        self.assertIn("water pump",shots[0].caption)
        self.assertEqual(shots[1].caption,"The Old City changes hands 3 times.")
        self.assertIsNone(shots[2].caption)

    def test_et_holds_through_hits(self):
        clips=direct_et(["0 ClientUserinfoChanged: 6 n\\Flint\\t\\1",
                         "10000 DEMO: Recording server-side demo a",
                         "50700 Kill: 6 2 8: one", "53550 Kill: 6 5 8: two",
                         "65000 DEMO: Stopped recording"])
        self.assertEqual(len(clips),1)
        self.assertLess(clips[0].start,50700)
        self.assertGreater(clips[0].end,53550+1250)

    def test_et_capture_by_frames(self):
        shots=[View(42300,49450,5,"Piper"),View(49450,55700,6,"Flint")]
        script=commands(shots,25850)
        self.assertEqual([v.frames() for v in shots],[358,312])
        starts=[i for i,c in enumerate(script) if c=="cl_avidemo 50"]
        self.assertEqual([script[i+1] for i in starts],["wait 716","wait 624"])
        self.assertEqual(script.count("stopvideo"),2)
        self.assertIn("follow 6",script)
        with self.assertRaises(ValueError):
            commands(shots,46000)

    def test_et_rejects_drift_and_frame_loss(self):
        shot=View(42300,49450,5,"Piper")
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder)
            files=root/"home/legacy/videos"
            files.mkdir(parents=True)
            (files/"_0000.avi").touch()
            log=root/"playback.log"
            log.write_text("  42500 videos/_0000.avi\n  49650 Wrote 358:0 (v:a) frames to: videos/_0000.avi\n")
            with self.assertRaisesRegex(ValueError,"drifted"):
                encode(root,[shot])
            log.write_text("  42300 videos/_0000.avi\n  49450 Wrote 358:0 (v:a) frames to: videos/_0000.avi\n")
            with patch("et_fixture.probe",return_value={"streams":[{"avg_frame_rate":"50/1","nb_frames":"357"}]}):
                with self.assertRaisesRegex(ValueError,"Dropped"):
                    encode(root,[shot])

    def test_et_rejects_missing_short_or_silent_sound(self):
        shot=View(42300,49450,5,"Piper")
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder)
            files=root/"home/legacy/videos"
            files.mkdir(parents=True)
            (files/"_0000.avi").touch()
            log=root/"playback.log"
            video=dict(avg_frame_rate="50/1",nb_frames="358")
            sound=dict(codec_type="audio",codec_name="pcm_s16le",channels=2,sample_rate="44100",nb_frames="315755")
            with patch("et_fixture.probe",return_value={"streams":[video,sound]}) as probe:
                for blocks,reason in [(0,"Missing game audio"),(358,"drifted from camera")]:
                    log.write_text(f"  42300 videos/_0000.avi\n  49450 Wrote 358:{blocks} (v:a) frames to: videos/_0000.avi\n")
                    with self.assertRaisesRegex(ValueError,reason):
                        encode(root,[shot])
                sound["nb_frames"]="315756"
                with patch("et_fixture.subprocess.run"),patch("et_fixture.subprocess.check_output",return_value=bytes(64)):
                    for duration,reason in [("7.12","drifted in edit"),("7.16","Silent")]:
                        probe.side_effect=[{"streams":[video,sound]},{"streams":[video,dict(duration=duration)]}]
                        with self.assertRaisesRegex(ValueError,reason):
                            encode(root,[shot])

    def test_et_repeat_guard(self):
        with patch("et_fixture.subprocess.check_output",return_value="frame=20\nframe=495\n") as ff:
            self.assertEqual(check_motion("recap.mp4",500),495)
            args=ff.call_args.args[0]
            self.assertEqual(args[args.index("-t")+1],"10.0")
            ff.return_value="frame=65\n"
            with self.assertRaisesRegex(ValueError,"repeated"):
                check_motion("recap.mp4",500)

    def test_duel_credits_use_verified_names(self):
        raw=b"Root:\nPlayer@0:\n\tClientIndex: 3\n\tName: impostor\n\tOutcome: Lost\nPlayer@1:\n\tClientIndex: 9\n\tOutcome: Won\n"
        roster=[dict(name="Alice",outcome="Won"),dict(name="Bob",outcome="Lost")]
        self.assertEqual(bind_duel(raw,roster),{3:roster[1],9:roster[0]})
        with self.assertRaises(ValueError):
            bind_duel(raw.replace(b"Lost",b"Won"),roster)
        with self.assertRaises(ValueError):
            bind_duel(raw.replace(b"Index: 3",b"Index: 9"),roster)
        self.assertEqual(clean(" Ａ\n  <b>%{n}\u202e"),"Ａ <b>%{n}")

    def test_named_moments_use_seats_not_aliases(self):
        clips=direct_et(["10000 DEMO: Recording server-side demo a",
                         "21500 Kill: 7 4 8: untrusted alias", "25000 Kill: 7 2 8: bogus name",
                         "40000 DEMO: Stopped recording"],{7:1,4:0,2:2})
        self.assertEqual(len(clips),1)
        players=[dict(name=f"Player {i}",seat=i,team="Axis" if i%2 else "Allies",
                      outcome="Won" if i%2 else "Lost") for i in range(6)]
        d=plan(None,clips,20,dict(theme="dead-letter",chapter="Oasis",mission=1,roster=players),50)
        self.assertEqual(d["score"],"dead-letter")
        self.assertEqual(d["clips"][0]["seat"],1)
        self.assertEqual(d["clips"][0]["moments"],[dict(time=6.25,opponent=0),dict(time=9.75,opponent=2)])
        self.assertNotIn("alias",str(d))
        self.assertEqual(d["lead"],450)
        self.assertLessEqual(d["frames"],3000)

    def test_binding(self):
        raw = b"Root:\n\tMod: ra"
        data = b"server-packets"+struct.pack("<iii",-1,1,len(raw))+raw+struct.pack("<ii",len(raw)+4,-2)
        self.assertEqual(footer(data),raw)
        with self.assertRaises(ValueError):
            footer(data[:-2])
        for url in ["http://s3.rogly.net/playbound/campaign-recaps/v1/a",
                    "https://s3.rogly.net/playbound/nucleas/a","https://example.org/b/campaign-recaps/v1/a"]:
            with self.assertRaises(ValueError):
                object_url(url)
