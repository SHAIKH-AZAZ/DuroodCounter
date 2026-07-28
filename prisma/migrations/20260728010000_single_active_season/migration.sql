CREATE UNIQUE INDEX "CompetitionSeason_single_active_idx"
ON "CompetitionSeason" ((1))
WHERE "status" = 'ACTIVE';
