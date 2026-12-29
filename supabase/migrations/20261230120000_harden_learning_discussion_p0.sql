BEGIN;

-- Keep database and client role matrices aligned.
CREATE OR REPLACE FUNCTION public.is_admin(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = 'public'
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = _user_id
      AND role IN (
        'super_admin'::public.app_role,
        'admin_provinsi'::public.app_role,
        'admin_kab_kota'::public.app_role
      )
  )
$$;

-- Normalize discussion counters for clients and latest schema.
ALTER TABLE public.discussion_topics
  ADD COLUMN IF NOT EXISTS views_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS replies_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_activity_at timestamptz;

ALTER TABLE public.discussion_topics
  DROP CONSTRAINT IF EXISTS discussion_topics_views_count_nonnegative,
  DROP CONSTRAINT IF EXISTS discussion_topics_replies_count_nonnegative;

ALTER TABLE public.discussion_topics
  ADD CONSTRAINT discussion_topics_views_count_nonnegative CHECK (views_count >= 0),
  ADD CONSTRAINT discussion_topics_replies_count_nonnegative CHECK (replies_count >= 0);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_attribute
    WHERE attrelid = 'public.discussion_topics'::regclass
      AND attname = 'view_count'
      AND attnum > 0
  ) THEN
    EXECUTE $sql$
      UPDATE public.discussion_topics
      SET views_count = GREATEST(COALESCE(view_count, 0), 0)
      WHERE views_count = 0
    $sql$;
  END IF;
END;
$$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_attribute
    WHERE attrelid = 'public.discussion_topics'::regclass
      AND attname = 'reply_count'
      AND attnum > 0
  ) THEN
    EXECUTE $sql$
      UPDATE public.discussion_topics
      SET replies_count = GREATEST(COALESCE(reply_count, 0), 0)
      WHERE replies_count = 0
    $sql$;
  END IF;
END;
$$;

-- Prevent replies in locked topics at the database boundary.
DROP POLICY IF EXISTS "Authenticated users can create replies" ON public.discussion_replies;
DROP POLICY IF EXISTS "Members can create replies" ON public.discussion_replies;
CREATE POLICY "Members can create replies"
ON public.discussion_replies
FOR INSERT
TO authenticated
WITH CHECK (
  (SELECT auth.uid()) = author_id
  AND EXISTS (
    SELECT 1
    FROM public.discussion_topics topic
    WHERE topic.id = discussion_replies.topic_id
      AND topic.is_locked = false
  )
);

CREATE OR REPLACE FUNCTION public.guard_locked_discussion_reply()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.discussion_topics topic
    WHERE topic.id = NEW.topic_id
      AND topic.is_locked = true
  ) THEN
    RAISE EXCEPTION 'Topik diskusi telah dikunci';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_locked_discussion_reply ON public.discussion_replies;
CREATE TRIGGER trg_guard_locked_discussion_reply
BEFORE INSERT ON public.discussion_replies
FOR EACH ROW
EXECUTE FUNCTION public.guard_locked_discussion_reply();

-- Only topic owners or admins may mark replies as solutions.
DROP POLICY IF EXISTS "Authors can update their own replies" ON public.discussion_replies;
DROP POLICY IF EXISTS "Reply authors, topic owners, and admins can update replies" ON public.discussion_replies;
CREATE POLICY "Reply authors, topic owners, and admins can update replies"
ON public.discussion_replies
FOR UPDATE
TO authenticated
USING (
  (SELECT auth.uid()) = author_id
  OR public.is_admin((SELECT auth.uid()))
  OR EXISTS (
    SELECT 1
    FROM public.discussion_topics topic
    WHERE topic.id = discussion_replies.topic_id
      AND topic.author_id = (SELECT auth.uid())
  )
)
WITH CHECK (
  (SELECT auth.uid()) = author_id
  OR public.is_admin((SELECT auth.uid()))
  OR EXISTS (
    SELECT 1
    FROM public.discussion_topics topic
    WHERE topic.id = discussion_replies.topic_id
      AND topic.author_id = (SELECT auth.uid())
  )
);

CREATE OR REPLACE FUNCTION public.guard_discussion_reply_solution()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_topic_author uuid;
BEGIN
  IF NEW.is_solution IS DISTINCT FROM OLD.is_solution THEN
    SELECT topic.author_id
    INTO v_topic_author
    FROM public.discussion_topics topic
    WHERE topic.id = NEW.topic_id;

    IF (SELECT auth.uid()) IS DISTINCT FROM v_topic_author
      AND NOT public.is_admin((SELECT auth.uid()))
    THEN
      RAISE EXCEPTION 'Hanya pemilik topik atau admin yang dapat menandai solusi';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_discussion_reply_solution ON public.discussion_replies;
CREATE TRIGGER trg_guard_discussion_reply_solution
BEFORE UPDATE ON public.discussion_replies
FOR EACH ROW
EXECUTE FUNCTION public.guard_discussion_reply_solution();

-- Mirror the pin/lock moderation guard and include all admin roles.
CREATE OR REPLACE FUNCTION public.guard_discussion_topic_moderation_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF (COALESCE(NEW.is_pinned, false) OR COALESCE(NEW.is_locked, false))
      AND NOT public.is_admin((SELECT auth.uid()))
    THEN
      RAISE EXCEPTION 'Hanya admin yang dapat menyematkan atau mengunci diskusi';
    END IF;
  ELSE
    IF (NEW.is_pinned IS DISTINCT FROM OLD.is_pinned OR NEW.is_locked IS DISTINCT FROM OLD.is_locked)
      AND NOT public.is_admin((SELECT auth.uid()))
    THEN
      RAISE EXCEPTION 'Hanya admin yang dapat mengubah status sematan atau kunci diskusi';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_discussion_topic_moderation_fields ON public.discussion_topics;
CREATE TRIGGER trg_guard_discussion_topic_moderation_fields
BEFORE INSERT OR UPDATE ON public.discussion_topics
FOR EACH ROW
EXECUTE FUNCTION public.guard_discussion_topic_moderation_fields();

CREATE OR REPLACE FUNCTION public.update_discussion_topic_activity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.discussion_topics
    SET replies_count = GREATEST(COALESCE(replies_count, 0) + 1, 0),
        last_activity_at = NEW.created_at
    WHERE id = NEW.topic_id;
  ELSE
    UPDATE public.discussion_topics
    SET replies_count = GREATEST(COALESCE(replies_count, 0) - 1, 0)
    WHERE id = OLD.topic_id;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_update_discussion_topic_activity ON public.discussion_replies;
CREATE TRIGGER trg_update_discussion_topic_activity
AFTER INSERT OR DELETE ON public.discussion_replies
FOR EACH ROW
EXECUTE FUNCTION public.update_discussion_topic_activity();

COMMIT;
