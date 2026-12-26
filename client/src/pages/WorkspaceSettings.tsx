import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Globe2,
  KeyRound,
  LoaderCircle,
  Plus,
  Printer,
  RefreshCw,
  Send,
  Shield,
  Trash2,
  Users,
  Webhook
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  acceptInvitation,
  createApiKey,
  createWorkspaceWebhook,
  deleteWorkspaceWebhook,
  getApiKeys,
  getSloReport,
  getWebhookDeliveries,
  getWorkspace,
  getWorkspaces,
  inviteMember,
  removeMember,
  revokeApiKey,
  testWorkspaceWebhook,
  updateMemberRole,
  updateWorkspace
} from '../api/workspace.api';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/components/ui/table';
import type {
  ApiKeyScope,
  AssignableWorkspaceRole,
  CreatedWorkspaceApiKey,
  SloRange,
  SloReport,
  WebhookDelivery,
  WebhookEvent,
  WorkspaceApiKey,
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
  'ssl.expiring',
  'heartbeat.missed',
  'heartbeat.recovered'
];
const apiKeyScopeOptions: { value: ApiKeyScope; label: string }[] = [
  { value: 'monitors:read', label: 'Read monitors and status data' },
  { value: 'monitors:write', label: 'Create, update, and pause monitors' },
  { value: 'incidents:write', label: 'Acknowledge, resolve, and annotate incidents' },
  { value: 'heartbeats:write', label: 'Manage and update heartbeat checks' }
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

interface ApiKeyFormState {
  name: string;
  scopes: ApiKeyScope[];
}

const selectClassName =
  'flex h-9 w-full rounded-[var(--radius)] border border-input bg-card px-3 py-1 text-sm text-foreground transition-colors focus-visible:border-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50';

function isManagerRole(role: WorkspaceDetails['currentRole']): boolean {
  return role === 'owner' || role === 'admin';
}

function formatDateTime(value: string | null | undefined, fallback = 'Never'): string {
  if (!value) return fallback;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return fallback;
  return new Date(ms).toLocaleString();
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
  const [expandedWebhookId, setExpandedWebhookId] = useState<string | null>(null);
  const [deliveriesByWebhook, setDeliveriesByWebhook] = useState<Record<string, WebhookDelivery[]>>(
    {}
  );
  const [deliveryLoadingByWebhook, setDeliveryLoadingByWebhook] = useState<Record<string, boolean>>(
    {}
  );
  const [deliveryErrorByWebhook, setDeliveryErrorByWebhook] = useState<Record<string, string>>({});
  const [testingWebhookId, setTestingWebhookId] = useState<string | null>(null);
  const [apiKeys, setApiKeys] = useState<WorkspaceApiKey[]>([]);
  const [loadingApiKeys, setLoadingApiKeys] = useState(false);
  const [apiKeysError, setApiKeysError] = useState('');
  const [apiKeyForm, setApiKeyForm] = useState<ApiKeyFormState>({
    name: '',
    scopes: ['monitors:read']
  });
  const [creatingApiKey, setCreatingApiKey] = useState(false);
  const [revokingKeyId, setRevokingKeyId] = useState<string | null>(null);
  const [createdApiKey, setCreatedApiKey] = useState<CreatedWorkspaceApiKey | null>(null);
  const [printedAt, setPrintedAt] = useState<string>(() => new Date().toLocaleString());
  const [loadingWorkspace, setLoadingWorkspace] = useState(true);
  const [loadingSlo, setLoadingSlo] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const workspaceControllerRef = useRef<AbortController | null>(null);
  const sloControllerRef = useRef<AbortController | null>(null);
  const apiKeysControllerRef = useRef<AbortController | null>(null);
  const deliveryControllersRef = useRef<Record<string, AbortController>>({});

  const loadApiKeys = useCallback(async () => {
    apiKeysControllerRef.current?.abort();
    const controller = new AbortController();
    apiKeysControllerRef.current = controller;
    setLoadingApiKeys(true);
    setApiKeysError('');
    try {
      const keys = await getApiKeys(controller.signal);
      if (controller.signal.aborted) return;
      setApiKeys(keys);
    } catch (err) {
      if (isCanceledError(err) || controller.signal.aborted) return;
      setApiKeysError(getErrorMessage(err, 'Unable to load API keys.'));
    } finally {
      if (apiKeysControllerRef.current === controller) {
        apiKeysControllerRef.current = null;
        if (!controller.signal.aborted) {
          setLoadingApiKeys(false);
        }
      }
    }
  }, []);

  const loadWebhookDeliveries = useCallback(async (webhookId: string) => {
    deliveryControllersRef.current[webhookId]?.abort();
    const controller = new AbortController();
    deliveryControllersRef.current[webhookId] = controller;
    setDeliveryLoadingByWebhook((prev) => ({ ...prev, [webhookId]: true }));
    setDeliveryErrorByWebhook((prev) => {
      if (!(webhookId in prev)) return prev;
      const next = { ...prev };
      delete next[webhookId];
      return next;
    });
    try {
      const deliveries = await getWebhookDeliveries(webhookId, controller.signal);
      if (controller.signal.aborted) return;
      setDeliveriesByWebhook((prev) => ({ ...prev, [webhookId]: deliveries }));
    } catch (err) {
      if (isCanceledError(err) || controller.signal.aborted) return;
      setDeliveryErrorByWebhook((prev) => ({
        ...prev,
        [webhookId]: getErrorMessage(err, 'Unable to load webhook deliveries.')
      }));
    } finally {
      if (deliveryControllersRef.current[webhookId] === controller) {
        delete deliveryControllersRef.current[webhookId];
        if (!controller.signal.aborted) {
          setDeliveryLoadingByWebhook((prev) => ({ ...prev, [webhookId]: false }));
        }
      }
    }
  }, []);

  const loadWorkspace = useCallback(async () => {
    workspaceControllerRef.current?.abort();
    apiKeysControllerRef.current?.abort();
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
      if (isManagerRole(details.currentRole)) {
        await loadApiKeys();
      } else {
        setApiKeys([]);
        setApiKeysError('');
        setLoadingApiKeys(false);
        setCreatedApiKey(null);
      }
    } catch (err) {
      if (isCanceledError(err) || controller.signal.aborted) return;
      setError(getErrorMessage(err, 'Unable to load workspace settings.'));
    } finally {
      if (workspaceControllerRef.current === controller) {
        workspaceControllerRef.current = null;
        setLoadingWorkspace(false);
      }
    }
  }, [loadApiKeys]);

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
    setCreatedApiKey(null);
    setApiKeys([]);
    setApiKeysError('');
    setExpandedWebhookId(null);
    setDeliveriesByWebhook({});
    setDeliveryLoadingByWebhook({});
    setDeliveryErrorByWebhook({});
    setTestingWebhookId(null);
    setNotice('');
    setError('');
    void loadWorkspace();
    return () => {
      workspaceControllerRef.current?.abort();
      apiKeysControllerRef.current?.abort();
      for (const controller of Object.values(deliveryControllersRef.current)) {
        controller.abort();
      }
      deliveryControllersRef.current = {};
    };
  }, [loadWorkspace, workspaceId]);

  useEffect(() => {
    return () => {
      setCreatedApiKey(null);
    };
  }, []);

  useEffect(() => {
    const handleBeforePrint = () => {
      setPrintedAt(new Date().toLocaleString());
    };
    window.addEventListener('beforeprint', handleBeforePrint);
    return () => {
      window.removeEventListener('beforeprint', handleBeforePrint);
    };
  }, []);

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
      deliveryControllersRef.current[item._id]?.abort();
      delete deliveryControllersRef.current[item._id];
      setExpandedWebhookId((current) => (current === item._id ? null : current));
      setDeliveriesByWebhook((prev) => {
        if (!(item._id in prev)) return prev;
        const next = { ...prev };
        delete next[item._id];
        return next;
      });
      setDeliveryErrorByWebhook((prev) => {
        if (!(item._id in prev)) return prev;
        const next = { ...prev };
        delete next[item._id];
        return next;
      });
      await loadWorkspace();
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to delete webhook.'));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleDeliveries = (webhookId: string) => {
    if (expandedWebhookId === webhookId) {
      setExpandedWebhookId(null);
      return;
    }
    setExpandedWebhookId(webhookId);
    void loadWebhookDeliveries(webhookId);
  };

  const handleTestWebhook = async (item: WorkspaceWebhook) => {
    setTestingWebhookId(item._id);
    setError('');
    setNotice('');
    try {
      const delivery = await testWorkspaceWebhook(item._id);
      if (delivery.success) {
        setNotice(
          `Test webhook “${item.name}” delivered (HTTP ${delivery.statusCode ?? 'OK'} · ${delivery.durationMs} ms).`
        );
      } else {
        const failureDetail = delivery.statusCode
          ? `HTTP ${delivery.statusCode}`
          : delivery.errorCode || 'delivery error';
        setError(
          `Test webhook “${item.name}” failed (${failureDetail} · ${delivery.durationMs} ms).`
        );
      }
      setExpandedWebhookId(item._id);
      await loadWebhookDeliveries(item._id);
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to send test webhook.'));
    } finally {
      setTestingWebhookId((current) => (current === item._id ? null : current));
    }
  };

  const handleCreateApiKey = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedName = apiKeyForm.name.trim();
    if (!trimmedName) {
      setApiKeysError('API key name is required.');
      return;
    }
    if (apiKeyForm.scopes.length === 0) {
      setApiKeysError('Select at least one scope.');
      return;
    }
    setCreatingApiKey(true);
    setApiKeysError('');
    setError('');
    setNotice('');
    try {
      const created = await createApiKey({ name: trimmedName, scopes: apiKeyForm.scopes });
      setCreatedApiKey(created);
      setApiKeyForm({ name: '', scopes: ['monitors:read'] });
      setNotice(`API key “${created.name}” created. Copy it now; it will not be shown again.`);
      await loadApiKeys();
    } catch (err) {
      setApiKeysError(getErrorMessage(err, 'Unable to create API key.'));
    } finally {
      setCreatingApiKey(false);
    }
  };

  const handleRevokeApiKey = async (item: WorkspaceApiKey) => {
    if (
      !window.confirm(`Revoke API key "${item.name}" (${item.keyPrefix}…)? This cannot be undone.`)
    ) {
      return;
    }
    setRevokingKeyId(item._id);
    setApiKeysError('');
    setError('');
    setNotice('');
    try {
      await revokeApiKey(item._id);
      setCreatedApiKey((current) => (current?._id === item._id ? null : current));
      setNotice(`API key “${item.name}” revoked.`);
      await loadApiKeys();
    } catch (err) {
      setApiKeysError(getErrorMessage(err, 'Unable to revoke API key.'));
    } finally {
      setRevokingKeyId((current) => (current === item._id ? null : current));
    }
  };

  const handlePrintReport = () => {
    setPrintedAt(new Date().toLocaleString());
    window.requestAnimationFrame(() => {
      window.print();
    });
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
  const isOwner = workspace?.currentRole === 'owner';
  const canManage = workspace ? isManagerRole(workspace.currentRole) : false;
  const assignableRoles: AssignableWorkspaceRole[] = isOwner
    ? roleOptions
    : roleOptions.filter((role) => role !== 'admin');
  const rangeLabel = range === '7d' ? 'Last 7 days' : 'Last 30 days';

  if (loadingWorkspace && !workspace) {
    return (
      <div className="grid min-h-[60vh] place-items-center text-muted-foreground">
        <LoaderCircle
          className="h-6 w-6 animate-spin text-muted-foreground"
          aria-label="Loading workspace"
        />
      </div>
    );
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <header>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="editorial-kicker">
              <span className="print:hidden">Administration</span>
              <span className="hidden print:inline">Service-Level Agreement Report</span>
            </p>
            <h1 className="mt-1 font-serif text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
              <span className="print:hidden">Workspace settings</span>
              <span className="hidden print:inline">
                {workspace?.workspace.name || 'Workspace'} — SLA Report
              </span>
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-muted-foreground print:hidden">
              Manage your team, service objectives, escalation policy, signed webhooks and API keys.
            </p>
            <p className="mt-1.5 hidden text-xs tabular-nums text-muted-foreground print:block">
              Reporting period: {rangeLabel} · Generated {printedAt}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="no-print"
            onClick={() => void refreshAll()}
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
          </Button>
        </div>
        <div className="editorial-rule-double mt-5" />
      </header>

      <div className="mt-6 space-y-6">
        {error && (
          <Alert variant="destructive" className="no-print">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {notice && (
          <Alert
            variant="success"
            role="status"
            className="no-print flex items-center justify-between gap-3"
          >
            <AlertDescription>{notice}</AlertDescription>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="shrink-0 text-success hover:bg-success/10 hover:text-success"
              onClick={() => setNotice('')}
            >
              Dismiss
            </Button>
          </Alert>
        )}

        <section className="no-print">
          <Card>
            <CardHeader className="border-b border-border py-4">
              <div className="flex items-center gap-2">
                <Building2 size={16} className="text-muted-foreground" />
                <CardTitle>Active workspace</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="grid gap-4 pt-5 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="active-workspace-select">Switch workspace</Label>
                <select
                  id="active-workspace-select"
                  className={selectClassName}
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
              <div className="flex items-end gap-2 pb-1 text-xs text-muted-foreground">
                <span>Current role</span>
                <Badge variant="outline">{workspace?.currentRole}</Badge>
              </div>
            </CardContent>
          </Card>
        </section>

        <section className="no-print">
          <Card>
            <CardHeader className="border-b border-border py-4">
              <div className="flex items-center gap-2">
                <Shield size={16} className="text-muted-foreground" />
                <CardTitle>Workspace policy</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="pt-5">
              <form
                className="grid gap-4 sm:grid-cols-3"
                onSubmit={(event) => void saveSettings(event)}
              >
                <div className="space-y-1.5">
                  <Label htmlFor="workspace-name">Workspace name</Label>
                  <Input
                    id="workspace-name"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    maxLength={100}
                    disabled={!canManage}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="slo-target">SLO target (%)</Label>
                  <Input
                    id="slo-target"
                    type="number"
                    min="90"
                    max="100"
                    step="0.01"
                    value={form.sloTargetPercentage}
                    onChange={(e) => setForm({ ...form, sloTargetPercentage: e.target.value })}
                    disabled={!canManage}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="escalation-minutes">Escalate after (minutes)</Label>
                  <Input
                    id="escalation-minutes"
                    type="number"
                    min="5"
                    max="1440"
                    value={form.escalationMinutes}
                    onChange={(e) => setForm({ ...form, escalationMinutes: e.target.value })}
                    disabled={!canManage}
                  />
                </div>
                {canManage && (
                  <div className="sm:col-span-3">
                    <Button type="submit" disabled={saving}>
                      Save workspace policy
                    </Button>
                  </div>
                )}
              </form>
            </CardContent>
          </Card>
        </section>

        <section>
          <Card className="print-card">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0 border-b border-border py-4">
              <div>
                <div className="flex items-center gap-2">
                  <Globe2 size={16} className="text-muted-foreground print:hidden" />
                  <CardTitle>SLO and error budget</CardTitle>
                </div>
                <p className="mt-1 hidden text-xs tabular-nums text-muted-foreground print:block">
                  {rangeLabel} · {slo?.totalChecks ?? 0} checks · {slo?.failedChecks ?? 0} failed ·{' '}
                  {slo?.allowedFailedChecks ?? 0} allowed failures · Prepared {printedAt}
                </p>
              </div>
              <div className="no-print flex items-center gap-2">
                {loadingSlo && (
                  <LoaderCircle size={15} className="animate-spin text-muted-foreground" />
                )}
                <select
                  aria-label="SLO range"
                  className={`${selectClassName} w-auto min-w-36`}
                  value={range}
                  onChange={(e) => setRange(e.target.value as SloRange)}
                >
                  <option value="7d">Last 7 days</option>
                  <option value="30d">Last 30 days</option>
                </select>
                <Button type="button" variant="outline" size="sm" onClick={handlePrintReport}>
                  <Printer size={14} /> Print SLA Report
                </Button>
              </div>
            </CardHeader>
            <CardContent className="pt-5">
              <div className="grid divide-y divide-border overflow-hidden rounded-[var(--radius)] border border-border bg-background/50 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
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
              {(slo?.monitors || []).length > 0 && (
                <div className="mt-5 divide-y divide-border border-t border-border">
                  {(slo?.monitors || []).map((item) => (
                    <div key={item.monitorId} className="py-3.5 text-sm">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="font-serif text-base font-medium text-foreground">
                          {item.name}
                        </span>
                        <span className="text-xs tabular-nums text-muted-foreground">
                          {item.uptimePercentage}% uptime · {item.remainingErrorBudget} checks
                          remaining
                        </span>
                      </div>
                      {item.regions.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {item.regions.map((regional) => (
                            <Badge
                              key={regional.region}
                              variant="secondary"
                              className="font-medium normal-case tracking-normal tabular-nums"
                            >
                              {regional.region}: {regional.uptimePercentage}% ·{' '}
                              {regional.remainingErrorBudget} budget
                            </Badge>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </section>

        <section className="no-print">
          <Card>
            <CardHeader className="border-b border-border py-4">
              <div className="flex items-center gap-2">
                <Users size={16} className="text-muted-foreground" />
                <CardTitle>Team members</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="pt-2">
              <div className="divide-y divide-border">
                {(workspace?.members || []).map((member) => (
                  <div
                    key={member.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3.5"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground">
                        {member.name || member.email}
                      </p>
                      <p className="text-xs text-muted-foreground">{member.email}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {member.role === 'owner' ? (
                        <Badge variant="default">Owner</Badge>
                      ) : canManage && (member.role !== 'admin' || isOwner) ? (
                        <>
                          <select
                            aria-label={`Role for ${member.name || member.email || 'member'}`}
                            className={`${selectClassName} w-auto min-w-28`}
                            value={member.role}
                            disabled={saving}
                            onChange={(e) =>
                              void handleRoleChange(
                                member.id,
                                e.target.value as AssignableWorkspaceRole
                              )
                            }
                          >
                            {assignableRoles.map((role) => (
                              <option key={role} value={role}>
                                {role.charAt(0).toUpperCase() + role.slice(1)}
                              </option>
                            ))}
                          </select>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="hover:text-destructive"
                            disabled={saving}
                            onClick={() => void handleRemoveMember(member)}
                            title="Remove member"
                            aria-label="Remove member"
                          >
                            <Trash2 size={15} />
                          </Button>
                        </>
                      ) : (
                        <Badge variant="secondary">{member.role}</Badge>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              {canManage && (
                <form
                  className="mt-4 grid gap-2.5 border-t border-border pt-4 sm:grid-cols-[1fr_140px_auto]"
                  onSubmit={(event) => void createInvite(event)}
                >
                  <Input
                    type="email"
                    required
                    aria-label="Invitation email"
                    placeholder="teammate@company.com"
                    value={invite.email}
                    onChange={(e) => setInvite({ ...invite, email: e.target.value })}
                  />
                  <select
                    aria-label="Invitation role"
                    className={selectClassName}
                    value={invite.role}
                    onChange={(e) =>
                      setInvite({ ...invite, role: e.target.value as AssignableWorkspaceRole })
                    }
                  >
                    {assignableRoles.map((role) => (
                      <option key={role} value={role}>
                        {role}
                      </option>
                    ))}
                  </select>
                  <Button type="submit" disabled={saving}>
                    <Plus size={15} /> Invite member
                  </Button>
                </form>
              )}
              {inviteToken && (
                <Alert
                  variant="warning"
                  role="region"
                  aria-label="One-time invitation token"
                  className="mt-4"
                >
                  <AlertTitle>
                    One-time invitation token · expires in 7 days · share only with the invited
                    person
                  </AlertTitle>
                  <AlertDescription className="flex flex-wrap items-center gap-2">
                    <code className="min-w-0 flex-1 break-all rounded-[var(--radius)] border border-warning/30 bg-card px-3 py-2 font-mono text-xs text-foreground">
                      {inviteToken}
                    </code>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="shrink-0"
                      onClick={() => void copy(inviteToken)}
                    >
                      <Copy size={14} /> Copy
                    </Button>
                  </AlertDescription>
                </Alert>
              )}
              <form
                className="mt-4 grid gap-2.5 border-t border-border pt-4 sm:grid-cols-[1fr_auto]"
                onSubmit={(event) => void acceptInvite(event)}
              >
                <Input
                  aria-label="Invitation token"
                  placeholder="Paste an invitation token to join another workspace"
                  value={acceptToken}
                  onChange={(e) => setAcceptToken(e.target.value)}
                />
                <Button type="submit" variant="outline" disabled={saving || !acceptToken.trim()}>
                  <Check size={15} /> Accept invitation
                </Button>
              </form>
            </CardContent>
          </Card>
        </section>

        <section className="no-print">
          <Card>
            <CardHeader className="border-b border-border py-4">
              <div className="flex items-center gap-2">
                <Webhook size={16} className="text-muted-foreground" />
                <CardTitle>Signed webhooks</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="pt-2">
              {(workspace?.webhooks || []).length > 0 && (
                <div className="divide-y divide-border">
                  {(workspace?.webhooks || []).map((item) => {
                    const isExpanded = expandedWebhookId === item._id;
                    const isTesting = testingWebhookId === item._id;
                    const isLoadingDeliveries = Boolean(deliveryLoadingByWebhook[item._id]);
                    const deliveryError = deliveryErrorByWebhook[item._id];
                    const deliveries = deliveriesByWebhook[item._id] ?? [];

                    return (
                      <div key={item._id} className="py-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-foreground">{item.name}</p>
                            <p className="mt-0.5 max-w-xl truncate text-xs text-muted-foreground">
                              {item.url}
                            </p>
                            <div className="mt-1.5 flex flex-wrap gap-1.5">
                              {item.events.map((evt) => (
                                <Badge
                                  key={evt}
                                  variant="secondary"
                                  className="font-mono text-[10px] font-medium normal-case tracking-normal"
                                >
                                  {evt}
                                </Badge>
                              ))}
                            </div>
                          </div>
                          {canManage && (
                            <div className="no-print flex shrink-0 flex-wrap items-center gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={saving || isTesting}
                                onClick={() => void handleTestWebhook(item)}
                              >
                                {isTesting ? (
                                  <LoaderCircle size={13} className="animate-spin" />
                                ) : (
                                  <Send size={13} />
                                )}
                                Test
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                aria-expanded={isExpanded}
                                onClick={() => handleToggleDeliveries(item._id)}
                              >
                                {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                                Delivery log
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="hover:text-destructive"
                                disabled={saving}
                                onClick={() => void handleDeleteWebhook(item)}
                                title="Delete webhook"
                                aria-label="Delete webhook"
                              >
                                <Trash2 size={15} />
                              </Button>
                            </div>
                          )}
                        </div>

                        {canManage && isExpanded && (
                          <div className="mt-3 overflow-hidden rounded-[var(--radius)] border border-border bg-background/60">
                            <div className="flex items-center justify-between border-b border-border px-4 py-2">
                              <p className="editorial-kicker text-[10px]">Recent deliveries</p>
                              {isLoadingDeliveries && (
                                <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
                                  <LoaderCircle size={12} className="animate-spin" /> Loading…
                                </span>
                              )}
                            </div>
                            {deliveryError ? (
                              <p className="px-4 py-3 text-xs text-destructive">{deliveryError}</p>
                            ) : isLoadingDeliveries && deliveries.length === 0 ? (
                              <p className="px-4 py-3 text-xs text-muted-foreground">
                                Loading delivery log…
                              </p>
                            ) : deliveries.length === 0 ? (
                              <p className="px-4 py-3 text-xs text-muted-foreground">
                                No deliveries recorded yet. Click Test to send a sample event.
                              </p>
                            ) : (
                              <Table>
                                <TableHeader>
                                  <TableRow className="hover:bg-transparent">
                                    <TableHead className="h-9 px-3">Event</TableHead>
                                    <TableHead className="h-9 px-3">Status</TableHead>
                                    <TableHead className="h-9 px-3">Duration</TableHead>
                                    <TableHead className="h-9 px-3">Signature</TableHead>
                                    <TableHead className="h-9 px-3">Type</TableHead>
                                    <TableHead className="h-9 px-3">Delivered At</TableHead>
                                  </TableRow>
                                </TableHeader>
                                <TableBody>
                                  {deliveries.map((delivery) => (
                                    <TableRow key={delivery._id}>
                                      <TableCell className="px-3 py-2 font-mono text-xs text-foreground">
                                        {delivery.event}
                                      </TableCell>
                                      <TableCell className="px-3 py-2">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          <Badge
                                            variant={delivery.success ? 'success' : 'destructive'}
                                            className="normal-case tracking-normal tabular-nums"
                                          >
                                            {delivery.success ? 'OK' : 'Failed'}
                                            {delivery.statusCode !== null
                                              ? ` · ${delivery.statusCode}`
                                              : ''}
                                          </Badge>
                                          {!delivery.success && delivery.errorCode && (
                                            <span className="font-mono text-[10px] text-destructive">
                                              {delivery.errorCode}
                                            </span>
                                          )}
                                        </div>
                                      </TableCell>
                                      <TableCell className="whitespace-nowrap px-3 py-2 text-xs tabular-nums text-muted-foreground">
                                        {delivery.durationMs} ms
                                      </TableCell>
                                      <TableCell className="whitespace-nowrap px-3 py-2 font-mono text-[11px] text-muted-foreground">
                                        {delivery.signaturePrefix || '—'}
                                      </TableCell>
                                      <TableCell className="px-3 py-2">
                                        <Badge variant={delivery.isTest ? 'outline' : 'secondary'}>
                                          {delivery.isTest ? 'Test' : 'Live'}
                                        </Badge>
                                      </TableCell>
                                      <TableCell className="whitespace-nowrap px-3 py-2 text-xs tabular-nums text-muted-foreground">
                                        {formatDateTime(delivery.deliveredAt, '—')}
                                      </TableCell>
                                    </TableRow>
                                  ))}
                                </TableBody>
                              </Table>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              {canManage && (
                <form
                  className="mt-4 space-y-4 border-t border-border pt-4"
                  onSubmit={(event) => void addWebhook(event)}
                >
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="webhook-name">Webhook name</Label>
                      <Input
                        id="webhook-name"
                        required
                        placeholder="Webhook name"
                        value={webhook.name}
                        onChange={(e) => setWebhook({ ...webhook, name: e.target.value })}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="webhook-url">Endpoint URL</Label>
                      <Input
                        id="webhook-url"
                        type="url"
                        required
                        placeholder="https://hooks.example.com/pulsewatch"
                        value={webhook.url}
                        onChange={(e) => setWebhook({ ...webhook, url: e.target.value })}
                      />
                    </div>
                  </div>
                  <div>
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                      Subscribed events
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {webhookEvents.map((event) => (
                        <label
                          key={event}
                          className="flex cursor-pointer items-center gap-2 text-xs text-foreground"
                        >
                          <input
                            type="checkbox"
                            className="h-4 w-4 accent-primary"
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
                          <span className="font-mono text-[11px]">{event}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                  <Button type="submit" disabled={saving || !webhook.events.length}>
                    <Plus size={15} /> Add signed webhook
                  </Button>
                </form>
              )}
              {createdSecret && (
                <Alert
                  variant="warning"
                  role="region"
                  aria-label="Webhook signing secret"
                  className="mt-4"
                >
                  <AlertTitle>Webhook signing secret · shown only once</AlertTitle>
                  <AlertDescription className="flex flex-wrap items-center gap-2">
                    <code className="min-w-0 flex-1 break-all rounded-[var(--radius)] border border-warning/30 bg-card px-3 py-2 font-mono text-xs text-foreground">
                      {createdSecret}
                    </code>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="shrink-0"
                      onClick={() => void copy(createdSecret)}
                    >
                      <KeyRound size={14} /> Copy
                    </Button>
                  </AlertDescription>
                </Alert>
              )}
            </CardContent>
          </Card>
        </section>

        {canManage && (
          <section className="no-print">
            <Card>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0 border-b border-border py-4">
                <div className="flex items-center gap-2">
                  <KeyRound size={16} className="text-muted-foreground" />
                  <CardTitle>Scoped API keys</CardTitle>
                </div>
                {loadingApiKeys && (
                  <LoaderCircle size={15} className="animate-spin text-muted-foreground" />
                )}
              </CardHeader>
              <CardContent className="space-y-5 pt-5">
                {apiKeysError && (
                  <Alert variant="destructive">
                    <AlertDescription>{apiKeysError}</AlertDescription>
                  </Alert>
                )}

                {createdApiKey && (
                  <Alert variant="warning" role="region" aria-label="One-time API key">
                    <div className="mb-1.5 flex items-start justify-between gap-3">
                      <AlertTitle className="mb-0">
                        One-time API key for “{createdApiKey.name}” · shown only once
                      </AlertTitle>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 shrink-0 px-2 text-warning hover:bg-warning/10 hover:text-warning"
                        onClick={() => setCreatedApiKey(null)}
                      >
                        Dismiss
                      </Button>
                    </div>
                    <AlertDescription className="space-y-2">
                      <p className="text-xs">
                        Store this key securely now. It is hashed at rest and will not be shown
                        again after you dismiss this notice or leave the page.
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <code className="min-w-0 flex-1 break-all rounded-[var(--radius)] border border-warning/30 bg-card px-3 py-2 font-mono text-xs text-foreground">
                          {createdApiKey.key}
                        </code>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="shrink-0"
                          onClick={() => void copy(createdApiKey.key)}
                        >
                          <Copy size={14} /> Copy
                        </Button>
                      </div>
                    </AlertDescription>
                  </Alert>
                )}

                {loadingApiKeys && apiKeys.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Loading API keys…</p>
                ) : apiKeys.length === 0 ? (
                  <p className="rounded-[var(--radius)] border border-dashed border-border px-4 py-6 text-center text-xs text-muted-foreground">
                    No API keys created yet.
                  </p>
                ) : (
                  <div className="overflow-hidden rounded-[var(--radius)] border border-border">
                    <Table>
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <TableHead>Name</TableHead>
                          <TableHead>Prefix</TableHead>
                          <TableHead>Scopes</TableHead>
                          <TableHead>Last used</TableHead>
                          <TableHead>Created</TableHead>
                          <TableHead className="no-print text-right">Action</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {apiKeys.map((apiKey) => (
                          <TableRow key={apiKey._id}>
                            <TableCell className="text-sm font-medium text-foreground">
                              {apiKey.name}
                            </TableCell>
                            <TableCell className="whitespace-nowrap font-mono text-xs text-muted-foreground">
                              {apiKey.keyPrefix}…
                            </TableCell>
                            <TableCell>
                              <div className="flex flex-wrap gap-1.5">
                                {apiKey.scopes.map((scope) => (
                                  <Badge
                                    key={scope}
                                    variant="secondary"
                                    className="font-mono text-[10px] font-medium normal-case tracking-normal"
                                  >
                                    {scope}
                                  </Badge>
                                ))}
                              </div>
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-xs tabular-nums text-muted-foreground">
                              {formatDateTime(apiKey.lastUsedAt, 'Never')}
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-xs tabular-nums text-muted-foreground">
                              {formatDateTime(apiKey.createdAt, '—')}
                            </TableCell>
                            <TableCell className="no-print text-right">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="hover:text-destructive"
                                disabled={revokingKeyId === apiKey._id}
                                onClick={() => void handleRevokeApiKey(apiKey)}
                              >
                                <Trash2 size={14} />
                                {revokingKeyId === apiKey._id ? 'Revoking…' : 'Revoke'}
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}

                <form
                  className="no-print space-y-4 border-t border-border pt-4"
                  onSubmit={(event) => void handleCreateApiKey(event)}
                >
                  <div className="space-y-1.5">
                    <Label htmlFor="api-key-name">Create API key</Label>
                    <Input
                      id="api-key-name"
                      required
                      minLength={2}
                      maxLength={80}
                      placeholder="e.g. CI deployment monitor sync"
                      value={apiKeyForm.name}
                      onChange={(e) => setApiKeyForm({ ...apiKeyForm, name: e.target.value })}
                    />
                  </div>
                  <div>
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                      Scopes
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {apiKeyScopeOptions.map((option) => (
                        <label
                          key={option.value}
                          className="flex cursor-pointer items-start gap-2 rounded-[var(--radius)] border border-border/70 bg-background/50 px-3 py-2 text-xs text-foreground"
                        >
                          <input
                            type="checkbox"
                            className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
                            checked={apiKeyForm.scopes.includes(option.value)}
                            onChange={(e) =>
                              setApiKeyForm((current) => ({
                                ...current,
                                scopes: e.target.checked
                                  ? [...current.scopes, option.value]
                                  : current.scopes.filter((scope) => scope !== option.value)
                              }))
                            }
                          />
                          <span className="min-w-0">
                            <span className="block font-mono text-[11px] font-medium">
                              {option.value}
                            </span>
                            <span className="block text-[11px] text-muted-foreground">
                              {option.label}
                            </span>
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                  <Button
                    type="submit"
                    disabled={
                      creatingApiKey || !apiKeyForm.name.trim() || apiKeyForm.scopes.length === 0
                    }
                  >
                    <Plus size={15} />
                    {creatingApiKey ? 'Creating…' : 'Create API key'}
                  </Button>
                </form>
              </CardContent>
            </Card>
          </section>
        )}

        <p className="no-print border-t border-border pb-6 pt-4 text-center text-xs text-muted-foreground">
          Webhook payload signature: HMAC-SHA256 over timestamp + JSON body. Reject stale timestamps
          and compare signatures in constant time.
        </p>
      </div>
    </main>
  );
}

function SloMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="p-4 sm:p-5">
      <p className="editorial-kicker text-[10px]">{label}</p>
      <p className="mt-2 font-serif text-2xl font-semibold tabular-nums text-foreground">{value}</p>
    </div>
  );
}
