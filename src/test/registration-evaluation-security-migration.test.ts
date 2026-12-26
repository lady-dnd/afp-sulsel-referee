import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { Client } from 'pg';

const url = process.env['SECURITY_TEST_DATABASE_URL'];
if (url && !url.startsWith('postgresql://nobody@localhost:55440/')) {
  throw new Error('Run against the isolated local security PostgreSQL fixture on port 55440 only.');
}
const client = new Client(url ? { connectionString: url } : {});
const migration = readFileSync('database/migrations/0062_registration_evaluation_security.sql', 'utf8');

const adminId = '00000000-0000-0000-0000-000000000001';
const adminWithoutRegionId = '00000000-0000-0000-0000-000000000002';
const targetId = '00000000-0000-0000-0000-000000000003';
const targetWithoutRegionId = '00000000-0000-0000-0000-000000000004';
const evaluatorId = '00000000-0000-0000-0000-000000000005';
const refereeId = '00000000-0000-0000-0000-000000000006';
const selfEvaluatorId = '00000000-0000-0000-0000-000000000007';
const regionId = '00000000-0000-0000-0000-000000000011';
const legacySelfEvaluationId = '00000000-0000-0000-0000-000000000012';

async function asUser<T>(userId: string, action: () => Promise<T>): Promise<T> {
  await client.query('BEGIN');
  await client.query('SET LOCAL ROLE authenticated');
  await client.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [userId]);
  try {
    const result = await action();
    await client.query('ROLLBACK');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

describe.skipIf(!url)('registration and evaluation security migration', () => {
  beforeAll(async () => {
    await client.connect();
    await client.query(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE ROLE service_role;
      CREATE SCHEMA auth;
      CREATE TYPE public.app_role AS ENUM (
        'admin_provinsi', 'admin_kab_kota', 'panitia', 'wasit',
        'evaluator', 'manajer_klub', 'official_sekolah'
      );
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
        SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      CREATE TABLE public.profiles (
        id uuid PRIMARY KEY,
        email text,
        kabupaten_kota_id uuid,
        registration_status text,
        requested_role text,
        rejected_reason text,
        approved_at timestamptz,
        approved_by uuid,
        updated_at timestamptz
      );
      CREATE TABLE public.user_roles (
        user_id uuid,
        email text,
        role public.app_role
      );
      CREATE TABLE public.evaluations (
        id uuid PRIMARY KEY,
        event_id uuid,
        referee_id uuid,
        evaluator_id uuid,
        total_score numeric(5,2),
        status text DEFAULT 'draft',
        notes text,
        submitted_at timestamptz
      );
      CREATE TABLE public.evaluation_scores (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        evaluation_id uuid,
        criteria_id uuid,
        score integer,
        notes text
      );
      ALTER TABLE public.evaluations ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.evaluation_scores ENABLE ROW LEVEL SECURITY;
      GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles, public.user_roles,
        public.evaluations, public.evaluation_scores TO authenticated;
      GRANT ALL ON public.profiles, public.user_roles,
        public.evaluations, public.evaluation_scores TO service_role;

      CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
      RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
        SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
      $$;
      CREATE FUNCTION public.is_admin(_user_id uuid)
      RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
        SELECT EXISTS (
          SELECT 1 FROM public.user_roles
          WHERE user_id = _user_id AND role IN ('admin_provinsi', 'admin_kab_kota')
        )
      $$;
      CREATE FUNCTION public.is_admin_provinsi(_user_id uuid)
      RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
        SELECT public.has_role(_user_id, 'admin_provinsi')
      $$;
      CREATE FUNCTION public.get_user_kabupaten_kota(_user_id uuid)
      RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
        SELECT CASE
          WHEN auth.uid() IS NULL OR _user_id = auth.uid() OR public.is_admin_provinsi(auth.uid())
          THEN (SELECT kabupaten_kota_id FROM public.profiles WHERE id = _user_id)
          ELSE NULL
        END
      $$;

      CREATE POLICY "Evaluators can view their own evaluations"
        ON public.evaluations FOR SELECT TO authenticated
        USING (auth.uid() = evaluator_id);

      INSERT INTO public.profiles (id, email, kabupaten_kota_id) VALUES
        ('${adminId}', 'admin@example.test', '${regionId}'),
        ('${adminWithoutRegionId}', 'admin-no-region@example.test', NULL),
        ('${targetId}', 'target@example.test', '${regionId}'),
        ('${targetWithoutRegionId}', 'target-no-region@example.test', NULL),
        ('${evaluatorId}', 'evaluator@example.test', '${regionId}'),
        ('${refereeId}', 'referee@example.test', '${regionId}'),
        ('${selfEvaluatorId}', 'self@example.test', '${regionId}');
      INSERT INTO public.user_roles (user_id, role) VALUES
        ('${adminId}', 'admin_kab_kota'),
        ('${adminWithoutRegionId}', 'admin_kab_kota'),
        ('${evaluatorId}', 'evaluator'),
        ('${refereeId}', 'wasit'),
        ('${selfEvaluatorId}', 'evaluator'),
        ('${selfEvaluatorId}', 'wasit');
      INSERT INTO public.evaluations (id, referee_id, evaluator_id, status)
        VALUES ('${legacySelfEvaluationId}', '${selfEvaluatorId}', '${selfEvaluatorId}', 'draft');
    `);
    await client.query(migration);
  });

  afterAll(async () => client.end());

  it('rejects approval when the target user has no region', async () => {
    await expect(asUser(adminId, () => client.query(
      'SELECT public.approve_registration($1, $2)',
      [targetWithoutRegionId, 'wasit'],
    ))).rejects.toMatchObject({ code: 'P0001', message: 'FORBIDDEN_REGION_SCOPE' });
  });

  it('rejects approval when the regional administrator has no region', async () => {
    await expect(asUser(adminWithoutRegionId, () => client.query(
      'SELECT public.approve_registration($1, $2)',
      [targetId, 'wasit'],
    ))).rejects.toMatchObject({ code: 'P0001', message: 'FORBIDDEN_REGION_SCOPE' });
  });

  it('still allows an administrator to approve a user in the same region', async () => {
    const result = await asUser(adminId, async () => {
      await client.query('SELECT public.approve_registration($1, $2)', [targetId, 'wasit']);
      return client.query('SELECT registration_status FROM public.profiles WHERE id = $1', [targetId]);
    });
    expect(result.rows).toEqual([{ registration_status: 'approved' }]);
  });

  it('rejects self-evaluations, self-scores, and submission of a legacy self-evaluation', async () => {
    await expect(asUser(selfEvaluatorId, () => client.query(
      `INSERT INTO public.evaluations (id, referee_id, evaluator_id)
       VALUES (gen_random_uuid(), $1, $1)`,
      [selfEvaluatorId],
    ))).rejects.toMatchObject({ code: '42501' });

    await expect(asUser(selfEvaluatorId, () => client.query(
      'INSERT INTO public.evaluation_scores (evaluation_id, criteria_id, score) VALUES ($1, gen_random_uuid(), 10)',
      [legacySelfEvaluationId],
    ))).rejects.toMatchObject({ code: '42501' });

    await expect(asUser(selfEvaluatorId, () => client.query(
      `UPDATE public.evaluations SET status = 'submitted', total_score = 10 WHERE id = $1`,
      [legacySelfEvaluationId],
    ))).rejects.toMatchObject({ code: '42501' });
  });

  it('allows an evaluator to score and submit another referee evaluation', async () => {
    const result = await asUser(evaluatorId, async () => {
      const evaluationId = '00000000-0000-0000-0000-000000000013';
      await client.query(
        'INSERT INTO public.evaluations (id, referee_id, evaluator_id) VALUES ($1, $2, $3)',
        [evaluationId, refereeId, evaluatorId],
      );
      await client.query(
        'INSERT INTO public.evaluation_scores (evaluation_id, criteria_id, score) VALUES ($1, gen_random_uuid(), 8)',
        [evaluationId],
      );
      await client.query(
        `UPDATE public.evaluations SET status = 'submitted', total_score = 8, submitted_at = now() WHERE id = $1`,
        [evaluationId],
      );
      return client.query('SELECT status, total_score FROM public.evaluations WHERE id = $1', [evaluationId]);
    });
    expect(result.rows).toEqual([{ status: 'submitted', total_score: '8.00' }]);
  });

  it('can be reapplied safely', async () => {
    await expect(client.query(migration)).resolves.toBeDefined();
  });
});
