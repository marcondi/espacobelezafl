import { useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { errorText } from './inventoryUtils';

export default function LoginForm({ onError }: { onError: (message: string) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); onError(''); setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw error;
    } catch (error: unknown) {
      onError(/invalid login credentials/i.test(String((error as { message?: unknown })?.message)) ? 'Email ou senha incorretos. Confira os dados e tente novamente.' : errorText(error));
    } finally { setLoading(false); }
  };
  return <form className="inv-form inv-login-form" onSubmit={submit}><label htmlFor="inv-email">Email</label><input id="inv-email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /><label htmlFor="inv-password">Senha</label><input id="inv-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /><button className="inv-button" disabled={loading}>{loading && <LoaderCircle size={16} className="inv-spin" />} Entrar</button></form>;
}
