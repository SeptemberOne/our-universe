-- Rebalance Dream Garden decoration prices (maximum 20 stars).
-- Updates ONLY public.garden_decorations.price for the 13 existing decorations.
-- Preserves all couple star wallets, lifetime stars, owned inventory, placements, RLS, and RPCs.

INSERT INTO public.garden_decorations (id, category, price, sort_order)
VALUES
  ('small_flower', 'nature', 2, 1),
  ('glowing_flower', 'nature', 4, 2),
  ('rose_bush', 'nature', 7, 3),
  ('cherry_blossom_tree', 'nature', 15, 4),
  ('moonflower_tree', 'nature', 18, 5),
  ('star_lantern', 'celestial', 4, 6),
  ('crescent_moon_ornament', 'celestial', 8, 7),
  ('floating_constellation', 'celestial', 12, 8),
  ('shooting_star_fountain', 'celestial', 18, 9),
  ('small_pond', 'garden_features', 12, 10),
  ('moonlit_fountain', 'garden_features', 20, 11),
  ('stone_pathway', 'garden_features', 8, 12),
  ('magical_archway', 'garden_features', 16, 13)
ON CONFLICT (id) DO UPDATE
SET
  price = EXCLUDED.price;
