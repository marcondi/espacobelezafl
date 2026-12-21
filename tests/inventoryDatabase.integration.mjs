// Banco inteiramente local, em memória; requer @electric-sql/pglite.
// Em alternativa, defina PGLITE_MODULE com o caminho de dist/index.js.
const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const db = new PGlite();
const tests = [];
async function test(name, fn) { await fn(); tests.push(name); console.log('PASS', name); }
async function expectCode(sql, args, code) { let err; try { await db.query(sql, args); } catch (e) { err=e; } assert.ok(err, 'expected error '+code); assert.equal(err.code, code, err.message); }
try {
 await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE SCHEMA auth; CREATE TABLE auth.users (id uuid primary key); CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub', true),'')::uuid $$; GRANT USAGE ON SCHEMA auth TO authenticated; GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated;`);
 await db.exec(await readFile(new URL('../supabase/migrations/20261220210915_create_salon_inventory.sql', import.meta.url), 'utf8'));
 console.log('PASS migration applied to isolated in-memory database');
 const a='11111111-1111-1111-1111-111111111111', b='22222222-2222-2222-2222-222222222222';
 await db.exec(`INSERT INTO auth.users VALUES ('${a}'),('${b}'); INSERT INTO public.inventory_members VALUES ('${a}'); SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','${a}',false);`);
 await test('authorized member', async()=>assert.equal((await db.query('SELECT public.is_inventory_member() AS member')).rows[0].member,true));
 const p=(await db.query(`INSERT INTO public.inventory_products(name) VALUES ('Shampoo') RETURNING id`)).rows[0].id;
 const batch=(await db.query(`INSERT INTO public.inventory_batches(product_id,batch_code,expires_on) VALUES ($1,null,'2027-01-30') RETURNING id`,[p])).rows[0].id;
 await test('movement and audit',async()=>{assert.equal(Number((await db.query(`SELECT public.adjust_inventory_batch($1,10,'compra') AS quantity`,[batch])).rows[0].quantity),10);await db.query(`SELECT public.adjust_inventory_batch($1,-3,'uso')`,[batch]);let r=(await db.query(`SELECT quantity,(SELECT count(*) FROM public.inventory_movements) AS moves FROM public.inventory_batches WHERE id=$1`,[batch])).rows[0]; assert.equal(Number(r.quantity),7);assert.equal(Number(r.moves),2)});
 await test('deny negative balance',()=>expectCode('SELECT public.adjust_inventory_batch($1,-8,\'uso\')',[batch],'23514'));
 await test('deny fractional movement',()=>expectCode('SELECT public.adjust_inventory_batch($1,0.5,\'teste\')',[batch],'22023'));
 await test('deny unsafe movement',()=>expectCode('SELECT public.adjust_inventory_batch($1,9007199254740992,\'teste\')',[batch],'22023'));
 await test('deny direct update',()=>expectCode('UPDATE public.inventory_batches SET quantity=999 WHERE id=$1',[batch],'42501'));
 await test('deny direct insert nonzero',()=>expectCode(`INSERT INTO public.inventory_batches(product_id,expires_on,quantity) VALUES ($1,'2027-01-30',5)`,[p],'42501'));
 await test('deny unauthorized membership change',()=>expectCode(`INSERT INTO public.inventory_members(user_id) VALUES ('${b}')`,[],'42501'));
 await test('nonmember cannot see or modify',async()=>{await db.exec(`SELECT set_config('request.jwt.claim.sub','${b}',false)`);for(const table of ['inventory_products','inventory_batches','inventory_movements']) assert.equal((await db.query(`SELECT * FROM public.${table}`)).rows.length,0);await expectCode(`SELECT public.adjust_inventory_batch($1,1,'teste')`,[batch],'42501');});
 await test('rollback preserved balance and audit',async()=>{await db.exec(`SELECT set_config('request.jwt.claim.sub','${a}',false)`);const r=(await db.query(`SELECT quantity,(SELECT count(*) FROM public.inventory_movements) AS moves FROM public.inventory_batches WHERE id=$1`,[batch])).rows[0];assert.equal(Number(r.quantity),7);assert.equal(Number(r.moves),2)});
 console.log('ALL',tests.length,'DATABASE TESTS PASSED');
} finally { await db.close(); }
