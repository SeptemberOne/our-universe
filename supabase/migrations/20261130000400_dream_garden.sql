-- Phase 5 — Dream Garden & Shared Star Collection Economy.
-- Couple-scoped star balance, daily per-member reward ledger, decoration catalogue,
-- couple inventory, and shared 6x5 garden grid placements.
-- All star awards, purchases, and placement saves execute through atomic SECURITY DEFINER RPCs;
-- authenticated clients have SELECT-only table access (no direct balance or ledger writes).

-- 1. Authoritative decoration catalogue (read-only for authenticated users).
CREATE TABLE IF NOT EXISTS public.garden_decorations (
  id text PRIMARY KEY CHECK (id ~ '^[a-z][a-z0-9_]{1,48}$'),
  category text NOT NULL CHECK (category IN ('nature', 'celestial', 'garden_features')),
  price integer NOT NULL CHECK (price > 0 AND price <= 1000),
  sort_order smallint NOT NULL CHECK (sort_order >= 0)
);

INSERT INTO public.garden_decorations (id, category, price, sort_order)
VALUES
  ('small_flower', 'nature', 5, 1),
  ('glowing_flower', 'nature', 10, 2),
  ('rose_bush', 'nature', 15, 3),
  ('cherry_blossom_tree', 'nature', 30, 4),
  ('moonflower_tree', 'nature', 40, 5),
  ('star_lantern', 'celestial', 10, 6),
  ('crescent_moon_ornament', 'celestial', 15, 7),
  ('floating_constellation', 'celestial', 20, 8),
  ('shooting_star_fountain', 'celestial', 35, 9),
  ('small_pond', 'garden_features', 25, 10),
  ('moonlit_fountain', 'garden_features', 40, 11),
  ('stone_pathway', 'garden_features', 15, 12),
  ('magical_archway', 'garden_features', 30, 13)
ON CONFLICT (id) DO UPDATE
SET
  category = EXCLUDED.category,
  price = EXCLUDED.price,
  sort_order = EXCLUDED.sort_order;

ALTER TABLE public.garden_decorations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.garden_decorations FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.garden_decorations TO authenticated;

CREATE POLICY garden_decorations_select_authenticated
  ON public.garden_decorations
  FOR SELECT
  TO authenticated
  USING (true);

-- 2. Shared couple star wallet (no direct client writes; mutated only via RPCs).
CREATE TABLE IF NOT EXISTS public.couple_star_wallets (
  couple_id uuid PRIMARY KEY REFERENCES public.couples(id) ON DELETE CASCADE,
  star_balance integer NOT NULL DEFAULT 0 CHECK (star_balance >= 0),
  lifetime_stars integer NOT NULL DEFAULT 0 CHECK (lifetime_stars >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER couple_star_wallets_set_updated_at
  BEFORE UPDATE ON public.couple_star_wallets
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.couple_star_wallets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.couple_star_wallets FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.couple_star_wallets TO authenticated;

CREATE POLICY couple_star_wallets_select_member
  ON public.couple_star_wallets
  FOR SELECT
  TO authenticated
  USING (couple_id = (SELECT private.current_user_couple_id()));

-- 3. Idempotent daily per-member star reward ledger.
CREATE TABLE IF NOT EXISTS public.star_reward_claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  couple_id uuid NOT NULL REFERENCES public.couples(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  game_type text NOT NULL CHECK (game_type IN ('memory_match', 'guess_the_memory', 'photo_jigsaw')),
  reward_date date NOT NULL DEFAULT ((now() AT TIME ZONE 'UTC')::date),
  stars_awarded integer NOT NULL CHECK (stars_awarded IN (3, 5)),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT star_reward_claims_unique_daily UNIQUE (user_id, game_type, reward_date)
);

CREATE INDEX IF NOT EXISTS star_reward_claims_couple_created_idx
  ON public.star_reward_claims (couple_id, created_at DESC);

ALTER TABLE public.star_reward_claims ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.star_reward_claims FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.star_reward_claims TO authenticated;

CREATE POLICY star_reward_claims_select_member
  ON public.star_reward_claims
  FOR SELECT
  TO authenticated
  USING (couple_id = (SELECT private.current_user_couple_id()));

-- 4. Couple's purchased decoration inventory.
CREATE TABLE IF NOT EXISTS public.garden_inventory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  couple_id uuid NOT NULL REFERENCES public.couples(id) ON DELETE CASCADE,
  decoration_id text NOT NULL REFERENCES public.garden_decorations(id) ON DELETE RESTRICT,
  purchased_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  price_paid integer NOT NULL CHECK (price_paid > 0),
  purchased_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT garden_inventory_unique_couple_decoration UNIQUE (couple_id, decoration_id)
);

CREATE INDEX IF NOT EXISTS garden_inventory_couple_idx
  ON public.garden_inventory (couple_id, purchased_at DESC);

ALTER TABLE public.garden_inventory ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.garden_inventory FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.garden_inventory TO authenticated;

CREATE POLICY garden_inventory_select_member
  ON public.garden_inventory
  FOR SELECT
  TO authenticated
  USING (couple_id = (SELECT private.current_user_couple_id()));

-- 5. Shared 6x5 Dream Garden decoration placements.
CREATE TABLE IF NOT EXISTS public.garden_placements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  couple_id uuid NOT NULL REFERENCES public.couples(id) ON DELETE CASCADE,
  decoration_id text NOT NULL REFERENCES public.garden_decorations(id) ON DELETE RESTRICT,
  grid_col smallint NOT NULL CHECK (grid_col >= 0 AND grid_col < 6),
  grid_row smallint NOT NULL CHECK (grid_row >= 0 AND grid_row < 5),
  updated_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT garden_placements_unique_couple_decoration UNIQUE (couple_id, decoration_id),
  CONSTRAINT garden_placements_unique_couple_cell UNIQUE (couple_id, grid_col, grid_row)
);

CREATE INDEX IF NOT EXISTS garden_placements_couple_idx
  ON public.garden_placements (couple_id);

CREATE TRIGGER garden_placements_set_updated_at
  BEFORE UPDATE ON public.garden_placements
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.garden_placements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.garden_placements FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.garden_placements TO authenticated;

CREATE POLICY garden_placements_select_member
  ON public.garden_placements
  FOR SELECT
  TO authenticated
  USING (couple_id = (SELECT private.current_user_couple_id()));

-- 6. Atomic, idempotent server-side RPC to claim a daily game star reward.
CREATE OR REPLACE FUNCTION public.claim_game_star_reward(p_game_type text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_couple_id uuid;
  v_stars integer;
  v_today date := (now() AT TIME ZONE 'UTC')::date;
  v_claim_id uuid;
  v_balance integer;
  v_lifetime integer;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  v_couple_id := private.current_user_couple_id();
  IF v_couple_id IS NULL THEN
    RAISE EXCEPTION 'couple_required' USING ERRCODE = 'P0001';
  END IF;

  v_stars := CASE p_game_type
    WHEN 'memory_match' THEN 5
    WHEN 'guess_the_memory' THEN 3
    WHEN 'photo_jigsaw' THEN 5
    ELSE NULL
  END;

  IF v_stars IS NULL THEN
    RAISE EXCEPTION 'invalid_game_type' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.couple_star_wallets (couple_id, star_balance, lifetime_stars)
  VALUES (v_couple_id, 0, 0)
  ON CONFLICT (couple_id) DO NOTHING;

  SELECT star_balance, lifetime_stars
  INTO v_balance, v_lifetime
  FROM public.couple_star_wallets
  WHERE couple_id = v_couple_id
  FOR UPDATE;

  INSERT INTO public.star_reward_claims (couple_id, user_id, game_type, reward_date, stars_awarded)
  VALUES (v_couple_id, v_user_id, p_game_type, v_today, v_stars)
  ON CONFLICT (user_id, game_type, reward_date) DO NOTHING
  RETURNING id INTO v_claim_id;

  IF v_claim_id IS NULL THEN
    RETURN jsonb_build_object(
      'awarded', false,
      'alreadyClaimed', true,
      'starsAwarded', 0,
      'starBalance', v_balance,
      'lifetimeStars', v_lifetime,
      'gameType', p_game_type,
      'rewardDate', v_today::text
    );
  END IF;

  UPDATE public.couple_star_wallets
  SET
    star_balance = star_balance + v_stars,
    lifetime_stars = lifetime_stars + v_stars
  WHERE couple_id = v_couple_id
  RETURNING star_balance, lifetime_stars
  INTO v_balance, v_lifetime;

  RETURN jsonb_build_object(
    'awarded', true,
    'alreadyClaimed', false,
    'starsAwarded', v_stars,
    'starBalance', v_balance,
    'lifetimeStars', v_lifetime,
    'gameType', p_game_type,
    'rewardDate', v_today::text
  );
END;
$$;

REVOKE ALL ON FUNCTION public.claim_game_star_reward(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_game_star_reward(text) TO authenticated;

-- 7. Atomic server-side RPC to purchase a garden decoration.
CREATE OR REPLACE FUNCTION public.purchase_garden_decoration(p_decoration_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_couple_id uuid;
  v_price integer;
  v_balance integer;
  v_lifetime integer;
  v_already_owned boolean;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  v_couple_id := private.current_user_couple_id();
  IF v_couple_id IS NULL THEN
    RAISE EXCEPTION 'couple_required' USING ERRCODE = 'P0001';
  END IF;

  SELECT price
  INTO v_price
  FROM public.garden_decorations
  WHERE id = p_decoration_id;

  IF v_price IS NULL THEN
    RAISE EXCEPTION 'invalid_decoration' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.couple_star_wallets (couple_id, star_balance, lifetime_stars)
  VALUES (v_couple_id, 0, 0)
  ON CONFLICT (couple_id) DO NOTHING;

  SELECT star_balance, lifetime_stars
  INTO v_balance, v_lifetime
  FROM public.couple_star_wallets
  WHERE couple_id = v_couple_id
  FOR UPDATE;

  SELECT EXISTS (
    SELECT 1
    FROM public.garden_inventory
    WHERE couple_id = v_couple_id
      AND decoration_id = p_decoration_id
  )
  INTO v_already_owned;

  IF v_already_owned THEN
    RAISE EXCEPTION 'already_owned' USING ERRCODE = 'P0001';
  END IF;

  IF v_balance < v_price THEN
    RAISE EXCEPTION 'insufficient_stars' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.couple_star_wallets
  SET star_balance = star_balance - v_price
  WHERE couple_id = v_couple_id
  RETURNING star_balance, lifetime_stars
  INTO v_balance, v_lifetime;

  INSERT INTO public.garden_inventory (couple_id, decoration_id, purchased_by, price_paid)
  VALUES (v_couple_id, p_decoration_id, v_user_id, v_price);

  RETURN jsonb_build_object(
    'purchased', true,
    'decorationId', p_decoration_id,
    'pricePaid', v_price,
    'starBalance', v_balance,
    'lifetimeStars', v_lifetime
  );
END;
$$;

REVOKE ALL ON FUNCTION public.purchase_garden_decoration(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purchase_garden_decoration(text) TO authenticated;

-- 8. Atomic server-side RPC to save the shared garden placement arrangement.
CREATE OR REPLACE FUNCTION public.save_garden_placements(p_placements jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_couple_id uuid;
  v_item jsonb;
  v_decoration_id text;
  v_col integer;
  v_row integer;
  v_owned boolean;
  v_saved_count integer := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  v_couple_id := private.current_user_couple_id();
  IF v_couple_id IS NULL THEN
    RAISE EXCEPTION 'couple_required' USING ERRCODE = 'P0001';
  END IF;

  IF p_placements IS NULL OR jsonb_typeof(p_placements) <> 'array' THEN
    RAISE EXCEPTION 'invalid_placements' USING ERRCODE = '22023';
  END IF;

  IF jsonb_array_length(p_placements) > 30 THEN
    RAISE EXCEPTION 'invalid_placements' USING ERRCODE = '22023';
  END IF;

  -- Serialize concurrent garden saves per couple.
  INSERT INTO public.couple_star_wallets (couple_id, star_balance, lifetime_stars)
  VALUES (v_couple_id, 0, 0)
  ON CONFLICT (couple_id) DO NOTHING;

  PERFORM 1
  FROM public.couple_star_wallets
  WHERE couple_id = v_couple_id
  FOR UPDATE;

  DELETE FROM public.garden_placements
  WHERE couple_id = v_couple_id;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_placements)
  LOOP
    IF jsonb_typeof(v_item) <> 'object' THEN
      RAISE EXCEPTION 'invalid_placements' USING ERRCODE = '22023';
    END IF;

    v_decoration_id := NULLIF(btrim(COALESCE(v_item->>'decorationId', '')), '');
    IF v_decoration_id IS NULL THEN
      RAISE EXCEPTION 'invalid_decoration' USING ERRCODE = '22023';
    END IF;

    IF (v_item->>'gridCol') IS NULL OR (v_item->>'gridRow') IS NULL
      OR (v_item->>'gridCol') !~ '^\d+$' OR (v_item->>'gridRow') !~ '^\d+$' THEN
      RAISE EXCEPTION 'invalid_coordinates' USING ERRCODE = '22023';
    END IF;

    v_col := (v_item->>'gridCol')::integer;
    v_row := (v_item->>'gridRow')::integer;

    IF v_col < 0 OR v_col >= 6 OR v_row < 0 OR v_row >= 5 THEN
      RAISE EXCEPTION 'invalid_coordinates' USING ERRCODE = '22023';
    END IF;

    SELECT EXISTS (
      SELECT 1
      FROM public.garden_inventory
      WHERE couple_id = v_couple_id
        AND decoration_id = v_decoration_id
    )
    INTO v_owned;

    IF NOT v_owned THEN
      RAISE EXCEPTION 'decoration_not_owned' USING ERRCODE = '42501';
    END IF;

    INSERT INTO public.garden_placements (couple_id, decoration_id, grid_col, grid_row, updated_by)
    VALUES (v_couple_id, v_decoration_id, v_col::smallint, v_row::smallint, v_user_id);

    v_saved_count := v_saved_count + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'saved', true,
    'count', v_saved_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.save_garden_placements(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_garden_placements(jsonb) TO authenticated;
