export const PARK_LIMIT = 3 * 1024 * 1024;
export const PARK_TYPES = ["park","sv6","sc6","sv4","sc4"];
export function parkExtension(name:string) {
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase();
  return ext && PARK_TYPES.includes(ext) ? ext : null;
}
export function validPark(input:unknown):input is string {
  if (typeof input !== "string" || input.length > 4*PARK_LIMIT/3+5) return false;
  const i = input.indexOf(".");
  if(i<1 || !PARK_TYPES.includes(input.slice(0,i))) return false;
  const data=input.slice(i+1);
  return data.length>=16 && data.length%4===0 && /^[A-Za-z0-9+/]+={0,2}$/.test(data);
}
