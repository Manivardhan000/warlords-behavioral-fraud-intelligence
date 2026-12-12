export type Portal = "admin" | "employee" | "manager" | "customer";

export interface Me {
  id: number;
  username: string;
  full_name: string;
  email: string;
  role: Portal;
  portal?: Portal;
  customer_profile_id?: number;
  customer_ref?: string;
}

export interface Transaction {
  id: number;
  reference: string;
  direction: "debit" | "credit";
  amount: number;
  currency: string;
  channel: string;
  status: string;
  description: string;
  counterparty_name: string;
  counterparty_account: string;
  occurred_at: string;
  device_id?: string;
  ip_address?: string;
  account_id?: number;
  risk?: {
    score: number;
    classification: string;
    network_score: number | null;
    ml_score: number | null;
    data_quality: string;
    updated_at: string;
  };
  under_review?: boolean;
  customer?: {
    id: number;
    customer_ref: string;
    name: string;
    segment?: string;
  };
  security_note?: string;
}

export interface RiskEvidence {
  id: number;
  code: string;
  label: string;
  detail: string;
  feature: string;
  raw_value: number | null;
  baseline_value: number | null;
  normalized_score: number;
  weight: number;
  contribution: number;
  severity: string;
}

export interface FeatureScore {
  key: string;
  label: string;
  raw: number;
  baseline: number;
  normalized: number;
  weight: number;
  contribution: number;
  evidence: string;
  severity: string;
}

export interface Assessment {
  id: number;
  transaction_id: number;
  risk_score: number;
  classification: string;
  ml_score: number | null;
  ml_anomaly: boolean | null;
  network_score: number;
  feature_scores: Record<string, FeatureScore>;
  weights: Record<string, number>;
  explanations: Array<{
    code: string;
    label: string;
    detail: string;
    score: number;
    weight: number;
    contribution: number;
    severity: string;
  }>;
  baseline: Record<string, unknown>;
  confidence: number;
  data_quality: string;
  evidence: RiskEvidence[];
  created_at: string;
  updated_at: string;
}

export interface AgentExecution {
  id: number;
  run_id: string;
  agent_name: string;
  sequence: number;
  status: string;
  attempt: number;
  started_at: string;
  finished_at: string | null;
  duration_ms: number;
  summary?: string;
  output?: Record<string, unknown>;
  error?: string | null;
}

export interface FraudCase {
  id: number;
  case_ref: string;
  status: string;
  priority: string;
  risk_score: number;
  assigned_to: number | null;
  resolution: string | null;
  resolution_reason: string | null;
  customer_facing_reason: string | null;
  source: string;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
  transaction_id: number;
  transaction?: Transaction;
  customer?: { id: number; customer_ref: string; name: string };
  assignee?: string | null;
}

export interface CaseDetail {
  case: FraudCase;
  assignee: { id: number; name: string } | null;
  customer: { id: number; customer_ref: string; name: string; city: string; segment: string };
  assessment: Assessment | null;
  notes: Array<{ id: number; note: string; author: string; author_role: string; created_at: string }>;
  verifications: Array<{
    id: number;
    status: string;
    method: string;
    customer_response: string | null;
    requested_at: string;
    responded_at: string | null;
  }>;
  assignments: Array<{ id: number; employee: string | null; assigned_at: string; active: boolean }>;
  agents: AgentExecution[];
  investigation: Record<string, unknown>;
  decision: Record<string, unknown>;
}

export interface GraphNode {
  id: string;
  label: string;
  kind: string;
  highlight: boolean;
  meta: Record<string, unknown>;
}

export interface TransactionDetail {
  transaction: Transaction;
  customer: {
    id: number;
    customer_ref: string;
    name: string;
    email: string;
    phone: string;
    city: string;
    occupation: string;
    segment: string;
    account: { account_number: string; account_type: string; balance: number };
  };
  beneficiary: { id: number; name: string; account_number: string; bank_name: string; trust_level: string } | null;
  assessment: Assessment | null;
  baseline: Record<string, any>;
  case: FraudCase | null;
  agents: AgentExecution[];
  investigation: Record<string, any>;
  decision: Record<string, any>;
  network: {
    graph: { nodes: GraphNode[]; edges: Array<{ source: string; target: string; amount: number; count: number }> };
    flags: Record<string, unknown>;
    shared_devices: unknown[];
    mule_beneficiary: unknown;
  };
  customer_history: Array<{ id: number; amount: number; occurred_at: string; counterparty_name: string; status: string }>;
  customer_cases: FraudCase[];
  notes: CaseDetail["notes"];
  verifications: CaseDetail["verifications"];
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

export interface Policy {
  id: number;
  version: number;
  weights: Record<string, number>;
  thresholds: Record<string, number>;
  rules: Record<string, number>;
  reason: string;
  is_active: boolean;
  created_at: string;
}

export interface AgentStatus {
  name: string;
  title: string;
  description: string;
  status: string;
  executions_24h: number;
  completed_24h: number;
  failures_24h: number;
  avg_duration_ms: number;
  last_run: { id: number; status: string; at: string; transaction_id: number; summary?: string } | null;
}

export interface AgentsOverview {
  agents: AgentStatus[];
  pipeline: string[];
  data_source: string;
  orchestrator: { timeout_seconds: number; max_retries: number; duplicate_guard_minutes: number };
  llm: { configured: boolean; provider: string };
  recent_runs: Array<{ run_id: string; transaction_id: number; latest_agent: string; status: string; at: string }>;
}

export interface AdminOverview {
  users: { total: number; active: number; roles: Record<string, number> };
  transactions: { total: number; volume_last_14d: number };
  risk: { distribution: Record<string, number>; assessed: number };
  cases: { open: number; resolved: number };
  agents: { executions_24h: number; failures_24h: number };
  daily: Array<{ date: string; volume: number; count: number; flagged: number }>;
  policy: { version: number | null; updated_at: string | null };
  model: { version: string | null; trained_at: string | null; metrics: Record<string, any> | null };
  llm: { configured: boolean; provider: string };
  recent_audit: Array<{ id: number; action: string; actor: string; entity_type: string; entity_id: string; created_at: string }>;
}

export interface EmployeeOverview {
  stats: {
    total_transactions: number;
    flagged_transactions: number;
    critical_alerts: number;
    high_alerts: number;
    open_cases: number;
    awaiting_verification: number;
    resolved_cases: number;
    held_transactions: number;
    my_open_cases: number;
  };
  risk_distribution: Record<string, number>;
  daily: Array<{ date: string; volume: number; count: number; flagged: number }>;
  workload: Array<{ id: number; name: string; username: string; open_cases: number; resolved_cases: number; is_me: boolean }>;
  recent_flagged: Transaction[];
}

export interface CustomerProfileData {
  user: { id: number; username: string; name: string; email: string };
  customer: { id: number; customer_ref: string; phone: string; city: string; occupation: string; segment: string };
  accounts: Array<{ id: number; account_number: string; account_type: string; balance: number; currency: string; status: string }>;
  beneficiaries: Array<{ id: number; name: string; account_number: string; bank_name: string; trust_level: string }>;
  summary: { median_transfer: number | null; typical_hours: number[] | null; data_quality: string };
}

export interface CustomerTransferResponse {
  transaction: { id: number; reference: string; amount: number; status: string; occurred_at: string; beneficiary: string };
  message: string;
  under_review: boolean;
  verification_requested: boolean;
  risk_band: string;
  decision_source: string;
}

export interface AlertItem {
  id: number;
  reference: string;
  amount: number;
  status: string;
  occurred_at: string;
  recipient: string;
  message: string;
  verification: { id: number; status: string } | null;
  case_status: string | null;
}

export interface VerificationItem {
  id: number;
  status: string;
  method: string;
  requested_at: string;
  responded_at: string | null;
  transaction: { id: number; reference: string; amount: number; status: string };
}

export interface EmployeeCustomer {
  id: number;
  customer_ref: string;
  name: string;
  city: string;
  segment: string;
  data_quality: string;
  median_amount: number | null;
  open_cases: number;
  last_activity: string | null;
}

export interface EmployeeCustomerDetail {
  customer: {
    id: number;
    customer_ref: string;
    name: string;
    email: string;
    phone: string;
    city: string;
    occupation: string;
    segment: string;
    risk_tier: string;
    accounts: Array<{ id: number; account_number: string; account_type: string; balance: number; status: string }>;
  };
  baseline: Record<string, any>;
  network: { shared_devices: number; mule_beneficiaries: number; connected_entities: number };
  history: Array<{ id: number; amount: number; occurred_at: string; counterparty_name: string; status: string }>;
  beneficiaries: Array<{ id: number; name: string; account_number: string; bank_name: string; trust_level: string; nickname?: string }>;
  cases: FraudCase[];
}

export interface CustomerInsights {
  baseline: {
    median_amount: number | null;
    p95_amount: number | null;
    typical_hours: number[] | null;
    data_quality: string;
    sample_size: number;
  };
  last_30_days: { transactions: number; reviewed: number; unusual: number; spent: number };
  tips: string[];
}

export interface WhyFlaggedReason {
  code: string | null;
  title: string;
  detail: string;
  severity: string;
  contribution: number;
}

export interface WhyFlagged {
  headline: string;
  summary: string;
  risk_score: number | null;
  classification: string | null;
  reasons: WhyFlaggedReason[];
}

export interface EscalationMeta {
  reason: string | null;
  escalated_by: string | null;
  escalated_by_role: string | null;
  escalated_at: string | null;
}

export interface ManagerQueueItem extends Omit<FraudCase, "assignee"> {
  transaction: Transaction;
  escalation: EscalationMeta;
  assignee?: { id: number; name: string } | null;
}

export interface ManagerOverview {
  pending_escalations: number;
  investigating: number;
  decided_today: number;
  held_value: number;
  my_investigations: number;
  notifications: ManagerQueueItem[];
}

export interface ManagerNotifications {
  count: number;
  items: ManagerQueueItem[];
}

export interface ManagerCaseDetail {
  case: FraudCase;
  assignee: { id: number; name: string } | null;
  customer: { id: number; customer_ref: string; name: string; city: string; segment: string };
  assessment: Assessment | null;
  why_flagged: WhyFlagged;
  escalation: EscalationMeta;
  notes: CaseDetail["notes"];
  verifications: CaseDetail["verifications"];
  agents: AgentExecution[];
  investigation: Record<string, unknown>;
  decision: Record<string, unknown>;
}

export interface ManagerDecisionResponse {
  ok: boolean;
  decision: string;
  case: FraudCase;
  transaction_status: string;
  customer_facing_reason: string | null;
}

export interface ReportsSummary {
  period_days: number;
  assessed: number;
  classification: Record<string, number>;
  cases: { total: number; by_status: Record<string, number>; resolved: number; avg_resolution_hours: number };
  high_risk: Array<{
    transaction_id: number;
    reference: string;
    customer: string;
    customer_ref: string;
    amount: number;
    score: number;
    classification: string;
    occurred_at: string;
  }>;
  workload: Array<{ employee: string; open: number; resolved: number }>;
}
