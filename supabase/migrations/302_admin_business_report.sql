-- Aggregate-only business view. Calendar dates and the end of a complete day
-- are fixed in Seoul for both the comparison and the rolling series.
BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE OR REPLACE FUNCTION public.admin_business_report(p_days integer DEFAULT 30)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  d date := (now() AT TIME ZONE 'Asia/Seoul')::date;
  result jsonb;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role='admin') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501';
  END IF;
  IF p_days IS NULL OR p_days NOT IN (7,30,90) THEN
    RAISE EXCEPTION 'Invalid period' USING ERRCODE='22023';
  END IF;

  WITH people AS MATERIALIZED (
    SELECT p.id, p.created_at, (p.created_at AT TIME ZONE 'Asia/Seoul')::date AS signup,
      CASE split_part(public._admin_signup_source(p.attribution),':',1)
        WHEN 'search' THEN 'search' WHEN 'referral' THEN 'external' WHEN 'utm' THEN 'campaign'
        WHEN 'ai' THEN 'ai' WHEN 'direct' THEN 'direct' ELSE 'unknown' END AS source
    FROM public.profiles p
    WHERE p.role IS DISTINCT FROM 'admin' AND NOT EXISTS (
      SELECT 1 FROM public.analytics_internal_accounts a WHERE a.user_id=p.id)
  ), daily AS MATERIALIZED (
    SELECT e.user_id, (e.at AT TIME ZONE 'Asia/Seoul')::date AS day,
      bool_or(e.feature <> 'visit') AS acted,
      max(e.at) FILTER (WHERE public._admin_is_learning_feature(e.feature)) AS last_learning
    FROM public._admin_activity_events(
      (d-greatest(2*p_days,89))::timestamp AT TIME ZONE 'Asia/Seoul', now()) e
    JOIN people p ON p.id=e.user_id
    GROUP BY 1,2
  ), scopes(scope) AS (VALUES ('broad'),('core')),
  events AS MATERIALIZED (
    SELECT a.user_id,a.day,s.scope
    FROM daily a CROSS JOIN scopes s WHERE s.scope='broad' OR a.last_learning IS NOT NULL
  ), members AS MATERIALIZED (
    SELECT p.id,p.source,p.signup,s.scope,
      count(*) FILTER (WHERE e.day>=d-p_days AND e.day<d) AS freq,
      bool_or(e.day>=d-2*p_days AND e.day<d-p_days) IS TRUE AS prior,
      bool_or(e.day=d) IS TRUE AS live,
      bool_or(e.day=p.signup+1) IS TRUE AS r1, bool_or(e.day=p.signup+7) IS TRUE AS r7,
      bool_or(e.day=p.signup+30) IS TRUE AS r30
    FROM people p CROSS JOIN scopes s
    LEFT JOIN events e ON e.user_id=p.id AND e.scope=s.scope
    GROUP BY p.id,p.source,p.signup,s.scope
  ), overlap_counts AS (
    -- Of the people who stopped learning, count those still visiting.
    -- One member row per account and scope, never join raw events to events.
    SELECT c.source AS key, count(*) AS count
    FROM members c JOIN members b ON b.id=c.id AND b.scope='broad' AND b.freq>0
    WHERE c.scope='core' AND c.prior AND c.freq=0
    GROUP BY c.source
  ), breakdown AS MATERIALIZED (
    SELECT scope,source,count(*) FILTER(WHERE freq>0) AS current,
      count(*) FILTER(WHERE prior) AS previous,
      count(*) FILTER(WHERE prior AND freq>0) AS retained,
      count(*) FILTER(WHERE NOT prior AND freq>0 AND signup>=d-p_days AND signup<d) AS newcomers,
      count(*) FILTER(WHERE NOT prior AND freq>0 AND (signup>=d-p_days AND signup<d) IS NOT TRUE) AS existing,
      count(*) FILTER(WHERE prior AND freq=0) AS lost,
      count(*) FILTER(WHERE live) AS today,
      jsonb_build_array(count(*) FILTER(WHERE freq=1), count(*) FILTER(WHERE freq BETWEEN 2 AND 3),
        count(*) FILTER(WHERE freq BETWEEN 4 AND 6),count(*) FILTER(WHERE freq>=7)) AS frequency
    FROM members GROUP BY GROUPING SETS ((scope,source),(scope))
  ), cohorts AS (
    SELECT scope, (d-1-signup)/7 AS week, count(*) AS size,
      jsonb_build_array(count(*) FILTER(WHERE signup+1<d AND r1),count(*) FILTER(WHERE signup+1<d)) AS d1,
      jsonb_build_array(count(*) FILTER(WHERE signup+7<d AND r7),count(*) FILTER(WHERE signup+7<d)) AS d7,
      jsonb_build_array(count(*) FILTER(WHERE signup+30<d AND r30),count(*) FILTER(WHERE signup+30<d)) AS d30
    FROM members WHERE signup BETWEEN d-56 AND d-1 GROUP BY 1,2
  ), cohort_grid AS (
    SELECT s.scope,d-7*(w+1) AS start,coalesce(c.size,0) AS size,coalesce(c.d1,'[0,0]') AS d1,
      coalesce(c.d7,'[0,0]') AS d7,coalesce(c.d30,'[0,0]') AS d30
    FROM scopes s CROSS JOIN generate_series(0,7) w
    LEFT JOIN cohorts c ON c.scope=s.scope AND c.week=w
  ),
  -- A visit contributes +1 until the next visit or expiration. Splitting
  -- overlapping intervals at the next visit keeps the rolling count distinct.
  visits AS (
    SELECT scope,day,lead(day) OVER (PARTITION BY scope,user_id ORDER BY day) AS following_day
    FROM events WHERE day BETWEEN d-89 AND d-1
  ), intervals AS (
    -- Only the dates matter after overlap has been removed. Group identical
    -- intervals before expanding them into the three rolling windows.
    SELECT scope,day,coalesce(following_day,d) AS until_day,count(*) AS users
    FROM visits GROUP BY 1,2,3
  ), edges AS (
    SELECT v.scope,b.day,n,sum(b.step*v.users) AS change
    FROM intervals v CROSS JOIN (VALUES (1),(7),(30)) sizes(n)
    CROSS JOIN LATERAL (VALUES (greatest(v.day,d-60),1),(least(v.day+n,v.until_day),-1)) b(day,step)
    WHERE least(v.day+n,v.until_day)>d-60
    GROUP BY 1,2,3
  ), rolling AS MATERIALIZED (
    SELECT s.scope,d-i AS day,
      coalesce(sum(sum(change) FILTER(WHERE n=1)) OVER win,0)::bigint AS dau,
      coalesce(sum(sum(change) FILTER(WHERE n=7)) OVER win,0)::bigint AS wau,
      coalesce(sum(sum(change) FILTER(WHERE n=30)) OVER win,0)::bigint AS mau
    FROM scopes s CROSS JOIN generate_series(1,60) i
    LEFT JOIN edges e ON e.scope=s.scope AND e.day=d-i
    GROUP BY s.scope,i WINDOW win AS (PARTITION BY s.scope ORDER BY i DESC)
  ), engagement AS (
    SELECT s.scope,jsonb_build_object(
      'from',NULL,'current',coalesce(b.current,0),'previous',coalesce(b.previous,0),
      'today',coalesce(b.today,0),'retained',coalesce(b.retained,0),'newcomers',coalesce(b.newcomers,0),
      'existing',coalesce(b.existing,0),'lost',coalesce(b.lost,0),'frequency',coalesce(b.frequency,'[0,0,0,0]'),
      'trend',(SELECT jsonb_agg(to_jsonb(r)-'scope' ORDER BY day) FROM rolling r WHERE r.scope=s.scope),
      'cohorts',(SELECT jsonb_agg(to_jsonb(c)-'scope' ORDER BY start DESC) FROM cohort_grid c WHERE c.scope=s.scope),
      'channels',coalesce((SELECT jsonb_agg((to_jsonb(k)-'scope'-'frequency'-'source'-'today') ||
        jsonb_build_object('key',k.source) ORDER BY k.source) FROM breakdown k
        WHERE k.scope=s.scope AND k.source IS NOT NULL AND k.current+k.previous>0),'[]')
    ) AS data
    FROM scopes s LEFT JOIN breakdown b ON b.scope=s.scope AND b.source IS NULL
  ), registrations AS (
    SELECT signup,count(*) AS signups FROM people WHERE signup>=d-2*p_days AND signup<d GROUP BY signup
  ), actions AS (
    SELECT day,count(*) AS active_users,count(last_learning) AS learners
    FROM daily WHERE day>=d-2*p_days AND day<d GROUP BY day
  ), calendar AS (
    SELECT d-i AS date,coalesce(r.signups,0) AS signups,coalesce(a.active_users,0) AS active_users,
           coalesce(a.learners,0) AS learners
    FROM generate_series(1,2*p_days) i
    LEFT JOIN registrations r ON r.signup=d-i LEFT JOIN actions a ON a.day=d-i
  ), outcomes AS (
    SELECT p.id,p.created_at,p.signup,max(a.last_learning) AS last_learning,
      bool_or(a.day>p.signup AND a.acted) AS returned
    FROM people p LEFT JOIN daily a ON a.user_id=p.id GROUP BY p.id,p.created_at,p.signup
  ), details AS (
    SELECT count(*) AS total_users,
      count(*) FILTER(WHERE o.created_at<now()-interval '30 days'
        AND (o.last_learning IS NULL OR o.last_learning<now()-interval '30 days')) AS dormant_30d,
      count(*) FILTER(WHERE o.last_learning>=o.created_at AND o.signup BETWEEN d-p_days AND d-1) AS first_learning,
      count(*) FILTER(WHERE o.returned AND o.signup BETWEEN d-p_days AND d-1) AS returned_later,
      count(*) FILTER(WHERE o.signup BETWEEN d-p_days AND d-1 AND EXISTS(
        SELECT 1 FROM public.analytics_events x WHERE x.user_id=o.id AND x.category='funnel'
          AND x.action='purchase_completed' AND x.created_at>=o.created_at AND x.created_at<=now())) AS paid
    FROM outcomes o
  ), periods AS (
    SELECT k,jsonb_build_object(
      'summary',jsonb_build_object('active_users', (SELECT data->k FROM engagement WHERE scope='broad'),
        'learners',(SELECT data->k FROM engagement WHERE scope='core'),
        'signups',sum(c.signups),'total_users',t.total_users,'dormant_30d',t.dormant_30d),
      'funnel',CASE WHEN k='current' THEN jsonb_build_object('first_learning',t.first_learning,
        'returned_later',t.returned_later,'paid',t.paid) END,
      'daily',jsonb_agg(to_jsonb(c) ORDER BY date)
    ) AS data
    FROM calendar c CROSS JOIN details t
    CROSS JOIN LATERAL (SELECT CASE WHEN date>=d-p_days THEN 'current' ELSE 'previous' END AS k) q
    GROUP BY k,t.total_users,t.dormant_30d,t.first_learning,t.returned_later,t.paid
  )
  SELECT jsonb_object_agg(k,data) || jsonb_build_object('end',d-1,
    'engagement',(SELECT jsonb_object_agg(scope,data) FROM engagement) ||
      jsonb_build_object('overlap',coalesce((SELECT jsonb_agg(to_jsonb(o) ORDER BY o.key) FROM overlap_counts o),'[]'::jsonb))) INTO result FROM periods;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.admin_business_report(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_business_report(integer) TO authenticated;
COMMIT;
