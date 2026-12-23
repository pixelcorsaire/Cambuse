import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Unit } from '../db';
import { fmtQty, parseQty, qtyToInput } from '../utils';

/**
 * Bouton avec confirmation intégrée à la page (les fenêtres confirm() du navigateur
 * sont bloquées dans certains contextes, notamment des applications installées).
 */
export function ConfirmButton({
  label, message, confirmLabel, onConfirm, className = 'btn danger',
}: {
  label: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void | Promise<void>;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  if (!open) return <button type="button" className={className} onClick={() => setOpen(true)}>{label}</button>;
  return (
    <div className="confirm-box" role="alertdialog" aria-label={message}>
      <p>{message}</p>
      <div className="confirm-actions">
        <button type="button" className="btn" onClick={() => setOpen(false)} autoFocus>Annuler</button>
        <button type="button" className="btn danger-solid" onClick={() => { setOpen(false); void onConfirm(); }}>{confirmLabel ?? label}</button>
      </div>
    </div>
  );
}

/** Fenêtres ouvertes : Échap ne ferme que celle du dessus. */
const openModals: symbol[] = [];

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const me = Symbol();
    openModals.push(me);
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && openModals[openModals.length - 1] === me) {
        e.stopImmediatePropagation();
        close.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      openModals.splice(openModals.indexOf(me), 1);
      if (!openModals.length) document.body.style.overflow = '';
    };
  }, []);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <header className="modal-head">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fermer">✕</button>
        </header>
        {children}
      </div>
    </div>
  );
}

/** Nombre de personnes ou de portions : − 2 + */
export function PeopleStepper({ value, onChange, portions }: { value: number; onChange: (n: number) => void; portions?: boolean }) {
  const one = portions ? 'Une portion' : 'Une personne';
  return (
    <div className="stepper" role="group" aria-label={portions ? 'Nombre de portions' : 'Nombre de personnes'}>
      <button type="button" className="icon-btn" onClick={() => onChange(Math.max(1, value - 1))} disabled={value <= 1} aria-label={`${one} de moins`}>−</button>
      <span className="stepper-value">{value} <span className="muted">{portions ? (value > 1 ? 'portions' : 'portion') : 'pers.'}</span></span>
      <button type="button" className="icon-btn" onClick={() => onChange(value + 1)} aria-label={`${one} de plus`}>+</button>
    </div>
  );
}

/**
 * Quantité modifiable sur place : affiche « 1,5 kg », puis le nombre brut (1500) pendant la saisie.
 * Une saisie vide ou invalide est ignorée.
 */
export function QtyInput({ value, unit, onCommit, label }: { value: number; unit: Unit; onCommit: (q: number) => void; label: string }) {
  const [text, setText] = useState<string | null>(null);
  const parsed = text === null ? null : parseQty(text, unit);

  function commit() {
    if (parsed !== null && parsed !== value) onCommit(parsed);
    setText(null);
  }

  return (
    <input
      className="qty-input" inputMode="decimal" aria-label={label} title={unit === 'pc' ? label : `${label}, en ${unit}`}
      aria-invalid={text ? parsed === null : undefined}
      value={text ?? fmtQty(value, unit)}
      onFocus={(e) => { const el = e.target; setText(qtyToInput(value)); requestAnimationFrame(() => el.select()); }}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  );
}
