export type Product = { id: string; name: string; created_at: string };
export type Batch = { id: string; product_id: string; batch_code: string | null; expires_on: string; quantity: number; created_at: string };
export type InventoryMessage = { kind: 'error' | 'success'; text: string };

export function errorText(error: unknown) {
  const errorLike = error as { message?: unknown } | null;
  const message = String(errorLike?.message || error || '');
  if (/permission|row-level|rls|not allowed|unauthorized|forbidden/i.test(message)) return 'Sem permissão para essa operação. Confirme se sua conta está autorizada no estoque.';
  if (/does not exist|schema cache|could not find the table|function .* not found/i.test(message)) return 'O módulo ainda não está disponível no banco. Tente novamente depois que a configuração for concluída.';
  if (/duplicate|unique/i.test(message)) return 'Esse registro já existe. Confira os dados e tente novamente.';
  return message || 'Não foi possível concluir. Tente novamente.';
}
