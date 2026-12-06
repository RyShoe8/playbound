const noop = () => {};
module.exports = {
  unstable_cache: (fn) => fn,
  revalidateTag: noop,
  revalidatePath: noop,
  unstable_noStore: noop,
  cacheLife: noop,
  cacheTag: noop,
};
