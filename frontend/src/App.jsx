import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Network,
  UserPlus,
  Link2,
  RotateCcw,
  Compass,
  Users,
  Sun,
  Moon,
  Monitor,
  FilePlus2,
  UserCheck,
  Sparkles,
  PanelRightClose,
  PanelRightOpen,
  GripVertical,
  FolderKanban,
  Save,
} from 'lucide-react';
import {
  familyApi,
  forceLocalPrivateMode,
  isLocalPrivateMode,
  subscribeStorageMode,
} from './api/familyApi';
import FamilyCanvas from './components/FamilyCanvas';
import AddPersonDialog from './components/AddPersonDialog';
import EditPersonDialog from './components/EditPersonDialog';
import LinkExistingDialog from './components/LinkExistingDialog';
import ProjectsDialog from './components/ProjectsDialog';
import PasscodeDialog from './components/PasscodeDialog';
import PersonInspector from './components/PersonInspector';
import KinshipExplorer from './components/KinshipExplorer';
import { useLanguage } from './i18n/LanguageContext';
import { toUrduText } from './i18n/urduNames';

const ME_STORAGE_KEY = 'kingraph_my_person_id';
const ACTIVE_PROJECT_KEY = 'kingraph_active_project_id';

export default function App() {
  const { lang, isRtl, setLang, t } = useLanguage();
  const [graph, setGraph] = useState({ persons: [], edges: [], generationCount: 0 });
  const [selectedPersonId, setSelectedPersonId] = useState(null);
  const [myPersonId, setMyPersonId] = useState(() => localStorage.getItem(ME_STORAGE_KEY) || null);
  const [relatives, setRelatives] = useState([]);
  const [loadingRelatives, setLoadingRelatives] = useState(false);

  const [activeTab, setActiveTab] = useState('inspector'); // 'inspector' | 'tracer'
  const [compareFromId, setCompareFromId] = useState(null);
  const [compareToId, setCompareToId] = useState(null);
  const [activeKinship, setActiveKinship] = useState(null);
  const [activePathStepIndex, setActivePathStepIndex] = useState(null);
  const [loadingKinship, setLoadingKinship] = useState(false);

  // Resizable & collapsible side panel slider
  const [sidebarWidth, setSidebarWidth] = useState(480);
  const [sideCollapsed, setSideCollapsed] = useState(false);
  const resizingRef = useRef(false);

  // Modals & confirmations
  const [addModal, setAddModal] = useState({ open: false, anchorId: null, mode: 'CHILD_OF' });
  const [editPersonTarget, setEditPersonTarget] = useState(null);
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [projectsModalOpen, setProjectsModalOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState(null); // null | 'clear' | 'sample'

  // Saved projects & auto-backups
  const [projects, setProjects] = useState([]);
  const [activeProjectId, setActiveProjectId] = useState(() => localStorage.getItem(ACTIVE_PROJECT_KEY) || null);

  const [theme, setTheme] = useState('system');
  const [statusToast, setStatusToast] = useState('');
  const [passcodePromptOpen, setPasscodePromptOpen] = useState(false);
  const [localPrivateMode, setLocalPrivateMode] = useState(() => isLocalPrivateMode());

  useEffect(() => subscribeStorageMode(setLocalPrivateMode), []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'system') {
      root.style.colorScheme = 'light dark';
      root.removeAttribute('data-theme');
    } else {
      root.style.colorScheme = theme;
      root.setAttribute('data-theme', theme);
    }
  }, [theme]);

  const syncMyPersonValidity = useCallback((persons) => {
    setMyPersonId((prev) => {
      if (prev && persons.some((p) => p.id === prev)) return prev;
      localStorage.removeItem(ME_STORAGE_KEY);
      return null;
    });
  }, []);

  const loadGraph = useCallback(
    async (preferredSelectId = null) => {
      const data = await familyApi.getGraph();
      setGraph(data);
      syncMyPersonValidity(data.persons);
      setSelectedPersonId((prev) => {
        if (preferredSelectId && data.persons.some((p) => p.id === preferredSelectId)) {
          return preferredSelectId;
        }
        if (prev && data.persons.some((p) => p.id === prev)) {
          return prev;
        }
        const storedMe = localStorage.getItem(ME_STORAGE_KEY);
        if (storedMe && data.persons.some((p) => p.id === storedMe)) {
          return storedMe;
        }
        return data.persons[0]?.id || null;
      });
    },
    [syncMyPersonValidity]
  );

  const refreshProjects = useCallback(async () => {
    try {
      const list = await familyApi.listProjects();
      setProjects(list);
      setActiveProjectId((prev) => {
        if (prev && list.some((p) => p.id === prev && !p.autoBackup)) return prev;
        localStorage.removeItem(ACTIVE_PROJECT_KEY);
        return null;
      });
    } catch {
      // ignore initial project fetch errors if offline
    }
  }, []);

  useEffect(() => {
    loadGraph().catch((err) => {
      if (err?.authRequired) {
        setPasscodePromptOpen(true);
      } else {
        setStatusToast(err.message);
      }
    });
    refreshProjects();
  }, [loadGraph, refreshProjects]);

  const refreshRelatives = useCallback(async (personId) => {
    if (!personId) {
      setRelatives([]);
      return;
    }
    setLoadingRelatives(true);
    try {
      const list = await familyApi.discoverRelatives(personId);
      setRelatives(list);
      setCompareFromId((prev) => prev || personId);
    } catch (err) {
      setStatusToast(err.message);
    } finally {
      setLoadingRelatives(false);
    }
  }, []);

  useEffect(() => {
    refreshRelatives(selectedPersonId);
  }, [selectedPersonId, refreshRelatives]);

  useEffect(() => {
    if (!compareFromId || !compareToId) {
      setActiveKinship(null);
      setActivePathStepIndex(null);
      return;
    }
    let cancelled = false;
    setLoadingKinship(true);
    setActivePathStepIndex(null);
    familyApi
      .analyzeKinship(compareFromId, compareToId)
      .then((res) => {
        if (!cancelled) setActiveKinship(res);
      })
      .catch((err) => {
        if (!cancelled) setStatusToast(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoadingKinship(false);
      });
    return () => {
      cancelled = true;
    };
  }, [compareFromId, compareToId]);

  // Global pointer drag handlers for resizable sidebar splitter
  useEffect(() => {
    const onMove = (e) => {
      if (!resizingRef.current) return;
      const nextWidth = isRtl ? e.clientX : window.innerWidth - e.clientX;
      const clamped = Math.min(Math.max(340, nextWidth), Math.min(820, window.innerWidth - 280));
      setSidebarWidth(clamped);
    };
    const onUp = () => {
      if (resizingRef.current) {
        resizingRef.current = false;
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [isRtl]);

  function handleSetAsMe(id) {
    setMyPersonId(id);
    if (id) {
      localStorage.setItem(ME_STORAGE_KEY, id);
      setSelectedPersonId(id);
      setCompareFromId(id);
      const p = graph.persons.find((x) => x.id === id);
      if (p) setStatusToast(t.toastSetAsMe(toUrduText(p.fullName, lang)));
    }
  }

  async function handleAddPerson(payload) {
    const wasEmpty = graph.persons.length === 0;
    const res = await familyApi.addPerson(payload);
    setGraph(res.graph);
    setSelectedPersonId(res.createdPerson.id);
    setRelatives(res.inferredRelationships);
    setAddModal({ open: false, anchorId: null, mode: 'CHILD_OF' });
    setActiveTab('inspector');
    setActiveKinship(null);

    if (wasEmpty) {
      setMyPersonId(res.createdPerson.id);
      localStorage.setItem(ME_STORAGE_KEY, res.createdPerson.id);
      setCompareFromId(res.createdPerson.id);
      setStatusToast(t.toastAddedPerson(toUrduText(res.createdPerson.fullName, lang), 0));
    } else {
      setStatusToast(
        t.toastAddedPerson(toUrduText(res.createdPerson.fullName, lang), res.inferredRelationships.length)
      );
    }
  }

  async function handleSaveEdit(personId, payload) {
    const updatedGraph = await familyApi.updatePerson(personId, payload);
    setGraph(updatedGraph);
    setEditPersonTarget(null);
    await refreshRelatives(selectedPersonId);
    if (compareFromId && compareToId) {
      const k = await familyApi.analyzeKinship(compareFromId, compareToId);
      setActiveKinship(k);
    }
    setStatusToast(t.toastUpdatedPerson(toUrduText(payload.fullName, lang)));
  }

  async function handleDeleteEdge(edgeId) {
    const updatedGraph = await familyApi.deleteRelation(edgeId);
    setGraph(updatedGraph);
    await refreshRelatives(selectedPersonId);
    setActiveKinship(null);
    setStatusToast(t.toastRemovedEdge);
  }

  async function handleLinkExisting(payload) {
    const updatedGraph = await familyApi.linkExisting(payload);
    setGraph(updatedGraph);
    setLinkModalOpen(false);
    await refreshRelatives(selectedPersonId);
    if (compareFromId && compareToId) {
      const k = await familyApi.analyzeKinship(compareFromId, compareToId);
      setActiveKinship(k);
    }
    setStatusToast(t.toastLinkedExisting);
  }

  async function handleLinkCoParent(coParentId, childId) {
    const updatedGraph = await familyApi.linkExisting({
      sourceId: coParentId,
      targetId: childId,
      type: 'PARENT_OF',
    });
    setGraph(updatedGraph);
    await refreshRelatives(selectedPersonId);
    if (compareFromId && compareToId) {
      const k = await familyApi.analyzeKinship(compareFromId, compareToId);
      setActiveKinship(k);
    }
    setStatusToast(t.toastLinkedCoParent);
  }

  async function handleCompleteAllCoParents() {
    const updatedGraph = await familyApi.completeCoParents();
    setGraph(updatedGraph);
    await refreshRelatives(selectedPersonId);
    if (compareFromId && compareToId) {
      const k = await familyApi.analyzeKinship(compareFromId, compareToId);
      setActiveKinship(k);
    }
    setStatusToast(t.toastCompletedCoParents(1, 0));
  }

  async function handleDeletePerson(id) {
    const targetPerson = graph.persons.find((p) => p.id === id);
    const updated = await familyApi.deletePerson(id);
    setGraph(updated);
    syncMyPersonValidity(updated.persons);
    setActiveKinship(null);
    const nextSel = updated.persons[0]?.id || null;
    setSelectedPersonId(nextSel);
    if (compareFromId === id) setCompareFromId(nextSel);
    if (compareToId === id) setCompareToId(null);
    setStatusToast(t.toastRemovedMember(toUrduText(targetPerson?.fullName || '', lang)));
  }

  async function handleClearTree() {
    const cleared = await familyApi.clearTree();
    setGraph(cleared);
    setSelectedPersonId(null);
    setMyPersonId(null);
    localStorage.removeItem(ME_STORAGE_KEY);
    setActiveProjectId(null);
    localStorage.removeItem(ACTIVE_PROJECT_KEY);
    setRelatives([]);
    setCompareFromId(null);
    setCompareToId(null);
    setActiveKinship(null);
    setConfirmAction(null);
    setActiveTab('inspector');
    await refreshProjects();
    setStatusToast(t.toastClearedTree);
  }

  async function handleResetDemo() {
    const updated = await familyApi.resetDemo();
    setGraph(updated);
    setConfirmAction(null);
    setActiveProjectId(null);
    localStorage.removeItem(ACTIVE_PROJECT_KEY);
    setActiveKinship(null);
    const aarav = updated.persons.find((p) => p.fullName.includes('Aarav'));
    const isha = updated.persons.find((p) => p.fullName.includes('Isha'));
    const initialSel = aarav?.id || updated.persons[0]?.id || null;
    setSelectedPersonId(initialSel);
    setMyPersonId(initialSel);
    if (initialSel) localStorage.setItem(ME_STORAGE_KEY, initialSel);
    if (aarav && isha) {
      setCompareFromId(aarav.id);
      setCompareToId(isha.id);
      setActiveTab('tracer');
    }
    await refreshProjects();
    setStatusToast(t.toastLoadedSample);
  }

  async function handleSaveProject(payload) {
    const saved = await familyApi.saveProject(payload);
    setActiveProjectId(saved.id);
    localStorage.setItem(ACTIVE_PROJECT_KEY, saved.id);
    await refreshProjects();
    setStatusToast(
      t.toastSavedProject(toUrduText(saved.name, lang), Boolean(payload?.overwriteProjectId))
    );
  }

  async function handleQuickSaveActive() {
    const active = projects.find((p) => p.id === activeProjectId && !p.autoBackup);
    if (!active) {
      setProjectsModalOpen(true);
      return;
    }
    await handleSaveProject({
      name: active.name,
      description: active.description,
      overwriteProjectId: active.id,
    });
  }

  async function handleLoadProject(projectId, projectName) {
    const loaded = await familyApi.loadProject(projectId);
    setGraph(loaded);
    const loadedProj = projects.find((p) => p.id === projectId);
    if (loadedProj && !loadedProj.autoBackup) {
      setActiveProjectId(loadedProj.id);
      localStorage.setItem(ACTIVE_PROJECT_KEY, loadedProj.id);
    } else {
      setActiveProjectId(null);
      localStorage.removeItem(ACTIVE_PROJECT_KEY);
    }
    const nextSel = loaded.persons[0]?.id || null;
    setSelectedPersonId(nextSel);
    setMyPersonId(nextSel);
    if (nextSel) localStorage.setItem(ME_STORAGE_KEY, nextSel);
    setCompareFromId(nextSel);
    setCompareToId(null);
    setActiveKinship(null);
    setActivePathStepIndex(null);
    setProjectsModalOpen(false);
    await refreshProjects();
    setStatusToast(t.toastLoadedProject(toUrduText(projectName, lang)));
  }

  async function handleDeleteProject(projectId) {
    await familyApi.deleteProject(projectId);
    if (activeProjectId === projectId) {
      setActiveProjectId(null);
      localStorage.removeItem(ACTIVE_PROJECT_KEY);
    }
    await refreshProjects();
    setStatusToast(t.toastDeletedProject);
  }

  async function handleExportJson(projectName) {
    const data = await familyApi.exportTree(projectName);
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const slug = (projectName || 'family-tree').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const date = new Date().toISOString().slice(0, 10);
    const fileName = `kingraph-${slug}-${date}.json`;
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
    setStatusToast(t.toastExportedJson(fileName));
  }

  async function handleImportJson(parsed) {
    const loaded = await familyApi.importTree(parsed);
    setGraph(loaded);
    setActiveProjectId(null);
    localStorage.removeItem(ACTIVE_PROJECT_KEY);
    const nextSel = loaded.persons[0]?.id || null;
    setSelectedPersonId(nextSel);
    setMyPersonId(nextSel);
    if (nextSel) localStorage.setItem(ME_STORAGE_KEY, nextSel);
    setCompareFromId(nextSel);
    setCompareToId(null);
    setActiveKinship(null);
    setActivePathStepIndex(null);
    setProjectsModalOpen(false);
    await refreshProjects();
    setStatusToast(
      t.toastImportedJson(
        lang === 'ur'
          ? `${loaded.persons.length} افراد کا شجرہ`
          : `${loaded.persons.length}-member tree`
      )
    );
  }

  function handleTraceRelative(fromId, toId) {
    setCompareFromId(fromId);
    setCompareToId(toId);
    setActiveTab('tracer');
  }

  const selectedPerson = graph.persons.find((p) => p.id === selectedPersonId) || null;
  const activeEditPerson = editPersonTarget
    ? graph.persons.find((p) => p.id === editPersonTarget.id) || editPersonTarget
    : null;
  const myPerson = graph.persons.find((p) => p.id === myPersonId) || null;
  const activeProject = projects.find((p) => p.id === activeProjectId && !p.autoBackup) || null;
  const missingCoParentCount = graph.persons.filter((p) => Boolean(p.suggestedCoParentId)).length;

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand-block">
          <div className="brand-icon" aria-hidden="true">
            <Network size={20} />
          </div>
          <div>
            <h1>{t.brandName}</h1>
            <p className="brand-sub">
              {graph.persons.length === 0
                ? t.blankSubtitle
                : t.statsSubtitle(graph.persons.length, graph.generationCount)}
              {localPrivateMode
                ? lang === 'ur'
                  ? ' · 🔒 ذاتی براؤزر موڈ (کوئی آن لائن اپ لوڈ نہیں)'
                  : ' · 🔒 Browser-Private (No Server Upload)'
                : ''}
            </p>
          </div>
        </div>

        <div className="top-actions">
          {myPerson && selectedPersonId !== myPerson.id && (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setSelectedPersonId(myPerson.id);
                setCompareFromId(myPerson.id);
              }}
              title={t.youMePill}
            >
              <UserCheck size={15} aria-hidden="true" />{' '}
              {t.myTreeBtn(toUrduText(myPerson.fullName, lang).split(' ')[0])}
            </button>
          )}

          <button
            type="button"
            className="btn-primary"
            onClick={() =>
              setAddModal({
                open: true,
                anchorId: selectedPersonId || graph.persons[0]?.id || null,
                mode: graph.persons.length === 0 ? 'ROOT' : 'CHILD_OF',
              })
            }
          >
            <UserPlus size={16} aria-hidden="true" /> {t.addPerson}
          </button>

          <button
            type="button"
            className="btn-secondary"
            disabled={graph.persons.length < 2}
            onClick={() => setLinkModalOpen(true)}
          >
            <Link2 size={16} aria-hidden="true" /> {t.connectExisting}
          </button>

          {missingCoParentCount > 0 && (
            <button
              type="button"
              className="btn-fix-coparent-top"
              onClick={handleCompleteAllCoParents}
            >
              <Sparkles size={15} aria-hidden="true" /> {t.completeCoParents(missingCoParentCount)}
            </button>
          )}

          <button
            type="button"
            className="btn-secondary"
            onClick={() => setProjectsModalOpen(true)}
          >
            <FolderKanban size={15} aria-hidden="true" /> {t.projects(projects.length)}
          </button>

          {graph.persons.length > 0 && (
            <button
              type="button"
              className="btn-secondary"
              onClick={handleQuickSaveActive}
            >
              <Save size={15} aria-hidden="true" />{' '}
              {activeProject
                ? t.saveNamed(toUrduText(activeProject.name, lang).slice(0, 18))
                : t.saveTree}
            </button>
          )}

          {graph.persons.length > 0 && !confirmAction && (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setConfirmAction('clear')}
            >
              <FilePlus2 size={15} aria-hidden="true" /> {t.newBlankTree}
            </button>
          )}

          {!confirmAction && (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                if (graph.persons.length > 0) setConfirmAction('sample');
                else handleResetDemo();
              }}
            >
              <RotateCcw size={15} aria-hidden="true" /> {t.sample}
            </button>
          )}

          {confirmAction && (
            <div className="confirm-clear-pill" role="group" aria-label="Confirm tree replacement">
              <span>
                {confirmAction === 'clear'
                  ? t.confirmClearText(graph.persons.length)
                  : t.confirmSampleText(graph.persons.length)}
              </span>
              <button
                type="button"
                className="btn-danger-sm"
                onClick={confirmAction === 'clear' ? handleClearTree : handleResetDemo}
              >
                {confirmAction === 'clear' ? t.clearAndStartFresh : t.loadSample}
              </button>
              <button type="button" className="btn-secondary-sm" onClick={() => setConfirmAction(null)}>
                {t.cancel}
              </button>
            </div>
          )}

          <div className="lang-switcher" role="group" aria-label="Language">
            <button
              type="button"
              className={`lang-btn ${lang === 'en' ? 'is-active' : ''}`}
              onClick={() => setLang('en')}
            >
              EN
            </button>
            <button
              type="button"
              className={`lang-btn ${lang === 'ur' ? 'is-active' : ''}`}
              onClick={() => setLang('ur')}
            >
              اردو
            </button>
          </div>

          <div className="theme-switcher" role="group" aria-label="Color theme">
            <button
              type="button"
              className={`theme-btn ${theme === 'light' ? 'is-active' : ''}`}
              aria-label="Light theme"
              onClick={() => setTheme('light')}
            >
              <Sun size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={`theme-btn ${theme === 'system' ? 'is-active' : ''}`}
              aria-label="System theme"
              onClick={() => setTheme('system')}
            >
              <Monitor size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={`theme-btn ${theme === 'dark' ? 'is-active' : ''}`}
              aria-label="Dark theme"
              onClick={() => setTheme('dark')}
            >
              <Moon size={15} aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            className="btn-secondary"
            onClick={() => setSideCollapsed((c) => !c)}
            title={sideCollapsed ? t.showPanel : t.hidePanel}
            aria-label={sideCollapsed ? t.showPanel : t.hidePanel}
          >
            {sideCollapsed ? (
              <>
                <PanelRightOpen size={16} aria-hidden="true" /> {t.showPanel}
              </>
            ) : (
              <>
                <PanelRightClose size={16} aria-hidden="true" /> {t.hidePanel}
              </>
            )}
          </button>
        </div>
      </header>

      <main
        className={`workspace-main ${sideCollapsed ? 'is-side-collapsed' : ''}`}
        style={{ '--side-width': sideCollapsed ? '0px' : `${sidebarWidth}px` }}
      >
        <section className="canvas-pane" aria-label="Family tree canvas">
          {statusToast && (
            <div className="toast-banner" role="status" aria-live="polite">
              <span>{statusToast}</span>
              <button
                type="button"
                className="toast-close"
                aria-label="Dismiss notification"
                onClick={() => setStatusToast('')}
              >
                ×
              </button>
            </div>
          )}

          <FamilyCanvas
            persons={graph.persons}
            edges={graph.edges}
            selectedPersonId={selectedPersonId}
            myPersonId={myPersonId}
            activeKinship={activeKinship}
            activePathStepIndex={activePathStepIndex}
            savedProjectsCount={projects.length}
            onSelectPerson={(id) => {
              setSelectedPersonId(id);
              setCompareFromId(id);
            }}
            onQuickAdd={(anchorId, mode) => setAddModal({ open: true, anchorId, mode })}
            onEditPerson={(person) => setEditPersonTarget(person)}
            onSetCompareTarget={(id) => {
              if (!compareFromId) {
                setCompareFromId(selectedPersonId || id);
              }
              setCompareToId(id);
              setActiveTab('tracer');
              setSideCollapsed(false);
            }}
            onStartOwnTree={handleAddPerson}
            onLoadSample={handleResetDemo}
            onOpenProjects={() => setProjectsModalOpen(true)}
          />
        </section>

        {!sideCollapsed && (
          <>
            <div
              className="pane-splitter"
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize relationship panel"
              aria-valuemin={340}
              aria-valuemax={820}
              aria-valuenow={sidebarWidth}
              tabIndex={0}
              title="Drag to resize panel (double-click to reset)"
              onPointerDown={() => {
                resizingRef.current = true;
                document.body.style.cursor = 'col-resize';
                document.body.style.userSelect = 'none';
              }}
              onDoubleClick={() => setSidebarWidth(480)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft') {
                  setSidebarWidth((w) => (isRtl ? Math.max(340, w - 24) : Math.min(820, w + 24)));
                }
                if (e.key === 'ArrowRight') {
                  setSidebarWidth((w) => (isRtl ? Math.min(820, w + 24) : Math.max(340, w - 24)));
                }
              }}
            >
              <GripVertical size={14} aria-hidden="true" />
            </div>

            <aside className="side-pane" aria-label="Relationship inspector and tracer">
              <div className="side-tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'inspector'}
                  className={`tab-btn ${activeTab === 'inspector' ? 'is-active' : ''}`}
                  onClick={() => setActiveTab('inspector')}
                >
                  <Users size={15} aria-hidden="true" /> {t.tabAutoRelatives}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'tracer'}
                  className={`tab-btn ${activeTab === 'tracer' ? 'is-active' : ''}`}
                  onClick={() => {
                    if (!compareFromId && selectedPersonId) setCompareFromId(selectedPersonId);
                    if (!compareToId && relatives.length > 0) {
                      const far = relatives.find((r) => r.hopDistance >= 3) || relatives[0];
                      setCompareToId(far.toId);
                    }
                    setActiveTab('tracer');
                  }}
                >
                  <Compass size={15} aria-hidden="true" /> {t.tabFarTracer}
                </button>
              </div>

              <div className="panel-width-bar">
                <label htmlFor="panel-width-slider">{t.panelWidth}</label>
                <input
                  id="panel-width-slider"
                  type="range"
                  className="range-slider"
                  min={340}
                  max={780}
                  step={10}
                  value={sidebarWidth}
                  onChange={(e) => setSidebarWidth(Number(e.target.value))}
                />
                <span className="muted-small">{sidebarWidth}px</span>
              </div>

              <div className="side-scroll">
                {activeTab === 'inspector' ? (
                  <PersonInspector
                    person={selectedPerson}
                    persons={graph.persons}
                    isMe={Boolean(selectedPerson && selectedPerson.id === myPersonId)}
                    relatives={relatives}
                    loadingRelatives={loadingRelatives}
                    onEditPerson={(person) => setEditPersonTarget(person)}
                    onSetAsMe={handleSetAsMe}
                    onLinkCoParent={handleLinkCoParent}
                    onQuickAdd={(anchorId, mode) => setAddModal({ open: true, anchorId, mode })}
                    onDeletePerson={handleDeletePerson}
                    onTraceRelative={(fromId, toId) => {
                      handleTraceRelative(fromId, toId);
                      setSideCollapsed(false);
                    }}
                  />
                ) : (
                  <KinshipExplorer
                    persons={graph.persons}
                    fromId={compareFromId}
                    toId={compareToId}
                    activeKinship={activeKinship}
                    farRelatives={relatives}
                    loadingKinship={loadingKinship}
                    activePathStepIndex={activePathStepIndex}
                    onChangeActivePathStep={setActivePathStepIndex}
                    onChangeFrom={setCompareFromId}
                    onChangeTo={setCompareToId}
                    onSwap={() => {
                      const a = compareFromId;
                      const b = compareToId;
                      setCompareFromId(b);
                      setCompareToId(a);
                    }}
                    onClearTrace={() => {
                      setCompareToId(null);
                      setActiveKinship(null);
                      setActivePathStepIndex(null);
                    }}
                  />
                )}
              </div>
            </aside>
          </>
        )}
      </main>

      <AddPersonDialog
        open={addModal.open}
        persons={graph.persons}
        edges={graph.edges}
        defaultAnchorId={addModal.anchorId}
        defaultMode={addModal.mode}
        onClose={() => setAddModal((m) => ({ ...m, open: false }))}
        onSubmit={handleAddPerson}
      />

      <EditPersonDialog
        open={Boolean(activeEditPerson)}
        person={activeEditPerson}
        persons={graph.persons}
        edges={graph.edges}
        onClose={() => setEditPersonTarget(null)}
        onSave={handleSaveEdit}
        onDeleteEdge={handleDeleteEdge}
        onOpenConnect={() => setLinkModalOpen(true)}
      />

      <LinkExistingDialog
        open={linkModalOpen}
        persons={graph.persons}
        defaultSourceId={selectedPersonId}
        onClose={() => setLinkModalOpen(false)}
        onSubmit={handleLinkExisting}
      />

      <ProjectsDialog
        open={projectsModalOpen}
        projects={projects}
        currentMemberCount={graph.persons.length}
        activeProjectId={activeProjectId}
        onClose={() => setProjectsModalOpen(false)}
        onSaveProject={handleSaveProject}
        onLoadProject={handleLoadProject}
        onDeleteProject={handleDeleteProject}
        onExportJson={handleExportJson}
        onImportJson={handleImportJson}
      />

      <PasscodeDialog
        open={passcodePromptOpen}
        onUnlock={async (code) => {
          await familyApi.verifyPasscode(code);
          setPasscodePromptOpen(false);
          await loadGraph();
          await refreshProjects();
        }}
        onUseBrowserPrivate={async () => {
          forceLocalPrivateMode();
          setPasscodePromptOpen(false);
          await loadGraph();
          await refreshProjects();
        }}
      />
    </div>
  );
}
