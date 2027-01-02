-- Tournament duties will be assigned separately for each tournament.
UPDATE "user"
SET "role" = 'user'
WHERE "role" IN ('scorekeeper', 'tournamentDirector');
--> statement-breakpoint
ALTER TABLE "user" DROP CONSTRAINT "user_role", ADD CONSTRAINT "user_role" CHECK ("role" in ('user', 'admin'));
