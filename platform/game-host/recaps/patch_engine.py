"""Apply once to a private checkout of OpenRA release-20250330. No assets are modified."""
from pathlib import Path
import subprocess
import sys

root = Path(sys.argv[1]).resolve()
if subprocess.check_output(["git", "-C", root, "rev-parse", "HEAD"], text=True).strip() != "b4f3d8ae02b6bd6f4a3a5441e6d0daf7c5073787":
    raise SystemExit("Wrong OpenRA build")


def replace(path, anchor, change):
    file = root / path
    original = file.read_text()
    if original.count(anchor) != 1:
        raise SystemExit("Unexpected engine source in " + path)
    file.write_text(original.replace(anchor, change))


game = "OpenRA.Game/Game.cs"
replace(game, "static void Loop()\n\t\t{", """
        static void Loop()
        {
            if (Environment.GetEnvironmentVariable("PB_CAPTURE_DIR") != null)
            {
                RunCapture();
                Exit();
                return;
            }""")
replace(game, "public static class Game\n\t{", "public static class Game\n\t{\n" +
        Path(__file__).with_name("Capture.cs.inc").read_text())
# DrawAnnotations normally clears transient renderables. Skipping the HUD without
# releasing them would re-draw every previous frame and leave trails on the map.
replace("OpenRA.Game/Graphics/WorldRenderer.cs", "public void DrawAnnotations()", """
        public void FinishCapture()
        {
            preparedRenderables.Clear();
            preparedOverlayRenderables.Clear();
            preparedAnnotationRenderables.Clear();
        }

        public void DrawAnnotations()""")
replace("OpenRA.Game/Graphics/Viewport.cs", "public void Center(WPos pos)", """
        public void FrameBattle(WPos pos)
        {
            Center(pos);
            var half = viewportSize / 2;
            int Inside(int p, int min, int max, int edge) =>
                max - min <= edge * 2 ? (min + max) / 2 : p.Clamp(min + edge, max - edge);
            CenterLocation = new int2(
                Inside(CenterLocation.X, mapBounds.Left, mapBounds.Right, half.X + 16),
                Inside(CenterLocation.Y, mapBounds.Top, mapBounds.Bottom, half.Y + 16));
        }

        public void Center(WPos pos)""")
# Capture only the composited world, never UI, chat, annotations or cursor.
replace(game, "Renderer.BeginUI();", """Renderer.BeginUI();
                    if (exporting) worldRenderer.FinishCapture();
                    else
                    {""")
replace(game, 'using (new PerfSample("render_flip"))', """}
                using (new PerfSample("render_flip"))""")
replace("OpenRA.Game/Renderer.cs", "screenBuffer.Unbind();", """screenBuffer.Unbind();
            if (Environment.GetEnvironmentVariable("PB_CAPTURE_DIR") != null)
            {
                renderType = RenderType.None;
                return;
            }""")
replace("OpenRA.Game/Renderer.cs", "public void SaveScreenshot(string path)", """
        public void WriteCapture(System.IO.Stream output)
        {
            var data = screenBuffer.Texture.GetData();
            var stride = 4 * screenSprite.Sheet.Size.Width;
            var bytes = 4 * screenSprite.Bounds.Width;
            for (var y = 0; y < -screenSprite.Bounds.Height; y++)
                output.Write(data, stride * y, bytes);
        }

        public void SaveScreenshot(string path)""")
replace("OpenRA.Mods.Common/Traits/Health.cs", "HP = (HP - damage.Value).Clamp(0, MaxHP);", """
            var beforeHit = HP;
            HP = (HP - damage.Value).Clamp(0, MaxHP);
            if (Game.BattleLog != null && beforeHit > HP && attacker?.Owner != null &&
                self.Owner != null && self.Owner.Playable && attacker.Owner.Playable &&
                self.Owner != attacker.Owner && self.IsInWorld && self.OccupiesSpace != null)
            {
                var pos = self.CenterPosition;
                // Strategic strikes use a player actor with no physical position.
                var enemy = attacker.IsInWorld && attacker.OccupiesSpace != null ? attacker.CenterPosition : pos;
                var cost = self.Info.TraitInfoOrDefault<ValuedInfo>()?.Cost ?? 0;
                var value = System.Math.Max(1, (long)cost * (beforeHit - HP) / System.Math.Max(1, MaxHP));
                Game.BattleLog.WriteLine($"{self.World.WorldTick},{pos.X},{pos.Y},{enemy.X},{enemy.Y},{value},{(HP == 0 ? 1 : 0)},{self.Owner.ClientIndex},{attacker.Owner.ClientIndex}");
            }""")

# Tap only positional world effects from the pinned game content. The replay
# never supplies PCM, filenames, voice chat, notifications or a music track.
sound = "OpenRA.Game/Sound/Sound.cs"
replace(sound, "public bool DummyEngine { get; }", """public bool DummyEngine { get; }
        internal Action<WPos, float, ISoundFormat> CaptureEffect;""")
replace(sound, "return soundEngine.Play2D(sounds[name],\n", """
            if (CaptureEffect != null && type == SoundType.World && !headRelative && !loop && player == null)
                LoadSound(name, format => { CaptureEffect(pos, volumeModifier, format); return true; });

            return soundEngine.Play2D(sounds[name],\n""")
