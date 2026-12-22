// Both filter providers mount in the same render. Share only in-flight reads,
// never keep preferences cached across users or send defaults on network errors.
type Filters = {discoveryMode?: string; compatibilityFilter?: string};
const requests = new Map<string, Promise<Filters | null>>();
export function readProfileFilters(userId: string) {
  const active = requests.get(userId);
  if (active) return active;
  const task = fetch("/api/auth/preferences", {credentials:"include",cache:"no-store"})
    .then(async response => {
      if (!response.ok) return null;
      const {preferences} = await response.json();
      return preferences && typeof preferences === "object" && !Array.isArray(preferences)
        ? preferences as Filters : null;
    })
    .catch(() => null)
    .finally(() => requests.delete(userId));
  requests.set(userId, task);
  return task;
}
export async function persistProfileFilter(change: Filters) {
  // Discovery changes can navigate immediately. Finish this small update on
  // unload rather than abandoning a PATCH while its body is still streaming.
  await fetch("/api/auth/preferences", {
    method:"PATCH", credentials:"include", keepalive:true,
    headers:{"content-type":"application/json"},body:JSON.stringify(change)
  }).catch(()=>undefined);
}
