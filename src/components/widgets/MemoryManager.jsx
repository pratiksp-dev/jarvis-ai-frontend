import React, { useCallback, useEffect, useState } from 'react';
import { GlassPanel } from '../common/GlassPanel.jsx';
import {
  createMemory,
  deleteMemory,
  fetchMemories,
  updateMemory,
} from '../../services/memoryService.js';

const CATEGORIES = ['PREFERENCE', 'PROFILE', 'CONTACT', 'FACT', 'TASK_NOTE', 'GENERAL'];

export function MemoryManager() {
  const [memories, setMemories] = useState([]);
  const [filterCategory, setFilterCategory] = useState('');
  const [newCategory, setNewCategory] = useState('PREFERENCE');
  const [newContent, setNewContent] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editCategory, setEditCategory] = useState('GENERAL');
  const [editContent, setEditContent] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadMemories = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list = await fetchMemories({ category: filterCategory || undefined });
      setMemories(Array.isArray(list) ? list : []);
    } catch (err) {
      setError(err?.message || 'Unable to load saved memories.');
    } finally {
      setLoading(false);
    }
  }, [filterCategory]);

  useEffect(() => {
    loadMemories();
  }, [loadMemories]);

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!newContent.trim()) return;
    setError('');
    try {
      await createMemory({ category: newCategory, content: newContent.trim(), sourceType: 'MANUAL_UI' });
      setNewContent('');
      await loadMemories();
    } catch (err) {
      setError(err?.message || 'Unable to save memory.');
    }
  };

  const beginEdit = (memory) => {
    setConfirmDeleteId(null);
    setEditingId(memory.id);
    setEditCategory(memory.category || 'GENERAL');
    setEditContent(memory.content || '');
  };

  const handleSaveEdit = async (id) => {
    if (!editContent.trim()) return;
    setError('');
    try {
      await updateMemory(id, { category: editCategory, content: editContent.trim() });
      setEditingId(null);
      await loadMemories();
    } catch (err) {
      setError(err?.message || 'Unable to update memory.');
    }
  };

  const handleConfirmDelete = async (id) => {
    setError('');
    try {
      await deleteMemory(id);
      setConfirmDeleteId(null);
      await loadMemories();
    } catch (err) {
      setError(err?.message || 'Unable to delete memory.');
    }
  };

  return (
    <GlassPanel
      title="MEMORY VAULT"
      rightSlot={(
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <select
            className="hud-select-input"
            aria-label="Filter memories by category"
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
          >
            <option value="">All</option>
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>
          <button type="button" className="hud-link-btn" onClick={loadMemories}>
            Refresh
          </button>
        </div>
      )}
    >
      <form onSubmit={handleAdd} style={{ display: 'flex', gap: '8px', marginBottom: '10px', flexWrap: 'wrap' }}>
        <select
          className="hud-select-input"
          aria-label="New memory category"
          value={newCategory}
          onChange={(e) => setNewCategory(e.target.value)}
        >
          {CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>{cat}</option>
          ))}
        </select>
        <input
          type="text"
          className="hud-text-input"
          style={{ flex: 1, minWidth: '180px' }}
          maxLength={500}
          value={newContent}
          onChange={(e) => setNewContent(e.target.value)}
          placeholder="Add explicit note or preference (no passwords/keys)"
          aria-label="New memory content"
        />
        <button type="submit" className="hud-action-btn">Save Memory</button>
      </form>

      {error && (
        <div className="state-box error" style={{ marginBottom: '10px' }}>
          {error}
        </div>
      )}

      {loading ? (
        <div className="state-box">Loading memories...</div>
      ) : memories.length === 0 ? (
        <div className="state-box">No stored memories yet. Tejas only saves memories explicitly or with your approval.</div>
      ) : (
        <div className="memory-list">
          {memories.map((m) => (
            <div key={m.id} className="node-card">
              <div className="node-card-top">
                <span className="panel-sub-pill ok">{m.category}</span>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                  #{m.id} &bull; {m.sourceType}
                </span>
              </div>

              {editingId === m.id ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '6px' }}>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <select
                      className="hud-select-input"
                      aria-label="Edit memory category"
                      value={editCategory}
                      onChange={(e) => setEditCategory(e.target.value)}
                    >
                      {CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>{cat}</option>
                      ))}
                    </select>
                    <input
                      type="text"
                      className="hud-text-input"
                      style={{ flex: 1 }}
                      value={editContent}
                      onChange={(e) => setEditContent(e.target.value)}
                      aria-label="Edit memory content"
                    />
                  </div>
                  <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                    <button type="button" className="hud-action-btn" onClick={() => handleSaveEdit(m.id)}>
                      Save
                    </button>
                    <button type="button" className="hud-link-btn" onClick={() => setEditingId(null)}>
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <p style={{ margin: '4px 0 6px', fontSize: '0.84rem', color: 'var(--text-primary)' }}>
                    {m.content}
                  </p>
                  <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', alignItems: 'center' }}>
                    {confirmDeleteId === m.id ? (
                      <>
                        <span style={{ fontSize: '0.74rem', color: 'var(--warning-amber)' }}>
                          Permanently delete?
                        </span>
                        <button
                          type="button"
                          className="hud-link-btn danger"
                          onClick={() => handleConfirmDelete(m.id)}
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          className="hud-link-btn"
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <>
                        <button type="button" className="hud-link-btn" onClick={() => beginEdit(m)}>
                          Edit
                        </button>
                        <button
                          type="button"
                          className="hud-link-btn danger"
                          onClick={() => setConfirmDeleteId(m.id)}
                        >
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </GlassPanel>
  );
}
