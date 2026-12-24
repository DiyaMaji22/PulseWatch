import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Building2,
  Check,
  Copy,
  Globe2,
  KeyRound,
  LoaderCircle,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
  Users,
  Webhook
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  acceptInvitation,
  createWorkspaceWebhook,
  deleteWorkspaceWebhook,
  getSloReport,
  getWorkspace,
  getWorkspaces,
  inviteMember,
  removeMember,
  updateMemberRole,
  updateWorkspace
} from '../api/workspace.api';
import type {
  AssignableWorkspaceRole,
  SloRange,
  SloReport,
  WebhookEvent,
  WorkspaceDetails,
  WorkspaceMember,
  WorkspaceMembership,
  WorkspaceWebhook
} from '../types';
import { getErrorMessage, isCanceledError } from '../utils/getErrorMessage';

const roleOptions: AssignableWorkspaceRole[] = ['admin', 'member', 'viewer'];
const webhookEvents: WebhookEvent[] = [
  'incident.opened',
  'incident.acknowledged',
  'incident.escalated',
  'incident.resolved',
  'ssl.expiring'
];

interface PolicyFormState {
  name: string;
  sloTargetPercentage: string;
  escalationMinutes: string;
}

interface InviteFormState {
  email: string;
  role: AssignableWorkspaceRole;
}

interface WebhookFormState {
  name: string;
  url: string;
  events: WebhookEvent[];
}

export default function WorkspaceSettings() {
  const { workspaceId, switchWorkspace } = useAuth();
  const [workspace, setWorkspace] = useState<WorkspaceDetails | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceMembership[]>([]);
  const [slo, setSlo] = useState<SloReport | null>(null);
  const [range, setRange] = useState<SloRange>('30d');
  const [form, setForm] = useState<PolicyFormState>({
    name: '',
    sloTargetPercentage: '99.9',
    escalationMinutes: '30'
  });
  const [invite, setInvite] = useState<InviteFormState>({ email: '', role: 'member' });
  const [inviteToken, setInviteToken] = useState('');
  const [acceptToken, setAcceptToken] = useState('');
  const [webhook, setWebhook] = useState<WebhookFormState>({
    name: '',
    url: '',
    events: ['incident.opened', 'incident.resolved']
  });
  const [createdSecret, setCreatedSecret] = useState('');
  const [loadingWorkspace, setLoadingWorkspace] = useState(true);
  const [loadingSlo, setLoadingSlo] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const workspaceControllerRef = useRef<AbortController | null>(null);
  const sloControllerRef = useRef<AbortController | null>(null);

  const loadWorkspace = useCallback(async () => {
    workspaceControllerRef.current?.abort();
    const controller = new AbortController();
    workspaceControllerRef.current = controller;
    setLoadingWorkspace(true);
    setError('');
    try {
      const [details, memberships] = await Promise.all([
        getWorkspace(controller.signal),
        getWorkspaces(controller.signal)
      ]);
      if (controller.signal.aborted) return;
      setWorkspace(details);
      setWorkspaces(memberships);
      setForm({
        name: details.workspace.name,
        sloTargetPercentage: String(details.workspace.settings?.sloTargetPercentage ?? 99.9),
        escalationMinutes: String(details.workspace.settings?.escalationMinutes ?? 30)
      });
    } catch (err) {
      if (isCanceledError(err) || controller.signal.aborted) return;
      setError(getErrorMessage(err, 'Unable to load workspace settings.'));
    } finally {
      if (workspaceControllerRef.current === controller) {
        workspaceControllerRef.current = null;
        setLoadingWorkspace(false);
      }
    }
  }, []);

  const loadSlo = useCallback(async () => {
    sloControllerRef.current?.abort();
    const controller = new AbortController();
    sloControllerRef.current = controller;
    setLoadingSlo(true);
    try {
      const report = await getSloReport(range, controller.signal);
      if (controller.signal.aborted) return;
      setSlo(report);
    } catch (err) {
      if (isCanceledError(err) || controller.signal.aborted) return;
      setError(getErrorMessage(err, 'Unable to load SLO report.'));
    } finally {
      if (sloControllerRef.current === controller) {
        sloControllerRef.current = null;
        setLoadingSlo(false);
      }
    }
  }, [range]);

  const refreshAll = useCallback(async () => {
    await Promise.all([loadWorkspace(), loadSlo()]);
  }, [loadWorkspace, loadSlo]);

  useEffect(() => {
    setInviteToken('');
    setCreatedSecret('');
    setNotice('');
    setError('');
    void loadWorkspace();
    return () => {
      workspaceControllerRef.current?.abort();
    };
  }, [loadWorkspace, workspaceId]);

  useEffect(() => {
    void loadSlo();
    return () => {
      sloControllerRef.current?.abort();
    };
  }, [loadSlo, workspaceId]);

  const saveSettings = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await updateWorkspace({
        name: form.name,
        sloTargetPercentage: Number(form.sloTargetPercentage),
        escalationMinutes: Number(form.escalationMinutes)
      });
      setNotice('Workspace settings saved.');
      await refreshAll();
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to save settings.'));
    } finally {
      setSaving(false);
    }
  };

  const createInvite = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const result = await inviteMember(invite);
      setInviteToken(result.invitationToken);
      setInvite({ email: '', role: 'member' });
      setNotice(`Invitation created for ${result.email}. Copy the token and share it securely.`);
      await loadWorkspace();
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to create invitation.'));
    } finally {
      setSaving(false);
    }
  };

  const acceptInvite = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const result = await acceptInvitation(acceptToken.trim());
      switchWorkspace(result.workspaceId);
      setAcceptToken('');
      setNotice('Invitation accepted. Switched to the invited workspace.');
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to accept invitation.'));
    } finally {
      setSaving(false);
    }
  };

  const addWebhook = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const result = await createWorkspaceWebhook(webhook);
      setCreatedSecret(result.signingSecret);
      setWebhook({ name: '', url: '', events: ['incident.opened', 'incident.resolved'] });
      setNotice('Webhook created. Copy its signing secret now; it will not be shown again.');
      await loadWorkspace();
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to create webhook.'));
    } finally {
      setSaving(false);
    }
  };

  const handleRoleChange = async (memberId: string, role: AssignableWorkspaceRole) => {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await updateMemberRole(memberId, role);
      await loadWorkspace();
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to update role.'));
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveMember = async (member: WorkspaceMember) => {
    const label = member.name || member.email || 'this member';
    if (!window.confirm(`Remove ${label} from this workspace?`)) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await removeMember(member.id);
      await loadWorkspace();
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to remove member.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteWebhook = async (item: WorkspaceWebhook) => {
    if (!window.confirm(`Delete webhook "${item.name}"?`)) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await deleteWorkspaceWebhook(item._id);
      await loadWorkspace();
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to delete webhook.'));
    } finally {
      setSaving(false);
    }
  };

  const copy = async (value: string) => {
    setError('');
    setNotice('');
    if (!navigator.clipboard?.writeText) {
      setError('Clipboard access is unavailable in this browser.');
      return;
    }
    try {
      await navigator.clipboard.writeText(value);
      setNotice('Copied to clipboard.');
    } catch {
      setError('Clipboard access was blocked by the browser.');
    }
  };

  const loading = loadingWorkspace || loadingSlo;
  const canManage = workspace
    ? workspace.currentRole === 'owner' || workspace.currentRole === 'admin'
    : false;

  if (loadingWorkspace && !workspace) {
    return (
      <div className="grid min-h-screen place-items-center text-slate-500">
        <LoaderCircle className="animate-spin" />
      </div>
    );
  }

  return (
    <main className="min-h-screen">
      <header className="border-b border-slate-800 bg-ink-950/80">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <Link to="/" className="btn-ghost">
            <ArrowLeft size={16} /> Dashboard
          </Link>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => void refreshAll()}
            disabled={loading}
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>
      </header>
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[.2em] text-sky-400">
            <Building2 size={14} /> Enterprise workspace
          </div>
          <h1 className="text-3xl font-semibold text-white">Workspace settings</h1>
          <p className="mt-2 text-sm text-slate-500">
            Manage your team, service objectives, escalation policy and signed webhooks.
          </p>
        </div>
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/20 bg-rose-500/10 p-3 text-sm text-rose-300"
          >
            {error}
          </div>
        )}
        {notice && (
          <div
            role="status"
            className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-3 text-sm text-emerald-300"
          >
            {notice}
          </div>
        )}
        <section className="panel p-5">
          <div className="mb-4 flex items-center gap-2">
            <Building2 size={17} className="text-sky-300" />
            <h2 className="font-semibold text-slate-100">Active workspace</h2>
          </div>
          <div className="grid gap-3 sm:grid-cols-[1fr_1fr]">
            <div>
              <label className="mb-1 block text-xs text-slate-500">Switch workspace</label>
              <select
                className="input"
                value={workspaceId || ''}
                onChange={(event) => switchWorkspace(event.target.value)}
              >
                {workspaces.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} · {item.role}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end text-xs text-slate-500">
              Current role:{' '}
              <span className="ml-1 font-semibold uppercase text-sky-300">
                {workspace?.currentRole}
              </span>
            </div>
          </div>
        </section>
        <section className="panel p-5">
          <div className="mb-4 flex items-center gap-2">
            <Shield size={17} className="text-sky-300" />
            <h2 className="font-semibold text-slate-100">Workspace policy</h2>
          </div>
          <form
            className="grid gap-4 sm:grid-cols-3"
            onSubmit={(event) => void saveSettings(event)}
          >
            <label className="space-y-1.5">
              <span className="text-xs text-slate-400">Workspace name</span>
              <input
                className="input"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                maxLength={100}
                disabled={!canManage}
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-xs text-slate-400">SLO target (%)</span>
              <input
                className="input"
                type="number"
                min="90"
                max="100"
                step="0.01"
                value={form.sloTargetPercentage}
                onChange={(e) => setForm({ ...form, sloTargetPercentage: e.target.value })}
                disabled={!canManage}
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-xs text-slate-400">Escalate after (minutes)</span>
              <input
                className="input"
                type="number"
                min="5"
                max="1440"
                value={form.escalationMinutes}
                onChange={(e) => setForm({ ...form, escalationMinutes: e.target.value })}
                disabled={!canManage}
              />
            </label>
            {canManage && (
              <div className="sm:col-span-3">
                <button type="submit" className="btn-primary" disabled={saving}>
                  Save workspace policy
                </button>
              </div>
            )}
          </form>
        </section>
        <section className="panel p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Globe2 size={17} className="text-sky-300" />
              <h2 className="font-semibold text-slate-100">SLO and error budget</h2>
            </div>
            <div className="flex items-center gap-2">
              {loadingSlo && <LoaderCircle size={15} className="animate-spin text-slate-500" />}
              <select
                className="input max-w-36"
                value={range}
                onChange={(e) => setRange(e.target.value as SloRange)}
              >
                <option value="7d">Last 7 days</option>
                <option value="30d">Last 30 days</option>
              </select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <SloMetric label="Availability" value={`${slo?.uptimePercentage ?? 0}%`} />
            <SloMetric label="SLO target" value={`${slo?.targetPercentage ?? 99.9}%`} />
            <SloMetric
              label="Remaining error budget"
              value={`${slo?.remainingErrorBudget ?? 0} checks`}
            />
            <SloMetric
              label="Budget consumed"
              value={`${slo?.errorBudgetConsumedPercentage ?? 0}%`}
            />
          </div>
          <div className="mt-4 divide-y divide-slate-800">
            {(slo?.monitors || []).map((item) => (
              <div key={item.monitorId} className="py-3 text-sm">
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="text-slate-300">{item.name}</span>
                  <span className="text-slate-500">
                    {item.uptimePercentage}% uptime · {item.remainingErrorBudget} checks remaining
                  </span>
                </div>
                {item.regions.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {item.regions.map((regional) => (
                      <span
                        key={regional.region}
                        className="rounded-md border border-slate-800 px-2 py-1 text-[10px] text-slate-500"
                      >
                        {regional.region}: {regional.uptimePercentage}% ·{' '}
                        {regional.remainingErrorBudget} budget
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
        <section className="panel p-5">
          <div className="mb-4 flex items-center gap-2">
            <Users size={17} className="text-sky-300" />
            <h2 className="font-semibold text-slate-100">Team members</h2>
          </div>
          <div className="divide-y divide-slate-800">
            {(workspace?.members || []).map((member) => (
              <div
                key={member.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div>
                  <p className="text-sm font-medium text-slate-200">
                    {member.name || member.email}
                  </p>
                  <p className="text-xs text-slate-500">{member.email}</p>
                </div>
                <div className="flex items-center gap-2">
                  {member.role === 'owner' ? (
                    <span className="rounded-full bg-sky-500/10 px-3 py-1 text-xs text-sky-300">
                      Owner
                    </span>
                  ) : canManage ? (
                    <>
                      <select
                        className="input max-w-32"
                        value={member.role}
                        disabled={saving}
                        onChange={(e) =>
                          void handleRoleChange(
                            member.id,
                            e.target.value as AssignableWorkspaceRole
                          )
                        }
                      >
                        <option value="admin">Admin</option>
                        <option value="member">Member</option>
                        <option value="viewer">Viewer</option>
                      </select>
                      <button
                        type="button"
                        className="btn-ghost hover:text-rose-300"
                        disabled={saving}
                        onClick={() => void handleRemoveMember(member)}
                        title="Remove member"
                      >
                        <Trash2 size={15} />
                      </button>
                    </>
                  ) : (
                    <span className="text-xs uppercase text-slate-500">{member.role}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
          {canManage && (
            <form
              className="mt-4 grid gap-2 border-t border-slate-800 pt-4 sm:grid-cols-[1fr_140px_auto]"
              onSubmit={(event) => void createInvite(event)}
            >
              <input
                className="input"
                type="email"
                required
                placeholder="teammate@company.com"
                value={invite.email}
                onChange={(e) => setInvite({ ...invite, email: e.target.value })}
              />
              <select
                className="input"
                value={invite.role}
                onChange={(e) =>
                  setInvite({ ...invite, role: e.target.value as AssignableWorkspaceRole })
                }
              >
                {roleOptions.map((role) => (
                  <option key={role} value={role}>
                    {role}
                  </option>
                ))}
              </select>
              <button type="submit" className="btn-primary" disabled={saving}>
                <Plus size={15} /> Invite member
              </button>
            </form>
          )}
          {inviteToken && (
            <div className="mt-4 rounded-xl border border-amber-500/20 bg-amber-500/5 p-3">
              <p className="mb-2 text-xs text-amber-300">
                One-time invitation token · expires in 7 days · share only with the invited person
              </p>
              <div className="flex gap-2">
                <code className="min-w-0 flex-1 break-all text-xs text-slate-300">
                  {inviteToken}
                </code>
                <button
                  type="button"
                  className="btn-secondary shrink-0"
                  onClick={() => void copy(inviteToken)}
                >
                  <Copy size={14} /> Copy
                </button>
              </div>
            </div>
          )}
          <form
            className="mt-4 grid gap-2 border-t border-slate-800 pt-4 sm:grid-cols-[1fr_auto]"
            onSubmit={(event) => void acceptInvite(event)}
          >
            <input
              className="input"
              placeholder="Paste an invitation token to join another workspace"
              value={acceptToken}
              onChange={(e) => setAcceptToken(e.target.value)}
            />
            <button
              type="submit"
              className="btn-secondary"
              disabled={saving || !acceptToken.trim()}
            >
              <Check size={15} /> Accept invitation
            </button>
          </form>
        </section>
        <section className="panel p-5">
          <div className="mb-4 flex items-center gap-2">
            <Webhook size={17} className="text-sky-300" />
            <h2 className="font-semibold text-slate-100">Signed webhooks</h2>
          </div>
          <div className="mb-4 divide-y divide-slate-800">
            {(workspace?.webhooks || []).map((item) => (
              <div
                key={item._id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div>
                  <p className="text-sm font-medium text-slate-200">{item.name}</p>
                  <p className="mt-1 max-w-xl truncate text-xs text-slate-500">{item.url}</p>
                  <p className="mt-1 text-[11px] text-slate-600">{item.events.join(' · ')}</p>
                </div>
                {canManage && (
                  <button
                    type="button"
                    className="btn-ghost hover:text-rose-300"
                    disabled={saving}
                    onClick={() => void handleDeleteWebhook(item)}
                    title="Delete webhook"
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            ))}
          </div>
          {canManage && (
            <form
              className="space-y-3 border-t border-slate-800 pt-4"
              onSubmit={(event) => void addWebhook(event)}
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  className="input"
                  required
                  placeholder="Webhook name"
                  value={webhook.name}
                  onChange={(e) => setWebhook({ ...webhook, name: e.target.value })}
                />
                <input
                  className="input"
                  type="url"
                  required
                  placeholder="https://hooks.example.com/pulsewatch"
                  value={webhook.url}
                  onChange={(e) => setWebhook({ ...webhook, url: e.target.value })}
                />
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {webhookEvents.map((event) => (
                  <label key={event} className="flex items-center gap-2 text-xs text-slate-400">
                    <input
                      type="checkbox"
                      className="accent-sky-500"
                      checked={webhook.events.includes(event)}
                      onChange={(e) =>
                        setWebhook((current) => ({
                          ...current,
                          events: e.target.checked
                            ? [...current.events, event]
                            : current.events.filter((item) => item !== event)
                        }))
                      }
                    />
                    {event}
                  </label>
                ))}
              </div>
              <button
                type="submit"
                className="btn-primary"
                disabled={saving || !webhook.events.length}
              >
                <Plus size={15} /> Add signed webhook
              </button>
            </form>
          )}
          {createdSecret && (
            <div className="mt-4 rounded-xl border border-amber-500/20 bg-amber-500/5 p-3">
              <p className="mb-2 text-xs text-amber-300">
                Webhook signing secret · shown only once
              </p>
              <div className="flex gap-2">
                <code className="min-w-0 flex-1 break-all text-xs text-slate-300">
                  {createdSecret}
                </code>
                <button
                  type="button"
                  className="btn-secondary shrink-0"
                  onClick={() => void copy(createdSecret)}
                >
                  <KeyRound size={14} /> Copy
                </button>
              </div>
            </div>
          )}
        </section>
        <p className="pb-8 text-center text-xs text-slate-600">
          Webhook payload signature: HMAC-SHA256 over timestamp + JSON body. Reject stale timestamps
          and compare signatures in constant time.
        </p>
      </div>
    </main>
  );
}

function SloMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-ink-950/50 p-4">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="mt-2 text-xl font-semibold tabular-nums text-white">{value}</p>
    </div>
  );
}
