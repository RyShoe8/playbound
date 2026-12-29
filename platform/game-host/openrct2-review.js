// Optional OpenRCT2 script for a private test park. Nothing is installed by
// the room launcher. Use ES5 for the game's embedded scripting environment.
registerPlugin({
    name: "PlayBound scenario review",
    version: "1.0",
    authors: ["PlayBound"],
    type: "remote",
    licence: "Private testing only",
    minApiVersion: 114,
    targetApiVersion: 114,
    main: function () {
        if (network.mode !== "server" || context.mode !== "normal") return;
        var started = false;
        var finished = false;
        var changed = false;
        var scenarioFile;
        var roster;

        function invalidate() {
            finished = true;
        }

        function membershipChanged() {
            if (started) changed = true;
        }

        function observe() {
            if (finished) return;
            if (network.mode !== "server" || context.mode !== "normal") return invalidate();
            if (!started && scenario.status !== "inProgress") return invalidate();
            if (!started) {
                scenarioFile = scenario.filename;
                if (!scenarioFile) return invalidate();
            }
            if (scenarioFile !== scenario.filename) return invalidate();
            if (scenario.status === "inProgress" && started) return;
            // Ignore the headless server seat. Never emit identifiers or names.
            var players = network.players;
            var keys = [];
            for (var i = 0; i < players.length; i++) {
                if (players[i].id === network.currentPlayer.id) continue;
                var key = players[i].publicKeyHash;
                if (!key || keys.indexOf(key) !== -1) return invalidate();
                keys.push(key);
            }
            keys.sort();
            if (!started) {
                if (keys.length < 2) return;
                roster = JSON.stringify(keys);
                started = true;
                return;
            }
            invalidate();
            if (changed || roster !== JSON.stringify(keys)) return;
            if (scenario.status !== "completed" && scenario.status !== "failed") return;
            console.log("PB_PARK_REVIEW " + JSON.stringify({
                outcome: scenario.status, connectedGuests: keys.length, accountsVerified: false
            }));
        }

        context.subscribe("map.change", invalidate);
        context.subscribe("network.join", membershipChanged);
        context.subscribe("network.leave", membershipChanged);
        context.subscribe("interval.tick", observe);
    }
});
