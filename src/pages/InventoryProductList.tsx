import { ArrowDownToLine, ArrowLeft, ArrowRightLeft, ArrowUpFromLine, Boxes, Check, LoaderCircle, Pencil } from 'lucide-react';
import { expiryStatus } from '@/lib/inventoryDates.mjs';
import type { Batch, Product } from './inventoryUtils';

type Props = {
  products: Product[]; batchesByProduct: Map<string, Batch[]>; alertDays: number; busy: boolean;
  editingProduct: string | null; setEditingProduct: (id: string | null) => void; editProductName: string; setEditProductName: (value: string) => void; saveProduct: (id: string) => void;
  editingBatch: string | null; setEditingBatch: (id: string | null) => void; editBatch: { batch_code: string; expires_on: string }; setEditBatch: (value: { batch_code: string; expires_on: string }) => void; saveBatch: (batch: Batch) => void;
  movementBatch: string | null; setMovementBatch: (id: string | null) => void; movement: { delta: string; reason: string }; setMovement: (value: { delta: string; reason: string }) => void; adjustBatch: (batch: Batch, event: React.FormEvent) => void;
};

export default function InventoryProductList({ products, batchesByProduct, alertDays, busy, editingProduct, setEditingProduct, editProductName, setEditProductName, saveProduct, editingBatch, setEditingBatch, editBatch, setEditBatch, saveBatch, movementBatch, setMovementBatch, movement, setMovement, adjustBatch }: Props) {
  return (
      <section className="inv-products-section">
        <div className="inv-list-heading">
          <div><p className="inv-eyebrow">CATÁLOGO</p><h2>Produtos e lotes</h2></div>
          <span>{products.length} {products.length === 1 ? 'produto' : 'produtos'}</span>
        </div>
        {busy && products.length === 0 ? (
          <div className="inv-empty"><LoaderCircle className="inv-spin" /> Carregando inventário…</div>
        ) : products.length === 0 ? (
          <div className="inv-empty"><Boxes size={28} /><strong>Seu estoque ainda está vazio</strong><span>Cadastre um produto acima para começar.</span></div>
        ) : (
          <div className="inv-product-list">
            {products.map((product) => (
              <article className="inv-product" key={product.id}>
                <div className="inv-product-head">
                  {editingProduct === product.id ? (
                    <form className="inv-edit-name" onSubmit={(e) => { e.preventDefault(); void saveProduct(product.id); }}>
                      <input value={editProductName} onChange={(e) => setEditProductName(e.target.value)} maxLength={120} aria-label="Nome do produto" autoFocus />
                      <button className="inv-icon-button" aria-label="Salvar nome"><Check size={17} /></button>
                      <button type="button" className="inv-icon-button" onClick={() => setEditingProduct(null)} aria-label="Cancelar"><ArrowLeft size={17} /></button>
                    </form>
                  ) : (
                    <>
                      <h3>{product.name}</h3>
                      <div className="inv-row-actions">
                        <button className="inv-icon-button" aria-label={`Editar ${product.name}`} onClick={() => { setEditingProduct(product.id); setEditProductName(product.name); }}><Pencil size={16} /></button>
                      </div>
                    </>
                  )}
                </div>
                {(batchesByProduct.get(product.id) ?? []).length === 0 ? (
                  <p className="inv-no-batches">Nenhum lote cadastrado.</p>
                ) : (
                  <div className="inv-batch-list">
                    {(batchesByProduct.get(product.id) ?? []).map((batch) => {
                      const status = expiryStatus(batch.expires_on, undefined, alertDays);
                      return (
                        <div className="inv-batch" key={batch.id}>
                          <div className="inv-batch-main">
                            {editingBatch === batch.id ? (
                              <form className="inv-batch-edit" onSubmit={(e) => { e.preventDefault(); void saveBatch(batch); }}>
                                <input value={editBatch.batch_code} onChange={(e) => setEditBatch({ ...editBatch, batch_code: e.target.value })} placeholder="Código (opcional)" aria-label="Código do lote" />
                                <input type="date" value={editBatch.expires_on} onChange={(e) => setEditBatch({ ...editBatch, expires_on: e.target.value })} aria-label="Validade do lote" />
                                <button className="inv-icon-button" aria-label="Salvar lote"><Check size={17} /></button>
                                <button type="button" className="inv-icon-button" onClick={() => setEditingBatch(null)} aria-label="Cancelar"><ArrowLeft size={17} /></button>
                              </form>
                            ) : (
                              <>
                                <div className="inv-batch-info">
                                  <span className="inv-batch-code">{batch.batch_code ? `Lote ${batch.batch_code}` : 'Lote sem código'}</span>
                                  <span className={`inv-status status-${status.kind}`}>{status.label}{status.days !== null ? ` · ${status.days < 0 ? `${Math.abs(status.days)}d atrás` : status.days === 0 ? 'hoje' : `em ${status.days}d`}` : ''}</span>
                                  <span className="inv-batch-expiry">Validade: {new Date(`${batch.expires_on}T12:00:00`).toLocaleDateString('pt-BR')}</span>
                                </div>
                                <div className="inv-quantity"><strong>{batch.quantity}</strong><span>un.</span></div>
                                <div className="inv-row-actions">
                                  <button className="inv-icon-button" onClick={() => { setEditingBatch(batch.id); setEditBatch({ batch_code: batch.batch_code ?? '', expires_on: batch.expires_on }); }} aria-label="Editar lote"><Pencil size={16} /></button>
                                  <button className="inv-button inv-button-small" onClick={() => { setMovementBatch(movementBatch === batch.id ? null : batch.id); setMovement({ delta: '', reason: '' }); }}><ArrowRightLeft size={15} /> Movimentar</button>
                                </div>
                              </>
                            )}
                          </div>
                          {movementBatch === batch.id && (
                            <form className="inv-movement-form" onSubmit={(e) => void adjustBatch(batch, e)}>
                              <div className="inv-movement-help"><span><ArrowUpFromLine size={15} /> número positivo = entrada</span><span><ArrowDownToLine size={15} /> número negativo = saída</span></div>
                              <div className="inv-form-row">
                                <div><label htmlFor={`delta-${batch.id}`}>Quantidade (+ / −)</label><input id={`delta-${batch.id}`} type="number" step="1" value={movement.delta} onChange={(e) => setMovement({ ...movement, delta: e.target.value })} placeholder="Ex.: 8 ou -2" required /></div>
                                <div><label htmlFor={`reason-${batch.id}`}>Motivo</label><input id={`reason-${batch.id}`} value={movement.reason} onChange={(e) => setMovement({ ...movement, reason: e.target.value })} maxLength={200} placeholder="Ex.: compra, uso, perda" required /></div>
                              </div>
                              <div className="inv-form-actions"><button type="button" className="inv-button inv-button-secondary" onClick={() => setMovementBatch(null)}>Cancelar</button><button className="inv-button" disabled={busy}>Registrar movimentação</button></div>
                            </form>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
  );
}
