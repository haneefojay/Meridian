import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  Download,
  Pin,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import type { Note } from '../types';
import { downloadFile } from '../lib/dates';
import { parseMarkdownBlocks, toggleMarkdownChecklist } from '../lib/markdown';

function renderInline(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = regex.exec(text)) !== null) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith('`')) parts.push(<code key={k++}>{tok.slice(1, -1)}</code>);
    else if (tok.startsWith('**')) parts.push(<strong key={k++}>{tok.slice(2, -2)}</strong>);
    else parts.push(<em key={k++}>{tok.slice(1, -1)}</em>);
    last = m.index + tok.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

interface NotesViewProps {
  notes: Note[];
  activeNoteId: string | null;
  onSelectNote: (id: string) => void;
  onCreateNote: () => void;
  onOpenJournal: () => void;
  onUpdateNote: (id: string, patch: Partial<Note>) => void;
  onDeleteNote: (id: string) => void;
}

export const NotesView: React.FC<NotesViewProps> = ({
  notes,
  activeNoteId,
  onSelectNote,
  onCreateNote,
  onOpenJournal,
  onUpdateNote,
  onDeleteNote,
}) => {
  const [search, setSearch] = useState('');
  const [tagFilter, setTagFilter] = useState('All');
  const [mode, setMode] = useState<'edit' | 'preview' | 'split'>('preview');
  const [mobileDetail, setMobileDetail] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const tags = useMemo(
    () => ['All', ...new Set(['Personal', 'Ideas', 'Work', 'Journal', ...notes.map((n) => n.tag).filter(Boolean)])],
    [notes]
  );

  const filtered = useMemo(() => {
    let list = [...notes];
    if (tagFilter !== 'All') list = list.filter((n) => n.tag === tagFilter);
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter((n) => n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q));
    }
    return list.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);
  }, [notes, tagFilter, search]);

  const active = notes.find((n) => n.id === activeNoteId) || filtered[0] || null;
  const blocks = useMemo(() => parseMarkdownBlocks(active?.content || ''), [active?.content]);
  const words = active ? active.content.trim().split(/\s+/).filter(Boolean).length : 0;

  const insertSnippet = (snippet: string) => {
    if (!active) return;
    const el = textareaRef.current;
    if (!el) {
      onUpdateNote(active.id, { content: `${active.content}${active.content.endsWith('\n') || !active.content ? '' : '\n'}${snippet}`, updatedAt: Date.now() });
      return;
    }
    const start = el.selectionStart ?? active.content.length;
    const end = el.selectionEnd ?? active.content.length;
    const next = active.content.slice(0, start) + snippet + active.content.slice(end);
    onUpdateNote(active.id, { content: next, updatedAt: Date.now() });
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + snippet.length, start + snippet.length);
    });
  };

  return (
    <div className="page-wrap stack-md">
      <div className="section-header" style={{ marginBottom: 6 }}>
        <div>
          <h1 className="page-title">Notes</h1>
          <p className="page-sub tabular">{notes.length} notes · Markdown & daily journal</p>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenJournal}>
            Today&apos;s Journal
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              onCreateNote();
              setMode('edit');
              setMobileDetail(true);
            }}
          >
            <Plus size={15} /> New Note
          </button>
        </div>
      </div>

      <div className="notes-layout">
        {/* Sidebar list */}
        <div className={`stack-sm ${mobileDetail ? 'notes-list-hidden' : ''}`}>
          <div style={{ position: 'relative' }}>
            <Search size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--fg-muted)' }} />
            <input
              className="input"
              style={{ paddingLeft: 36 }}
              placeholder="Search notes…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="row no-scrollbar" style={{ gap: 5, overflowX: 'auto', paddingBottom: 2 }}>
            {tags.map((t) => (
              <button
                key={t}
                type="button"
                className={`badge ${tagFilter === t ? 'badge-accent' : 'badge-muted'}`}
                style={{ padding: '5px 10px' }}
                onClick={() => setTagFilter(t)}
              >
                {t}
              </button>
            ))}
          </div>
          <div className="stack-sm" style={{ gap: 4, marginTop: 4 }}>
            {filtered.length === 0 ? (
              <div className="card card-pad" style={{ textAlign: 'center', fontSize: 13, color: 'var(--fg-muted)' }}>
                No notes match.
              </div>
            ) : (
              filtered.map((n) => {
                const isAct = active?.id === n.id;
                const snippet = n.content.replace(/[#*`>[\]-]/g, '').trim().slice(0, 76);
                return (
                  <button
                    key={n.id}
                    type="button"
                    className={`note-list-item ${isAct ? 'active' : ''}`}
                    onClick={() => {
                      onSelectNote(n.id);
                      setMobileDetail(true);
                    }}
                  >
                    <div className="row-between" style={{ gap: 8 }}>
                      <span className="truncate" style={{ fontSize: 14, fontWeight: 600 }}>{n.title || 'Untitled'}</span>
                      {n.pinned && <Pin size={12} color="var(--accent)" style={{ flexShrink: 0 }} />}
                    </div>
                    <div
                      style={{
                        fontSize: 12.5,
                        color: 'var(--fg-muted)',
                        marginTop: 4,
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}
                    >
                      {snippet || 'Empty note'}
                    </div>
                    <div className="row" style={{ gap: 8, marginTop: 8, fontSize: 11.5, color: 'var(--fg-muted)' }}>
                      <span className="badge badge-muted" style={{ fontSize: 11, padding: '2px 7px' }}>{n.tag}</span>
                      <span>{new Date(n.updatedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Editor / Reader */}
        <div
          className={`card ${!mobileDetail ? 'notes-detail-hidden' : ''}`}
          style={{ overflow: 'hidden', display: !mobileDetail ? undefined : 'flex', flexDirection: 'column' }}
        >
          {!active ? (
            <div style={{ padding: '72px 20px', textAlign: 'center', color: 'var(--fg-muted)' }}>
              Select or create a note to start writing.
            </div>
          ) : (
            <>
              <div
                className="row-between"
                style={{ padding: '10px 16px', borderBottom: '1px solid var(--border-subtle)', flexWrap: 'wrap', gap: 8 }}
              >
                <div className="row" style={{ gap: 6 }}>
                  <button
                    type="button"
                    className="btn-icon hide-desktop"
                    onClick={() => setMobileDetail(false)}
                    aria-label="Back to list"
                  >
                    <ChevronLeft size={18} />
                  </button>
                  <div className="segmented">
                    {(['edit', 'preview', 'split'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        className={`seg-btn ${mode === m ? 'active' : ''} ${m === 'split' ? 'hide-mobile' : ''}`}
                        style={{ textTransform: 'capitalize' }}
                        onClick={() => setMode(m)}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="row" style={{ gap: 4 }}>
                  <select
                    className="select"
                    style={{ width: 'auto', padding: '5px 8px', fontSize: 12 }}
                    value={active.tag}
                    onChange={(e) => onUpdateNote(active.id, { tag: e.target.value })}
                  >
                    <option>Personal</option><option>Ideas</option><option>Work</option><option>Journal</option><option>Learning</option>
                  </select>
                  <button
                    type="button"
                    className="btn-icon"
                    style={{ color: active.pinned ? 'var(--accent)' : undefined }}
                    onClick={() => onUpdateNote(active.id, { pinned: !active.pinned })}
                    title={active.pinned ? 'Unpin' : 'Pin'}
                  >
                    <Pin size={15} fill={active.pinned ? 'currentColor' : 'none'} />
                  </button>
                  <button
                    type="button"
                    className="btn-icon"
                    title="Export Markdown"
                    onClick={() => {
                      const slug = (active.title || 'note').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
                      downloadFile(`${slug}.md`, `# ${active.title}\n\n${active.content}`, 'text/markdown');
                    }}
                  >
                    <Download size={15} />
                  </button>
                  <button
                    type="button"
                    className="btn-icon"
                    style={{ color: 'var(--danger)' }}
                    title="Delete note"
                    onClick={() => {
                      onDeleteNote(active.id);
                      setMobileDetail(false);
                    }}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>

              {mode !== 'preview' && (
                <div
                  className="row-wrap"
                  style={{ padding: '7px 16px', borderBottom: '1px solid var(--border-subtle)', background: 'var(--bg-elevated)', gap: 4 }}
                >
                  {[
                    ['H2', '## '],
                    ['Bold', '**bold**'],
                    ['List', '- '],
                    ['Check', '- [ ] '],
                    ['Quote', '> '],
                    ['Code', '`code`'],
                  ].map(([label, snip]) => (
                    <button
                      key={label}
                      type="button"
                      className="btn btn-ghost btn-sm mono"
                      style={{ fontSize: 11.5, padding: '4px 8px' }}
                      onClick={() => insertSnippet(snip)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}

              <div className="note-title-pad">
                <input
                  value={active.title}
                  onChange={(e) => onUpdateNote(active.id, { title: e.target.value, updatedAt: Date.now() })}
                  placeholder="Untitled note"
                  className="serif-display"
                  style={{
                    width: '100%',
                    border: 0,
                    outline: 'none',
                    background: 'transparent',
                    fontSize: 'clamp(26px, 3.5vw, 34px)',
                  }}
                />
              </div>

              <div
                className={`note-body-pad ${mode === 'split' ? 'split-note-body' : ''}`}
                style={{ flex: 1, minWidth: 0 }}
              >
                {mode !== 'preview' && (
                  <textarea
                    ref={textareaRef}
                    className="md-editor"
                    placeholder="Write freely in Markdown…"
                    value={active.content}
                    onChange={(e) => onUpdateNote(active.id, { content: e.target.value, updatedAt: Date.now() })}
                  />
                )}

                {mode !== 'edit' && (
                  <div className="md-preview">
                    {blocks.length === 0 ? (
                      <p style={{ color: 'var(--fg-muted)', fontStyle: 'italic' }}>Nothing here yet — switch to Edit to write.</p>
                    ) : (
                      blocks.map((b, bi) => {
                        if (b.type === 'h1') return <h1 key={bi}>{renderInline(b.text || '')}</h1>;
                        if (b.type === 'h2') return <h2 key={bi}>{renderInline(b.text || '')}</h2>;
                        if (b.type === 'h3') return <h3 key={bi}>{renderInline(b.text || '')}</h3>;
                        if (b.type === 'hr') return <hr key={bi} />;
                        if (b.type === 'blockquote') return <blockquote key={bi}>{renderInline(b.text || '')}</blockquote>;
                        if (b.type === 'code') return <pre key={bi}><code>{b.text}</code></pre>;
                        if (b.type === 'ol') {
                          return (
                            <ol key={bi}>
                              {b.items?.map((it, ii) => <li key={ii}>{renderInline(it.text)}</li>)}
                            </ol>
                          );
                        }
                        if (b.type === 'ul') {
                          return (
                            <ul key={bi}>
                              {b.items?.map((it, ii) =>
                                it.isTask ? (
                                  <li key={ii} className="md-task-row">
                                    <button
                                      type="button"
                                      className={`check-circle sm ${it.checked ? 'checked' : ''}`}
                                      style={{ marginTop: 4 }}
                                      onClick={() =>
                                        onUpdateNote(active.id, {
                                          content: toggleMarkdownChecklist(active.content, it.taskIdx ?? 0),
                                          updatedAt: Date.now(),
                                        })
                                      }
                                    >
                                      <Check size={10} strokeWidth={3} />
                                    </button>
                                    <span style={{ textDecoration: it.checked ? 'line-through' : 'none', color: it.checked ? 'var(--fg-muted)' : undefined }}>
                                      {renderInline(it.text)}
                                    </span>
                                  </li>
                                ) : (
                                  <li key={ii}>{renderInline(it.text)}</li>
                                )
                              )}
                            </ul>
                          );
                        }
                        return <p key={bi}>{renderInline(b.text || '')}</p>;
                      })
                    )}
                  </div>
                )}
              </div>

              <div
                className="row-between tabular"
                style={{ padding: '10px 18px', borderTop: '1px solid var(--border-subtle)', fontSize: 12, color: 'var(--fg-muted)', flexWrap: 'wrap', gap: 6 }}
              >
                <span>{words} words · {Math.max(1, Math.round(words / 200))} min read</span>
                <span>Edited {new Date(active.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
