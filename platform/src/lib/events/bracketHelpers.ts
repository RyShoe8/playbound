export function nextPowerOfTwoForTest(n: number): number {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}

// Distribute first-round byes to the highest seeds. For eight places
// this gives 1–8, 4–5, 2–7, 3–6. No match can have two empty seats.
export function seedOrder(count:number) {
  if (!Number.isSafeInteger(count) || count<2 || count>4096) throw new RangeError("Invalid bracket size");
  const size=nextPowerOfTwoForTest(count);
  let seeds=[1,2];
  while(seeds.length<size) {
    const mirror=seeds.length*2+1;
    seeds=seeds.flatMap(seed=>[seed,mirror-seed]);
  }
  return seeds.map(seed=>seed>count?null:seed);
}

export function validateScore(a:string,b:string,winner:string,scoreA:number|null,scoreB:number|null) {
  if (!a || !b || a===b || ![a,b].includes(winner))return "Choose a player in this match.";
  if(scoreA===null && scoreB===null)return null;
  if(scoreA===null || scoreB===null || [scoreA,scoreB].some(n=>!Number.isSafeInteger(n)||n<0||n>999999))
    return "Enter both scores as whole numbers or leave both blank.";
  if(scoreA===scoreB || (scoreA>scoreB)!==(winner===a))return "The winner must have the higher score.";
  return null;
}
