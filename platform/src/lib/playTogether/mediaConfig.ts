const keyPattern = /^[a-zA-Z0-9_-]{43,128}$/;
export function mediaEnabled() {
  const { NUCLEAS_MEDIA_KEY: key, NUCLEAS_MEDIA_CALLBACK_KEY: callback } = process.env;
  return !!key && !!callback && key !== callback && keyPattern.test(key) && keyPattern.test(callback);
}

// Only scheduled events backed by a real party use the party membership grant.
export function eventUsesPartyVoice(type?: string | null) {
  return mediaEnabled() && (type === "party" || type === "tournament");
}
