import React, { useEffect, useMemo, useRef, useState } from "react";
import { WorkspaceService, type FolderNode, type NoteMeta, type WorkspaceState } from "../mygo";
import { useI18n } from "../lib/i18n";
import { cn, formatRelativeTime, isSubPath, noteStem, reorderList, sortByCustomOrder } from "../lib/utils";
import {
  IconChevronDown, IconChevronRight, IconClose, IconCompose, IconDoc, IconExternal,
  IconFolder, IconFolderOpen, IconFolderPlus, IconMore, IconPlus, IconSearch,
  IconSidebar, IconSlide, IconSliders, IconTrash,
} from "../icons";

interface SidebarProps {
  folders: FolderNode[];
  notes: NoteMeta[];
  sortOrders?: Record<string, string[]>;
  selectedNotePath: string | null;
  activeFolderPath: string;
  onSelectFolder: (p: string) => void;
  onSelectNote: (n: NoteMeta) => void;
  onFocusEditor: () => void;
  onCreateNote: (p?: string) => void;
  onWorkspaceSync: (ws?: WorkspaceState, next?: string | null) => Promise<void>;
  onCollapseSidebar: () => void;
  onOpenSettings: () => void;
  onError: (m: string) => void;
}

interface MenuItem { label: string; icon: React.ReactNode; danger?: boolean; divider?: boolean; fn: () => void; }

interface DragSource {
  kind: "note" | "folder";
  path: string;
  name: string;
  label: string;
  parent: string;
  isRoot: boolean;
}

interface DropIndicator {
  targetPath: string;
  targetName: string;
  targetParent: string;
  targetKind: "note" | "folder";
  targetIsRoot: boolean;
  zone: "before" | "after" | "inside";
}

export const Sidebar: React.FC<SidebarProps> = ({
  folders, notes, sortOrders = {}, selectedNotePath, activeFolderPath, onSelectFolder, onSelectNote,
  onFocusEditor, onCreateNote, onWorkspaceSync, onCollapseSidebar, onOpenSettings, onError,
}) => {
  const { locale, t } = useI18n();
  const [searchQuery, setSearchQuery] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [creatingParent, setCreatingParent] = useState<string | null>(null);
  const [newFolder, setNewFolder] = useState("");
  const [renaming, setRenaming] = useState<{ kind: "folder" | "note"; path: string } | null>(null);
  const [renameVal, setRenameVal] = useState("");
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);

  const [dragGhost, setDragGhost] = useState<{ src: DragSource; x: number; y: number } | null>(null);
  const [dropInd, setDropInd] = useState<DropIndicator | null>(null);

  const menuRef = useRef<HTMLDivElement>(null);
  const treeRef = useRef<HTMLDivElement>(null);
  const renameDoneRef = useRef(false);
  const createDoneRef = useRef(false);
  const justDraggedRef = useRef(false);
  const dropIndRef = useRef<DropIndicator | null>(null);
  dropIndRef.current = dropInd;

  const startRename = (kind: "folder" | "note", path: string, initial: string) => {
    renameDoneRef.current = false;
    setRenaming({ kind, path });
    setRenameVal(initial);
  };

  const startCreateSubfolder = (parentPath: string) => {
    createDoneRef.current = false;
    setExpanded((p) => ({ ...p, [parentPath]: true }));
    setCreatingParent(parentPath);
    setNewFolder("");
  };

  const addLocalFolder = async () => {
    try {
      const p = await WorkspaceService.pickFolder();
      if (p) {
        const ws = await WorkspaceService.addFolder(p);
        onSelectFolder(p);
        await onWorkspaceSync(ws);
      }
    } catch (e) { onError(String(e)); }
  };

  useEffect(() => {
    if (!selectedNotePath) return;
    setExpanded((prev) => {
      let changed = false;
      const next = { ...prev };
      const walk = (node: FolderNode) => {
        if (isSubPath(selectedNotePath, node.path) && next[node.path] === false) {
          next[node.path] = true;
          changed = true;
        }
        for (const c of node.children) walk(c);
      };
      for (const r of folders) walk(r);
      return changed ? next : prev;
    });
  }, [selectedNotePath, folders]);

  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenu(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu(null); };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("mousedown", close); window.removeEventListener("keydown", esc); };
  }, [menu]);

  // Group and sort notes per folder using custom drag order first, then natural order
  const notesByFolder = useMemo(() => {
    const map = new Map<string, NoteMeta[]>();
    for (const n of notes) {
      const l = map.get(n.folderPath);
      if (l) l.push(n); else map.set(n.folderPath, [n]);
    }
    for (const [dir, l] of map.entries()) {
      map.set(dir, sortByCustomOrder(l, (n) => n.name, sortOrders[dir]));
    }
    return map;
  }, [notes, sortOrders]);

  const folderMap = useMemo(() => {
    const map = new Map<string, FolderNode>();
    const walk = (n: FolderNode) => { map.set(n.path, n); n.children.forEach(walk); };
    folders.forEach(walk);
    return map;
  }, [folders]);

  const getSortedChildren = (node: FolderNode) =>
    sortByCustomOrder(node.children, (c) => c.name, sortOrders[node.path]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return null;
    return notes
      .filter((n) => n.name.toLowerCase().includes(q) || n.title.toLowerCase().includes(q) || n.excerpt.toLowerCase().includes(q) || n.folderName.toLowerCase().includes(q))
      .sort((a, b) => b.modTime - a.modTime);
  }, [notes, searchQuery]);

  const visibleNotes = useMemo(() => {
    if (searchResults) return searchResults;
    const out: NoteMeta[] = [];
    const walk = (node: FolderNode) => {
      if (!(expanded[node.path] ?? true)) return;
      for (const c of getSortedChildren(node)) walk(c);
      out.push(...(notesByFolder.get(node.path) ?? []));
    };
    for (const r of folders) walk(r);
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchResults, folders, expanded, notesByFolder, sortOrders]);

  // Execute drop action (reorder root folders, reorder subfolders/notes, or move across folders at exact drop position)
  const commitDrop = async (src: DragSource, ind: DropIndicator) => {
    try {
      // 1. Reorder root mounted folders
      if (src.isRoot) {
        if (!ind.targetIsRoot || (ind.zone !== "before" && ind.zone !== "after")) return;
        const nextRoots = reorderList(folders.map((f) => f.path), src.path, ind.targetPath, ind.zone);
        const ws = await WorkspaceService.reorderRootFolders(nextRoots);
        await onWorkspaceSync(ws);
        return;
      }

      // 2. Drop inside a folder (append / move into folder)
      if (ind.zone === "inside" && ind.targetKind === "folder") {
        if (src.parent === ind.targetPath || src.path === ind.targetPath) return;
        setExpanded((p) => ({ ...p, [ind.targetPath]: true }));
        if (src.kind === "note") {
          const moved = await WorkspaceService.moveNote(src.path, ind.targetPath);
          await onWorkspaceSync(undefined, moved.path);
        } else if (!isSubPath(ind.targetPath, src.path)) {
          const ws = await WorkspaceService.moveFolder(src.path, ind.targetPath);
          await onWorkspaceSync(ws);
        }
        return;
      }

      // 3. Reorder (or move + insert at exact position) before/after a target row
      if (ind.zone === "before" || ind.zone === "after") {
        const destDir = ind.targetParent;
        const destFolderNode = folderMap.get(destDir);
        const curSubNames = destFolderNode ? getSortedChildren(destFolderNode).map((c) => c.name) : [];
        const curNoteNames = (notesByFolder.get(destDir) ?? []).map((n) => n.name);

        if (src.kind === "note" && ind.targetKind === "note") {
          let movedName = src.name;
          let movedPath = src.path;
          if (src.parent !== destDir) {
            setExpanded((p) => ({ ...p, [destDir]: true }));
            const moved = await WorkspaceService.moveNote(src.path, destDir);
            movedName = moved.name;
            movedPath = moved.path;
          }
          const nextNotes = reorderList(curNoteNames, movedName, ind.targetName, ind.zone);
          const ws = await WorkspaceService.setFolderOrder(destDir, [...curSubNames, ...nextNotes]);
          await onWorkspaceSync(ws, movedPath);
        } else if (src.kind === "folder" && ind.targetKind === "folder" && !ind.targetIsRoot) {
          if (isSubPath(destDir, src.path) || src.path === ind.targetPath) return;
          if (src.parent !== destDir) {
            setExpanded((p) => ({ ...p, [destDir]: true }));
            await WorkspaceService.moveFolder(src.path, destDir);
          }
          const nextSubs = reorderList(curSubNames, src.name, ind.targetName, ind.zone);
          const ws = await WorkspaceService.setFolderOrder(destDir, [...nextSubs, ...curNoteNames]);
          await onWorkspaceSync(ws);
        }
      }
    } catch (err) {
      onError(String(err));
    }
  };

  const beginPointerDrag = (e: React.PointerEvent, src: DragSource) => {
    if (e.button !== 0 || renaming || creatingParent || searchResults) return;
    if ((e.target as HTMLElement).closest("button, input")) return;

    const startX = e.clientX, startY = e.clientY;
    let active = false;
    let hoverExpandTimer: number | null = null;
    let hoverFolderPath = "";

    const clearHoverTimer = () => {
      if (hoverExpandTimer) { window.clearTimeout(hoverExpandTimer); hoverExpandTimer = null; }
      hoverFolderPath = "";
    };

    const computeDrop = (cx: number, cy: number): DropIndicator | null => {
      const el = document.elementFromPoint(cx, cy)?.closest<HTMLElement>("[data-tree-path]");
      if (!el) return null;
      const tPath = el.dataset.treePath || "";
      const tName = el.dataset.treeName || "";
      const tParent = el.dataset.treeParent || "";
      const tKind = el.dataset.treeKind as "note" | "folder";
      const tIsRoot = el.dataset.treeRoot === "1";
      if (!tPath || tPath === src.path) return null;

      const rect = el.getBoundingClientRect();
      const relY = (cy - rect.top) / Math.max(1, rect.height);

      // Root folder dragging: reorder only among root folders
      if (src.isRoot) {
        const rootNode = folders.find((r) => isSubPath(tPath, r.path));
        if (!rootNode || rootNode.path === src.path) return null;
        const rootEl = treeRef.current?.querySelector<HTMLElement>(`[data-tree-path="${CSS.escape(rootNode.path)}"]`);
        const rRect = rootEl?.getBoundingClientRect() ?? rect;
        const rRel = (cy - rRect.top) / Math.max(1, rRect.height);
        return {
          targetPath: rootNode.path, targetName: rootNode.name, targetParent: "",
          targetKind: "folder", targetIsRoot: true, zone: rRel < 0.5 ? "before" : "after",
        };
      }

      // Subfolder dragging: prevent dropping onto own descendants
      if (src.kind === "folder") {
        if (isSubPath(tPath, src.path)) return null;
        if (tKind === "folder") {
          if (!tIsRoot && relY < 0.28) return { targetPath: tPath, targetName: tName, targetParent: tParent, targetKind: "folder", targetIsRoot: false, zone: "before" };
          if (!tIsRoot && relY > 0.72) return { targetPath: tPath, targetName: tName, targetParent: tParent, targetKind: "folder", targetIsRoot: false, zone: "after" };
          if (src.parent === tPath) return null;
          return { targetPath: tPath, targetName: tName, targetParent: tParent, targetKind: "folder", targetIsRoot: tIsRoot, zone: "inside" };
        }
        return null;
      }

      // Note dragging: before/after any note, or inside a folder
      if (tKind === "note") {
        return {
          targetPath: tPath, targetName: tName, targetParent: tParent,
          targetKind: "note", targetIsRoot: false, zone: relY < 0.5 ? "before" : "after",
        };
      }
      if (tKind === "folder") {
        if (src.parent === tPath && (expanded[tPath] ?? true)) return null;
        return { targetPath: tPath, targetName: tName, targetParent: tParent, targetKind: "folder", targetIsRoot: tIsRoot, zone: "inside" };
      }
      return null;
    };

    const onMove = (ev: PointerEvent) => {
      if (!active) {
        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 5) return;
        active = true;
        setMenu(null);
        document.body.style.cursor = "grabbing";
      }
      setDragGhost({ src, x: ev.clientX, y: ev.clientY });

      // Auto-scroll tree container near edges
      const sc = treeRef.current;
      if (sc) {
        const sr = sc.getBoundingClientRect();
        if (ev.clientY < sr.top + 28) sc.scrollTop -= 7;
        else if (ev.clientY > sr.bottom - 28) sc.scrollTop += 7;
      }

      const nextInd = computeDrop(ev.clientX, ev.clientY);
      setDropInd(nextInd);

      // Auto-expand collapsed folder when hovering inside for 480ms
      if (nextInd?.zone === "inside" && nextInd.targetKind === "folder" && !(expanded[nextInd.targetPath] ?? true)) {
        if (hoverFolderPath !== nextInd.targetPath) {
          clearHoverTimer();
          hoverFolderPath = nextInd.targetPath;
          const p = hoverFolderPath;
          hoverExpandTimer = window.setTimeout(() => setExpanded((prev) => ({ ...prev, [p]: true })), 480);
        }
      } else {
        clearHoverTimer();
      }
    };

    const cleanup = () => {
      clearHoverTimer();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("keydown", onEsc, true);
      document.body.style.cursor = "";
      setDragGhost(null);
      setDropInd(null);
    };

    const onUp = () => {
      const finalInd = dropIndRef.current;
      const wasActive = active;
      cleanup();
      if (wasActive) {
        justDraggedRef.current = true;
        requestAnimationFrame(() => { justDraggedRef.current = false; });
        if (finalInd) commitDrop(src, finalInd);
      }
    };

    const onEsc = (ke: KeyboardEvent) => {
      if (ke.key === "Escape" && active) {
        ke.preventDefault();
        ke.stopPropagation();
        cleanup();
      }
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("keydown", onEsc, true);
  };

  const openNoteMenu = (e: React.MouseEvent, note: NoteMeta) => {
    e.preventDefault(); e.stopPropagation();
    const stem = noteStem(note.name);
    setMenu({
      x: Math.min(e.clientX, window.innerWidth - 190),
      y: Math.min(e.clientY, window.innerHeight - 195),
      items: [
        { label: t.renameMenu, icon: <IconCompose className="h-3.5 w-3.5" />, fn: () => startRename("note", note.path, stem) },
        {
          label: t.duplicateMenu, icon: <IconDoc className="h-3.5 w-3.5" />,
          fn: () => WorkspaceService.duplicateNote(note.path).then((dup) => onWorkspaceSync(undefined, dup.path)).catch((err) => onError(String(err))),
        },
        { label: t.revealInFinder, icon: <IconExternal className="h-3.5 w-3.5" />, fn: () => WorkspaceService.revealInFinder(note.path) },
        {
          label: t.moveToTrash, icon: <IconTrash className="h-3.5 w-3.5" />, danger: true, divider: true,
          fn: () => WorkspaceService.deleteNote(note.path).then(() => onWorkspaceSync(undefined, selectedNotePath === note.path ? null : selectedNotePath)).catch((err) => onError(String(err))),
        },
      ],
    });
  };

  const openFolderMenu = (e: React.MouseEvent, node: FolderNode) => {
    e.preventDefault(); e.stopPropagation();
    const hasCustomOrder = Boolean(sortOrders[node.path]?.length);
    const items: MenuItem[] = [
      { label: t.newNote, icon: <IconPlus className="h-3.5 w-3.5" />, fn: () => { onSelectFolder(node.path); setExpanded((p) => ({ ...p, [node.path]: true })); onCreateNote(node.path); } },
      { label: t.newSubfolderMenu, icon: <IconFolderPlus className="h-3.5 w-3.5" />, fn: () => { onSelectFolder(node.path); startCreateSubfolder(node.path); } },
    ];
    if (!node.isRoot) {
      items.push({ label: t.renameMenu, icon: <IconCompose className="h-3.5 w-3.5" />, fn: () => startRename("folder", node.path, node.name) });
    }
    if (hasCustomOrder) {
      items.push({
        label: t.resetSortMenu, icon: <IconSliders className="h-3.5 w-3.5" />,
        fn: () => WorkspaceService.resetFolderOrder(node.path).then((ws) => onWorkspaceSync(ws)).catch((err) => onError(String(err))),
      });
    }
    items.push({ label: t.revealInFinder, icon: <IconExternal className="h-3.5 w-3.5" />, fn: () => WorkspaceService.revealInFinder(node.path) });
    items.push(
      node.isRoot
        ? {
            label: t.removeFromSidebar, icon: <IconClose className="h-3.5 w-3.5" />, danger: true, divider: true,
            fn: () => WorkspaceService.removeFolder(node.path).then((ws) => {
              if (isSubPath(activeFolderPath, node.path)) onSelectFolder(ws.folders[0]?.path ?? "");
              return onWorkspaceSync(ws, selectedNotePath && isSubPath(selectedNotePath, node.path) ? null : selectedNotePath);
            }).catch((err) => onError(String(err))),
          }
        : {
            label: t.moveToTrash, icon: <IconTrash className="h-3.5 w-3.5" />, danger: true, divider: true,
            fn: () => WorkspaceService.deleteFolder(node.path).then((ws) => {
              if (isSubPath(activeFolderPath, node.path)) onSelectFolder(ws.folders[0]?.path ?? "");
              return onWorkspaceSync(ws, selectedNotePath && isSubPath(selectedNotePath, node.path) ? null : selectedNotePath);
            }).catch((err) => onError(String(err))),
          }
    );
    setMenu({ x: Math.min(e.clientX, window.innerWidth - 195), y: Math.min(e.clientY, window.innerHeight - 245), items });
  };

  const handleTreeKeyDown = (e: React.KeyboardEvent) => {
    if (renaming || creatingParent || !visibleNotes.length) return;
    const idx = visibleNotes.findIndex((n) => n.path === selectedNotePath);
    const cur = visibleNotes[idx] ?? visibleNotes[0];
    if (e.key === "ArrowDown") {
      e.preventDefault();
      const n = visibleNotes[Math.min(visibleNotes.length - 1, idx + 1)] ?? visibleNotes[0];
      if (n) onSelectNote(n);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const p = visibleNotes[Math.max(0, idx - 1)] ?? visibleNotes[0];
      if (p) onSelectNote(p);
    } else if (e.key === "Enter") {
      e.preventDefault();
      onFocusEditor();
    } else if (e.key === "F2" && cur) {
      e.preventDefault();
      startRename("note", cur.path, noteStem(cur.name));
    } else if ((e.metaKey || e.ctrlKey) && e.key === "Backspace" && cur) {
      e.preventDefault();
      WorkspaceService.deleteNote(cur.path).then(() => onWorkspaceSync(undefined, null)).catch((err) => onError(String(err)));
    }
  };

  const renderDropLine = (pos: "before" | "after", depth: number) => (
    <span
      style={{ left: `${8 + depth * 15}px` }}
      className={cn(
        "pointer-events-none absolute right-1.5 z-20 flex items-center",
        pos === "before" ? "-top-[1px]" : "-bottom-[1px]"
      )}
    >
      <span className="h-[6px] w-[6px] shrink-0 rounded-full border-[1.5px] border-primary bg-card" />
      <span className="h-[1.8px] flex-1 rounded-r-full bg-primary" />
    </span>
  );

  const renderNote = (note: NoteMeta, depth: number, showExcerpt = false) => {
    const active = note.path === selectedNotePath;
    const isRen = renaming?.kind === "note" && renaming.path === note.path;
    const isDraggingSelf = dragGhost?.src.path === note.path;
    const lineBefore = dropInd?.targetPath === note.path && dropInd.zone === "before";
    const lineAfter = dropInd?.targetPath === note.path && dropInd.zone === "after";
    const Icon = note.hasPPT ? IconSlide : IconDoc;
    const stem = noteStem(note.name);

    const finishRename = (cancel = false) => {
      if (renameDoneRef.current) return;
      renameDoneRef.current = true;
      const t = renameVal.trim();
      setRenaming(null);
      if (!cancel && t && t !== stem) {
        WorkspaceService.renameNote(note.path, t)
          .then((r) => onWorkspaceSync(undefined, r.path))
          .catch((err) => onError(String(err)));
      }
    };

    return (
      <div
        key={note.path}
        data-tree-path={showExcerpt ? undefined : note.path}
        data-tree-name={note.name}
        data-tree-parent={note.folderPath}
        data-tree-kind="note"
        onPointerDown={(e) => {
          if (!isRen && !showExcerpt) {
            beginPointerDrag(e, { kind: "note", path: note.path, name: note.name, label: stem, parent: note.folderPath, isRoot: false });
          }
        }}
        onClick={(e) => {
          e.stopPropagation();
          if (justDraggedRef.current) return;
          onSelectFolder(note.folderPath);
          onSelectNote(note);
        }}
        onDoubleClick={(e) => { e.stopPropagation(); onSelectNote(note); onFocusEditor(); }}
        onContextMenu={(e) => openNoteMenu(e, note)}
        style={{ paddingLeft: `${8 + depth * 15}px` }}
        className={cn(
          "group relative rounded-md pr-1.5 transition-colors cursor-pointer",
          showExcerpt ? "py-2" : "flex h-[29px] items-center justify-between",
          isDraggingSelf && "opacity-40",
          active ? "bg-card text-foreground font-medium shadow-2xs dark:bg-white/[0.09]" : "text-sidebar-foreground/84 hover:bg-sidebar-accent/55 hover:text-sidebar-foreground"
        )}
      >
        {lineBefore && renderDropLine("before", depth)}
        {lineAfter && renderDropLine("after", depth)}
        {active && <span className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full bg-primary" />}
        <div className="flex min-w-0 flex-1 items-center gap-2 text-[13px]">
          <Icon className={cn("h-[14.5px] w-[14.5px] shrink-0", active ? "text-primary" : "text-muted-foreground/65")} />
          {isRen ? (
            <input
              autoFocus
              value={renameVal}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => setRenameVal(e.target.value)}
              onBlur={() => finishRename(false)}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === "Enter") { e.preventDefault(); finishRename(false); }
                else if (e.key === "Escape") { e.preventDefault(); finishRename(true); }
              }}
              onClick={(e) => e.stopPropagation()}
              className="h-[22px] w-full min-w-0 rounded border border-primary/65 bg-background px-1.5 text-[12.5px] font-normal text-foreground focus:outline-none select-text"
            />
          ) : (
            <span className="truncate" title={note.title !== stem ? `${stem} — ${note.title}` : stem}>{stem}</span>
          )}
        </div>
        {showExcerpt ? (
          <p className="mt-0.5 truncate pl-[22.5px] text-[11px] font-normal text-muted-foreground/65">
            {note.folderName} · {formatRelativeTime(note.modTime, locale)}{note.excerpt ? ` · ${note.excerpt}` : ""}
          </p>
        ) : !isRen && (
          <button
            type="button"
            onClick={(e) => openNoteMenu(e, note)}
            title={t.actionsTip}
            className="hidden group-hover:inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-black/[0.06] dark:hover:bg-white/[0.08] hover:text-foreground cursor-pointer"
          >
            <IconMore className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    );
  };

  const renderFolder = (node: FolderNode, depth: number) => {
    const directNotes = notesByFolder.get(node.path) ?? [];
    const sortedChildren = getSortedChildren(node);
    const hasContents = sortedChildren.length > 0 || directNotes.length > 0 || creatingParent === node.path;
    const isOpen = expanded[node.path] ?? true;
    const isRen = renaming?.kind === "folder" && renaming.path === node.path;
    const isDraggingSelf = dragGhost?.src.path === node.path;
    const isDropInside = dropInd?.targetPath === node.path && dropInd.zone === "inside";
    const lineBefore = dropInd?.targetPath === node.path && dropInd.zone === "before";
    const lineAfter = dropInd?.targetPath === node.path && dropInd.zone === "after";
    const isActiveFolder = activeFolderPath === node.path && (!selectedNotePath || !isSubPath(selectedNotePath, node.path));
    const parentPath = node.isRoot ? "" : node.path.slice(0, node.path.lastIndexOf("/")) || "/";

    const finishFolderRename = async (cancel = false) => {
      if (renameDoneRef.current) return;
      renameDoneRef.current = true;
      const t = renameVal.trim();
      setRenaming(null);
      if (!cancel && t && t !== node.name) {
        try {
          const ws = await WorkspaceService.renameFolder(node.path, t);
          const nextFp = `${node.path.slice(0, node.path.lastIndexOf("/"))}/${t}`;
          if (isSubPath(activeFolderPath, node.path)) onSelectFolder(nextFp + activeFolderPath.slice(node.path.length));
          const nextNote = selectedNotePath && isSubPath(selectedNotePath, node.path)
            ? nextFp + selectedNotePath.slice(node.path.length)
            : selectedNotePath;
          await onWorkspaceSync(ws, nextNote);
        } catch (err) { onError(String(err)); }
      }
    };

    const finishCreateFolder = async (cancel = false) => {
      if (createDoneRef.current) return;
      createDoneRef.current = true;
      const p = creatingParent;
      const t = newFolder.trim();
      setCreatingParent(null);
      setNewFolder("");
      if (!cancel && p && t) {
        try {
          const ws = await WorkspaceService.createFolder(p, t);
          const createdPath = `${p.replace(/\/+$/, "")}/${t}`;
          setExpanded((prev) => ({ ...prev, [createdPath]: true }));
          onSelectFolder(createdPath);
          await onWorkspaceSync(ws);
        } catch (err) { onError(String(err)); }
      }
    };

    return (
      <div key={node.path}>
        <div
          data-tree-path={node.path}
          data-tree-name={node.name}
          data-tree-parent={parentPath}
          data-tree-kind="folder"
          data-tree-root={node.isRoot ? "1" : "0"}
          onPointerDown={(e) => {
            if (!isRen) {
              beginPointerDrag(e, { kind: "folder", path: node.path, name: node.name, label: node.name, parent: parentPath, isRoot: node.isRoot });
            }
          }}
          onClick={() => {
            if (justDraggedRef.current) return;
            onSelectFolder(node.path);
            setExpanded((p) => ({ ...p, [node.path]: !isOpen }));
          }}
          onContextMenu={(e) => openFolderMenu(e, node)}
          style={{ paddingLeft: `${8 + depth * 15}px` }}
          className={cn(
            "group relative flex h-[29px] items-center justify-between rounded-md pr-2 text-[13px] transition-colors cursor-pointer",
            isDraggingSelf && "opacity-40",
            isDropInside
              ? "bg-primary/14 text-primary ring-1 ring-primary/45"
              : isActiveFolder
                ? "bg-sidebar-accent/75 text-sidebar-foreground font-medium"
                : "text-sidebar-foreground/88 hover:bg-sidebar-accent/55 hover:text-sidebar-foreground"
          )}
        >
          {lineBefore && renderDropLine("before", depth)}
          {lineAfter && renderDropLine("after", depth)}
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="relative flex h-[15px] w-[15px] shrink-0 items-center justify-center">
              <span className="group-hover:hidden flex items-center justify-center">
                {isOpen && hasContents
                  ? <IconFolderOpen className={cn("h-[15px] w-[15px]", activeFolderPath === node.path || isDropInside ? "text-primary" : "text-muted-foreground/80")} />
                  : <IconFolder className={cn("h-[15px] w-[15px]", activeFolderPath === node.path || isDropInside ? "text-primary" : "text-muted-foreground/75")} />}
              </span>
              <span className="hidden group-hover:flex items-center justify-center text-muted-foreground">
                {isOpen ? <IconChevronDown className="h-3 w-3" /> : <IconChevronRight className="h-3 w-3" />}
              </span>
            </span>
            {isRen ? (
              <input
                autoFocus
                value={renameVal}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => setRenameVal(e.target.value)}
                onBlur={() => finishFolderRename(false)}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === "Enter") { e.preventDefault(); finishFolderRename(false); }
                  else if (e.key === "Escape") { e.preventDefault(); finishFolderRename(true); }
                }}
                onClick={(e) => e.stopPropagation()}
                className="h-[22px] w-full min-w-0 rounded border border-primary/65 bg-card px-1.5 text-[12.5px] font-normal text-foreground focus:outline-none select-text"
              />
            ) : (
              <span className={cn("truncate", node.isRoot && "font-medium")}>{node.name}</span>
            )}
          </div>
          {!isRen && (
            <div className="flex shrink-0 items-center gap-0.5 pl-1">
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onSelectFolder(node.path); setExpanded((p) => ({ ...p, [node.path]: true })); onCreateNote(node.path); }}
                title={t.newNoteInFolderTip}
                className="hidden group-hover:inline-flex h-5 w-5 items-center justify-center rounded text-muted-foreground hover:bg-black/[0.06] dark:hover:bg-white/[0.08] hover:text-foreground cursor-pointer"
              >
                <IconPlus className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={(e) => openFolderMenu(e, node)}
                title={t.actionsTip}
                className="hidden group-hover:inline-flex h-5 w-5 -mr-0.5 items-center justify-center rounded text-muted-foreground hover:bg-black/[0.06] dark:hover:bg-white/[0.08] hover:text-foreground cursor-pointer"
              >
                <IconMore className="h-3.5 w-3.5" />
              </button>
              <span className="text-[11px] tabular-nums text-muted-foreground/55 group-hover:hidden">{node.noteCount}</span>
            </div>
          )}
        </div>
        {hasContents && isOpen && (
          <div className="relative mt-0.5 space-y-0.5">
            <span style={{ left: `${15 + depth * 15}px` }} className="pointer-events-none absolute bottom-1.5 top-0.5 w-px bg-sidebar-border/80" />
            {creatingParent === node.path && (
              <div style={{ paddingLeft: `${8 + (depth + 1) * 15}px` }} className="flex h-[28px] items-center gap-2 pr-2">
                <IconFolder className="h-[14.5px] w-[14.5px] shrink-0 text-primary" />
                <input
                  autoFocus
                  value={newFolder}
                  onChange={(e) => setNewFolder(e.target.value)}
                  placeholder={t.subfolderPlaceholder}
                  onBlur={() => finishCreateFolder(false)}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === "Enter") { e.preventDefault(); finishCreateFolder(false); }
                    else if (e.key === "Escape") { e.preventDefault(); finishCreateFolder(true); }
                  }}
                  onClick={(e) => e.stopPropagation()}
                  className="h-[22px] w-full min-w-0 rounded border border-primary/65 bg-card px-1.5 text-[12.5px] text-foreground focus:outline-none select-text"
                />
              </div>
            )}
            {sortedChildren.map((c) => renderFolder(c, depth + 1))}
            {directNotes.map((n) => renderNote(n, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  const resolvedTargetFolder = useMemo(() => {
    if (activeFolderPath && folderMap.has(activeFolderPath)) return activeFolderPath;
    if (selectedNotePath) {
      const dir = selectedNotePath.slice(0, selectedNotePath.lastIndexOf("/"));
      if (folderMap.has(dir)) return dir;
    }
    return folders[0]?.path ?? "";
  }, [activeFolderPath, selectedNotePath, folderMap, folders]);

  return (
    <aside className="flex h-full w-[244px] shrink-0 flex-col border-r border-sidebar-border/70 bg-sidebar text-sidebar-foreground select-none">
      <div className="app-drag flex h-[42px] shrink-0 items-center justify-end px-2">
        <div className="app-no-drag flex items-center gap-0.5 pr-0.5">
          <button
            type="button"
            onClick={() => { if (!resolvedTargetFolder) addLocalFolder(); else onCreateNote(resolvedTargetFolder); }}
            title={t.newNoteTip}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground/80 hover:bg-sidebar-accent hover:text-foreground cursor-pointer"
          >
            <IconCompose />
          </button>
          <button
            type="button"
            onClick={() => { if (!resolvedTargetFolder) addLocalFolder(); else startCreateSubfolder(resolvedTargetFolder); }}
            title={t.newSubfolder}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground/80 hover:bg-sidebar-accent hover:text-foreground cursor-pointer"
          >
            <IconFolderPlus />
          </button>
          <button type="button" onClick={onCollapseSidebar} title={t.hideSidebar} className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground/80 hover:bg-sidebar-accent hover:text-foreground cursor-pointer">
            <IconSidebar />
          </button>
        </div>
      </div>

      <div className="px-2 pb-2">
        <div className="relative flex h-[28px] items-center rounded-md bg-black/[0.042] dark:bg-white/[0.06] px-2 focus-within:bg-card focus-within:ring-1 focus-within:ring-primary/35 transition">
          <IconSearch className="h-[14px] w-[14px] shrink-0 text-muted-foreground/60" />
          <input value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder={t.searchPlaceholder} className="h-full w-full bg-transparent pl-2 pr-5 text-[12.5px] text-foreground placeholder:text-muted-foreground/55 focus:outline-none select-text" />
          {searchQuery && <button type="button" onClick={() => setSearchQuery("")} className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground cursor-pointer"><IconClose className="h-3 w-3" /></button>}
        </div>
      </div>

      <div ref={treeRef} tabIndex={0} onKeyDown={handleTreeKeyDown} className="flex-1 overflow-y-auto px-2 pb-3 space-y-0.5 outline-none">
        {searchResults ? (
          searchResults.length === 0 ? (
            <div className="py-12 text-center text-xs text-muted-foreground/65">{t.noMatchingFiles}</div>
          ) : (
            searchResults.map((n) => renderNote(n, 0, true))
          )
        ) : folders.length === 0 ? (
          <div className="px-2 py-8 text-center space-y-2.5">
            <p className="text-xs text-muted-foreground/70">{t.noFoldersOpen}</p>
            <button type="button" onClick={addLocalFolder} className="inline-flex h-7 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90 cursor-pointer">
              <IconFolderPlus className="h-3.5 w-3.5" />
              <span>{t.openFolderBtn}</span>
            </button>
          </div>
        ) : (
          folders.map((f) => renderFolder(f, 0))
        )}
      </div>

      <div className="flex h-10 shrink-0 items-center justify-between border-t border-sidebar-border/45 px-2 text-muted-foreground/75">
        <button type="button" onClick={addLocalFolder} title={t.mountFolderTip} className="inline-flex h-7 items-center gap-2 rounded-md px-2 text-[12px] text-muted-foreground/80 hover:bg-sidebar-accent hover:text-foreground transition-colors cursor-pointer">
          <IconFolderOpen className="h-[14.5px] w-[14.5px] shrink-0" />
          <span>{t.openFolderFooter}</span>
        </button>
        <button type="button" onClick={onOpenSettings} title={t.settingsTip} className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground/80 hover:bg-sidebar-accent hover:text-foreground transition-colors cursor-pointer">
          <IconSliders className="h-[14.5px] w-[14.5px]" />
        </button>
      </div>

      {dragGhost && (
        <div
          style={{ left: dragGhost.x + 12, top: dragGhost.y + 10 }}
          className="pointer-events-none fixed z-50 inline-flex max-w-[210px] items-center gap-1.5 rounded-lg border border-border/85 bg-popover/95 px-2.5 py-1 text-xs font-medium text-foreground shadow-lg backdrop-blur-md"
        >
          {dragGhost.src.kind === "folder" ? <IconFolder className="h-3.5 w-3.5 shrink-0 text-primary" /> : <IconDoc className="h-3.5 w-3.5 shrink-0 text-primary" />}
          <span className="truncate">{dragGhost.src.label}</span>
        </div>
      )}

      {menu && (
        <div ref={menuRef} style={{ left: menu.x, top: menu.y }} className="md-modal-in fixed z-50 w-44 rounded-lg border border-border/85 bg-popover/95 p-1 text-[12.5px] text-popover-foreground shadow-lg backdrop-blur-md">
          {menu.items.map((it, i) => (
            <React.Fragment key={i}>
              {it.divider && <div className="my-1 h-px bg-border/70" />}
              <button type="button" onClick={() => { setMenu(null); it.fn(); }} className={cn("flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left cursor-pointer", it.danger ? "text-destructive hover:bg-destructive/10" : "hover:bg-accent")}>
                <span className={cn("shrink-0", !it.danger && "text-muted-foreground")}>{it.icon}</span>
                <span>{it.label}</span>
              </button>
            </React.Fragment>
          ))}
        </div>
      )}
    </aside>
  );
};
