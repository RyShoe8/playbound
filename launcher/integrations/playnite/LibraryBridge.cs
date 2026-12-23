using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Text;
using System.Web.Script.Serialization;
using System.Windows;
using Playnite.SDK;
using Playnite.SDK.Plugins;

namespace PlayBound {
    public sealed class LibraryBridge : GenericPlugin {
        public override Guid Id { get; } = Guid.Parse("8b479e7d-e36a-4647-8119-619a17d17292");

        public LibraryBridge(IPlayniteAPI api) : base(api) {
            Properties = new GenericPluginProperties();
            api.UriHandler.RegisterSource("playbound-library", uri => {
                var args = uri.Arguments.ToArray();
                Guid id;
                if (args.Length != 2 || args[0] != "manage" || !Guid.TryParseExact(args[1], "D", out id)) return;
                var game = api.Database.Games.Get(id);
                if (game == null || game.PluginId == Guid.Empty) {
                    api.Dialogs.ShowMessage("This store game is unavailable in this Playnite library.", "PlayBound");
                    return;
                }
                var action = game.IsInstalled ? "Uninstall" : "Install";
                var answer = api.Dialogs.ShowMessage(action + " " + game.Name + " via " + game.Source?.Name + "?", "PlayBound", MessageBoxButton.YesNo);
                if (answer != MessageBoxResult.Yes) return;
                if (game.IsInstalled) api.UninstallGame(id);
                else api.InstallGame(id);
            });
        }

        public override IEnumerable<MainMenuItem> GetMainMenuItems(GetMainMenuItemsArgs args) {
            yield return new MainMenuItem { MenuSection = "@PlayBound", Description = "Share library locally with PlayBound", Action = _ => {
                Directory.CreateDirectory(Path.GetDirectoryName(LocalFile)); WriteLibrary(LocalFile);
                PlayniteApi.Dialogs.ShowMessage("In PlayBound, open Library → Owned → Sync libraries on this device.", "PlayBound");
            } };
            if (File.Exists(LocalFile)) yield return new MainMenuItem { MenuSection = "@PlayBound", Description = "Stop sharing library locally", Action = _ => File.Delete(LocalFile) };
            yield return new MainMenuItem { MenuSection = "@PlayBound", Description = "Export library for PlayBound", Action = _ => Export() };
            yield return new MainMenuItem { MenuSection = "@PlayBound", Description = "Export achievements for PlayBound", Action = _ => ExportAchievements() };
        }

        // SuccessStory is optional. Use only its public cache API, never the store clients or their credentials.
        private void ExportAchievements() {
            try {
                var plugin = PlayniteApi.Addons.Plugins.FirstOrDefault(p => p.Id == new Guid("cebe6d32-8c46-4459-b993-5a5189d60788"));
                var database = plugin?.GetType().GetProperty("PluginDatabase",
                    BindingFlags.Public | BindingFlags.Static | BindingFlags.FlattenHierarchy)?.GetValue(null);
                var read = database?.GetType().GetMethod("GetOnlyCache", new[] { typeof(Guid) });
                if (read == null) {
                    PlayniteApi.Dialogs.ShowMessage("Enable SuccessStory and refresh achievements in Playnite first.", "PlayBound");
                    return;
                }
                var games = new List<object>();
                foreach (var game in PlayniteApi.Database.Games) {
                    if (String.IsNullOrWhiteSpace(game.Source?.Name) || String.IsNullOrWhiteSpace(game.Name)) continue;
                    var data = read.Invoke(database, new object[] { game.Id });
                    if (data == null || Flag(data, "IsManual") || Flag(data, "IsIgnored")) continue;
                    var items = data.GetType().GetProperty("Items")?.GetValue(data) as System.Collections.IEnumerable;
                    if (items == null) continue;
                    var earned = new List<string>();
                    var locked = new List<string>();
                    foreach (var item in items) {
                        var unlocked = Flag(item, "IsUnlock");
                        var name = item.GetType().GetProperty("Name")?.GetValue(item) as string;
                        if (!unlocked && Flag(item, "IsHidden")) name = "Hidden achievement";
                        if (String.IsNullOrWhiteSpace(name)) name = "Unnamed achievement";
                        (unlocked ? earned : locked).Add(name.Substring(0, Math.Min(name.Length, 512)));
                    }
                    if (earned.Count + locked.Count > 0)
                        games.Add(new { store = game.Source.Name, id = game.Id.ToString("D"), title = game.Name, earned, locked });
                }
                if (games.Count == 0) {
                    PlayniteApi.Dialogs.ShowMessage("No cached platform achievements found. Refresh SuccessStory first.", "PlayBound");
                    return;
                }
                var file = PlayniteApi.Dialogs.SaveFile("Achievement progress (*.json)|*.json");
                if (String.IsNullOrEmpty(file)) return;
                var json = new JavaScriptSerializer { MaxJsonLength = Int32.MaxValue }.Serialize(new { source = "successstory", games });
                File.WriteAllText(file, json, new UTF8Encoding(false));
                PlayniteApi.Dialogs.ShowMessage("Import this JSON under My profile → Other platforms in PlayBound.", "PlayBound");
            } catch (Exception) {
                PlayniteApi.Dialogs.ShowMessage("Could not export achievements. Check SuccessStory is up to date and the destination is writable.", "PlayBound");
            }
        }

        private static bool Flag(object item, string name) {
            return (bool)item.GetType().GetProperty(name).GetValue(item);
        }

        private string LocalFile => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "PlayBoundLibrary", "playnite.json");

        public override void OnLibraryUpdated(Playnite.SDK.Events.OnLibraryUpdatedEventArgs args) {
            if (File.Exists(LocalFile)) WriteLibrary(LocalFile);
        }

        private void Export() {
            var file = PlayniteApi.Dialogs.SaveFile("JSON library (*.json)|*.json");
            if (String.IsNullOrEmpty(file)) return;
            WriteLibrary(file);
        }

        private void WriteLibrary(string file) {
            var games = PlayniteApi.Database.Games
                .Where(g => g.PluginId != Guid.Empty && !String.IsNullOrWhiteSpace(g.Source?.Name) && !String.IsNullOrWhiteSpace(g.GameId))
                .Select(g => new { store = g.Source.Name, id = g.GameId, title = g.Name, playniteId = g.Id.ToString("D"), coverUrl = g.CoverImage != null && g.CoverImage.StartsWith("https://", StringComparison.OrdinalIgnoreCase) ? g.CoverImage : null }).ToArray();
            var json = new JavaScriptSerializer { MaxJsonLength = Int32.MaxValue }.Serialize(new { source = "playnite", games });
            var temp = file + "." + Guid.NewGuid().ToString("N") + ".tmp";
            try {
                File.WriteAllText(temp, json, new UTF8Encoding(false));
                if (File.Exists(file)) File.Replace(temp, file, null);
                else File.Move(temp, file);
            } finally { if (File.Exists(temp)) File.Delete(temp); }
        }
    }
}
