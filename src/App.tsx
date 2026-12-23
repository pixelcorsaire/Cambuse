import { useState } from 'react';
import { useData } from './data';
import { useSyncState } from './sync';
import { PantryPage } from './pages/Pantry';
import { Planner } from './pages/Planner';
import { RecipesPage } from './pages/Recipes';
import { Settings } from './pages/Settings';
import { ShoppingPage } from './pages/Shopping';
import { mondayOf, todayISO } from './utils';

type Tab = 'week' | 'shopping' | 'pantry' | 'recipes' | 'settings';

const TABS: Array<{ id: Tab; label: string; icon: string }> = [
  { id: 'week', label: 'Semaine', icon: '📅' },
  { id: 'shopping', label: 'Courses', icon: '🛒' },
  { id: 'pantry', label: 'Stock', icon: '🧺' },
  { id: 'recipes', label: 'Plats', icon: '🍲' },
  { id: 'settings', label: 'Réglages', icon: '⚙️' },
];

function SyncBadge({ onClick }: { onClick: () => void }) {
  const s = useSyncState();
  const map = {
    local: ['💾', 'Local'],
    'signed-out': ['💾', 'Local'],
    idle: ['☁️', 'Synchronisé'],
    syncing: ['🔄', 'Synchro…'],
    offline: ['📴', 'Hors ligne'],
    error: ['⚠️', 'Erreur synchro'],
  } as const;
  const [icon, text] = map[s.status];
  const showPending = s.pending > 0 && s.status !== 'local' && s.status !== 'signed-out';
  return (
    <button className="sync-badge" onClick={onClick} title={s.error ?? text}>
      <span aria-hidden>{icon}</span> {text}{showPending ? ` · ${s.pending} en attente` : ''}
    </button>
  );
}

export default function App() {
  const [tab, setTab] = useState<Tab>('week');
  const [monday, setMonday] = useState(mondayOf(todayISO()));
  const data = useData();

  const go = (t: Tab) => { setTab(t); window.scrollTo(0, 0); };

  return (
    <div className="app">
      <nav className="nav" aria-label="Navigation principale">
        <div className="brand"><img src="/icon.svg" alt="" width={28} height={28} /> Cambuse</div>
        {TABS.map((t) => (
          <button key={t.id} className={`nav-item ${tab === t.id ? 'active' : ''}`} onClick={() => go(t.id)} aria-current={tab === t.id ? 'page' : undefined}>
            <span className="nav-icon" aria-hidden>{t.icon}</span>
            <span className="nav-label">{t.label}</span>
          </button>
        ))}
      </nav>

      <main className="main">
        <header className="topbar">
          <h1 className="topbar-title">{TABS.find((t) => t.id === tab)?.label}</h1>
          <SyncBadge onClick={() => go('settings')} />
        </header>
        {data && tab === 'week' && <Planner data={data} monday={monday} setMonday={setMonday} />}
        {data && tab === 'shopping' && <ShoppingPage data={data} />}
        {data && tab === 'pantry' && <PantryPage data={data} />}
        {data && tab === 'recipes' && <RecipesPage data={data} />}
        {tab === 'settings' && <Settings />}
      </main>
    </div>
  );
}
