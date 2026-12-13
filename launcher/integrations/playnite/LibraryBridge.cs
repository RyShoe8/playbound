using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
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
