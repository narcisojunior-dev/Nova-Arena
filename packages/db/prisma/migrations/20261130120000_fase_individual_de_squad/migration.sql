-- RN-19: fase em outro modo de jogo. Os jogadores dos squads classificados viram participantes da fase seguinte.
ALTER TYPE "RegistrationStatus" ADD VALUE IF NOT EXISTS 'STAGE_ENTRANT';

ALTER TABLE "registrations" ADD COLUMN "parentRegistrationId" UUID;

ALTER TABLE "registrations"
  ADD CONSTRAINT "registrations_parentRegistrationId_fkey"
  FOREIGN KEY ("parentRegistrationId") REFERENCES "registrations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE INDEX "registrations_parentRegistrationId_idx" ON "registrations"("parentRegistrationId");
