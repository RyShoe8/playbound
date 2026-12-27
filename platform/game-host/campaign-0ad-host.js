/* global Engine, GameSettings, parseCmdLineArgs, print */
/**
 * PlayBound's referee for one 0 A.D. match, in place of the game's own
 * autostart/autostart_host.js. campaignDuels.js copies it into a mod that only
 * the server loads. Players keep the unchanged game.
 *
 * The host watches. The two names in pb-duel.json play, one a side, and
 * anybody else can only look on.
 */
class AutoStartHost
{
	constructor(cmdLineArgs)
	{
		this.launched = false;
		this.players = {};
		this.cmdLineArgs = cmdLineArgs;
		this.seats = Engine.ReadJSONFile("maps/pb-duel.json").seats;
		Engine.StartNetworkHost("Referee", +cmdLineArgs["autostart-port"], "", false, false);
	}

	onTick()
	{
		for (let message = Engine.PollNetworkClient(); message; message = Engine.PollNetworkClient())
			switch (message.type)
			{
			case "players":
				this.players = message.newAssignments;
				Engine.SendNetworkReady(2);
				for (const guid in this.players)
				{
					const seat = this.seats.indexOf(this.players[guid].name) + 1 || -1;
					if (this.players[guid].player !== seat)
						Engine.AssignNetworkPlayer(seat, guid);
				}
				break;
			case "ready":
				if (this.players[message.guid])
					this.players[message.guid].status = message.status;
				break;
			case "start":
				return true;
			}

		const list = Object.values(this.players);
		if (!this.launched && [1, 2].every(seat => list.some(p => p.player === seat && p.status)))
		{
			this.launched = true;
			const settings = new GameSettings().init();
			parseCmdLineArgs(settings, this.cmdLineArgs);
			settings.launchGame(this.players, false);
			print("PB-DUEL " + JSON.stringify({ "event": "start" }) + "\n");
		}
		return false;
	}
}
