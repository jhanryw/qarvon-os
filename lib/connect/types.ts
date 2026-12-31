// Tipos das tabelas connect_* (migration 20270121100000). Ficam aqui até types/database.ts ser regenerado.
import type { SupabaseClient } from "@supabase/supabase-js";

type Table<Row> = { Row: Row; Insert: Partial<Row>; Update: Partial<Row>; Relationships: [] };
export type Json = string | number | boolean | null | { [k: string]: Json | undefined } | Json[];
type Scope = { organization_id: string; company_id: string };

export type Company = {
  id: string; organization_id: string; client_id: string | null; name: string; timezone: string;
  sending_enabled: boolean; emergency_stop: boolean; test_mode: boolean; test_recipients: string[];
  send_window_start: string; send_window_end: string; send_days: number[];
  marketing_cap_count: number; marketing_cap_days: number;
  message_retention_days: number | null; event_retention_days: number; created_at: string;
};
export type ConnectionStatus = "PENDING" | "CONNECTED" | "ERROR" | "REVOKED" | "DISCONNECTED";
export type Connection = Scope & {
  id: string; waba_id: string; business_id: string | null; name: string | null; status: ConnectionStatus; last_error: string | null;
  last_checked_at: string | null; webhooks_subscribed: boolean; marketing_status: string | null; token_scopes: string[];
  token_expires_at: string | null; created_by: string | null; created_at: string;
};
export type ConnectionSecret = { connection_id: string; company_id: string; token_encrypted: string; pin_encrypted: string | null; updated_at: string };
export type SyncStatus = "REQUESTED" | "RECEIVING" | "DONE" | "DECLINED" | "FAILED" | "EXPIRED" | "SKIPPED";
export type PhoneNumber = Scope & {
  id: string; connection_id: string; phone_number_id: string; display_phone_number: string | null; verified_name: string | null;
  quality_rating: string | null; messaging_limit: string | null; platform_type: string | null; is_on_biz_app: boolean;
  status: "ACTIVE" | "PENDING_REGISTRATION" | "DISCONNECTED"; onboarded_at: string | null;
  sync_contacts_status: SyncStatus | null; sync_contacts_request_id: string | null;
  sync_history_status: SyncStatus | null; sync_history_request_id: string | null; sync_history_progress: number | null;
  sync_error: string | null; created_at: string;
};
export type OnboardingSession = Scope & {
  id: string; user_id: string; state_hash: string; status: "OPEN" | "COMPLETED" | "CANCELLED" | "FAILED" | "EXPIRED";
  current_step: string | null; error: string | null; expires_at: string; created_at: string; finished_at: string | null;
};
export type WebhookEvent = {
  id: number; organization_id: string | null; company_id: string | null; dedupe_hash: string; field: string; waba_id: string | null;
  phone_number_id: string | null; payload: Json; status: "PENDING" | "PROCESSING" | "DONE" | "IGNORED" | "FAILED" | "DEAD";
  attempts: number; locked_at?: string | null; next_attempt_at: string; error: string | null; received_at: string; processed_at: string | null;
};
export type Contact = Scope & {
  id: string; phone: string | null; bsuid: string | null; name: string | null; source: string; external_id: string | null;
  relationship_status: string | null; tags: string[]; custom_fields: Record<string, Json>;
  birth_date: string | null; joined_at: string | null; due_at: string | null; cancelled_at: string | null;
  unit: string | null; region: string | null; consultant: string | null;
  purchase_count: number; purchase_total: number; last_purchase_at: string | null;
  last_interaction_at: string | null; last_inbound_at: string | null;
  consent_marketing: boolean; consent_utility: boolean; opted_out_at: string | null; created_at: string;
};
export type Consent = Scope & { id: number; contact_id: string; purpose: "MARKETING" | "UTILITY"; granted: boolean; source: string; evidence: string | null; created_by: string | null; created_at: string };
export type Suppression = Scope & { identifier: string; reason: string; created_at: string };
export type ContactEvent = Scope & { id: string; contact_id: string; type: string; external_id: string | null; data: Record<string, Json>; occurred_at: string };
export type Template = Scope & {
  id: string; connection_id: string; meta_id: string; name: string; language: string; category: string; status: string;
  quality: string | null; rejected_reason: string | null; components: Json; archived_at: string | null; synced_at: string;
};
export type Segment = Scope & { id: string; name: string; kind: "DYNAMIC" | "STATIC"; definition: Json; member_ids: string[]; excluded_ids: string[]; created_at: string };
export type CampaignStatus = "DRAFT" | "SCHEDULED" | "PROCESSING" | "PAUSED" | "COMPLETED" | "CANCELLED" | "FAILED";
export type Channel = "CLOUD" | "MARKETING";
export type Campaign = Scope & {
  id: string; number_id: string; template_id: string; segment_id: string | null; name: string; status: CampaignStatus; channel: Channel;
  variables: Json; scheduled_at: string | null; max_recipients: number; max_budget: number | null; unit_cost: number | null;
  recipient_count: number; last_error: string | null; created_by: string | null; started_at: string | null; finished_at: string | null; created_at: string;
};
export type Recipient = Scope & { campaign_id: string; contact_id: string; message_id: string | null; status: "PENDING" | "ENQUEUED" | "SKIPPED" | "CANCELLED"; skip_reason: string | null };
export type Conversation = Scope & {
  id: string; number_id: string; contact_id: string; status: "OPEN" | "CLOSED"; assigned_to: string | null; labels: string[];
  unread: number; human_until: string | null; ai_paused: boolean; last_message_at: string; last_inbound_at: string | null; last_preview: string | null;
};
export type Note = Scope & { id: string; conversation_id: string; author_id: string | null; body: string; created_at: string };
export type MessageOrigin = "CONTACT" | "INBOX" | "CAMPAIGN" | "AUTOMATION" | "API" | "AI" | "TEST" | "PHONE_APP" | "HISTORY";
export type MessageStatus = "QUEUED" | "SENDING" | "ACCEPTED" | "SENT" | "DELIVERED" | "READ" | "FAILED" | "UNKNOWN" | "CANCELLED" | "RECEIVED";
export type Message = Scope & {
  id: string; number_id: string; contact_id: string | null; campaign_id: string | null; direction: "IN" | "OUT"; origin: MessageOrigin;
  channel: Channel; type: string; body: string | null; template_name: string | null; template_language: string | null; category: string | null;
  payload: Json; wamid: string | null; status: MessageStatus; status_at: string; error_code: number | null; error_message: string | null;
  pricing: Json; dedupe_key: string | null; attempts: number; not_before: string; locked_at: string | null; created_by: string | null;
  created_at: string; accepted_at: string | null; delivered_at: string | null; read_at: string | null;
};
export type Automation = Scope & { id: string; name: string; active: boolean; version: number; definition: Json; last_scheduled_at: string | null; created_at: string };
export type AutomationVersion = { automation_id: string; company_id: string; version: number; definition: Json; created_by: string | null; created_at: string };
export type AutomationRun = Scope & {
  id: string; automation_id: string; version: number; contact_id: string; status: "WAITING" | "RUNNING" | "DONE" | "FAILED" | "CANCELLED";
  path: number[]; steps_done: number; depth: number; simulated: boolean; context: Record<string, Json>; log: Json[];
  dedupe_key: string; next_run_at: string; attempts: number; locked_at?: string | null; created_at: string; finished_at: string | null;
};
export type ApiKey = Scope & { id: string; name: string; prefix: string; key_hash: string; scopes: string[]; created_by: string | null; created_at: string; last_used_at: string | null; revoked_at: string | null };
export type Endpoint = Scope & { id: string; url: string; secret_encrypted: string; events: string[]; active: boolean; created_at: string };
export type Delivery = Scope & { id: string; endpoint_id: string; event: string; payload: Json; status: "PENDING" | "SENDING" | "DONE" | "FAILED" | "DEAD"; attempts: number; next_attempt_at: string; response_status: number | null; locked_at?: string | null; created_at: string };
export type AiSettings = Scope & {
  enabled: boolean; provider: "anthropic" | "openai_compatible"; model: string | null; base_url: string | null; prompt: string | null;
  knowledge: string | null; monthly_token_limit: number; auto_reply: boolean; handoff_minutes: number;
};
export type AiSecret = { company_id: string; api_key_encrypted: string };
export type AiRun = Scope & { id: string; contact_id: string | null; message_id: string | null; intent: string | null; action: string; input_tokens: number; output_tokens: number; error: string | null; created_at: string };
export type Integration = Scope & { id: string; kind: "SGA" | "ERP"; status: "PENDING_HOMOLOGATION" | "ACTIVE" | "DISABLED" | "ERROR"; config: Json; cursor: string | null; last_run_at: string | null; last_error: string | null };
export type SyncRun = Scope & { id: string; integration_id: string; status: "SUCCESS" | "PARTIAL" | "FAILED"; received: number; created: number; updated: number; failed: number; error: string | null; created_at: string };
export type AuditEntry = { id: number; organization_id: string; company_id: string | null; actor_id: string | null; actor_label: string | null; action: string; target: string | null; meta: Json; created_at: string };

export type ConnectDatabase = {
  public: {
    Tables: {
      connect_companies: Table<Company>; connect_connections: Table<Connection>; connect_connection_secrets: Table<ConnectionSecret>;
      connect_numbers: Table<PhoneNumber>; connect_onboarding_sessions: Table<OnboardingSession>; connect_webhook_events: Table<WebhookEvent>;
      connect_contacts: Table<Contact>; connect_consents: Table<Consent>; connect_suppressions: Table<Suppression>;
      connect_contact_events: Table<ContactEvent>; connect_templates: Table<Template>; connect_segments: Table<Segment>;
      connect_campaigns: Table<Campaign>; connect_campaign_recipients: Table<Recipient>; connect_conversations: Table<Conversation>;
      connect_notes: Table<Note>; connect_messages: Table<Message>; connect_automations: Table<Automation>;
      connect_automation_versions: Table<AutomationVersion>; connect_automation_runs: Table<AutomationRun>; connect_api_keys: Table<ApiKey>;
      connect_outbound_endpoints: Table<Endpoint>; connect_outbound_deliveries: Table<Delivery>; connect_ai_settings: Table<AiSettings>;
      connect_ai_secrets: Table<AiSecret>; connect_ai_runs: Table<AiRun>; connect_integrations: Table<Integration>;
      connect_sync_runs: Table<SyncRun>; connect_audit_log: Table<AuditEntry>;
    };
    Views: Record<never, never>;
    Functions: {
      connect_claim_messages: { Args: { p_limit: number; p_number_interval_ms?: number }; Returns: Message[] };
      connect_claim_webhooks: { Args: { p_limit: number }; Returns: WebhookEvent[] };
      connect_claim_runs: { Args: { p_limit: number }; Returns: AutomationRun[] };
      connect_claim_deliveries: { Args: { p_limit: number }; Returns: Delivery[] };
      connect_apply_status: { Args: { p_company: string; p_wamid: string; p_status: string; p_at: string; p_error_code: number | null; p_error_message: string | null; p_pricing: Json }; Returns: boolean };
      connect_metrics: { Args: { p_company: string; p_from: string; p_to: string }; Returns: Json };
    };
    Enums: Record<never, never>;
    CompositeTypes: Record<never, never>;
  };
};
export type Db = SupabaseClient<ConnectDatabase>;
