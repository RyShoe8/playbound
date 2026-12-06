// Resolve hook for read-only catalog scripts run outside Next.js: unstable_cache
// and revalidation become pass-throughs so lib code can be imported directly.
export async function resolve(specifier, context, next) {
  if (specifier === "next/cache") return { url: new URL("./next-cache-stub.mjs", import.meta.url).href, shortCircuit: true };
  if (specifier === "server-only") return { url: new URL("./empty.mjs", import.meta.url).href, shortCircuit: true };
  return next(specifier, context);
}
