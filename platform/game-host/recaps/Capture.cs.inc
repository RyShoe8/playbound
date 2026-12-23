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
            var shot = 0;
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
                        shot++;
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
            System.IO.File.WriteAllText(System.IO.Path.Combine(dir, capture ? "captured" : "analyzed"),
                $"{previous},{world.Timestep},{Renderer.NativeResolution.Width},{Renderer.NativeResolution.Height}");
        }
