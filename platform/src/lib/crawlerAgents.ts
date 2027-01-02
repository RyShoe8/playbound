/**
 * Extends the framework's built-in list so crawlers get metadata in the initial
 * response. It matches how crawlers identify themselves ("ExampleBot/1.0",
 * "Example-User/1.0") instead of naming them, so new ones are covered too.
 * "bot" needs the slash: some phone models also end in "bot".
 */
export const searchAgents = "Googlebot|bot\\/|spider|crawler|-user\\/|-externalagent|-ai\\b";
