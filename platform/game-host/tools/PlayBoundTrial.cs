using System;
using System.IO;
using Life;
using Life.Network;
using Mirror;
using UnityEngine;

public class PlayBoundTrial : Plugin {
    public PlayBoundTrial(IGameAPI api) : base(api) {}
    public override void OnPluginInit() {
        base.OnPluginInit();
        if (Environment.GetEnvironmentVariable("PB_NOVA_TRIAL") != "1") return;
        new GameObject("PlayBoundTrial").AddComponent<SlotCheck>();
    }
}

public class SlotCheck : MonoBehaviour {
    public void Start() { InvokeRepeating("Report", 1, 1); }
    void Report() {
        if (!NetworkServer.active || Nova.server == null || Nova.serverInfo == null ||
            NetworkManager.singleton == null || Nova.serverInfo.isPublicServer) return;
        // Only report totals. Do not export the user list or connection info.
        var settings = Nova.serverInfo;
        var line = NetworkServer.connections.Count + " " + settings.serverSlot + " " +
            NetworkManager.singleton.maxConnections + " " + settings.serverPort;
        File.WriteAllText(Path.Combine(Environment.GetEnvironmentVariable("HOME"), "nova-slots.txt"), line);
    }
}
