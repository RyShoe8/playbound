// Included in OpenRA.Game.Game only for the offline replay worker.
        public static System.IO.StreamWriter BattleLog;
        static bool exporting;

        static void RunCapture()
        {
            var dir = Environment.GetEnvironmentVariable("PB_CAPTURE_DIR");
            var scene = System.IO.Path.Combine(dir, "shots.csv");
            var shots = System.IO.File.Exists(scene) ?
                System.IO.File.ReadAllLines(scene).Select(l => l.Split(',').Select(int.Parse).ToArray()).ToArray() :
                Array.Empty<int[]>();
            var timeout = Stopwatch.StartNew();
            while (worldRenderer?.World?.IsReplay != true)
            {
                if (timeout.Elapsed.TotalSeconds > 45)
                    throw new InvalidOperationException("Replay did not open.");
                LogicTick();
                Thread.Sleep(1);
            }

            var world = worldRenderer.World;
            var replay = (ReplayConnection)OrderManager.Connection;
            if (!replay.IsValid)
                throw new InvalidOperationException("Incomplete replay.");
            exporting = true;
            world.RenderPlayer = null;
            var capture = shots.Length > 0;
            var outcomes = FileFormats.ReplayMetadata.Read(replay.Filename).GameInfo.Players;
            var combatants = world.Players.Where(p => p.Playable).ToArray();
            var decision = -1;
            using var log = capture ? null : System.IO.File.CreateText(System.IO.Path.Combine(dir, "events.csv"));
            BattleLog = log;
            using var pixels = capture ? new System.IO.BufferedStream(
                new System.IO.FileStream(System.IO.Path.Combine(dir, "frames.bgra"), System.IO.FileMode.Open, System.IO.FileAccess.Write), 1048576) : null;
            // Work in simulation time. Wall clock audio drifts during software rendering
            // and would include menu/UI sounds and skipped stretches of the replay.
            var shot = 0;
            const int rate = 22050;
            int Sample(int frames) => (int)((long)frames * world.Timestep * rate / 1000);
            int Frames(int[] cut) => (cut[1] - cut[0] + cut[5] - 1) / cut[5];
            var mix = new float[Sample(shots.Sum(Frames))];
            var preceding = 0;
            if (capture)
                Sound.CaptureEffect = (pos, gain, format) =>
                {
                    var tick = world.WorldTick;
                    var index = shot;
                    var first = preceding;
                    while (index < shots.Length && tick >= shots[index][1])
                        first += Frames(shots[index++]);
                    if (index == shots.Length || tick < shots[index][0]) return;
                    var cut = shots[index];
                    var distance = (pos - new WPos(cut[2], cut[3], 0)).HorizontalLength;
                    if (distance >= 15000 || format.Channels != 1 ||
                        (format.SampleBits != 8 && format.SampleBits != 16)) return;
                    var start = Sample(first + (tick - cut[0]) / cut[5]);
                    var stop = Sample(first + Frames(cut));
                    using var pcm = format.GetPCMInputStream();
                    using var reader = new System.IO.BinaryReader(pcm);
                    var weight = gain * (1 - distance / 15000f);
                    var src = -1;
                    var value = 0f;
                    try
                    {
                        for (var i = start; i < stop; i++)
                        {
                            var target = (i - start) * format.SampleRate / rate;
                            while (src < target)
                            {
                                value = format.SampleBits == 8 ? (reader.ReadByte() - 128) / 128f : reader.ReadInt16() / 32768f;
                                src++;
                            }
                            mix[i] += weight * value * Math.Min(1f, (stop - i) / 500f);
                        }
                    }
                    catch (System.IO.EndOfStreamException) { }
                };

            var previous = -1;
            var idle = 0;
            var army = new HashSet<int>();
            for (var step = 0; step < 500000; step++)
            {
                OrderManager.TickImmediate();
                if (OrderManager.IsOutOfSync)
                    throw new InvalidOperationException("Replay desynced.");
                if (!OrderManager.TryTick())
                {
                    if (++idle > 128) break;
                    continue;
                }

                idle = 0;
                world.Tick();
                var tick = world.WorldTick;
                if (tick == previous) continue;
                previous = tick;
                if (tick <= 250 && !capture && tick % 10 == 1)
                    foreach (var a in world.Actors)
                        if (a.Owner != null && a.Owner.Playable && a.OccupiesSpace != null && army.Add(a.Owner.ClientIndex))
                            log.WriteLine($"{tick},{a.CenterPosition.X},{a.CenterPosition.Y},0,0,0,0,{a.Owner.ClientIndex},-1");

                if (capture)
                {
                    while (shot < shots.Length && tick >= shots[shot][1])
                        preceding += Frames(shots[shot++]);
                    if (shot == shots.Length) break;
                    var s = shots[shot];
                    if (tick >= s[0])
                    {
                        var viewport = worldRenderer.Viewport;
                        viewport.AdjustZoom((float)Math.Log(s[4] / 100f / viewport.Zoom));
                        viewport.FrameBattle(new WPos(s[2], s[3], 0));
                        Sync.RunUnsynced(world, () => world.TickRender(worldRenderer));
                        if ((tick - s[0]) % s[5] == 0)
                        {
                            RenderTick();
                            Renderer.WriteCapture(pixels);
                        }
                    }
                }

                // The dedicated server can close a valid recording with FinalGameTick=0.
                // Stop after the actual decision even if an observer stayed connected.
                if (!capture && decision == -1 && combatants.All(p => p.WinState != WinState.Undefined))
                    decision = tick;
                if (world.IsGameOver || (decision >= 0 && tick >= decision + 2000 / world.Timestep) ||
                    (replay.FinalGameTick > 0 && tick >= replay.FinalGameTick)) break;
            }

            if (!capture && (outcomes.Count != combatants.Length || outcomes.Any(record =>
                record.Outcome == WinState.Undefined || !combatants.Any(p =>
                p.ClientIndex == record.ClientIndex && p.WinState == record.Outcome))))
                throw new InvalidOperationException("Simulation disagrees with the recorded result.");
            if (OrderManager.IsOutOfSync || previous < 1 || (!capture && decision < 0) ||
                (capture && previous < shots[shots.Length - 1][1] - 1))
                throw new InvalidOperationException("Recording ended early.");
            pixels?.Flush();
            if (capture)
            {
                Sound.CaptureEffect = null;
                using var audio = new System.IO.BinaryWriter(System.IO.File.Create(System.IO.Path.Combine(dir, "effects.s16")));
                foreach (var value in mix)
                    audio.Write((short)(Math.Tanh(value * .55) * 32767));
            }
            System.IO.File.WriteAllText(System.IO.Path.Combine(dir, capture ? "captured" : "analyzed"),
                $"{previous},{world.Timestep},{Renderer.NativeResolution.Width},{Renderer.NativeResolution.Height}");
        }
