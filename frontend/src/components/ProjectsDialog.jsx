import React, { useEffect, useId, useRef, useState } from 'react';
import {
  Download,
  FolderKanban,
  History,
  Save,
  Trash2,
  Upload,
  X,
  FolderOpen,
  RefreshCw,
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { toUrduText } from '../i18n/urduNames';

export default function ProjectsDialog({
  open,
  projects,
  currentMemberCount,
  activeProjectId,
  onClose,
  onSaveProject,
  onLoadProject,
  onDeleteProject,
  onExportJson,
  onImportJson,
}) {
  const { lang, t } = useLanguage();
  const dialogRef = useRef(null);
  const nameInputRef = useRef(null);
  const fileInputRef = useRef(null);
  const titleId = useId();
  const nameId = useId();
  const descId = useId();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const activeProject = projects.find((p) => p.id === activeProjectId && !p.autoBackup) || null;
  const userProjects = projects.filter((p) => !p.autoBackup);
  const autoBackups = projects.filter((p) => p.autoBackup);

  useEffect(() => {
    if (open) {
      setName('');
      setDescription('');
      setError('');
      setBusy(false);
      if (dialogRef.current && !dialogRef.current.open) {
        dialogRef.current.showModal();
      }
      requestAnimationFrame(() => nameInputRef.current?.focus());
    } else if (dialogRef.current?.open) {
      dialogRef.current.close();
    }
  }, [open]);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    const handleClose = () => {
      dlg.returnValue = '';
      onClose();
    };
    dlg.addEventListener('close', handleClose);

    let cleanupPointer = () => {};
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e) => {
        const r = dlg.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let pressedOutside = false;
      const onDown = (e) => {
        pressedOutside = outside(e);
      };
      const onUp = (e) => {
        if (pressedOutside && outside(e)) dlg.close();
      };
      dlg.addEventListener('pointerdown', onDown);
      dlg.addEventListener('pointerup', onUp);
      cleanupPointer = () => {
        dlg.removeEventListener('pointerdown', onDown);
        dlg.removeEventListener('pointerup', onUp);
      };
    }

    return () => {
      dlg.removeEventListener('close', handleClose);
      cleanupPointer();
    };
  }, [onClose]);

  async function handleSaveNew(e) {
    e.preventDefault();
    if (!name.trim()) {
      setError(lang === 'ur' ? 'براہِ کرم پروجیکٹ کا نام درج کریں۔' : 'Please enter a project name to save.');
      nameInputRef.current?.focus();
      return;
    }
    setError('');
    setBusy(true);
    try {
      await onSaveProject({
        name: name.trim(),
        description: description.trim() || null,
        overwriteProjectId: null,
      });
      setName('');
      setDescription('');
    } catch (ex) {
      setError(ex.message || 'Could not save project.');
    } finally {
      setBusy(false);
    }
  }

  async function handleOverwrite(project) {
    setError('');
    setBusy(true);
    try {
      await onSaveProject({
        name: project.name,
        description: project.description,
        overwriteProjectId: project.id,
      });
    } catch (ex) {
      setError(ex.message || 'Could not update project.');
    } finally {
      setBusy(false);
    }
  }

  async function handleFileChange(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setBusy(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      await onImportJson(parsed);
    } catch (ex) {
      setError(ex.message || 'Invalid family tree JSON file.');
    } finally {
      setBusy(false);
    }
  }

  function formatTimestamp(iso) {
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleString(lang === 'ur' ? 'ur-PK' : undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  }

  return (
    <dialog ref={dialogRef} className="app-dialog projects-dialog" aria-labelledby={titleId} closedby="any">
      <div className="dialog-header">
        <div className="dialog-title-wrap">
          <FolderKanban size={20} aria-hidden="true" />
          <h1 id={titleId}>{t.projectsTitle}</h1>
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label="Close dialog"
          onClick={() => dialogRef.current?.close()}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <p className="dialog-subtitle">
        <span>{t.projectsSub(currentMemberCount)}</span>
      </p>

      <div className="projects-body">
        <section className="proj-box" aria-label="Portable file backup">
          <div className="proj-box-head">
            <h2>{t.portableBackup}</h2>
          </div>
          <div className="proj-file-actions">
            <button
              type="button"
              className="btn-secondary"
              disabled={currentMemberCount === 0 || busy}
              onClick={() => onExportJson(activeProject?.name || 'My-Family-Tree')}
            >
              <Download size={15} aria-hidden="true" /> {t.downloadJson}
            </button>
            <button
              type="button"
              className="btn-secondary"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={15} aria-hidden="true" /> {t.importJson}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="visually-hidden"
              onChange={handleFileChange}
            />
          </div>
        </section>

        <section className="proj-box" aria-label="Save current family tree">
          <div className="proj-box-head">
            <h2>{t.saveCurrentTreeTitle(currentMemberCount)}</h2>
            {activeProject && currentMemberCount > 0 && (
              <button
                type="button"
                className="btn-soft"
                disabled={busy}
                onClick={() => handleOverwrite(activeProject)}
              >
                <RefreshCw size={13} aria-hidden="true" /> {t.updateNamed(toUrduText(activeProject.name, lang))}
              </button>
            )}
          </div>
          <form onSubmit={handleSaveNew} className="proj-save-form">
            <div className="two-col-row">
              <div className="form-group">
                <label htmlFor={nameId}>{t.projectNameLabel}</label>
                <input
                  ref={nameInputRef}
                  id={nameId}
                  type="text"
                  maxLength={140}
                  placeholder={t.projectNamePlaceholder}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label htmlFor={descId}>{t.projectDescLabel}</label>
                <input
                  id={descId}
                  type="text"
                  maxLength={400}
                  placeholder={t.projectDescPlaceholder}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
            </div>
            <button
              type="submit"
              className="btn-primary"
              disabled={currentMemberCount === 0 || busy}
            >
              <Save size={15} aria-hidden="true" /> {t.saveAsNewProject}
            </button>
          </form>
        </section>

        {error && (
          <div className="server-error" role="alert">
            <span aria-hidden="true">⚠</span> {error}
          </div>
        )}

        <section className="proj-box" aria-label="Saved family projects">
          <div className="proj-box-head">
            <h2>{t.savedProjectsTitle(userProjects.length)}</h2>
          </div>
          {userProjects.length === 0 ? (
            <p className="muted-small">{t.noSavedProjects}</p>
          ) : (
            <ul className="project-list">
              {userProjects.map((p) => (
                <li key={p.id} className={`project-row ${p.id === activeProjectId ? 'is-active-proj' : ''}`}>
                  <div className="project-info">
                    <strong>{toUrduText(p.name, lang)}</strong>
                    <span className="muted-small">
                      {t.projectsStatsLine(p.memberCount, p.generationCount)} · {formatTimestamp(p.updatedAt)}
                    </span>
                    {p.description && <span className="muted-small">{toUrduText(p.description, lang)}</span>}
                  </div>
                  <div className="project-row-actions">
                    <button
                      type="button"
                      className="btn-soft"
                      disabled={busy}
                      onClick={() => onLoadProject(p.id, p.name)}
                    >
                      <FolderOpen size={13} aria-hidden="true" /> {t.loadBtn}
                    </button>
                    {currentMemberCount > 0 && (
                      <button
                        type="button"
                        className="btn-soft"
                        disabled={busy}
                        onClick={() => handleOverwrite(p)}
                      >
                        <Save size={13} aria-hidden="true" /> {t.updateBtn}
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn-unlink"
                      aria-label={`Delete ${p.name}`}
                      disabled={busy}
                      onClick={() => onDeleteProject(p.id)}
                    >
                      <Trash2 size={13} aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="proj-box" aria-label="Automatic safety backups">
          <div className="proj-box-head">
            <h2>
              <History size={15} aria-hidden="true" /> {t.autoBackupsTitle(autoBackups.length)}
            </h2>
            <span className="muted-small">{t.autoBackupsNote}</span>
          </div>
          {autoBackups.length === 0 ? (
            <p className="muted-small">{t.noAutoBackups}</p>
          ) : (
            <ul className="project-list">
              {autoBackups.map((b) => (
                <li key={b.id} className="project-row">
                  <div className="project-info">
                    <strong>{toUrduText(b.name, lang)}</strong>
                    <span className="muted-small">
                      {t.projectsStatsLine(b.memberCount, b.generationCount)} · {formatTimestamp(b.updatedAt)}
                    </span>
                  </div>
                  <div className="project-row-actions">
                    <button
                      type="button"
                      className="btn-soft"
                      disabled={busy}
                      onClick={() => onLoadProject(b.id, b.name)}
                    >
                      {t.restoreBtn}
                    </button>
                    <button
                      type="button"
                      className="btn-unlink"
                      aria-label={`Delete backup ${b.name}`}
                      disabled={busy}
                      onClick={() => onDeleteProject(b.id)}
                    >
                      <Trash2 size={13} aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </dialog>
  );
}
