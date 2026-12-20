// Management stays independent of acquisition. Turning off either product
// must never revoke an existing seat or stop a customer's game process.
export const managementEnabled = () =>
  process.env.SELF_HOSTED_MANAGEMENT === "1" ||
  process.env.SELF_HOSTED_PRIVATE_TEST === "1";
export const forgeEnrollment = () =>
  managementEnabled() &&
  (process.env.SELF_HOSTED_FORGE === "1" ||
    (process.env.SELF_HOSTED_PRIVATE_TEST === "1" &&
      process.env.SELF_HOSTED_FORGE !== "0"));
export const orbitEnrollment = () =>
  managementEnabled() && process.env.SELF_HOSTED_LIGHTSAIL === "1";
export const billingLive = () =>
  process.env.VERCEL_ENV === "production" &&
  process.env.SELF_HOSTED_BILLING === "live" &&
  process.env.SELF_HOSTED_MANAGEMENT === "1" &&
  process.env.STRIPE_SECRET_KEY?.startsWith("sk_live_") === true;
export const billingTest = () =>
  process.env.VERCEL_ENV !== "production" &&
  process.env.SELF_HOSTED_PRIVATE_TEST === "1" &&
  process.env.SELF_HOSTED_BILLING === "sandbox" &&
  process.env.STRIPE_SECRET_KEY?.startsWith("sk_test_") === true;
