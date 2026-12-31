import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Check,
  FileText,
  Film,
  HardDriveUpload,
  Image as ImageIcon,
  LayoutGrid,
  Link2,
  LogOut,
  MonitorSmartphone,
  Moon,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  QrCode,
  Settings,
  ShieldCheck,
  Sliders,
  Sun,
  Trash2,
  Upload,
} from "lucide-react";
import { useAuth } from "../context/AuthContext.jsx";
import { PALETTES, useTheme } from "../context/ThemeContext.jsx";
import { apiRequest } from "../lib/api.js";
import { fetchFiles } from "../lib/filesApi.js";
import { fetchShareLinks } from "../lib/sharesApi.js";
import { fetchJobs } from "../lib/jobsApi.js";
import { connectSocket, getSocket } from "../lib/socket.js";
import { FilesPanel } from "../components/FilesPanel.jsx";
import { ShareLinksPanel } from "../components/ShareLinksPanel.jsx";
import { CompressionPanel } from "../components/CompressionPanel.jsx";
import { CrossDevicePanel } from "../components/CrossDevicePanel.jsx";
import {
  Avatar,
  Equaliser,
  EXPO,
  KpiTile,
  Land,
  Logo,
  MiniBars,
  MiniRing,
  PillTabs,
  RiseTitle,
  Segmented,
  StorageGauge,
} from "../components/CorbelUI.jsx";

const MAX_QUOTA_BYTES = 50 * 1024 * 1024 * 1024; // 50 GB user quota

// Convert a byte count into a human-readable string (e.g. 1.50 MB)
function formatBytes(bytes = 0) {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
}

// Categorize a file's mimeType into a display bucket
function categoryOf(mime = "") {
  if (mime.startsWith("image/")) return "Images";
  if (mime.startsWith("video/")) return "Videos";
  if (mime.startsWith("audio/")) return "Audio";
  if (mime.includes("pdf") || mime.includes("document") || mime.includes("text") || mime.includes("word")) {
    return "Documents";
  }
  if (mime.includes("zip") || mime.includes("tar") || mime.includes("rar") || mime.includes("7z")) {
    return "Archives";
  }
  return "Other";
}

// Main authenticated dashboard with Corbel glass/mesh layout, pill tabs, dock, and TransferX workspace
export function DashboardPage() {
  const { user, setUser, logout, logoutAll } = useAuth();
  const { theme, setTheme, palette, setPalette, toggleTheme } = useTheme();
  const themeBtnRef = useRef(null);

  const [activeTab, setActiveTab] = useState("overview");
  const [sidebarExpanded, setSidebarExpanded] = useState(false);
  const [socketConnected, setSocketConnected] = useState(false);

  // Workspace metrics
  const [files, setFiles] = useState([]);
  const [shares, setShares] = useState([]);
  const [jobs, setJobs] = useState([]);

  // Account & Sessions state
  const [name, setName] = useState(user?.name || "");
  const [profileMsg, setProfileMsg] = useState("");
  const [profileErr, setProfileErr] = useState("");

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [pwMsg, setPwMsg] = useState("");
  const [pwErr, setPwErr] = useState("");

  const [sessions, setSessions] = useState([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);

  // Keep profile input synced when user loads
  useEffect(() => {
    if (user?.name) setName(user.name);
  }, [user?.name]);

  // Connect Socket.IO for live workspace status
  useEffect(() => {
    const sock = connectSocket();
    if (!sock) return;
    setSocketConnected(sock.connected);
    const onConnect = () => setSocketConnected(true);
    const onDisconnect = () => setSocketConnected(false);
    sock.on("connect", onConnect);
    sock.on("disconnect", onDisconnect);
    return () => {
      sock.off("connect", onConnect);
      sock.off("disconnect", onDisconnect);
    };
  }, []);

  // Refresh the user's storage total, files, shares, and compression jobs
  async function refreshStats() {
    try {
      const [meData, filesData, sharesData, jobsData] = await Promise.all([
        apiRequest("/auth/me"),
        fetchFiles(),
        fetchShareLinks(),
        fetchJobs().catch(() => ({ jobs: [] })),
      ]);
      if (meData?.user) setUser(meData.user);
      setFiles(filesData?.files || []);
      setShares(sharesData?.shareLinks || []);
      setJobs(jobsData?.jobs || []);
    } catch {
      // handled gracefully
    }
  }

  useEffect(() => {
    refreshStats();
  }, []);

  // Fetch the user's active device sessions from the backend
  async function loadSessions() {
    setSessionsLoading(true);
    try {
      const data = await apiRequest("/auth/sessions");
      setSessions(data.sessions || []);
    } catch {
      // handled gracefully
    } finally {
      setSessionsLoading(false);
    }
  }

  useEffect(() => {
    if (activeTab === "account") {
      loadSessions();
    }
  }, [activeTab]);

  // Save updated profile fields (display name)
  async function handleProfileUpdate(e) {
    e.preventDefault();
    setProfileMsg("");
    setProfileErr("");
    try {
      const data = await apiRequest("/auth/profile", {
        method: "PATCH",
        body: JSON.stringify({ name }),
      });
      setUser(data.user);
      setProfileMsg("Profile updated.");
    } catch (err) {
      setProfileErr(err.message);
    }
  }

  // Change the user's password and refresh the active sessions list
  async function handlePasswordChange(e) {
    e.preventDefault();
    setPwMsg("");
    setPwErr("");
    try {
      await apiRequest("/auth/password", {
        method: "PATCH",
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword("");
      setNewPassword("");
      setPwMsg("Password updated. Other active sessions were signed out.");
      loadSessions();
    } catch (err) {
      setPwErr(err.message);
    }
  }

  // Revoke a single active session by ID and sign out if it is the current device
  async function handleRevokeSession(session) {
    try {
      await apiRequest(`/auth/sessions/${session.id}`, { method: "DELETE" });
      if (session.isCurrent) {
        await logout();
        return;
      }
      setSessions((prev) => prev.filter((s) => s.id !== session.id));
    } catch {
      // ignore
    }
  }

  // Derived metrics for Overview KPIs and breakdown
  const stats = useMemo(() => {
    const storageUsed = user?.storageUsedBytes || 0;
    const quotaPct = Math.min(100, (storageUsed / MAX_QUOTA_BYTES) * 100);
    const activeShares = shares.filter((s) => s.isActive);
    const totalDownloads = shares.reduce((acc, s) => acc + (s.downloadCount || 0), 0);

    const completedJobs = jobs.filter((j) => j.status === "completed");
    const totalOriginal = completedJobs.reduce(
      (acc, j) => acc + (j.result?.originalSizeBytes ?? j.originalSize ?? 0),
      0
    );
    const totalCompressed = completedJobs.reduce(
      (acc, j) => acc + (j.result?.compressedSizeBytes ?? j.compressedSize ?? 0),
      0
    );
    const avgSavings =
      totalOriginal > 0 ? Math.max(0, (totalOriginal - totalCompressed) / totalOriginal) : 0;

    const buckets = { Images: 0, Videos: 0, Documents: 0, Archives: 0, Audio: 0, Other: 0 };
    const bucketBytes = { Images: 0, Videos: 0, Documents: 0, Archives: 0, Audio: 0, Other: 0 };
    for (const f of files) {
      const cat = categoryOf(f.mimeType);
      buckets[cat] += 1;
      bucketBytes[cat] += f.sizeBytes ?? f.size ?? 0;
    }

    return {
      storageUsed,
      quotaPct,
      fileCount: files.length,
      activeShareCount: activeShares.length,
      totalDownloads,
      jobCount: jobs.length,
      completedJobCount: completedJobs.length,
      avgSavings,
      buckets,
      bucketBytes,
    };
  }, [user?.storageUsedBytes, files, shares, jobs]);

  const tabItems = [
    { id: "overview", label: "Overview" },
    { id: "files", label: "Files", count: stats.fileCount },
    { id: "transfer", label: "Cross-Device" },
    { id: "compress", label: "Compression", count: jobs.filter((j) => j.status === "processing" || j.status === "queued").length },
    { id: "shares", label: "Share Links", count: stats.activeShareCount },
    { id: "account", label: "Account" },
  ];

  const dockItems = [
    { id: "overview", label: "Overview", icon: LayoutGrid },
    { id: "files", label: "Files & Uploads", icon: HardDriveUpload },
    { id: "transfer", label: "Cross-Device QR", icon: QrCode },
    { id: "compress", label: "Compression", icon: Sliders },
    { id: "shares", label: "Share Links", icon: Link2 },
  ];

  const pageTitleMap = {
    overview: "Workspace Overview",
    files: "Files & Uploads",
    transfer: "Cross-Device Transfer",
    compress: "Media Compression",
    shares: "Public Share Links",
    account: "Account & Appearance",
  };

  return (
    <div className="flex min-h-screen w-full gap-4 px-3 pb-24 pt-4 sm:px-5 lg:gap-5 lg:px-6 lg:pb-6 lg:pt-5">
      {/* Left Floating Dark Pill Dock / Expandable Sidebar (Desktop) */}
      <aside
        aria-label="Workspace dock"
        className={`hidden lg:flex lg:sticky lg:top-6 lg:z-30 lg:h-[calc(100vh-48px)] lg:flex-col lg:justify-between lg:bg-[var(--cb-dock)] lg:p-2 lg:text-[var(--cb-on-dock)] lg:shadow-[var(--cb-shadow-pop)] lg:transition-all lg:duration-300 ${
          sidebarExpanded ? "lg:w-[224px] lg:rounded-[28px]" : "lg:w-[60px] lg:items-center lg:rounded-full"
        }`}
      >
        <div className={`grid gap-1.5 ${sidebarExpanded ? "w-full" : ""}`}>
          <div className={`flex items-center ${sidebarExpanded ? "justify-between px-1.5" : "flex-col gap-1.5"}`}>
            <button
              type="button"
              onClick={() => setActiveTab("overview")}
              className="flex items-center gap-2.5 rounded-full p-1 transition hover:opacity-90"
              title="TransferX"
            >
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/10">
                <Logo className="h-5 w-5" />
              </span>
              {sidebarExpanded && (
                <span className="text-sm font-bold tracking-tight">TransferX</span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setSidebarExpanded((prev) => !prev)}
              aria-label={sidebarExpanded ? "Collapse sidebar" : "Expand sidebar"}
              className="cb-dock-btn !h-9 !w-9"
            >
              {sidebarExpanded ? <PanelLeftClose size={17} /> : <PanelLeftOpen size={17} />}
              <span className="cb-tipr">Expand sidebar</span>
            </button>
          </div>

          <div className={`my-1 h-px bg-white/15 ${sidebarExpanded ? "w-full" : "w-7 justify-self-center"}`} />

          {dockItems.map((item) => {
            const Icon = item.icon;
            const on = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={on ? "page" : undefined}
                className={`cb-dock-btn ${sidebarExpanded ? "is-expanded" : ""}`}
              >
                <Icon size={19} className="shrink-0" />
                {sidebarExpanded && (
                  <span className="truncate text-[13px] font-semibold">{item.label}</span>
                )}
                <span className="cb-tipr">{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className={`grid gap-1.5 ${sidebarExpanded ? "w-full" : ""}`}>
          <button
            type="button"
            onClick={() => setActiveTab("account")}
            aria-current={activeTab === "account" ? "page" : undefined}
            className={`cb-dock-btn ${sidebarExpanded ? "is-expanded" : ""}`}
          >
            <Settings size={19} className="shrink-0" />
            {sidebarExpanded && (
              <span className="truncate text-[13px] font-semibold">Account</span>
            )}
            <span className="cb-tipr">Account &amp; Appearance</span>
          </button>
          <button
            ref={themeBtnRef}
            type="button"
            onClick={() => toggleTheme(themeBtnRef.current)}
            className={`cb-dock-btn ${sidebarExpanded ? "is-expanded" : ""}`}
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
          >
            {theme === "dark" ? <Sun size={19} className="shrink-0" /> : <Moon size={19} className="shrink-0" />}
            {sidebarExpanded && (
              <span className="truncate text-[13px] font-semibold">
                {theme === "dark" ? "Light mode" : "Dark mode"}
              </span>
            )}
            <span className="cb-tipr">{theme === "dark" ? "Light mode" : "Dark mode"}</span>
          </button>
          <button
            type="button"
            onClick={logout}
            className={`cb-dock-btn ${sidebarExpanded ? "is-expanded" : ""}`}
            aria-label="Sign out"
          >
            <LogOut size={19} className="shrink-0" />
            {sidebarExpanded && (
              <span className="truncate text-[13px] font-semibold">Sign out</span>
            )}
            <span className="cb-tipr">Sign out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Bottom Dock */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-3 bottom-3 z-40 flex items-center justify-around rounded-full bg-[var(--cb-dock)] p-1.5 text-[var(--cb-on-dock)] shadow-[var(--cb-shadow-pop)] backdrop-blur-md lg:hidden"
      >
        {dockItems.map((item) => {
          const Icon = item.icon;
          const on = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              aria-current={on ? "page" : undefined}
              className="cb-dock-btn"
              aria-label={item.label}
            >
              <Icon size={18} />
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setActiveTab("account")}
          aria-current={activeTab === "account" ? "page" : undefined}
          className="cb-dock-btn"
          aria-label="Account"
        >
          <Settings size={18} />
        </button>
      </nav>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col gap-5">
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-2xl bg-[var(--cb-pill)] text-[var(--cb-on-pill)] lg:hidden">
              <Logo className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[15px] font-bold tracking-tight">TransferX</span>
                <span className="cb-badge">10 GB · 24h</span>
              </div>
              <p className="cb-faint text-xs">
                {user?.email || "Personal Cloud Transfer"}
              </p>
            </div>
          </div>

          {/* Centered Sliding Pill Tabs */}
          <div className="order-3 w-full lg:order-2 lg:w-auto">
            <PillTabs
              items={tabItems}
              value={activeTab}
              onSelect={setActiveTab}
              label="Workspace sections"
              variant="ink"
            />
          </div>

          {/* Right Status + User Avatar */}
          <div className="order-2 flex items-center gap-2.5 lg:order-3">
            <span
              className={`cb-badge ${socketConnected ? "cb-badge-up" : ""}`}
              title={socketConnected ? "Real-time Socket.IO active" : "Connecting real-time channel"}
            >
              <span
                className={`relative h-2 w-2 rounded-full ${
                  socketConnected ? "cb-ping bg-current" : "bg-current opacity-40"
                }`}
              />
              <span className="hidden sm:inline">{socketConnected ? "Live" : "Offline"}</span>
            </span>

            <button
              type="button"
              onClick={() => toggleTheme(themeBtnRef.current)}
              className="cb-btn cb-btn-sm lg:hidden"
              aria-label="Toggle theme"
            >
              {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("account")}
              className="flex items-center gap-2 rounded-full bg-[var(--cb-glass)] p-1 pr-3 shadow-[inset_0_0_0_1px_var(--cb-rim)] transition hover:bg-[var(--cb-glass-2)]"
            >
              <Avatar name={user?.name || "User"} size={30} />
              <span className="hidden text-xs font-semibold sm:inline">
                {user?.name || "Account"}
              </span>
            </button>
          </div>
        </header>

        {/* Page Heading Row */}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <RiseTitle text={pageTitleMap[activeTab] || "TransferX"} />
          </div>
          {activeTab === "overview" && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveTab("transfer")}
                className="cb-btn cb-btn-sm"
              >
                <QrCode size={15} />
                Pair Device
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("files")}
                className="cb-btn cb-btn-ink cb-btn-sm"
              >
                <Upload size={15} />
                Upload Files
              </button>
            </div>
          )}
        </div>

        {/* Active View Content */}
        <AnimatePresence mode="wait">
          {activeTab === "overview" && (
            <motion.div
              key="overview"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.28, ease: EXPO }}
              className="grid gap-4"
            >
              {/* 4 Pastel KPI Tiles */}
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
                <KpiTile
                  i={0}
                  tone="sky"
                  label="Storage Used"
                  tip="Total storage across your active files (50 GB max quota, 24h auto-cleanup)."
                  value={stats.storageUsed / (1024 * 1024)}
                  format={(n) =>
                    n >= 1024 ? `${(n / 1024).toFixed(2)} GB` : `${Math.round(n)} MB`
                  }
                  footer="Manage files & quota"
                  onFooter={() => setActiveTab("files")}
                >
                  <MiniBars
                    values={[
                      Math.max(1, stats.bucketBytes.Images),
                      Math.max(1, stats.bucketBytes.Videos),
                      Math.max(1, stats.bucketBytes.Documents),
                      Math.max(1, stats.storageUsed),
                    ]}
                  />
                </KpiTile>

                <KpiTile
                  i={1}
                  tone="mint"
                  label="Uploaded Files"
                  tip="Files currently stored in your workspace ready to preview, compress, or share."
                  value={stats.fileCount}
                  format={(n) => String(Math.round(n))}
                  footer="Open file manager"
                  onFooter={() => setActiveTab("files")}
                >
                  <MiniBars
                    values={[
                      Math.max(1, stats.buckets.Images),
                      Math.max(1, stats.buckets.Videos),
                      Math.max(1, stats.buckets.Documents),
                      Math.max(1, stats.fileCount),
                    ]}
                    delay={0.35}
                  />
                </KpiTile>

                <KpiTile
                  i={2}
                  tone="lemon"
                  label="Compression Saved"
                  tip="Average size reduction across your completed Image, Video, and PDF jobs."
                  value={stats.completedJobCount}
                  format={(n) => `${Math.round(n)} jobs`}
                  footer="Open compressor"
                  onFooter={() => setActiveTab("compress")}
                >
                  <MiniRing share={stats.avgSavings || 0} delay={0.4} />
                </KpiTile>

                <KpiTile
                  i={3}
                  tone="coral"
                  label="Active Share Links"
                  tip="Public links currently active, plus total recorded downloads."
                  value={stats.activeShareCount}
                  format={(n) => `${Math.round(n)} links`}
                  footer={`${stats.totalDownloads} total downloads`}
                  onFooter={() => setActiveTab("shares")}
                >
                  <Equaliser
                    values={[0.35, 0.55, 0.42, 0.72, 0.5, 0.85, 0.65, 0.9]}
                    delay={0.45}
                  />
                </KpiTile>
              </div>

              {/* Lower Bento Grid: Storage Gauge + Category Breakdown & Recent Files */}
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
                {/* Storage Quota Gauge (Ocean Tile) */}
                <Land i={1} className="cb-ocean flex flex-col justify-between p-5 xl:col-span-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-[15px] font-semibold">Storage Quota</h2>
                    <span className="cb-badge">50 GB limit</span>
                  </div>

                  <div className="my-4">
                    <StorageGauge
                      percent={stats.quotaPct}
                      subtitle={`${formatBytes(stats.storageUsed)} of 50 GB`}
                    />
                  </div>

                  <div className="flex items-center justify-between border-t border-dashed border-[var(--cb-line-2)] pt-3 text-xs">
                    <span className="cb-muted">Auto-expires after 24 hours</span>
                    <button
                      type="button"
                      onClick={() => setActiveTab("files")}
                      className="font-semibold underline underline-offset-4"
                    >
                      Clean up
                    </button>
                  </div>
                </Land>

                {/* Category Breakdown + Recent Files */}
                <Land i={2} className="cb-pane flex flex-col gap-5 p-5 xl:col-span-8">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-[15px] font-semibold">Storage by Media Type</h2>
                      <p className="cb-faint text-xs">
                        Live breakdown of files in S3 / MinIO object storage
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab("files")}
                      className="cb-btn cb-btn-sm"
                    >
                      View all ({stats.fileCount})
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {[
                      { label: "Images", icon: ImageIcon, count: stats.buckets.Images, bytes: stats.bucketBytes.Images },
                      { label: "Videos", icon: Film, count: stats.buckets.Videos, bytes: stats.bucketBytes.Videos },
                      { label: "Documents", icon: FileText, count: stats.buckets.Documents, bytes: stats.bucketBytes.Documents },
                      { label: "Archives", icon: Package, count: stats.buckets.Archives + stats.buckets.Other, bytes: stats.bucketBytes.Archives + stats.bucketBytes.Other },
                    ].map((cat) => {
                      const Icon = cat.icon;
                      return (
                        <div key={cat.label} className="cb-well rounded-2xl p-3.5">
                          <div className="flex items-center justify-between">
                            <span className="cb-muted text-xs font-semibold">{cat.label}</span>
                            <Icon size={15} className="cb-faint" />
                          </div>
                          <p className="mt-2 text-lg font-semibold">{cat.count}</p>
                          <p className="cb-faint text-[11px]">{formatBytes(cat.bytes)}</p>
                        </div>
                      );
                    })}
                  </div>

                  <div>
                    <h3 className="cb-muted mb-2.5 text-xs font-semibold uppercase tracking-wider">
                      Recent Uploads
                    </h3>
                    {files.length === 0 ? (
                      <div className="cb-well rounded-2xl p-6 text-center text-sm cb-muted">
                        No files uploaded yet. Click <strong>Upload Files</strong> to get started.
                      </div>
                    ) : (
                      <div className="divide-y divide-[var(--cb-line)]">
                        {files.slice(0, 4).map((file) => (
                          <div
                            key={file._id}
                            className="cb-row flex items-center justify-between gap-3 rounded-xl px-2.5 py-2.5"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold">{file.originalName}</p>
                              <p className="cb-faint text-xs">
                                {formatBytes(file.sizeBytes ?? file.size)} · {categoryOf(file.mimeType)} ·{" "}
                                {new Date(file.createdAt).toLocaleDateString()}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setActiveTab("files")}
                              className="cb-btn cb-btn-sm shrink-0"
                            >
                              Manage
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </Land>
              </div>
            </motion.div>
          )}

          {activeTab === "files" && (
            <motion.div
              key="files"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.25, ease: EXPO }}
            >
              <FilesPanel onStorageChange={refreshStats} />
            </motion.div>
          )}

          {activeTab === "transfer" && (
            <motion.div
              key="transfer"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.25, ease: EXPO }}
            >
              <CrossDevicePanel
                onFileReceived={refreshStats}
                onOpenFiles={() => setActiveTab("files")}
              />
            </motion.div>
          )}

          {activeTab === "compress" && (
            <motion.div
              key="compress"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.25, ease: EXPO }}
            >
              <CompressionPanel onJobsCompleted={refreshStats} />
            </motion.div>
          )}

          {activeTab === "shares" && (
            <motion.div
              key="shares"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.25, ease: EXPO }}
            >
              <ShareLinksPanel onLinksChange={refreshStats} />
            </motion.div>
          )}

          {activeTab === "account" && (
            <motion.div
              key="account"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.25, ease: EXPO }}
              className="grid gap-4 lg:grid-cols-2"
            >
              {/* Appearance: Theme & 4 Color Palettes */}
              <div className="cb-pane p-5 lg:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="text-[15px] font-semibold">Appearance</h2>
                    <p className="cb-faint text-xs">
                      Switch between light/dark mode and choose a workspace palette.
                    </p>
                  </div>
                  <Segmented
                    label="Theme mode"
                    items={[
                      { id: "light", label: "Light" },
                      { id: "dark", label: "Dark" },
                    ]}
                    value={theme}
                    onChange={setTheme}
                  />
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {PALETTES.map((p) => {
                    const active = palette === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setPalette(p.id)}
                        className={`flex items-center justify-between rounded-2xl px-3.5 py-3 text-left transition ${
                          active
                            ? "bg-[var(--cb-pill)] text-[var(--cb-on-pill)]"
                            : "cb-well hover:bg-[var(--cb-glass-2)]"
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <span
                            className="h-4 w-4 rounded-full border border-white/40"
                            style={{ background: p.swatch }}
                          />
                          <span className="text-xs font-semibold">{p.name}</span>
                        </div>
                        {active && <Check size={14} />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Profile Update */}
              <form onSubmit={handleProfileUpdate} className="cb-pane space-y-4 p-5">
                <h2 className="text-[15px] font-semibold">Profile Details</h2>
                <div>
                  <label className="cb-muted mb-1.5 block text-xs font-semibold">Full name</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="cb-input"
                  />
                </div>
                <div>
                  <label className="cb-muted mb-1.5 block text-xs font-semibold">Email</label>
                  <input
                    type="email"
                    disabled
                    value={user?.email || ""}
                    className="cb-input opacity-60"
                  />
                </div>
                {profileMsg && <p className="text-xs font-semibold text-[var(--cb-up)]">{profileMsg}</p>}
                {profileErr && <p className="text-xs font-semibold text-[var(--cb-down)]">{profileErr}</p>}
                <button type="submit" className="cb-btn cb-btn-ink cb-btn-sm">
                  Save profile
                </button>
              </form>

              {/* Password Change */}
              <form onSubmit={handlePasswordChange} className="cb-pane space-y-4 p-5">
                <h2 className="text-[15px] font-semibold">Change Password</h2>
                <div>
                  <label className="cb-muted mb-1.5 block text-xs font-semibold">Current password</label>
                  <input
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="cb-input"
                  />
                </div>
                <div>
                  <label className="cb-muted mb-1.5 block text-xs font-semibold">New password</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="cb-input"
                  />
                </div>
                {pwMsg && <p className="text-xs font-semibold text-[var(--cb-up)]">{pwMsg}</p>}
                {pwErr && <p className="text-xs font-semibold text-[var(--cb-down)]">{pwErr}</p>}
                <button type="submit" className="cb-btn cb-btn-ink cb-btn-sm">
                  Update password
                </button>
              </form>

              {/* Active Sessions */}
              <div className="cb-pane p-5 lg:col-span-2">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="flex items-center gap-2 text-[15px] font-semibold">
                      <ShieldCheck size={17} /> Active Sessions
                    </h2>
                    <p className="cb-faint text-xs">
                      Devices currently signed in with your refresh token.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={logoutAll}
                    className="cb-btn cb-btn-sm text-[var(--cb-down)]"
                  >
                    Sign out all devices
                  </button>
                </div>

                {sessionsLoading ? (
                  <p className="cb-faint text-xs">Loading sessions…</p>
                ) : sessions.length === 0 ? (
                  <p className="cb-faint text-xs">No active sessions found.</p>
                ) : (
                  <div className="divide-y divide-[var(--cb-line)]">
                    {sessions.map((s) => (
                      <div
                        key={s.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-3"
                      >
                        <div className="flex items-center gap-3">
                          <div className="cb-well grid h-9 w-9 place-items-center rounded-xl">
                            <MonitorSmartphone size={16} />
                          </div>
                          <div>
                            <p className="flex items-center gap-2 text-xs font-semibold">
                              {s.userAgent || "Browser Session"}
                              {s.isCurrent && <span className="cb-badge cb-badge-up">Current</span>}
                            </p>
                            <p className="cb-faint text-[11px]">
                              IP {s.ipAddress || "local"} · Active{" "}
                              {new Date(s.createdAt).toLocaleString()}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRevokeSession(s)}
                          className="cb-btn cb-btn-sm"
                        >
                          <Trash2 size={14} /> Revoke
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

export default DashboardPage;
