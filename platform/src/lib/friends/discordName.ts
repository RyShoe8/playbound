import PlayAvailability from "@/lib/models/PlayAvailability";
import User from "@/lib/models/User";

type Schedule = { publishLooking?: boolean; showNameOnDiscord?: boolean } | null | undefined;

/** Schedules used to have their own Discord name box. Someone who unticked it stays hidden. */
export const optedOutOnSchedule = (schedule: Schedule) =>
  Boolean(schedule?.publishLooking && schedule.showNameOnDiscord === false);

/** Usernames show in #find-players unless the player turned that off in their privacy settings. */
export const showsNameOnDiscord = (preference: unknown, schedule?: Schedule) =>
  typeof preference === "boolean" ? preference : !optedOutOnSchedule(schedule);

/** Moves an old schedule choice to the privacy setting before the schedule changes. */
export async function keepDiscordNameChoice(userId: string, schedule: Schedule) {
  if (!optedOutOnSchedule(schedule)) return;
  await User.updateOne({ _id: userId, "preferences.showNameOnDiscord": { $exists: false } },
    { $set: { "preferences.showNameOnDiscord": false } });
}

export async function discordNameSetting(userId: string, preference: unknown) {
  if (typeof preference === "boolean") return preference;
  return showsNameOnDiscord(preference, await PlayAvailability.findOne({ userId }).select("publishLooking showNameOnDiscord").lean<Schedule>());
}
