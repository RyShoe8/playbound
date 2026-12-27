/* global Trigger, Engine, SYSTEM_ENTITY, IID_Player, IID_PlayerManager, IID_StatisticsTracker, IID_Timer, IID_Trigger, print */
/**
 * Prints the winner of a PlayBound 0 A.D. match, in place of the game's own
 * maps/scripts/NonVisualTrigger.js on the server. It must register the same
 * triggers and change the same state as that file, because every player's game
 * compares its own state with the server's.
 */
Trigger.prototype.EndGameAction = function()
{
	if (!this.once || Engine.QueryInterface(SYSTEM_ENTITY, IID_PlayerManager).GetActivePlayers().length)
		return;

	this.once = false;

	const total = counts => Math.round(counts.total ?? 0);
	const rows = [];
	for (const entity of Engine.GetEntitiesWithInterface(IID_StatisticsTracker))
	{
		const player = Engine.QueryInterface(entity, IID_Player);
		const { enemyUnitsKilled, unitsLost, enemyUnitsKilledValue, enemyBuildingsDestroyedValue, resourcesGathered } =
			Engine.QueryInterface(entity, IID_StatisticsTracker).GetStatistics();
		const gathered = ["food", "wood", "stone", "metal"].reduce((sum, type) => sum + resourcesGathered[type], 0);
		rows[player.GetPlayerID() - 1] = {
			"won": player.GetState() === "won",
			// The same sum as the game's own summary screen, without exploration.
			"score": Math.round((enemyUnitsKilledValue + enemyBuildingsDestroyedValue + gathered) / 10),
			"kills": total(enemyUnitsKilled),
			"deaths": total(unitsLost)
		};
	}
	if (rows.length !== 2 || rows.filter(row => row.won).length !== 1)
		return;

	print("PB-DUEL " + JSON.stringify({
		"event": "final",
		"winner": rows.findIndex(row => row.won),
		"score": rows.map(row => row.score),
		"kills": rows.map(row => row.kills),
		"deaths": rows.map(row => row.deaths),
		"seconds": Engine.QueryInterface(SYSTEM_ENTITY, IID_Timer).GetTime() / 1000
	}) + "\n");
};

{
	const cmpTrigger = Engine.QueryInterface(SYSTEM_ENTITY, IID_Trigger);
	cmpTrigger.RegisterTrigger("OnPlayerWon", "EndGameAction", { "enabled": true });
	cmpTrigger.RegisterTrigger("OnPlayerDefeated", "EndGameAction", { "enabled": true });
	cmpTrigger.once = true;
}
