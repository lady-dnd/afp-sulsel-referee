# Stage 1 Revalidation

Tanggal: 2027-01-01

## Hasil

- `ONEGAET_API_KEY` dihapus dari dua fallback aktif. Regression assertion merakit token typo dari beberapa string agar token itu sendiri tidak tersisa di `src/`.
- `Deno.env.get()` di `src/server/edge-runtime.ts` membaca `process.env` dan alias `SUPABASE_PUBLISHABLE_KEY` untuk `SUPABASE_ANON_KEY`. Handler memakai adapter tersebut; shared OneGate delivery membaca environment yang sama. Tidak dilakukan perubahan massal.
- `vite.config.ts` memakai Nitro `node_server`, bukan preset Cloudflare Worker. Revalidasi ini membuktikan perilaku target Node saat ini, bukan eksekusi `workerd`; jika preset Worker diaktifkan, binding `env`/`process.env` perlu diverifikasi pada runtime itu.
- Dashboard organisasi kini menampilkan `screening_notes`. Kontrak usang diselaraskan dengan helper URL foto bertanda tangan, tujuan roster aktual, filter event Panitia berbasis `organizerUserId`, guard tournament-control-center, serta repair migration CPD.
- Tes fokus OneGate: 11/11 lulus. Dashboard connectivity: 4/4 lulus. Typecheck dan build produksi lulus.
- Vitest penuh terbaru: 767 lulus, 34 gagal, 11 skip dari 812 tes. Typecheck dan production build final lulus.
- Kontrak mirror `20261230020000_add_learning_video_progress.sql` kini mengabaikan perbedaan line ending dan baris kosong saja; migration tetap tidak diubah.

## Drift Migration

34 assertion yang tersisa adalah kontrak SQL/migration. Tidak ada file historis yang diubah. Pasangan terdampak (nama file berlaku di kedua folder migrasi kecuali dinyatakan berpasangan):

- `20261229160000_account_registration_notifications.sql`, `20261229170000_account_approval_whatsapp_notification.sql`, `20261228000000_database_backups.sql`, `20261229140000_match_sheet_referee_approvals.sql`.
- `0052_category_scoped_event_booking.sql`, `20261229180000_event_recommendation_number_format.sql`, `20261229191000_event_two_stage_approval_and_referee_attachment.sql`.
- `20261230030000_add_learning_quiz_stage2.sql`, `20261230040000_add_learning_courses_cpd_stage3.sql`, `20261230050000_add_learning_certificates_compliance_stage4.sql`.
- `0065_match_player_checkin_enhancements.sql` versus `20261227180000_match_player_checkin_enhancements.sql`; `0073_match_kickoff_goalkeeper_gate.sql` versus `20261229130000_0073_match_kickoff_goalkeeper_gate.sql`.
- `20261227020000_persistent_tournament_groups_and_schedule_officials.sql`, `20261227130000_automatic_group_knockout_bracket.sql`.
- `20261230160000_onegate_whatsapp_management_foundation.sql`, `20261230170000_onegate_whatsapp_queue_otp_operations.sql`, `20261230180000_restrict_onegate_to_super_admin.sql`.
- `20261230100000_add_quiz_assignment_attempt_stage6.sql`, `20261230140000_harden_quiz_assignment_scope.sql`, `20261230060000_add_quiz_bank_video_test_stage2.sql`, `20261230070000_add_quiz_lotg_bank_stage3.sql`, `20261230080000_add_quiz_video_test_stage4.sql`, `20261230090000_add_quiz_package_builder_stage5.sql`, `20261230110000_add_quiz_analytics_profile_stage7.sql`.
- `20261229192000_event_request_letter_and_referee_assignment_letter.sql`, `20261227200000_repair_tournament_certificate_insert_policy.sql`.
- Registration dossier group: `20261231090000_registration_onboarding_dossier.sql`, `20261231100000_repair_registration_review_profile_grants.sql`, `20261231110000_harden_registration_onboarding.sql`, `20261231130000_school_onboarding_auto_profile_and_dossier_payload.sql`, `20261231140000_fix_registration_submit_role_requirements.sql`.
- `0056_tournament_confirmation_deposit_withdrawal.sql` differs even after test newline normalization.

Review this history drift before any promotion or deployment. PostgreSQL migration validation is blocked until the disposable database target is verified. No remote migration command was run.