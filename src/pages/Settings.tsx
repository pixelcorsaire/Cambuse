import { useState } from 'react';
import { ConfirmButton, PeopleStepper } from '../components/ui';
import { getPeople, setPeople } from '../data';
import { db, TABLES } from '../db';
import { scheduleSync, signIn, signOut, supabase, syncNow, useSyncState } from '../sync';
import { todayISO } from '../utils';

export function Settings() {
  const [people, setCount] = useState(getPeople());
  return (
    <div className="page">
      <section className="card">
        <h3>À table</h3>
        <div className="field-row">
          <span className="field-label">Nombre de personnes habituel</span>
          <PeopleStepper value={people} onChange={(n) => { setPeople(n); setCount(n); }} />
        </div>
        <p className="hint">Si tu prépares plus de portions que ça, Cambuse te propose de manger les restes aux repas suivants.</p>
      </section>
      <SyncCard />
      <DataCard />
      <p className="hint center">Cambuse · v1.0 · Pixel Corsaire · données stockées sur cet appareil{supabase ? ' et synchronisées avec ton Supabase' : ''}.</p>
    </div>
  );
}

function SyncCard() {
  const s = useSyncState();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  if (!supabase) {
    return (
      <section className="card">
        <h3>Synchronisation</h3>
        <p>Mode <strong>local uniquement</strong> : les données restent sur cet appareil.</p>
        <p className="hint">Pour synchroniser PC et téléphone, renseigne VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY (voir README).</p>
      </section>
    );
  }

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr('');
    try { await signIn(email.trim(), password); setPassword(''); } catch (x) { setErr((x as Error).message); }
    setBusy(false);
  }

  if (s.status === 'signed-out') {
    return (
      <section className="card">
        <h3>Synchronisation</h3>
        <p className="hint">Connecte-toi pour synchroniser tes appareils. Tes données locales seront envoyées sur ton compte.</p>
        <form className="form" onSubmit={login}>
          <label className="field"><span>E-mail</span><input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
          <label className="field"><span>Mot de passe</span><input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
          {err && <p className="error" role="alert">{err}</p>}
          <button className="btn primary" disabled={busy}>{busy ? 'Connexion…' : 'Se connecter'}</button>
        </form>
      </section>
    );
  }

  const label = { syncing: '🔄 Synchronisation…', idle: '✓ À jour', error: '⛔ Erreur', offline: '📴 Hors ligne', local: '', 'signed-out': '' }[s.status];
  return (
    <section className="card">
      <h3>Synchronisation</h3>
      <div className="stats">
        <div><span className="muted">Compte</span><strong>{s.email}</strong></div>
        <div><span className="muted">État</span><strong>{label}</strong></div>
        <div><span className="muted">Dernière synchro</span><strong>{s.lastSync ? new Date(s.lastSync).toLocaleString('fr-FR') : 'jamais'}</strong></div>
        <div><span className="muted">En attente d'envoi</span><strong>{s.pending}</strong></div>
      </div>
      {s.error && <p className={s.status === 'error' ? 'error' : 'hint'}>{s.error}</p>}
      <div className="form-actions">
        <ConfirmButton label="Se déconnecter" className="btn" confirmLabel="Oui, me déconnecter"
          message="Se déconnecter ? Les données restent sur cet appareil." onConfirm={signOut} />
        <button className="btn primary" onClick={() => syncNow()} disabled={s.status === 'syncing'}>Synchroniser</button>
      </div>
    </section>
  );
}

function download(name: string, content: string, mime: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type: mime }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function DataCard() {
  const [msg, setMsg] = useState('');

  async function exportJson() {
    const dump: Record<string, unknown> = { app: 'cambuse', version: 1, exportedAt: new Date().toISOString() };
    for (const t of TABLES) dump[t] = await db.table(t).toArray();
    download(`cambuse-sauvegarde-${todayISO()}.json`, JSON.stringify(dump), 'application/json');
  }

  async function importJson(file: File) {
    try {
      const data = JSON.parse(await file.text());
      if (data.app !== 'cambuse') throw new Error('Ce fichier n’est pas une sauvegarde Cambuse.');
      let n = 0;
      await db.transaction('rw', TABLES.map((t) => db.table(t)), async () => {
        for (const t of TABLES) {
          for (const row of data[t] ?? []) {
            const cur = await db.table(t).get(row.id);
            if (!cur || cur.updatedAt < row.updatedAt) { await db.table(t).put({ ...row, dirty: 1 }); n++; }
          }
        }
      });
      setMsg(`✓ ${n} élément(s) restauré(s). Ce qui était plus récent sur cet appareil a été gardé.`);
      scheduleSync();
    } catch (e) {
      setMsg(`⛔ ${(e as Error).message}`);
    }
  }

  return (
    <section className="card">
      <h3>Mes données</h3>
      <p className="hint">Fais une sauvegarde de temps en temps, surtout si tu n'utilises pas la synchronisation.</p>
      <div className="btn-row">
        <button className="btn" onClick={exportJson}>Sauvegarder</button>
        <label className="btn">
          Restaurer une sauvegarde
          <input type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importJson(f); e.target.value = ''; }} />
        </label>
      </div>
      {msg && <p className="hint" role="status">{msg}</p>}
    </section>
  );
}
