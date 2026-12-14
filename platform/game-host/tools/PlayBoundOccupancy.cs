using System;
using System.Diagnostics;
using System.Globalization;
using System.IO;

public sealed class PlayBoundOccupancy : IModApi
{
    private readonly Stopwatch clock = Stopwatch.StartNew();
    private string folder;
    private int pid;

    public void InitMod(Mod mod)
    {
        folder = Environment.GetEnvironmentVariable("HOME");
        using (var process = Process.GetCurrentProcess()) pid = process.Id;
        if (!String.IsNullOrEmpty(folder))
            ModEvents.GameUpdate.RegisterHandler(Report);
    }

    private void Report(ref ModEvents.SGameUpdateData data)
    {
        if (clock.ElapsedMilliseconds < 5000) return;
        clock.Restart();
        var world = GameManager.Instance.World;
        if (world == null || world.Players == null) return;
        var tmp = Path.Combine(folder, ".occupancy-" + Guid.NewGuid().ToString("N"));
        try
        {
            var count = world.Players.list.Count;
            var dest = Path.Combine(folder, "occupancy");
            using (var file = new FileStream(tmp, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            using (var writer = new StreamWriter(file))
                writer.Write(String.Format(CultureInfo.InvariantCulture, "{0} {1}", pid, count));
            if (File.Exists(dest)) File.Replace(tmp, dest, null);
            else File.Move(tmp, dest);
        }
        catch (UnauthorizedAccessException) { }
        catch (IOException) { }
        finally
        {
            try { File.Delete(tmp); }
            catch (UnauthorizedAccessException) { }
            catch (IOException) { }
        }
    }
}
