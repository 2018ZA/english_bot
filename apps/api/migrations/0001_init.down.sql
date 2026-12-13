DROP TABLE IF EXISTS job_state, content_imports, suspicious_activity, settings, admin_audit_log,
  user_lifecycle_events, user_activity_hourly, app_sessions, events, referral_events,
  leaderboard_periods, user_daily_stats, review_logs, xp_ledger, answers, attempt_items,
  lesson_attempts, user_grammar_progress, user_words, exercises, grammar_lessons, grammar_sections,
  topic_words, word_examples, words, topics CASCADE;
DROP FUNCTION IF EXISTS ensure_events_partition(date);
ALTER TABLE IF EXISTS referral_links DROP CONSTRAINT IF EXISTS referral_links_created_by_fk;
DROP TABLE IF EXISTS users, referral_links CASCADE;
