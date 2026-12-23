export function avatarUrl(image: unknown, id: string): string | null {
  return typeof image === "string" && image.startsWith(`/api/avatars/${id}?v=`) &&
    /^\/api\/avatars\/[a-f0-9]{24}\?v=[a-f0-9-]{36}$/.test(image) ? image : null;
}
