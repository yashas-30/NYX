/**
 * @file src/components/AppDashboard.tsx
 * @description Claude Desktop-style dashboard with a warm-slate sidebar, Chat page,
 *              main chat canvas, and top-level view routing (chat / registry / settings).
 */

import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useDashboardState } from '../hooks/useDashboardState';
import { useChatSessions } from '@src/shared/hooks/useChatSessions';
import { useChatStore } from '@src/stores/useChatStore';
import { AppRouter } from '@src/app/router';
import { AVAILABLE_MODELS } from '@shared/config/models';
import { useTheme } from '@src/shared/context/ThemeContext';
import { useAppStore } from '@src/stores/useAppStore';
import { ErrorBoundary } from '@src/shared/components/ErrorBoundary';
import {
  SettingsIcon as Settings,
  Trash2Icon as Trash2,
  ChevronRightIcon as ChevronRight,
} from '@animateicons/react/lucide';
import {
  Plus,
  PanelLeftOpen,
  PanelLeftClose,
  MessageSquare,
  Library,
  FolderPlus,
  MoreHorizontal,
  Folder,
  Terminal,
  Search,
  X,
} from 'lucide-react';
import { toast } from '@src/shared/components/ui/sonner';
import { CommandPalette } from '@src/shared/components/CommandPalette';

export const AppDashboard: React.FC<{ onExit?: () => void }> = ({ onExit }) => {
  const sidebarOpen = useAppStore((s) => s.sidebarOpen);
  const setSidebarOpen = useAppStore((s) => s.setSidebarOpen);
  const toggleSidebar = useAppStore((s) => s.toggleSidebar);
  const [searchQuery, setSearchQuery] = useState('');
  const [showNewFolderInput, setShowNewFolderInput] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [isMobile, setIsMobile] = useState(
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncViewport = () => {
      const mobile = window.innerWidth < 768;
      setIsMobile(mobile);
      if (mobile) setSidebarOpen(false);
    };
    syncViewport();
    window.addEventListener('resize', syncViewport);
    return () => window.removeEventListener('resize', syncViewport);
  }, [setSidebarOpen]);

  const {
    activeMode,
    setActiveMode,
    apiKeys,
    updateApiKey,
    clearApiKeys,
    statuses,
    models,
    setModel,
    modelsState,
    setModels,
    localModelsEnabled,
    setLocalModelsEnabled,
    localLibraryModels,
    trackUsage,
  } = useDashboardState(onExit);

  const { theme } = useTheme();

  // Load standard Chat sessions
  const chatSessions = useChatSessions('chat');

  // We only have one session list now
  const activeSessions = chatSessions;

  const {
    sessions,
    activeSid,
    createSession: createNewSession,
    switchSession,
    deleteSession,
    updateSessionMeta,
    createFolder,
    deleteFolder,
    folders,
  } = activeSessions;

  // Global search filtering
  const filteredSessions = sessions.filter(
    (s) =>
      s.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (s.messages &&
        s.messages.some((m) => m.content.toLowerCase().includes(searchQuery.toLowerCase())))
  );

  const createSession = (msgs: any[]) => {
    const newId = createNewSession();
    switchSession(newId);
  };

  const allModels = useMemo(
    () => [...AVAILABLE_MODELS, ...localLibraryModels],
    [localLibraryModels]
  );

  const handleCreateFolderSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    createFolder(trimmed);
    setNewFolderName('');
    setShowNewFolderInput(false);
    toast.success(`Folder "${trimmed}" created`);
  };

  const handleClearAllHistory = () => {
    useChatStore.getState().clearAllHistory();
    window.dispatchEvent(new CustomEvent('nyx:chat-history-cleared'));
  };

  return (
    <ErrorBoundary name="AppDashboard">
      <main className="flex h-full w-full overflow-hidden bg-background text-foreground font-sans relative selection:bg-primary/20">
        {/* Mobile Sidebar Backdrop Overlay */}
        <AnimatePresence>
          {isMobile && sidebarOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSidebarOpen(false)}
              className="fixed inset-0 bg-black/50 backdrop-blur-sm z-40 cursor-pointer"
            />
          )}
        </AnimatePresence>

        {/* ── Desktop/Tablet Sidebar ──────────────────────────────────────── */}
        <motion.aside
          initial={false}
          animate={{
            width: sidebarOpen ? 220 : 0,
            opacity: sidebarOpen ? 1 : 0,
          }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className={`flex-shrink-0 flex border-r border-border h-full bg-card overflow-hidden ${
            isMobile && sidebarOpen
              ? 'fixed left-0 top-0 bottom-0 z-50 shadow-2xl'
              : 'relative z-20'
          }`}
        >
          <div className="flex flex-col h-full min-w-[220px] bg-card">
            {/* Top Primary Actions */}
            <div className="px-3 pt-3 pb-2 space-y-1">
              <div className="flex items-center justify-between px-1 pb-1.5">
                <span className="text-[11px] font-semibold tracking-wider uppercase text-muted-foreground select-none">
                  NYX
                </span>
                <button
                  type="button"
                  onClick={() => setSidebarOpen(false)}
                  aria-label="Collapse sidebar"
                  title="Collapse sidebar"
                  className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                >
                  <PanelLeftClose size={14} />
                </button>
              </div>
              <div
                className={`w-full flex items-center justify-between rounded-md text-xs font-medium transition-all ${
                  activeMode === 'chat'
                    ? 'bg-muted border border-border text-foreground font-semibold'
                    : 'hover:bg-muted/50 border border-transparent text-muted-foreground hover:text-foreground'
                }`}
              >
                <button
                  onClick={() => {
                    setActiveMode('chat');
                    if (isMobile) setSidebarOpen(false);
                  }}
                  className="flex-1 flex items-center gap-2.5 px-3 py-2 text-left cursor-pointer outline-none"
                >
                  <MessageSquare
                    size={13}
                    className={activeMode === 'chat' ? 'text-primary' : 'text-muted-foreground'}
                  />
                  <span>Chat</span>
                </button>
                <motion.button
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    createSession([]);
                    if (activeMode !== 'chat') {
                      setActiveMode('chat');
                    }
                    if (isMobile) setSidebarOpen(false);
                  }}
                  aria-label="New conversation"
                  className="mr-1.5 p-1 rounded border border-border bg-background/50 hover:bg-muted text-muted-foreground hover:text-foreground transition-all cursor-pointer flex items-center justify-center shrink-0 w-6 h-6"
                  title="New Conversation"
                >
                  <Plus size={10} strokeWidth={2.5} />
                </motion.button>
              </div>

              {/* OpenCode CLI Tab */}
              <div
                className={`w-full flex items-center justify-between rounded-md text-xs font-medium transition-all ${
                  activeMode === 'opencode'
                    ? 'bg-muted border border-border text-foreground font-semibold'
                    : 'hover:bg-muted/50 border border-transparent text-muted-foreground hover:text-foreground'
                }`}
              >
                <button
                  onClick={() => {
                    setActiveMode('opencode');
                    if (isMobile) setSidebarOpen(false);
                  }}
                  className="flex-1 flex items-center gap-2.5 px-3 py-2 text-left cursor-pointer outline-none"
                  title="OpenCode CLI"
                >
                  <Terminal
                    size={13}
                    className={activeMode === 'opencode' ? 'text-primary' : 'text-muted-foreground'}
                  />
                  <span>OpenCode</span>
                </button>
              </div>

              {/* Conversation Search */}
              <div className="relative pt-1.5">
                <Search
                  size={12}
                  className="absolute left-2.5 top-[calc(50%+3px)] -translate-y-1/2 text-muted-foreground pointer-events-none"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search chats..."
                  aria-label="Search conversations"
                  className="w-full h-7 pl-7 pr-6 rounded-md bg-input border border-border text-xs text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:border-border-strong transition-colors"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-1.5 top-[calc(50%+3px)] -translate-y-1/2 p-0.5 rounded text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <X size={11} />
                  </button>
                )}
              </div>
            </div>

            {/* Folders and Chat Session List */}
            <div className="flex-1 overflow-y-auto px-2 space-y-1.5 custom-scrollbar pt-2">
              <div className="flex items-center justify-between px-2.5 pb-1">
                <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                  Chats
                </span>
                <button
                  type="button"
                  onClick={() => setShowNewFolderInput((v) => !v)}
                  className="text-muted-foreground hover:text-foreground transition-colors cursor-pointer p-1 rounded hover:bg-muted/60"
                  title="New Folder"
                  aria-label="Create new folder"
                >
                  <FolderPlus size={13} />
                </button>
              </div>

              {showNewFolderInput && (
                <form
                  onSubmit={handleCreateFolderSubmit}
                  className="px-1.5 pb-1 flex items-center gap-1"
                >
                  <input
                    type="text"
                    autoFocus
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        setShowNewFolderInput(false);
                        setNewFolderName('');
                      }
                    }}
                    placeholder="Folder name..."
                    aria-label="New folder name"
                    className="flex-1 min-w-0 h-7 px-2 rounded-md bg-input border border-border-strong text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="h-7 px-2 rounded-md bg-primary text-primary-foreground text-[11px] font-semibold cursor-pointer hover:opacity-90 shrink-0"
                  >
                    Add
                  </button>
                </form>
              )}

              <div className="space-y-0.5">
                <AnimatePresence>
                  {folders?.map((folder) => {
                    const folderSessions = filteredSessions.filter((s) => s.folderId === folder.id);
                    return (
                      <FolderItem
                        key={folder.id}
                        folder={folder}
                        sessions={folderSessions}
                        activeSid={activeSid}
                        onDeleteFolder={() => deleteFolder(folder.id)}
                        onSelectSession={(id: string) => {
                          switchSession(id);
                          if (activeMode !== 'chat') setActiveMode('chat');
                          if (isMobile) setSidebarOpen(false);
                        }}
                        onDeleteSession={deleteSession}
                        updateSessionMeta={updateSessionMeta}
                        allFolders={folders}
                      />
                    );
                  })}

                  {filteredSessions
                    .filter((s) => !s.folderId)
                    .map((session) => (
                      <SessionItem
                        key={session.id}
                        session={session}
                        isActive={session.id === activeSid}
                        onClick={() => {
                          switchSession(session.id);
                          if (activeMode !== 'chat') {
                            setActiveMode('chat');
                          }
                          if (isMobile) setSidebarOpen(false);
                        }}
                        onDelete={() => deleteSession(session.id)}
                        folders={folders}
                        onMoveToFolder={(folderId: string) =>
                          updateSessionMeta(session.id, { folderId })
                        }
                      />
                    ))}

                  {filteredSessions.length === 0 &&
                    (folders?.length === 0 || searchQuery.trim().length > 0) && (
                      <div className="text-left py-4 px-3">
                        <p className="text-xs text-muted-foreground/70 font-medium">
                          {searchQuery.trim()
                            ? `No matches for "${searchQuery}"`
                            : 'No conversations yet'}
                        </p>
                      </div>
                    )}
                </AnimatePresence>
              </div>
            </div>

            {/* Bottom Navigation Links */}
            <div className="px-2 py-2.5 border-t border-border mt-auto flex items-center gap-1">
              {[
                { mode: 'registry', icon: Library, label: 'Models' },
                { mode: 'settings', icon: Settings, label: 'Settings' },
              ].map(({ mode, icon: Icon, label }) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setActiveMode(mode as any);
                    if (isMobile) setSidebarOpen(false);
                  }}
                  title={label}
                  className={`flex-1 flex items-center justify-center gap-1.5 rounded-md transition-colors cursor-pointer py-1.5 px-2 text-xs font-medium ${
                    activeMode === mode
                      ? 'text-foreground bg-muted'
                      : 'text-muted-foreground hover:text-foreground hover:bg-muted/50'
                  }`}
                >
                  <Icon size={13} />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>
        </motion.aside>

        {/* ── Collapsed Sidebar Toggle (Floating trigger) ───────────────── */}
        <AnimatePresence>
          {!sidebarOpen && activeMode !== 'chat' && (
            <motion.button
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -10 }}
              onClick={() => setSidebarOpen(true)}
              aria-label="Open sidebar"
              title="Open sidebar"
              className="absolute top-[7px] left-3.5 z-30 p-1.5 rounded-md bg-card hover:bg-muted border border-border text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            >
              <PanelLeftOpen size={14} />
            </motion.button>
          )}
        </AnimatePresence>

        {/* ── Main Content Canvas ────────────────────────────────────────── */}
        <div className="flex-1 min-w-0 h-full relative overflow-hidden bg-background">
          <AppRouter
            activeMode={activeMode as any}
            setActiveMode={setActiveMode as any}
            apiKeys={apiKeys}
            trackUsage={trackUsage}
            statuses={statuses}
            chatSessions={activeSessions as any}
            sidebarOpen={sidebarOpen}
            onToggleSidebar={toggleSidebar}
            models={models}
            setModel={setModel}
            updateApiKey={updateApiKey}
            clearApiKeys={clearApiKeys}
            modelsState={modelsState}
            setModelsState={setModels}
            allModels={allModels}
          />
        </div>

        {/* Command Palette */}
        <CommandPalette
          activeMode={activeMode as any}
          setActiveMode={setActiveMode as any}
          createSession={createSession as any}
          clearHistory={handleClearAllHistory}
          models={models}
          setModel={setModel}
          allModels={allModels}
        />
      </main>
    </ErrorBoundary>
  );
};

/* ── Sidebar Nav Button ─────────────────────── */
const SideNavButton: React.FC<{
  icon: React.ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
}> = ({ icon, label, active, onClick }) => (
  <motion.button
    whileHover={{ scale: 1.01 }}
    whileTap={{ scale: 0.98 }}
    onClick={onClick}
    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-medium tracking-wide transition-all duration-200 cursor-pointer ${
      active
        ? 'bg-muted text-foreground border border-border font-semibold'
        : 'text-muted-foreground hover:text-foreground hover:bg-muted border border-transparent'
    }`}
  >
    <span
      className={`transition-all duration-200 ${active ? 'scale-105 text-primary' : 'text-muted-foreground'}`}
    >
      {icon}
    </span>
    <span>{label}</span>
  </motion.button>
);

/* ── Sub-components for Sidebar ──────────────── */

const FolderItem = ({
  folder,
  sessions,
  activeSid,
  onDeleteFolder,
  onSelectSession,
  onDeleteSession,
  updateSessionMeta,
  allFolders,
}: any) => {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="mb-1">
      <div
        className="flex items-center justify-between px-2 py-1.5 rounded-md hover:bg-muted/50 cursor-pointer group transition-colors"
        onClick={() => setIsOpen(!isOpen)}
      >
        <div className="flex items-center gap-2 overflow-hidden">
          <ChevronRight
            size={12}
            className={`text-muted-foreground transition-transform ${isOpen ? 'rotate-90' : ''}`}
          />
          <Folder size={12} className="text-muted-foreground flex-shrink-0" />
          <span className="text-[11px] font-medium truncate opacity-80">{folder.name}</span>
        </div>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onDeleteFolder();
          }}
          className="opacity-0 group-hover:opacity-100 p-0.5 text-muted-foreground hover:text-red-400 transition-all"
        >
          <Trash2 size={10} />
        </button>
      </div>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="pl-4 mt-0.5 space-y-0.5 border-l border-border/40 ml-2.5 overflow-hidden"
          >
            {sessions.length > 0 ? (
              sessions.map((session: any) => (
                <SessionItem
                  key={session.id}
                  session={session}
                  isActive={session.id === activeSid}
                  onClick={() => onSelectSession(session.id)}
                  onDelete={() => onDeleteSession(session.id)}
                  folders={allFolders}
                  onMoveToFolder={(folderId: string) => updateSessionMeta(session.id, { folderId })}
                  isNested
                />
              ))
            ) : (
              <div className="py-1 px-2 text-[10px] text-muted-foreground/50 italic">
                Empty folder
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

const SessionItem = ({
  session,
  isActive,
  onClick,
  onDelete,
  folders,
  onMoveToFolder,
  isNested = false,
}: any) => {
  const [showMenu, setShowMenu] = useState(false);

  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0, y: 5 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ duration: 0.15 }}
      className="relative group"
      onMouseLeave={() => setShowMenu(false)}
    >
      <button
        onClick={onClick}
        className={`w-full flex items-center justify-between ${isNested ? 'px-2 py-2' : 'px-2.5 py-2'} rounded-md text-xs transition-all cursor-pointer ${
          isActive
            ? 'bg-muted/80 text-foreground font-medium shadow-sm border border-border/50'
            : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground border border-transparent'
        }`}
      >
        <span className="truncate pr-2 opacity-90">{session.title || 'New Chat'}</span>
      </button>

      {/* Action buttons appear on hover */}
      <div
        className={`absolute right-1 top-1/2 -translate-y-1/2 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity ${isActive ? 'opacity-100' : ''}`}
      >
        <div className="relative">
          <button
            onClick={(e) => {
              e.stopPropagation();
              setShowMenu(!showMenu);
            }}
            className={`p-1 rounded text-muted-foreground hover:text-foreground hover:bg-background shadow-sm transition-colors ${isActive ? 'bg-background/50' : ''}`}
          >
            <MoreHorizontal size={11} />
          </button>

          {showMenu && (
            <div className="absolute right-0 top-full mt-1 w-32 py-1 bg-popover border border-border rounded-md shadow-lg z-50 overflow-hidden">
              <div className="px-2 py-1 text-[9px] font-bold text-muted-foreground uppercase tracking-wider bg-muted/30">
                Move to
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onMoveToFolder(null);
                  setShowMenu(false);
                }}
                className="w-full text-left px-3 py-1.5 text-[10px] hover:bg-muted transition-colors"
              >
                No Folder
              </button>
              {folders?.map((f: any) => (
                <button
                  key={f.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    onMoveToFolder(f.id);
                    setShowMenu(false);
                  }}
                  className="w-full text-left px-3 py-1.5 text-[10px] hover:bg-muted transition-colors truncate"
                >
                  {f.name}
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          className={`p-1 rounded text-muted-foreground hover:text-red-400 hover:bg-red-400/10 transition-colors ${isActive ? 'bg-background/50' : ''}`}
          title="Delete Conversation"
        >
          <Trash2 size={11} />
        </button>
      </div>
    </motion.div>
  );
};
