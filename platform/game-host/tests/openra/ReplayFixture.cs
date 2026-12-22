// Use the installed upstream metadata writer. No game clients, profiles,
// credentials or actual player records are used by this offline fixture.
using System;
using System.IO;
using OpenRA;
using OpenRA.FileFormats;

var start = new DateTime(2026, 5, 2, 12, 0, 0, DateTimeKind.Utc);
foreach (var map in args)
{
    var match = new GameInformation
    {
        Mod = "ra", Version = "release-20250330", MapUid = map, MapTitle = "Fixture",
        StartTimeUtc = start, EndTimeUtc = start.AddSeconds(122)
    };
    for (int i = 0; i < 2; i++)
        match.Players.Add(new GameInformation.Player
        {
            ClientIndex = i, Name = $"Fixture {i}", Fingerprint = $"abc{i}",
            IsHuman = true, IsBot = false, Team = 0,
            Outcome = i == 0 ? WinState.Lost : WinState.Won,
            OutcomeTimestampUtc = start.AddSeconds(120)
        });
    using var data = new MemoryStream();
    using var writer = new BinaryWriter(data);
    new ReplayMetadata(match).Write(writer);
    writer.Flush();
    Console.WriteLine("METADATA " + Convert.ToBase64String(data.ToArray()));
    start = start.AddDays(1);
}
