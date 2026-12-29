// One uninterrupted visit services fuel, stores and airframe in parallel.
// The host and solo flight use the same timing for discrete rounds.
export const serviceSeconds=5;

export function loadedRounds(total,progress){
  return Math.min(total,Math.floor(total*progress+1e-6));
}
