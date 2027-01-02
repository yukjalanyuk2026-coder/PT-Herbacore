import { useEffect, useState } from 'react';
import {
  FOLLOW_UP_EVENT,
  FOLLOW_UP_OPTIONS,
  FollowUpEntry,
  FollowUpStatus,
  getFollowUpMeta,
  loadFollowUps,
  saveFollowUp,
} from '../lib/followUpTracker';

interface FollowUpControlProps {
  itemKey: string;
  readOnly?: boolean;
  compact?: boolean;
  defaultPicPlaceholder?: string;
}

export default function FollowUpControl({
  itemKey,
  readOnly = false,
  compact = false,
  defaultPicPlaceholder = 'Nama PIC',
}: FollowUpControlProps) {
  const [entry, setEntry] = useState<FollowUpEntry>(() => {
    const map = loadFollowUps();
    return map[itemKey] ?? { status: 'belum', pic: '', updatedAt: '' };
  });
  const [draftPic, setDraftPic] = useState<string>(entry.pic);

  useEffect(() => {
    const sync = () => {
      const map = loadFollowUps();
      const next = map[itemKey] ?? { status: 'belum' as FollowUpStatus, pic: '', updatedAt: '' };
      setEntry(next);
      setDraftPic(next.pic);
    };
    sync();
    window.addEventListener(FOLLOW_UP_EVENT, sync);
    return () => window.removeEventListener(FOLLOW_UP_EVENT, sync);
  }, [itemKey]);

  const meta = getFollowUpMeta(entry.status);

  const handleStatusChange = (nextStatus: FollowUpStatus) => {
    const map = saveFollowUp(itemKey, { status: nextStatus });
    const next = map[itemKey] ?? { status: 'belum' as FollowUpStatus, pic: '', updatedAt: '' };
    setEntry(next);
  };

  const handlePicCommit = () => {
    const cleaned = draftPic.trim();
    if (cleaned === entry.pic) return;
    const map = saveFollowUp(itemKey, { pic: cleaned });
    const next = map[itemKey] ?? { status: 'belum' as FollowUpStatus, pic: '', updatedAt: '' };
    setEntry(next);
    setDraftPic(next.pic);
  };

  if (readOnly) {
    return (
      <div className="inline-flex items-center gap-1.5 flex-wrap">
        <span
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold whitespace-nowrap ${meta.badgeClass}`}
        >
          <span
            className="w-1.5 h-1.5 rounded-full shrink-0"
            style={{ backgroundColor: meta.dotColor }}
          />
          {meta.label}
        </span>
        {entry.pic && (
          <span className="text-[10.5px] font-medium text-ink-soft truncate max-w-[96px]">
            {entry.pic}
          </span>
        )}
      </div>
    );
  }

  return (
    <div
      className={`flex items-center gap-1.5 ${compact ? 'flex-wrap' : 'flex-nowrap'}`}
      onClick={(e) => e.stopPropagation()}
    >
      <select
        aria-label="Ubah status tindak lanjut"
        value={entry.status}
        onChange={(e) => handleStatusChange(e.target.value as FollowUpStatus)}
        className={`h-6 px-1.5 rounded-md border text-[10.5px] font-bold cursor-pointer focus:outline-none focus:ring-1 focus:ring-accent/40 transition-colors ${meta.badgeClass}`}
      >
        {FOLLOW_UP_OPTIONS.map((opt) => (
          <option key={opt.id} value={opt.id} className="bg-surface text-ink">
            {opt.label}
          </option>
        ))}
      </select>
      <input
        type="text"
        value={draftPic}
        onChange={(e) => setDraftPic(e.target.value)}
        onBlur={handlePicCommit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            (e.currentTarget as HTMLInputElement).blur();
          }
        }}
        placeholder={defaultPicPlaceholder}
        aria-label="Nama penanggung jawab (PIC)"
        className={`h-6 px-2 rounded-md border border-hairline bg-canvas text-[10.5px] text-ink placeholder:text-ink-muted focus:outline-none focus:border-accent-text transition-colors ${
          compact ? 'w-[86px] sm:w-[98px] flex-1 min-w-[74px]' : 'w-[86px]'
        }`}
      />
    </div>
  );
}
