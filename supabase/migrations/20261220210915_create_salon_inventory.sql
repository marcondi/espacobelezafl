-- Módulo de estoque do salão: acesso apenas a contas provisionadas explicitamente.
-- Contrato de provisionamento (executar com postgres no SQL Editor; nunca pelo cliente):
--   1. Criar/convidar a conta em Supabase Auth e obter auth.users.id.
--   2. INSERT INTO public.inventory_members (user_id) VALUES ('<auth.users.id>');
--   3. Para revogar acesso, DELETE FROM public.inventory_members WHERE user_id = '<auth.users.id>'.
-- Não há política nem privilégio de INSERT/UPDATE/DELETE para authenticated em inventory_members.
-- Desative signup público em Auth; nunca exponha a chave service_role no navegador.
-- Criar lotes inicia quantity=0. Todo ajuste deve usar
--   public.adjust_inventory_batch(batch, delta, reason), que registra o movimento e o saldo.

CREATE TABLE public.inventory_members (
  user_id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE
);

CREATE TABLE public.inventory_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.inventory_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.inventory_products (id) ON DELETE RESTRICT,
  batch_code text CHECK (batch_code IS NULL OR length(btrim(batch_code)) > 0),
  expires_on date NOT NULL,
  quantity numeric NOT NULL DEFAULT 0
    CHECK (
      quantity >= 0
      AND quantity <= 9007199254740991
      AND quantity = trunc(quantity)
      AND quantity <> 'NaN'::numeric
      AND quantity <> 'Infinity'::numeric
    ),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.inventory_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL REFERENCES public.inventory_batches (id) ON DELETE RESTRICT,
  delta numeric NOT NULL
    CHECK (
      delta <> 0
      AND delta BETWEEN -9007199254740991 AND 9007199254740991
      AND delta = trunc(delta)
      AND delta <> 'NaN'::numeric
      AND delta <> 'Infinity'::numeric
      AND delta <> '-Infinity'::numeric
    ),
  reason text NOT NULL CHECK (length(btrim(reason)) > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  actor_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE RESTRICT
);

CREATE INDEX inventory_batches_product_id_idx
  ON public.inventory_batches (product_id);
CREATE INDEX inventory_movements_batch_created_idx
  ON public.inventory_movements (batch_id, created_at DESC);

ALTER TABLE public.inventory_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;

-- SECURITY DEFINER permite consultar a lista privada de membros sem expô-la.
-- search_path vazio e referências qualificadas impedem resolução por objetos injetados.
CREATE OR REPLACE FUNCTION public.is_inventory_member()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.inventory_members AS member_row
    WHERE member_row.user_id = auth.uid()
  );
$function$;

REVOKE ALL ON FUNCTION public.is_inventory_member() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_inventory_member() TO authenticated;

CREATE POLICY inventory_products_member_select
  ON public.inventory_products FOR SELECT TO authenticated
  USING (public.is_inventory_member());
CREATE POLICY inventory_products_member_insert
  ON public.inventory_products FOR INSERT TO authenticated
  WITH CHECK (public.is_inventory_member());
CREATE POLICY inventory_products_member_update
  ON public.inventory_products FOR UPDATE TO authenticated
  USING (public.is_inventory_member())
  WITH CHECK (public.is_inventory_member());

CREATE POLICY inventory_batches_member_select
  ON public.inventory_batches FOR SELECT TO authenticated
  USING (public.is_inventory_member());
CREATE POLICY inventory_batches_member_insert
  ON public.inventory_batches FOR INSERT TO authenticated
  WITH CHECK (public.is_inventory_member());
CREATE POLICY inventory_batches_member_update
  ON public.inventory_batches FOR UPDATE TO authenticated
  USING (public.is_inventory_member())
  WITH CHECK (public.is_inventory_member());

-- Movimentos são imutáveis para clientes; só membros podem consultá-los.
CREATE POLICY inventory_movements_member_select
  ON public.inventory_movements FOR SELECT TO authenticated
  USING (public.is_inventory_member());

-- Quantidade não consta nas permissões de INSERT/UPDATE para authenticated:
-- novos lotes usam o default 0 e o saldo só muda dentro da RPC abaixo.
REVOKE ALL PRIVILEGES ON TABLE
  public.inventory_members,
  public.inventory_products,
  public.inventory_batches,
  public.inventory_movements
FROM PUBLIC, anon, authenticated, service_role;

GRANT ALL PRIVILEGES ON TABLE
  public.inventory_members,
  public.inventory_products,
  public.inventory_batches,
  public.inventory_movements
TO service_role;

GRANT SELECT, INSERT (name), UPDATE (name)
  ON TABLE public.inventory_products TO authenticated;
GRANT SELECT,
      INSERT (product_id, batch_code, expires_on),
      UPDATE (product_id, batch_code, expires_on)
  ON TABLE public.inventory_batches TO authenticated;
GRANT SELECT ON TABLE public.inventory_movements TO authenticated;

-- Ajuste serializado por lote: saldo e trilha são gravados na mesma transação.
CREATE OR REPLACE FUNCTION public.adjust_inventory_batch(batch uuid, delta numeric, reason text)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor_id uuid;
  v_current_quantity numeric;
  v_new_quantity numeric;
BEGIN
  v_actor_id := auth.uid();
  IF v_actor_id IS NULL OR NOT public.is_inventory_member() THEN
    RAISE EXCEPTION 'Acesso restrito a membros autorizados do estoque.'
      USING ERRCODE = '42501';
  END IF;

  IF $2 IS NULL
     OR $2 = 0
     OR $2 = 'NaN'::numeric
     OR $2 = 'Infinity'::numeric
     OR $2 = '-Infinity'::numeric
     OR $2 <> trunc($2)
     OR abs($2) > 9007199254740991 THEN
    RAISE EXCEPTION 'delta deve ser um número inteiro seguro diferente de zero.'
      USING ERRCODE = '22023';
  END IF;
  IF $3 IS NULL OR length(btrim($3)) = 0 THEN
    RAISE EXCEPTION 'reason não pode ser vazio.' USING ERRCODE = '22023';
  END IF;

  SELECT batch_row.quantity
    INTO v_current_quantity
    FROM public.inventory_batches AS batch_row
    WHERE batch_row.id = $1
    FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lote não encontrado.' USING ERRCODE = 'P0002';
  END IF;

  v_new_quantity := v_current_quantity + $2;
  IF v_new_quantity < 0 THEN
    RAISE EXCEPTION 'O ajuste deixaria o saldo do lote negativo.'
      USING ERRCODE = '23514';
  END IF;

  UPDATE public.inventory_batches AS batch_row
    SET quantity = v_new_quantity
    WHERE batch_row.id = $1;

  INSERT INTO public.inventory_movements (batch_id, delta, reason, actor_id)
    VALUES ($1, $2, btrim($3), v_actor_id);

  RETURN v_new_quantity;
END;
$function$;

REVOKE ALL ON FUNCTION public.adjust_inventory_batch(uuid, numeric, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.adjust_inventory_batch(uuid, numeric, text)
  TO authenticated;
