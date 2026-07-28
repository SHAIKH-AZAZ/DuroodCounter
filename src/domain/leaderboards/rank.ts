export function competitionRanks(scores: readonly bigint[]) {
  let previous: bigint | undefined;
  let rank = 0;
  return scores.map((score, index) => {
    if (score !== previous) rank = index + 1;
    previous = score;
    return rank;
  });
}
