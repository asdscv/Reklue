-- traffic_ai_source_test.sql — mig 294: AI-answer referrers get their own source, before search.
\set ON_ERROR_STOP on
BEGIN;
INSERT INTO analytics_http_requests (hostname, page_path, user_agent, referrer, response_status) VALUES
  ('reklue.com', '/brain/play/schulte', 'Mozilla/5.0', 'https://chatgpt.com/', 200),
  ('reklue.com', '/vocabulary', 'Mozilla/5.0', 'https://gemini.google.com/app', 200),
  ('reklue.com', '/insight', 'Mozilla/5.0', 'https://www.google.com/', 200);
DO $$
BEGIN
  ASSERT (SELECT source FROM public._admin_traffic_rows() WHERE kind = 'request' AND page_path = '/brain/play/schulte') = 'ai', 'chatgpt.com is an AI answer';
  ASSERT (SELECT source FROM public._admin_traffic_rows() WHERE kind = 'request' AND page_path = '/vocabulary') = 'ai', 'gemini.google.com is AI, not google search';
  ASSERT (SELECT source FROM public._admin_traffic_rows() WHERE kind = 'request' AND page_path = '/insight') = 'search', 'google.com stays search';
  ASSERT public._admin_signup_source('{"utm_source":"chatgpt.com"}') = 'ai:chatgpt.com', 'ChatGPT search utm is AI';
  ASSERT public._admin_signup_source('{"referrer":"https://www.perplexity.ai/search"}') = 'ai:perplexity.ai', 'perplexity referrer is AI';
END $$;
ROLLBACK;
