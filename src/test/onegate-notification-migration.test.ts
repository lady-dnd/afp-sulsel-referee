import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { Client } from 'pg';

const url = process.env['WHATSAPP_TEST_DATABASE_URL'];
if (url && !url.startsWith('postgresql://localhost:55439/')) {
  throw new Error('Run against the isolated local WhatsApp PostgreSQL fixture on port 55439 only.');
}
const client = new Client(url ? { connectionString: url } : {});
const migration = readFileSync('database/migrations/0051_repair_onegate_notification_persistence.sql', 'utf8');
const assignmentId = '11111111-1111-4111-8111-111111111111';
const claimId = '22222222-2222-4222-8222-222222222222';

describe.skipIf(!url)('OneGate notification persistence repair', () => {
beforeAll(async () => {
  await client.connect();
  await client.query(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE TABLE assignment_notifications (
      assignment_id uuid PRIMARY KEY, email_status text DEFAULT 'pending',
      email_sent_at timestamptz, email_error_code text,
      whatsapp_status text DEFAULT 'pending', whatsapp_provider text,
      whatsapp_request_id bigint, whatsapp_sent_at timestamptz,
      whatsapp_error_code text, updated_at timestamptz,
      CONSTRAINT assignment_notifications_whatsapp_provider_check
        CHECK (whatsapp_provider IS NULL OR whatsapp_provider IN ('meta', 'kirisan'))
    );
    CREATE TABLE notification_channel_claims (assignment_id uuid, channel text, claim_id uuid);
    CREATE TABLE message_delivery_ledger (
      provider text NOT NULL CONSTRAINT message_delivery_ledger_provider_check CHECK (provider = 'kirisan')
    );
    INSERT INTO assignment_notifications (assignment_id, whatsapp_provider) VALUES ('${assignmentId}', 'kirisan');
    INSERT INTO message_delivery_ledger VALUES ('kirisan');
  `);
  await client.query(migration);
});
afterAll(async () => client.end());

  it('keeps historical provider labels and rows unchanged', async () => {
    const notifications = await client.query('SELECT whatsapp_provider FROM assignment_notifications');
    const ledger = await client.query('SELECT provider FROM message_delivery_ledger');
    expect(notifications.rows).toEqual([{ whatsapp_provider: 'kirisan' }]);
    expect(ledger.rows).toEqual([{ provider: 'kirisan' }]);
  });

  it('accepts new Meta and OneGate ledger writes and rejects other providers', async () => {
    await client.query("INSERT INTO message_delivery_ledger VALUES ('meta'), ('onegate')");
    await expect(client.query("INSERT INTO message_delivery_ledger VALUES ('kirisan')")).rejects.toMatchObject({ code: '23514' });
    await expect(client.query("INSERT INTO message_delivery_ledger VALUES ('unknown')")).rejects.toMatchObject({ code: '23514' });
    expect((await client.query("SELECT provider FROM message_delivery_ledger WHERE provider IN ('meta','onegate') ORDER BY provider")).rows)
      .toEqual([{ provider: 'meta' }, { provider: 'onegate' }]);
  });

  it('finalizes OneGate only for the owning claim and persists sent status', async () => {
    await client.query('INSERT INTO notification_channel_claims VALUES ($1, $2, $3)', [assignmentId, 'whatsapp', claimId]);
    const finalize = 'SELECT finalize_notification_channel($1, $2, $3, $4, $5, $6, $7) AS count';
    const wrongClaim = await client.query(finalize, [assignmentId, 'whatsapp', assignmentId, 'sent', 'onegate', 77, null]);
    expect(wrongClaim.rows).toEqual([{ count: 0 }]);
    const legacy = await client.query(finalize, [assignmentId, 'whatsapp', claimId, 'sent', 'kirisan', 77, null]);
    expect(legacy.rows).toEqual([{ count: 0 }]);
    const correct = await client.query(finalize, [assignmentId, 'whatsapp', claimId, 'sent', 'onegate', 77, null]);
    expect(correct.rows).toEqual([{ count: 1 }]);
    expect((await client.query('SELECT whatsapp_status, whatsapp_provider, whatsapp_request_id FROM assignment_notifications')).rows)
      .toEqual([{ whatsapp_status: 'sent', whatsapp_provider: 'onegate', whatsapp_request_id: '77' }]);
    expect((await client.query('SELECT * FROM notification_channel_claims')).rows).toEqual([]);
    expect((await client.query(finalize, [assignmentId, 'whatsapp', claimId, 'sent', 'onegate', 77, null])).rows).toEqual([{ count: 0 }]);
  });

  it('preserves server-only execution privileges', async () => {
    const privileges = await client.query(`SELECT
      has_function_privilege('authenticated', 'finalize_notification_channel(uuid,text,uuid,text,text,bigint,text)', 'EXECUTE') AS authenticated,
      has_function_privilege('anon', 'finalize_notification_channel(uuid,text,uuid,text,text,bigint,text)', 'EXECUTE') AS anon,
      has_function_privilege('service_role', 'finalize_notification_channel(uuid,text,uuid,text,text,bigint,text)', 'EXECUTE') AS service_role`);
    expect(privileges.rows).toEqual([{ authenticated: false, anon: false, service_role: true }]);
  });

  it('can be reapplied without duplicating or deleting history', async () => {
    await client.query(migration);
    expect((await client.query('SELECT count(*)::int AS count FROM message_delivery_ledger')).rows).toEqual([{ count: 3 }]);
  });
});