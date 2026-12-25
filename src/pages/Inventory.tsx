import { useCallback, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { ArrowLeft, LoaderCircle, LogOut } from 'lucide-react';
import { isValidDateOnly } from '@/lib/inventoryDates.mjs';

// Supabase tables for this private module are not in generated database types yet.
/* eslint-disable @typescript-eslint/no-explicit-any */
import './Inventory.css';
import InventoryAccess from './InventoryAccess';
import InventoryWorkspace from './InventoryWorkspace';
import { errorText } from './inventoryUtils';
import type { Batch, InventoryMessage, Product } from './inventoryUtils';


export default function Inventory() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [memberState, setMemberState] = useState<'checking' | 'yes' | 'no' | 'error'>('checking');
  const [memberCheckVersion, setMemberCheckVersion] = useState(0);
  const [message, setMessage] = useState<InventoryMessage | null>(null);
  const [busy, setBusy] = useState(false);
  const [inventoryReady, setInventoryReady] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [newProduct, setNewProduct] = useState('');
  const [batchProduct, setBatchProduct] = useState('');
  const [batchCode, setBatchCode] = useState('');
  const [batchExpiry, setBatchExpiry] = useState('');
  const [alertDays, setAlertDays] = useState(30);
  const [editingProduct, setEditingProduct] = useState<string | null>(null);
  const [editProductName, setEditProductName] = useState('');
  const [editingBatch, setEditingBatch] = useState<string | null>(null);
  const [editBatch, setEditBatch] = useState({ batch_code: '', expires_on: '' });
  const [movementBatch, setMovementBatch] = useState<string | null>(null);
  const [movement, setMovement] = useState({ delta: '', reason: '' });

  useEffect(() => {
    let alive = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session: Session | null) => {
      if (!alive) return;
      setUser(session?.user ?? null);
      setAuthReady(true);
    });
    supabase.auth.getSession().then(({ data, error }) => {
      if (!alive) return;
      if (error) setMessage({ kind: 'error', text: errorText(error) });
      setUser(data.session?.user ?? null);
      setAuthReady(true);
    }).catch((error) => {
      if (alive) {
        setMessage({ kind: 'error', text: errorText(error) });
        setAuthReady(true);
      }
    });
    return () => { alive = false; subscription.unsubscribe(); };
  }, []);

  const refreshInventory = useCallback(async () => {
    if (!user) return;
    setBusy(true);
    setInventoryReady(false);
    try {
      const [productResult, batchResult] = await Promise.all([
        (supabase as any).from('inventory_products').select('id,name,created_at', { count: 'exact' }).order('name'),
        (supabase as any).from('inventory_batches').select('id,product_id,batch_code,expires_on,quantity,created_at', { count: 'exact' }).order('expires_on'),
      ]);
      if (productResult.error) throw productResult.error;
      if (batchResult.error) throw batchResult.error;
      if (productResult.count == null || batchResult.count == null || productResult.count !== productResult.data?.length || batchResult.count !== batchResult.data?.length) {
        setProducts([]); setBatches([]);
        throw new Error('Não foi possível carregar todos os registros. Os totais e alertas não estão disponíveis; solicite suporte.');
      }
      setProducts(productResult.data ?? []);
      setBatches(batchResult.data ?? []);
      setInventoryReady(true);
      setBatchProduct((current) => current || productResult.data?.[0]?.id || '');
    } catch (error) {
      setMessage({ kind: 'error', text: errorText(error) });
    } finally {
      setBusy(false);
    }
  }, [user]);

  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setMemberState('no');
      setProducts([]);
      setBatches([]);
      return;
    }
    let alive = true;
    setMemberState('checking');
    setProducts([]);
    setBatches([]);
    (async () => {
      try {
        const { data, error } = await (supabase as any).rpc('is_inventory_member');
        if (error) throw error;
        if (!alive) return;
        if (!data) {
          setMemberState('no');
          return;
        }
        setMemberState('yes');
      } catch (error) {
        if (alive) {
          setMemberState('error');
          setMessage({ kind: 'error', text: errorText(error) });
        }
      }
    })();
    return () => { alive = false; };
  }, [user, authReady, memberCheckVersion]);

  useEffect(() => { if (memberState === 'yes') void refreshInventory(); }, [memberState, refreshInventory]);


  const runAction = async (action: () => Promise<void>, success?: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      if (success) setMessage({ kind: 'success', text: success });
      await refreshInventory();
    } catch (error) {
      setMessage({ kind: 'error', text: errorText(error) });
    } finally { setBusy(false); }
  };

  const addProduct = async (event: React.FormEvent) => {
    event.preventDefault();
    const name = newProduct.trim();
    if (!name) { setMessage({ kind: 'error', text: 'Informe o nome do produto.' }); return; }
    await runAction(async () => {
      const { data, error } = await (supabase as any).from('inventory_products').insert({ name }).select('id').single();
      if (error) throw error;
      setNewProduct('');
      if (data?.id) setBatchProduct(data.id);
    }, 'Produto cadastrado.');
  };

  const addBatch = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!batchProduct) { setMessage({ kind: 'error', text: 'Cadastre ou selecione um produto primeiro.' }); return; }
    if (!isValidDateOnly(batchExpiry)) { setMessage({ kind: 'error', text: 'Informe uma data de validade válida.' }); return; }
    await runAction(async () => {
      const { error } = await (supabase as any).from('inventory_batches').insert({ product_id: batchProduct, batch_code: batchCode.trim() || null, expires_on: batchExpiry });
      if (error) throw error;
      setBatchCode(''); setBatchExpiry('');
    }, 'Lote criado com saldo inicial zero.');
  };

  const saveProduct = async (id: string) => {
    const name = editProductName.trim();
    if (!name) { setMessage({ kind: 'error', text: 'O nome do produto não pode ficar vazio.' }); return; }
    await runAction(async () => {
      const { error } = await (supabase as any).from('inventory_products').update({ name }).eq('id', id);
      if (error) throw error;
      setEditingProduct(null);
    }, 'Produto atualizado.');
  };

  const saveBatch = async (batch: Batch) => {
    if (!isValidDateOnly(editBatch.expires_on)) { setMessage({ kind: 'error', text: 'Informe uma data de validade válida.' }); return; }
    await runAction(async () => {
      const { error } = await (supabase as any).from('inventory_batches').update({ batch_code: editBatch.batch_code.trim() || null, expires_on: editBatch.expires_on }).eq('id', batch.id);
      if (error) throw error;
      setEditingBatch(null);
    }, 'Lote atualizado.');
  };

  const adjustBatch = async (batch: Batch, event: React.FormEvent) => {
    event.preventDefault();
    const delta = Number(movement.delta);
    const reason = movement.reason.trim();
    if (!Number.isSafeInteger(delta) || delta === 0) { setMessage({ kind: 'error', text: 'Informe uma quantidade inteira diferente de zero.' }); return; }
    if (!reason) { setMessage({ kind: 'error', text: 'Informe o motivo da movimentação.' }); return; }
    if (delta < 0 && Math.abs(delta) > batch.quantity) { setMessage({ kind: 'error', text: 'A saída não pode deixar o saldo negativo.' }); return; }
    await runAction(async () => {
      const { error } = await (supabase as any).rpc('adjust_inventory_batch', { batch: batch.id, delta, reason });
      if (error) throw error;
      setMovementBatch(null); setMovement({ delta: '', reason: '' });
    }, delta > 0 ? 'Entrada registrada.' : 'Saída registrada.');
  };

  if (!authReady) return <div className="inv-shell inv-centered"><LoaderCircle className="inv-spin" aria-label="Carregando" /></div>;

  return <main className="inv-shell">
    <header className="inv-topbar">
      <a className="inv-back" href="/" aria-label="Voltar ao site"><ArrowLeft size={18} /><span>Espaço de Beleza</span></a>
      {user && <button className="inv-quiet" onClick={() => void supabase.auth.signOut()}><LogOut size={17} /> Sair</button>}
    </header>
    <InventoryAccess user={user} memberState={memberState} message={message} setMessage={setMessage} setMemberState={setMemberState} setMemberCheckVersion={setMemberCheckVersion}>
      <InventoryWorkspace
      busy={busy} message={message} inventoryReady={inventoryReady} products={products} batches={batches} alertDays={alertDays} setAlertDays={setAlertDays}
      newProduct={newProduct} setNewProduct={setNewProduct} addProduct={addProduct} batchProduct={batchProduct} setBatchProduct={setBatchProduct} batchCode={batchCode} setBatchCode={setBatchCode} batchExpiry={batchExpiry} setBatchExpiry={setBatchExpiry} addBatch={addBatch}
      editingProduct={editingProduct} setEditingProduct={setEditingProduct} editProductName={editProductName} setEditProductName={setEditProductName} saveProduct={saveProduct} editingBatch={editingBatch} setEditingBatch={setEditingBatch} editBatch={editBatch} setEditBatch={setEditBatch} saveBatch={saveBatch} movementBatch={movementBatch} setMovementBatch={setMovementBatch} movement={movement} setMovement={setMovement} adjustBatch={adjustBatch} refreshInventory={refreshInventory}
      />
    </InventoryAccess>
  </main>;
}
