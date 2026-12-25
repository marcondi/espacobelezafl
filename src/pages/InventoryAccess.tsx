import type { ReactNode } from 'react';
import type { User } from '@supabase/supabase-js';
import { Boxes, CircleAlert, LoaderCircle, LogOut, RefreshCw } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import LoginForm from './InventoryLoginForm';
import type { InventoryMessage } from './inventoryUtils';

type Props = {
  user: User | null; memberState: 'checking' | 'yes' | 'no' | 'error'; message: InventoryMessage | null;
  setMessage: (message: InventoryMessage | null) => void; setMemberState: (state: 'checking' | 'yes' | 'no' | 'error') => void;
  setMemberCheckVersion: (update: (version: number) => number) => void; children: ReactNode;
};

export default function InventoryAccess({ user, memberState, message, setMessage, setMemberState, setMemberCheckVersion, children }: Props) {
  return !user ? <section className="inv-login-card">
      <div className="inv-mark"><Boxes size={25} /></div>
      <p className="inv-eyebrow">ÁREA RESTRITA</p><h1>Controle de estoque</h1>
      <p className="inv-subtitle">Entre com sua conta autorizada para acessar os produtos e lotes.</p>
      {message && <div className="inv-message is-error" role="alert"><CircleAlert size={18} />{message.text}</div>}
      <LoginForm onError={(text) => setMessage(text ? { kind: 'error', text } : null)} />
      <p className="inv-privacy">Acesso apenas para membros autorizados. Não há cadastro público.</p>
    </section> : memberState === 'checking' ? <section className="inv-state"><LoaderCircle className="inv-spin" /> Verificando permissão…</section> : memberState === 'error' ? <section className="inv-login-card"><div className="inv-mark"><CircleAlert size={24} /></div><h1>Não foi possível verificar o acesso</h1><p className="inv-subtitle">Nenhum dado de estoque foi carregado. Confira a conexão e tente novamente.</p>{message && <div className="inv-message is-error" role="alert">{message.text}</div>}<button className="inv-button inv-button-secondary" onClick={() => { setMessage(null); setMemberState('checking'); setMemberCheckVersion((version) => version + 1); }}><RefreshCw size={16} /> Tentar novamente</button></section> : memberState === 'no' ? <section className="inv-login-card"><div className="inv-mark"><CircleAlert size={24} /></div><p className="inv-eyebrow">ACESSO RESTRITO</p><h1>Sem permissão</h1><p className="inv-subtitle">Esta conta não está autorizada a consultar o estoque. Se precisar de acesso, fale com a responsável pelo sistema.</p><button className="inv-button inv-button-secondary" onClick={() => void supabase.auth.signOut()}><LogOut size={16} /> Sair da conta</button></section> : <>{children}</>;
}
