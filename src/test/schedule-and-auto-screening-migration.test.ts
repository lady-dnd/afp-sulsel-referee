import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { Client } from "pg";

const url = process.env["WORKFLOW_TEST_DATABASE_URL"];
if (url && !url.startsWith("postgresql://nobody@localhost:55441/")) {
  throw new Error("Run against the isolated local workflow PostgreSQL fixture on port 55441 only.");
}
const client = new Client(url ? { connectionString: url } : {});
const migration = readFileSync(
  "database/migrations/0063_schedule_without_referees_and_auto_screening.sql",
  "utf8",
);

const officialsMigration = readFileSync(
  "database/migrations/0064_assign_match_officials.sql",
  "utf8",
);

const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const admin = id(1);
const manager = id(2);
const organizer = id(3);
const otherManager = id(4);
const afkAdmin = id(5);
const region = id(10);
const event = id(11);
const category = id(12);
const club = id(13);
const team = id(14);
const match = id(15);
const [refereeOne, refereeTwo, unconfirmedReferee] = [id(21), id(22), id(23)];

/** Runs as the signed-in user inside a transaction that is always rolled back. */
async function asUser<T>(userId: string, action: () => Promise<T>): Promise<T> {
  await client.query("BEGIN");
  await client.query("SET LOCAL ROLE authenticated");
  await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [userId]);
  try {
    return await action();
  } finally {
    await client.query("ROLLBACK");
  }
}
const screen = () => client.query("SELECT public.validate_team_roster_screening($1) AS r", [team]);
const teamStatus = async () =>
  (await client.query("SELECT status::text FROM public.event_teams WHERE id = $1", [team])).rows[0].status;
const insertMatch = (one: string | null, two: string | null) =>
  client.query(
    "INSERT INTO public.event_matches (event_id, referee_1_id, referee_2_id) VALUES ($1, $2, $3)",
    [event, one, two],
  );
const setMatch = (assignment: string) =>
  client.query(`UPDATE public.event_matches SET ${assignment} WHERE id = '${match}'`);

const DENIED = "Only AFP/AFK may decide roster screening and freeze status";
const REFEREES_REQUIRED = "LEAD_AND_SECOND_REFEREE_REQUIRED";

describe.skipIf(!url)("schedule without referees and automatic screening", () => {
  beforeAll(async () => {
    await client.connect();
    await client.query(`
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE SCHEMA auth;
      GRANT USAGE ON SCHEMA auth TO authenticated;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
        $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      CREATE TYPE public.app_role AS ENUM ('admin_provinsi','admin_kab_kota','panitia','wasit','manajer_klub');
      CREATE TYPE public.event_team_status AS ENUM
        ('DRAFT','SUBMITTED','NEEDS_REVISION','SCREENING_PASSED','OFFICIALLY_APPROVED','REJECTED');
      CREATE TYPE public.roster_player_status AS ENUM
        ('ELIGIBLE','AGE_INVALID','AFFILIATION_INVALID','DUAL_REPRESENTATION','DOCUMENT_UNVERIFIED','SUSPENDED');
      CREATE TYPE public.player_verification_status AS ENUM ('pending','verified','rejected','suspended');
      CREATE TYPE public.tournament_category_type AS ENUM
        ('SEKOLAH_SD','SEKOLAH_SMP','SEKOLAH_SMA','MAHASISWA','AKADEMI_USIA_DINI','KLUB_UMUM','KEJURDA_AFK');
      CREATE TYPE public.match_status AS ENUM ('scheduled','in_progress','completed','postponed','cancelled');
      CREATE TABLE public.user_roles (user_id uuid, role public.app_role, region_id uuid);
      CREATE FUNCTION public.has_role(u uuid, r public.app_role) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS
        $$ SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = u AND role = r) $$;
      CREATE FUNCTION public.is_admin_provinsi(u uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS
        $$ SELECT public.has_role(u, 'admin_provinsi') $$;
      CREATE FUNCTION public.is_same_region(reg uuid, u uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS
        $$ SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = u AND region_id = reg) $$;
      CREATE TABLE public.events (id uuid PRIMARY KEY, kabupaten_kota_id uuid, created_by uuid, organizer_user_id uuid);
      CREATE TABLE public.event_categories (id uuid PRIMARY KEY, category_type public.tournament_category_type,
        min_birth_date date, max_birth_date date, min_players int, max_players int);
      CREATE TABLE public.event_teams (id uuid PRIMARY KEY, event_id uuid, category_id uuid, school_id uuid, club_id uuid,
        manager_user_id uuid, status public.event_team_status, registration_state text DEFAULT 'CONFIRMED',
        withdrawn_by uuid, withdrawn_at timestamptz, withdrawal_reason text,
        screening_notes text, screening_verified_at timestamptz, screening_verified_by uuid,
        roster_locked boolean DEFAULT false, roster_locked_at timestamptz, roster_locked_by uuid,
        submitted_at timestamptz, updated_at timestamptz);
      CREATE TABLE public.players (id uuid PRIMARY KEY, verification_status public.player_verification_status, date_of_birth date);
      CREATE TABLE public.event_team_rosters (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), team_id uuid, player_id uuid,
        screening_status public.roster_player_status, screening_reason text);
      CREATE TABLE public.player_academic_history (player_id uuid, school_id uuid, is_current boolean, status text);
      CREATE TABLE public.player_club_affiliations (player_id uuid, club_id uuid, is_active boolean);
      CREATE TABLE public.event_assignments (event_id uuid, referee_id uuid, status text, deleted_at timestamptz);
      CREATE TABLE public.event_matches (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_id uuid,
        referee_1_id uuid, referee_2_id uuid, referee_3_id uuid, timekeeper_id uuid, match_commissioner_id uuid,
        status text DEFAULT 'scheduled', status_code public.match_status DEFAULT 'scheduled');
      CREATE FUNCTION public.sync_digital_match_fields() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
        IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN NEW.status_code := NEW.status::public.match_status;
        ELSIF TG_OP = 'UPDATE' AND NEW.status_code IS DISTINCT FROM OLD.status_code THEN NEW.status := NEW.status_code::text;
        END IF; RETURN NEW; END $$;
      CREATE TRIGGER sync_digital_match_fields_trigger BEFORE INSERT OR UPDATE ON public.event_matches
        FOR EACH ROW EXECUTE FUNCTION public.sync_digital_match_fields();
      GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO authenticated;

      INSERT INTO public.user_roles VALUES ('${admin}','admin_provinsi',NULL), ('${manager}','manajer_klub','${region}'),
        ('${organizer}','panitia','${region}'), ('${otherManager}','manajer_klub','${region}'),
        ('${afkAdmin}','admin_kab_kota','${region}');
      INSERT INTO public.events VALUES ('${event}','${region}','${admin}','${organizer}');
      INSERT INTO public.event_categories VALUES ('${category}','KLUB_UMUM',NULL,NULL,2,14);
      INSERT INTO public.players VALUES ('${id(31)}','verified','2000-01-01'), ('${id(32)}','verified','2000-01-01');
      INSERT INTO public.player_club_affiliations VALUES ('${id(31)}','${club}',true), ('${id(32)}','${club}',true);
      INSERT INTO public.event_teams (id, event_id, category_id, club_id, manager_user_id, status)
        VALUES ('${team}','${event}','${category}','${club}','${manager}','SUBMITTED');
      INSERT INTO public.event_team_rosters (team_id, player_id) VALUES ('${team}','${id(31)}'), ('${team}','${id(32)}');
      INSERT INTO public.event_assignments VALUES ('${event}','${refereeOne}','confirmed',NULL),
        ('${event}','${refereeTwo}','confirmed',NULL), ('${event}','${unconfirmedReferee}','pending',NULL);
      INSERT INTO public.event_matches (id, event_id) VALUES ('${match}','${event}');
    `);
    await client.query(migration);
    await client.query(officialsMigration);
    await client.query(`
      CREATE TRIGGER zz_guard_event_team_association_screening BEFORE UPDATE ON public.event_teams
        FOR EACH ROW EXECUTE FUNCTION public.guard_event_team_association_screening();
    `);
  });

  afterAll(async () => client.end());

  it("schedules a match without referees", async () => {
    await expect(asUser(admin, () => insertMatch(null, null))).resolves.toBeDefined();
  });

  it("still requires both referees together, and only confirmed ones", async () => {
    await expect(asUser(admin, () => insertMatch(refereeOne, null))).rejects.toThrow(REFEREES_REQUIRED);
    await expect(asUser(admin, () => insertMatch(refereeOne, unconfirmedReferee))).rejects.toThrow(
      "MATCH_OFFICIAL_NOT_CONFIRMED_FOR_EVENT",
    );
  });

  it.each(["status = 'in_progress'", "status_code = 'in_progress'", "status = 'completed'"])(
    "refuses %s without both referees",
    async (assignment) => {
      await expect(asUser(admin, () => setMatch(assignment))).rejects.toThrow(REFEREES_REQUIRED);
    },
  );

  it("starts once both referees are assigned, and then keeps them mandatory", async () => {
    await asUser(admin, async () => {
      await setMatch(`referee_1_id = '${refereeOne}', referee_2_id = '${refereeTwo}'`);
      await setMatch("status = 'in_progress'");
      await expect(setMatch("referee_1_id = NULL, referee_2_id = NULL")).rejects.toThrow(REFEREES_REQUIRED);
    });
  });

  it("lets only AFP/AFK admins place confirmed officials, one position each", async () => {
    const assign = (one: string, two: string) =>
      client.query("SELECT public.assign_match_officials_rpc($1, $2, $3)", [match, one, two]);
    for (const actor of [admin, afkAdmin]) {
      await asUser(actor, async () => {
        await assign(refereeOne, refereeTwo);
        await expect(setMatch("status = 'in_progress'")).resolves.toBeDefined();
      });
    }
    for (const actor of [organizer, manager, refereeOne]) {
      await expect(asUser(actor, () => assign(refereeOne, refereeTwo))).rejects.toMatchObject({
        code: "42501",
      });
    }
    await expect(asUser(admin, () => assign(refereeOne, refereeOne))).rejects.toThrow("MATCH_OFFICIAL_DUPLICATED");
    await expect(asUser(admin, () => assign(refereeOne, unconfirmedReferee))).rejects.toThrow(
      "MATCH_OFFICIAL_NOT_CONFIRMED_FOR_EVENT",
    );
  });

  it.each([["team manager", manager], ["event organizer", organizer]])(
    "runs automatic screening during registration by the %s",
    async (_label, actor) => {
      await asUser(actor, async () => {
        await screen();
        expect(await teamStatus()).toBe("SCREENING_PASSED");
      });
    },
  );

  it.each(["SCREENING_PASSED", "OFFICIALLY_APPROVED", "REJECTED"])(
    "prevents managers and organizers from setting %s themselves, even after screening",
    async (status) => {
      for (const actor of [manager, organizer]) {
        await expect(asUser(actor, () =>
          client.query("UPDATE public.event_teams SET status = $1 WHERE id = $2", [status, team]),
        )).rejects.toThrow(DENIED);
      }
      if (status === "SCREENING_PASSED") return;
      await expect(asUser(manager, async () => {
        await screen();
        await client.query("UPDATE public.event_teams SET status = $1 WHERE id = $2", [status, team]);
      })).rejects.toThrow(DENIED);
    },
  );

  it("prevents managers from locking the roster or re-screening an approved team", async () => {
    await expect(asUser(manager, () =>
      client.query("UPDATE public.event_teams SET roster_locked = true WHERE id = $1", [team]),
    )).rejects.toThrow(DENIED);
    await expect(asUser(admin, async () => {
      await client.query("UPDATE public.event_teams SET status = 'OFFICIALLY_APPROVED' WHERE id = $1", [team]);
      await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [manager]);
      await screen();
    })).rejects.toThrow(DENIED);
  });

  it("lets only the manager re-screen after AFP/AFK asked for a revision", async () => {
    const afterRevision = (actor: string) => asUser(afkAdmin, async () => {
      await client.query("UPDATE public.event_teams SET status = 'NEEDS_REVISION' WHERE id = $1", [team]);
      await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [actor]);
      await screen();
      return teamStatus();
    });
    await expect(afterRevision(manager)).resolves.toBe("SCREENING_PASSED");
    await expect(afterRevision(organizer)).rejects.toThrow(DENIED);
  });

  it("refuses screening by an unrelated manager and still lets AFP/AFK approve", async () => {
    await expect(asUser(otherManager, screen)).rejects.toThrow("Not authorized to screen this team");
    for (const actor of [admin, afkAdmin]) {
      await asUser(actor, async () => {
        await client.query("UPDATE public.event_teams SET status = 'OFFICIALLY_APPROVED' WHERE id = $1", [team]);
        expect(await teamStatus()).toBe("OFFICIALLY_APPROVED");
      });
    }
  });

  it("can be reapplied safely", async () => {
    await expect(client.query(migration)).resolves.toBeDefined();
    await expect(client.query(officialsMigration)).resolves.toBeDefined();
  });
});
