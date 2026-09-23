import { useMemo, useState } from 'react';
import { useStore } from '../store';
import { useNav } from '../nav';
import { useOverlay } from './Overlay';
import { GlassButton, TopBar } from './Chrome';
import SearchBar from './SearchBar';
import SwipeRow from './SwipeRow';
import { ChevronRight, Compose, Folder, FolderPlus, Trash } from './Icons';
import { DEFAULT_FOLDER_ID, DELETED_FOLDER_ID } from '../types';
import { matchesQuery, notePreview, noteTitle } from '../lib/note';
import { rowDate } from '../lib/date';

export default function FoldersScreen() {
  const { data, actions } = useStore();
  const nav = useNav();
  const overlay = useOverlay();
  const [query, setQuery] = useState('');
  const [scrolled, setScrolled] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const live = data.notes.filter((n) => n.deletedAt === null);
  const deletedCount = data.notes.length - live.length;
  const results = useMemo(
    () => (query ? live.filter((n) => matchesQuery(n, query)).sort((a, b) => b.updatedAt - a.updatedAt) : []),
    [live, query],
  );

  const newFolder = async () => {
    const r = await overlay.dialog({
      title: 'New Folder',
      message: 'Enter a name for this folder.',
      fields: [{ placeholder: 'Name', value: 'New Folder' }],
      buttons: [{ label: 'Cancel', style: 'cancel' }, { label: 'Save', requiresInput: true }],
    });
    if (r.index === 1) actions.createFolder(r.values[0].trim());
  };

  const renameFolder = async (id: string, name: string) => {
    const r = await overlay.dialog({
      title: 'Rename Folder',
      fields: [{ placeholder: 'Name', value: name }],
      buttons: [{ label: 'Cancel', style: 'cancel' }, { label: 'Save', requiresInput: true }],
    });
    if (r.index === 1) actions.renameFolder(id, r.values[0].trim());
  };

  const deleteFolder = async (id: string) => {
    const r = await overlay.dialog({
      title: 'Delete Folder?',
      message: 'This folder will be deleted, and its notes will be moved to Recently Deleted.',
      buttons: [{ label: 'Cancel', style: 'cancel' }, { label: 'Delete', style: 'destructive' }],
    });
    if (r.index === 1) actions.deleteFolder(id);
  };

  const rows = [
    ...data.folders.map((f) => ({
      id: f.id,
      name: f.name,
      icon: <Folder size={24} />,
      count: live.filter((n) => n.folderId === f.id).length,
      removable: f.id !== DEFAULT_FOLDER_ID,
    })),
    ...(deletedCount
      ? [{ id: DELETED_FOLDER_ID, name: 'Recently Deleted', icon: <Trash size={24} />, count: deletedCount, removable: false }]
      : []),
  ];

  return (
    <div className="page list-page">
      <TopBar center="Folders" showCenter={scrolled} />
      <div className="scroll" onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 48)}>
        <header className="large-header">
          <h1>Folders</h1>
        </header>
        {query ? (
          <section className="list-section">
            <h2>Notes</h2>
            {results.length ? (
              <div className="card">
                {results.map((n) => (
                  <button key={n.id} className="note-row plain" onClick={() => nav.push({ kind: 'note', noteId: n.id })}>
                    <div className="row-indicator" />
                    <div className="row-main">
                      <div className="row-title">{noteTitle(n)}</div>
                      <div className="row-sub">
                        <span className="row-date">{rowDate(n.updatedAt)}</span>
                        <span className="row-preview">{n.locked ? 'Locked' : notePreview(n)}</span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="empty">No Results</div>
            )}
          </section>
        ) : (
          <section className="list-section">
            <h2>iCloud</h2>
            <div className="card">
              {rows.map((r) => (
                <SwipeRow
                  key={r.id}
                  id={r.id}
                  openId={openId}
                  setOpenId={setOpenId}
                  disabled={!r.removable}
                  leading={
                    r.removable
                      ? [{ label: 'Rename', icon: <Compose size={22} />, color: '#8e8e93', onAction: () => void renameFolder(r.id, r.name) }]
                      : []
                  }
                  trailing={
                    r.removable
                      ? [{ label: 'Delete', icon: <Trash size={22} />, color: '#ff3b30', onAction: () => void deleteFolder(r.id) }]
                      : []
                  }
                  onTap={() => nav.push({ kind: 'list', folderId: r.id })}
                >
                  <div className="folder-row">
                    <span className="folder-icon">{r.icon}</span>
                    <span className="folder-name">{r.name}</span>
                    <span className="folder-count">{r.count}</span>
                    <ChevronRight size={16} className="folder-chevron" />
                  </div>
                </SwipeRow>
              ))}
            </div>
          </section>
        )}
        <div className="scroll-spacer" />
      </div>
      <SearchBar
        query={query}
        setQuery={setQuery}
        leading={
          <GlassButton label="New Folder" className="bar-circle" onClick={() => void newFolder()}>
            <FolderPlus size={25} />
          </GlassButton>
        }
        trailing={
          <GlassButton
            label="New Note"
            className="bar-circle"
            onClick={() => nav.push({ kind: 'note', noteId: actions.createNote(DEFAULT_FOLDER_ID), autoFocus: true })}
          >
            <Compose size={26} />
          </GlassButton>
        }
      />
    </div>
  );
}
