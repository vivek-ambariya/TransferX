import { useEffect, useState } from 'react';
import {
  FileStack,
  HardDriveUpload,
  Link2,
  LogOut,
  Menu,
  MonitorSmartphone,
  QrCode,
  Settings,
  ShieldCheck,
  Sliders,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { apiRequest } from '../lib/api.js';
import { fetchFiles } from '../lib/filesApi.js';
import { fetchShareLinks } from '../lib/sharesApi.js';
import { FilesPanel } from '../components/FilesPanel.jsx';
import { ShareLinksPanel } from '../components/ShareLinksPanel.jsx';
import { CompressionPanel } from '../components/CompressionPanel.jsx';
import { CrossDevicePanel } from '../components/CrossDevicePanel.jsx';

// Convert a byte count into a human-readable string (e.g. 1.50 MB)
function formatBytes(bytes = 0) {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
}

// Main authenticated dashboard for overview, account settings, and active sessions
export function DashboardPage() {
  const { user, setUser, logout, logoutAll } = useAuth();
  const [activeTab, setActiveTab] = useState('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Account & Sessions state
  const [name, setName] = useState(user?.name || '');
  const [profileMsg, setProfileMsg] = useState('');
  const [profileErr, setProfileErr] = useState('');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwMsg, setPwMsg] = useState('');
  const [pwErr, setPwErr] = useState('');

  const [sessions, setSessions] = useState([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [fileCount, setFileCount] = useState(0);
  const [shareCount, setShareCount] = useState(0);

  // Refresh the user's storage total, file count, and active share link count
  async function refreshStats() {
    try {
      const [meData, filesData, sharesData] = await Promise.all([
        apiRequest('/auth/me'),
        fetchFiles(),
        fetchShareLinks(),
      ]);
      if (meData?.user) setUser(meData.user);
      setFileCount((filesData?.files || []).length);
      setShareCount(
        (sharesData?.shareLinks || []).filter((l) => l.isActive).length
      );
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
      const data = await apiRequest('/auth/sessions');
      setSessions(data.sessions || []);
    } catch {
      // handled gracefully
    } finally {
      setSessionsLoading(false);
    }
  }

  useEffect(() => {
    if (activeTab === 'account') {
      loadSessions();
    }
  }, [activeTab]);

  // Save updated profile fields (display name)
  async function handleProfileUpdate(e) {
    e.preventDefault();
    setProfileMsg('');
    setProfileErr('');
    try {
      const data = await apiRequest('/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ name }),
      });
      setUser(data.user);
      setProfileMsg('Profile updated.');
    } catch (err) {
      setProfileErr(err.message);
    }
  }

  // Change the user's password and refresh the active sessions list
  async function handlePasswordChange(e) {
    e.preventDefault();
    setPwMsg('');
    setPwErr('');
    try {
      await apiRequest('/auth/password', {
        method: 'PATCH',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setPwMsg('Password updated. Other active sessions were signed out.');
      loadSessions();
    } catch (err) {
      setPwErr(err.message);
    }
  }

  // Revoke a single active session by ID and sign out if it is the current device
  async function handleRevokeSession(session) {
    try {
      await apiRequest(`/auth/sessions/${session.id}`, { method: 'DELETE' });
      if (session.isCurrent) {
        await logout();
        return;
      }
      setSessions((prev) => prev.filter((s) => s.id !== session.id));
    } catch {
      // ignore
    }
  }

  const navItems = [
    { id: 'overview', label: 'Overview', icon: FileStack },
    { id: 'files', label: 'Files & Uploads', icon: HardDriveUpload },
    { id: 'transfer', label: 'Cross-Device QR', icon: QrCode },
    { id: 'compress', label: 'Compression', icon: Sliders },
    { id: 'shares', label: 'Share Links', icon: Link2 },
    { id: 'account', label: 'Account & Sessions', icon: Settings },
  ];

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-slate-950 text-slate-100">
      {/* Mobile Header */}
      <header className="md:hidden flex items-center justify-between border-b border-slate-800 bg-slate-900/70 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-lg bg-indigo-600 flex items-center justify-center">
            <HardDriveUpload className="h-4 w-4 text-white" />
          </div>
          <span className="font-semibold text-white">TransferX</span>
        </div>
        <button
          onClick={() => setMobileMenuOpen((prev) => !prev)}
          className="p-2 rounded-lg text-slate-300 hover:bg-slate-800"
        >
          {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </header>

      {/* Sidebar */}
      <aside
        className={`${
          mobileMenuOpen ? 'flex' : 'hidden'
        } md:flex w-full md:w-64 border-b md:border-b-0 md:border-r border-slate-800 bg-slate-900/40 flex-col justify-between p-4 shrink-0`}
      >
        <div>
          <div className="hidden md:flex items-center gap-3 px-2 py-3 mb-6">
            <div className="h-9 w-9 rounded-xl bg-indigo-600 flex items-center justify-center">
              <HardDriveUpload className="h-5 w-5 text-white" />
            </div>
            <div>
              <div className="font-semibold text-white leading-tight">TransferX</div>
              <div className="text-xs text-slate-400">v1.0 • Phase 14</div>
            </div>
          </div>

          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition ${
                    isActive
                      ? 'bg-indigo-600/20 text-indigo-300 border border-indigo-500/30'
                      : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </span>
                  {item.badge && (
                    <span className="text-[10px] rounded-full bg-slate-800 px-2 py-0.5 text-slate-400">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="border-t border-slate-800 pt-4 space-y-3">
          <div className="px-2">
            <div className="text-sm font-medium text-white truncate">{user?.name}</div>
            <div className="text-xs text-slate-400 truncate">{user?.email}</div>
          </div>
          <button
            onClick={logout}
            className="w-full flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-300 hover:bg-slate-800 transition"
          >
            <LogOut className="h-4 w-4" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-4 sm:p-8 max-w-5xl w-full">
        {activeTab === 'overview' && (
          <div className="space-y-6">
            <div>
              <h1 className="text-2xl font-semibold text-white">
                Welcome back, {user?.name}
              </h1>
              <p className="text-sm text-slate-400 mt-1">
                Your unified workspace for 10 GB resumable transfers, media compression,
                and secure sharing.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
                <div className="text-xs uppercase tracking-wider text-slate-400">
                  Storage Used
                </div>
                <div className="text-2xl font-semibold text-white mt-2">
                  {formatBytes(user?.storageUsedBytes)}
                  <span className="text-xs font-normal text-slate-400">
                    {' '}
                    / {formatBytes(user?.storageLimitBytes || 50 * 1024 * 1024 * 1024)}
                  </span>
                </div>
                {(() => {
                  const limit = user?.storageLimitBytes || 50 * 1024 * 1024 * 1024;
                  const pct = Math.min(100, Math.round(((user?.storageUsedBytes || 0) / limit) * 100));
                  const barColor =
                    pct >= 95 ? 'bg-rose-500' : pct >= 80 ? 'bg-amber-400' : 'bg-indigo-500';
                  return (
                    <div className="mt-2 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                      <div className={`h-full ${barColor}`} style={{ width: `${pct}%` }} />
                    </div>
                  );
                })()}
                <div className="text-xs text-slate-500 mt-1.5">
                  Up to 10 GB/file • 48h auto-retention
                </div>
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
                <div className="text-xs uppercase tracking-wider text-slate-400">
                  Uploaded Files
                </div>
                <div className="text-2xl font-semibold text-white mt-2">{fileCount}</div>
                <div className="text-xs text-slate-500 mt-1">
                  Stored in S3/MinIO object storage
                </div>
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
                <div className="text-xs uppercase tracking-wider text-slate-400">
                  Active Share Links
                </div>
                <div className="text-2xl font-semibold text-white mt-2">{shareCount}</div>
                <div className="text-xs text-slate-500 mt-1">
                  Public links with QR &amp; password options
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-6 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-medium text-white mb-1">
                  Ready to transfer files
                </h2>
                <p className="text-sm text-slate-400">
                  Upload, search, download, and manage your files directly in S3/MinIO
                  storage.
                </p>
              </div>
              <button
                onClick={() => setActiveTab('files')}
                className="shrink-0 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-sm font-medium text-white transition"
              >
                Open Files
              </button>
            </div>
          </div>
        )}

        {activeTab === 'files' && <FilesPanel onStorageChange={refreshStats} />}

        {activeTab === 'shares' && <ShareLinksPanel onLinksChange={refreshStats} />}

        {activeTab === 'compress' && (
          <CompressionPanel onJobsCompleted={refreshStats} />
        )}

        {activeTab === 'transfer' && (
          <CrossDevicePanel
            onFileReceived={refreshStats}
            onOpenFiles={() => setActiveTab('files')}
          />
        )}

        {activeTab === 'account' && (
          <div className="space-y-8">
            <div>
              <h1 className="text-2xl font-semibold text-white">Account & Sessions</h1>
              <p className="text-sm text-slate-400 mt-1">
                Update your profile details, change your password, or revoke active
                sessions.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Profile Form */}
              <form
                onSubmit={handleProfileUpdate}
                className="rounded-xl border border-slate-800 bg-slate-900/60 p-6 space-y-4"
              >
                <h2 className="text-base font-medium text-white">Profile</h2>
                {profileMsg && (
                  <div className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-3 py-2">
                    {profileMsg}
                  </div>
                )}
                {profileErr && (
                  <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2">
                    {profileErr}
                  </div>
                )}
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Full name</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Email</label>
                  <input
                    type="email"
                    disabled
                    value={user?.email || ''}
                    className="w-full rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-sm text-slate-500"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-lg bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-sm font-medium text-white transition"
                >
                  Save profile
                </button>
              </form>

              {/* Password Change Form */}
              <form
                onSubmit={handlePasswordChange}
                className="rounded-xl border border-slate-800 bg-slate-900/60 p-6 space-y-4"
              >
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-indigo-400" />
                  <h2 className="text-base font-medium text-white">Change Password</h2>
                </div>
                {pwMsg && (
                  <div className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-3 py-2">
                    {pwMsg}
                  </div>
                )}
                {pwErr && (
                  <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2">
                    {pwErr}
                  </div>
                )}
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Current password
                  </label>
                  <input
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    New password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 px-4 py-2 text-sm font-medium text-white transition"
                >
                  Update password
                </button>
              </form>
            </div>

            {/* Active Sessions */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-6">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <MonitorSmartphone className="h-4 w-4 text-indigo-400" />
                  <h2 className="text-base font-medium text-white">Active Sessions</h2>
                </div>
                <button
                  onClick={logoutAll}
                  className="text-xs text-rose-400 hover:text-rose-300 font-medium"
                >
                  Sign out all devices
                </button>
              </div>

              {sessionsLoading ? (
                <div className="text-sm text-slate-400">Loading sessions...</div>
              ) : sessions.length === 0 ? (
                <div className="text-sm text-slate-400">No active sessions found.</div>
              ) : (
                <div className="divide-y divide-slate-800">
                  {sessions.map((s) => (
                    <div
                      key={s.id}
                      className="py-3 flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm text-white truncate">
                            {s.userAgent}
                          </span>
                          {s.isCurrent && (
                            <span className="text-[10px] rounded-full bg-emerald-500/20 text-emerald-300 px-2 py-0.5">
                              Current
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          IP: {s.ipAddress || 'unknown'} • Last active:{' '}
                          {new Date(s.lastActiveAt).toLocaleString()}
                        </div>
                      </div>
                      <button
                        onClick={() => handleRevokeSession(s)}
                        className="p-2 text-slate-400 hover:text-rose-400 transition"
                        title="Revoke session"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab !== 'overview' &&
          activeTab !== 'account' &&
          activeTab !== 'files' &&
          activeTab !== 'shares' &&
          activeTab !== 'compress' &&
          activeTab !== 'transfer' && (
          <div className="rounded-xl border border-dashed border-slate-700 bg-slate-900/30 p-10 text-center">
            <h2 className="text-lg font-medium text-white">
              {navItems.find((i) => i.id === activeTab)?.label}
            </h2>
            <p className="text-sm text-slate-400 mt-2">
              Scheduled for{' '}
              {navItems.find((i) => i.id === activeTab)?.badge || 'an upcoming phase'}.
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
