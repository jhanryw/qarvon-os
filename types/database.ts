export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      lead_sources: {
        Row: {
          active: boolean
          created_at: string
          id: string
          name: string
          organization_id: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          name: string
          organization_id: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          name?: string
          organization_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_sources_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      lost_reasons: {
        Row: {
          active: boolean
          created_at: string
          id: string
          name: string
          organization_id: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          name: string
          organization_id: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          name?: string
          organization_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      pipelines: {
        Row: {
          active: boolean
          created_at: string
          id: string
          is_default: boolean
          name: string
          organization_id: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          is_default?: boolean
          name: string
          organization_id: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          is_default?: boolean
          name?: string
          organization_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      pipeline_stages: {
        Row: {
          active: boolean
          created_at: string
          id: string
          name: string
          organization_id: string
          pipeline_id: string
          position: number
          probability: number
          stage_type: Database["public"]["Enums"]["pipeline_stage_type"]
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          name: string
          organization_id: string
          pipeline_id: string
          position: number
          probability?: number
          stage_type: Database["public"]["Enums"]["pipeline_stage_type"]
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          name?: string
          organization_id?: string
          pipeline_id?: string
          position?: number
          probability?: number
          stage_type?: Database["public"]["Enums"]["pipeline_stage_type"]
          updated_at?: string
        }
        Relationships: []
      }
      commercial_records: {
        Row: {
          id: string
          organization_id: string
          lead_id: string
          kind: string
          version: number
          data: Json
          engine_version: string
          created_by: string | null
          created_at: string
        }
        Insert: never
        Update: never
        Relationships: []
      }
      leads: {
        Row: {
          campaign: string | null
          city: string | null
          company: string | null
          created_at: string
          email: string | null
          estimated_value: number | null
          id: string
          instagram: string | null
          invests_paid_traffic: boolean | null
          last_intake_at: string | null
          lead_source_id: string | null
          lost_note: string | null
          lost_reason_id: string | null
          name: string
          next_action: string | null
          next_action_at: string | null
          note: string | null
          organization_id: string
          owner_id: string | null
          pipeline_id: string | null
          revenue_range: string | null
          segment: string | null
          service_interest: string | null
          stage_id: string | null
          state: string | null
          temperature: Database["public"]["Enums"]["lead_temperature"] | null
          updated_at: string
          website: string | null
          whatsapp: string | null
          whatsapp_normalized: string | null
        }
        Insert: {
          campaign?: string | null
          city?: string | null
          company?: string | null
          created_at?: string
          email?: string | null
          estimated_value?: number | null
          id?: string
          instagram?: string | null
          invests_paid_traffic?: boolean | null
          last_intake_at?: string | null
          lead_source_id?: string | null
          lost_note?: string | null
          lost_reason_id?: string | null
          name: string
          next_action?: string | null
          next_action_at?: string | null
          note?: string | null
          organization_id: string
          owner_id?: string | null
          pipeline_id?: string | null
          revenue_range?: string | null
          segment?: string | null
          service_interest?: string | null
          stage_id?: string | null
          state?: string | null
          temperature?: Database["public"]["Enums"]["lead_temperature"] | null
          updated_at?: string
          website?: string | null
          whatsapp?: string | null
          whatsapp_normalized?: string | null
        }
        Update: {
          campaign?: string | null
          city?: string | null
          company?: string | null
          created_at?: string
          email?: string | null
          estimated_value?: number | null
          id?: string
          instagram?: string | null
          invests_paid_traffic?: boolean | null
          last_intake_at?: string | null
          lead_source_id?: string | null
          lost_note?: string | null
          lost_reason_id?: string | null
          name?: string
          next_action?: string | null
          next_action_at?: string | null
          note?: string | null
          organization_id?: string
          owner_id?: string | null
          pipeline_id?: string | null
          revenue_range?: string | null
          segment?: string | null
          service_interest?: string | null
          stage_id?: string | null
          state?: string | null
          temperature?: Database["public"]["Enums"]["lead_temperature"] | null
          updated_at?: string
          website?: string | null
          whatsapp?: string | null
          whatsapp_normalized?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "leads_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_owner_same_organization"
            columns: ["owner_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "leads_source_same_organization"
            columns: ["lead_source_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "lead_sources"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      lead_stage_history: {
        Row: {
          changed_at: string
          changed_by: string | null
          from_pipeline_id: string | null
          from_position: number | null
          from_stage_id: string | null
          id: string
          lead_id: string
          organization_id: string
          to_pipeline_id: string
          to_position: number
          to_stage_id: string
        }
        Insert: {
          changed_at?: string
          changed_by?: string | null
          from_pipeline_id?: string | null
          from_position?: number | null
          from_stage_id?: string | null
          id?: string
          lead_id: string
          organization_id: string
          to_pipeline_id: string
          to_position: number
          to_stage_id: string
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          from_pipeline_id?: string | null
          from_position?: number | null
          from_stage_id?: string | null
          id?: string
          lead_id?: string
          organization_id?: string
          to_pipeline_id?: string
          to_position?: number
          to_stage_id?: string
        }
        Relationships: []
      }
      integration_credentials: {
        Row: {
          active: boolean
          created_at: string
          default_lead_source_id: string | null
          id: string
          organization_id: string
          slug: string
          token_hash: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          default_lead_source_id?: string | null
          id?: string
          organization_id: string
          slug: string
          token_hash: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          default_lead_source_id?: string | null
          id?: string
          organization_id?: string
          slug?: string
          token_hash?: string
          updated_at?: string
        }
        Relationships: []
      }
      lead_submissions: {
        Row: {
          created_at: string
          external_submission_id: string
          id: string
          integration_credential_id: string
          is_new_lead: boolean
          lead_id: string
          organization_id: string
          raw_payload: Json
        }
        Insert: {
          created_at?: string
          external_submission_id: string
          id?: string
          integration_credential_id: string
          is_new_lead: boolean
          lead_id: string
          organization_id: string
          raw_payload: Json
        }
        Update: {
          created_at?: string
          external_submission_id?: string
          id?: string
          integration_credential_id?: string
          is_new_lead?: boolean
          lead_id?: string
          organization_id?: string
          raw_payload?: Json
        }
        Relationships: []
      }
      lead_attribution: {
        Row: {
          ad_id: string | null
          adset_id: string | null
          campaign_id: string | null
          created_at: string
          fbc: string | null
          fbclid: string | null
          fbp: string | null
          gbraid: string | null
          gclid: string | null
          id: string
          landing_page: string | null
          organization_id: string
          referrer: string | null
          submission_id: string
          utm_campaign: string | null
          utm_content: string | null
          utm_medium: string | null
          utm_source: string | null
          utm_term: string | null
          wbraid: string | null
        }
        Insert: {
          ad_id?: string | null
          adset_id?: string | null
          campaign_id?: string | null
          created_at?: string
          fbc?: string | null
          fbclid?: string | null
          fbp?: string | null
          gbraid?: string | null
          gclid?: string | null
          id?: string
          landing_page?: string | null
          organization_id: string
          referrer?: string | null
          submission_id: string
          utm_campaign?: string | null
          utm_content?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
          wbraid?: string | null
        }
        Update: {
          ad_id?: string | null
          adset_id?: string | null
          campaign_id?: string | null
          created_at?: string
          fbc?: string | null
          fbclid?: string | null
          fbp?: string | null
          gbraid?: string | null
          gclid?: string | null
          id?: string
          landing_page?: string | null
          organization_id?: string
          referrer?: string | null
          submission_id?: string
          utm_campaign?: string | null
          utm_content?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
          wbraid?: string | null
        }
        Relationships: []
      }
      deals: {
        Row: {
          closed_at: string
          closed_by: string | null
          created_at: string
          id: string
          lead_id: string
          mrr: number | null
          note: string | null
          organization_id: string
          tcv: number | null
          updated_at: string
        }
        Insert: {
          closed_at?: string
          closed_by?: string | null
          created_at?: string
          id?: string
          lead_id: string
          mrr?: number | null
          note?: string | null
          organization_id: string
          tcv?: number | null
          updated_at?: string
        }
        Update: {
          closed_at?: string
          closed_by?: string | null
          created_at?: string
          id?: string
          lead_id?: string
          mrr?: number | null
          note?: string | null
          organization_id?: string
          tcv?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      meta_integrations: {
        Row: {
          active: boolean
          conversion_value_mode: Database["public"]["Enums"]["meta_conversion_value_mode"]
          created_at: string
          id: string
          organization_id: string
          pixel_id: string | null
          updated_at: string
        }
        Insert: {
          active?: boolean
          conversion_value_mode?: Database["public"]["Enums"]["meta_conversion_value_mode"]
          created_at?: string
          id?: string
          organization_id: string
          pixel_id?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          conversion_value_mode?: Database["public"]["Enums"]["meta_conversion_value_mode"]
          created_at?: string
          id?: string
          organization_id?: string
          pixel_id?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      meta_integration_secrets: {
        Row: {
          access_token_encrypted: string | null
          organization_id: string
          updated_at: string
        }
        Insert: {
          access_token_encrypted?: string | null
          organization_id: string
          updated_at?: string
        }
        Update: {
          access_token_encrypted?: string | null
          organization_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      conversion_events: {
        Row: {
          attempts: number
          created_at: string
          deal_id: string
          event_name: string
          id: string
          last_error: string | null
          meta_event_id: string | null
          organization_id: string
          sent_at: string | null
          status: Database["public"]["Enums"]["conversion_event_status"]
          updated_at: string
        }
        Insert: {
          attempts?: number
          created_at?: string
          deal_id: string
          event_name?: string
          id?: string
          last_error?: string | null
          meta_event_id?: string | null
          organization_id: string
          sent_at?: string | null
          status?: Database["public"]["Enums"]["conversion_event_status"]
          updated_at?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          deal_id?: string
          event_name?: string
          id?: string
          last_error?: string | null
          meta_event_id?: string | null
          organization_id?: string
          sent_at?: string | null
          status?: Database["public"]["Enums"]["conversion_event_status"]
          updated_at?: string
        }
        Relationships: []
      }
      organizations: {
        Row: {
          address: string | null
          created_at: string
          email: string | null
          id: string
          legal_name: string | null
          logo_url: string | null
          name: string
          phone: string | null
          tax_id: string | null
          timezone: string
          updated_at: string
        }
        Insert: {
          address?: string | null
          created_at?: string
          email?: string | null
          id?: string
          legal_name?: string | null
          logo_url?: string | null
          name: string
          phone?: string | null
          tax_id?: string | null
          timezone?: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          created_at?: string
          email?: string | null
          id?: string
          legal_name?: string | null
          logo_url?: string | null
          name?: string
          phone?: string | null
          tax_id?: string | null
          timezone?: string
          updated_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          active: boolean
          created_at: string
          email: string
          id: string
          name: string
          organization_id: string
          role: Database["public"]["Enums"]["user_role"]
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          email: string
          id: string
          name: string
          organization_id: string
          role?: Database["public"]["Enums"]["user_role"]
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          email?: string
          id?: string
          name?: string
          organization_id?: string
          role?: Database["public"]["Enums"]["user_role"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      service_types: {
        Row: {
          active: boolean
          created_at: string
          default_financial_category_id: string | null
          billing_type: string
          default_price: number | null
          description: string | null
          id: string
          name: string
          organization_id: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          default_financial_category_id?: string | null
          billing_type?: string
          default_price?: number | null
          description?: string | null
          id?: string
          name: string
          organization_id: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          default_financial_category_id?: string | null
          billing_type?: string
          default_price?: number | null
          description?: string | null
          id?: string
          name?: string
          organization_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "service_types_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      clients: {
        Row: {
          address: string | null
          briefing: string | null
          created_at: string
          drive_links: string[]
          email: string | null
          follow_up_frequency_days: number | null
          id: string
          instagram: string | null
          is_internal: boolean
          legal_name: string | null
          notes: string | null
          organization_id: string
          relationship_started_at: string | null
          archived_at: string | null
          archived_by: string | null
          relationship_ended_at: string | null
          end_reason: string | null
          segment: string | null
          status: Database["public"]["Enums"]["client_status"]
          tax_id: string | null
          trade_name: string
          updated_at: string
          website: string | null
          whatsapp: string | null
        }
        Insert: {
          address?: string | null
          briefing?: string | null
          created_at?: string
          drive_links?: string[]
          email?: string | null
          follow_up_frequency_days?: number | null
          id?: string
          instagram?: string | null
          is_internal?: boolean
          legal_name?: string | null
          notes?: string | null
          organization_id: string
          relationship_started_at?: string | null
          archived_at?: string | null
          archived_by?: string | null
          relationship_ended_at?: string | null
          end_reason?: string | null
          segment?: string | null
          status?: Database["public"]["Enums"]["client_status"]
          tax_id?: string | null
          trade_name: string
          updated_at?: string
          website?: string | null
          whatsapp?: string | null
        }
        Update: {
          address?: string | null
          briefing?: string | null
          created_at?: string
          drive_links?: string[]
          email?: string | null
          follow_up_frequency_days?: number | null
          id?: string
          instagram?: string | null
          is_internal?: boolean
          legal_name?: string | null
          notes?: string | null
          organization_id?: string
          relationship_started_at?: string | null
          archived_at?: string | null
          archived_by?: string | null
          relationship_ended_at?: string | null
          end_reason?: string | null
          segment?: string | null
          status?: Database["public"]["Enums"]["client_status"]
          tax_id?: string | null
          trade_name?: string
          updated_at?: string
          website?: string | null
          whatsapp?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "clients_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      client_internal_owners: {
        Row: {
          client_id: string
          created_at: string
          organization_id: string
          profile_id: string
        }
        Insert: {
          client_id: string
          created_at?: string
          organization_id: string
          profile_id: string
        }
        Update: {
          client_id?: string
          created_at?: string
          organization_id?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_internal_owners_client_same_organization"
            columns: ["client_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "client_internal_owners_profile_same_organization"
            columns: ["profile_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      client_services: {
        Row: {
          active: boolean
          amount: number
          billing_type: Database["public"]["Enums"]["client_service_billing_type"]
          client_id: string
          contracting_model: string | null
          created_at: string
          due_day: number | null
          ends_at: string | null
          id: string
          organization_id: string
          recurrence: string | null
          service_type_id: string
          starts_at: string | null
          updated_at: string
        }
        Insert: {
          active?: boolean
          amount: number
          billing_type: Database["public"]["Enums"]["client_service_billing_type"]
          client_id: string
          contracting_model?: string | null
          created_at?: string
          due_day?: number | null
          ends_at?: string | null
          id?: string
          organization_id: string
          recurrence?: string | null
          service_type_id: string
          starts_at?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          amount?: number
          billing_type?: Database["public"]["Enums"]["client_service_billing_type"]
          client_id?: string
          contracting_model?: string | null
          created_at?: string
          due_day?: number | null
          ends_at?: string | null
          id?: string
          organization_id?: string
          recurrence?: string | null
          service_type_id?: string
          starts_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_services_client_same_organization"
            columns: ["client_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "client_services_service_type_same_organization"
            columns: ["service_type_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "service_types"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      ad_accounts: {
        Row: {
          synced_since: string | null
          synced_until: string | null
          auto_sync_enabled: boolean
          client_id: string | null
          created_at: string
          currency: string
          id: string
          last_synced_at: string | null
          meta_account_id: string
          name: string
          organization_id: string
          removed_at: string | null
          status: string
          sync_requested_at: string | null
          timezone: string
          updated_at: string
        }
        Insert: {
          synced_since?: string | null
          synced_until?: string | null
          auto_sync_enabled?: boolean
          client_id?: string | null
          created_at?: string
          currency: string
          id?: string
          last_synced_at?: string | null
          meta_account_id: string
          name: string
          organization_id: string
          removed_at?: string | null
          status: string
          sync_requested_at?: string | null
          timezone: string
          updated_at?: string
        }
        Update: {
          synced_since?: string | null
          synced_until?: string | null
          auto_sync_enabled?: boolean
          client_id?: string | null
          created_at?: string
          currency?: string
          id?: string
          last_synced_at?: string | null
          meta_account_id?: string
          name?: string
          organization_id?: string
          removed_at?: string | null
          status?: string
          sync_requested_at?: string | null
          timezone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ad_accounts_client_same_organization"
            columns: ["client_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      campaigns: {
        Row: {
          ad_account_id: string
          created_at: string
          id: string
          meta_created_time: string | null
          meta_id: string
          meta_updated_time: string | null
          name: string
          objective: string | null
          organization_id: string
          status: string
          updated_at: string
        }
        Insert: {
          ad_account_id: string
          created_at?: string
          id?: string
          meta_created_time?: string | null
          meta_id: string
          meta_updated_time?: string | null
          name: string
          objective?: string | null
          organization_id: string
          status: string
          updated_at?: string
        }
        Update: {
          ad_account_id?: string
          created_at?: string
          id?: string
          meta_created_time?: string | null
          meta_id?: string
          meta_updated_time?: string | null
          name?: string
          objective?: string | null
          organization_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaigns_ad_account_same_organization"
            columns: ["ad_account_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "ad_accounts"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      ad_sets: {
        Row: {
          ad_account_id: string
          campaign_id: string
          created_at: string
          id: string
          meta_created_time: string | null
          meta_id: string
          meta_updated_time: string | null
          name: string
          optimization_goal: string | null
          destination_type: string | null
          promoted_custom_event_type: string | null
          organization_id: string
          status: string
          updated_at: string
        }
        Insert: {
          ad_account_id: string
          campaign_id: string
          created_at?: string
          id?: string
          meta_created_time?: string | null
          meta_id: string
          meta_updated_time?: string | null
          name: string
          optimization_goal?: string | null
          destination_type?: string | null
          promoted_custom_event_type?: string | null
          organization_id: string
          status: string
          updated_at?: string
        }
        Update: {
          ad_account_id?: string
          campaign_id?: string
          created_at?: string
          id?: string
          meta_created_time?: string | null
          meta_id?: string
          meta_updated_time?: string | null
          name?: string
          optimization_goal?: string | null
          destination_type?: string | null
          promoted_custom_event_type?: string | null
          organization_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ad_sets_campaign_same_organization"
            columns: ["campaign_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "ad_sets_ad_account_same_organization"
            columns: ["ad_account_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "ad_accounts"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      ads: {
        Row: {
          ad_account_id: string
          ad_set_id: string
          created_at: string
          id: string
          meta_created_time: string | null
          meta_id: string
          meta_updated_time: string | null
          name: string
          organization_id: string
          status: string
          updated_at: string
        }
        Insert: {
          ad_account_id: string
          ad_set_id: string
          created_at?: string
          id?: string
          meta_created_time?: string | null
          meta_id: string
          meta_updated_time?: string | null
          name: string
          organization_id: string
          status: string
          updated_at?: string
        }
        Update: {
          ad_account_id?: string
          ad_set_id?: string
          created_at?: string
          id?: string
          meta_created_time?: string | null
          meta_id?: string
          meta_updated_time?: string | null
          name?: string
          organization_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ads_ad_set_same_organization"
            columns: ["ad_set_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "ad_sets"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "ads_ad_account_same_organization"
            columns: ["ad_account_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "ad_accounts"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      ad_metrics_daily: {
        Row: {
          ad_account_id: string
          add_to_cart: number | null
          clicks: number | null
          conversations_started: number | null
          conversion_value: number | null
          created_at: string
          currency: string
          date: string
          entity_id: string
          entity_type: string
          frequency: number | null
          id: string
          impressions: number | null
          leads: number | null
          organization_id: string
          purchases: number | null
          reach: number | null
          spend: number
          synced_at: string
          updated_at: string
        }
        Insert: {
          ad_account_id: string
          add_to_cart?: number | null
          clicks?: number | null
          conversations_started?: number | null
          conversion_value?: number | null
          created_at?: string
          currency: string
          date: string
          entity_id: string
          entity_type: string
          frequency?: number | null
          id?: string
          impressions?: number | null
          leads?: number | null
          organization_id: string
          purchases?: number | null
          reach?: number | null
          spend?: number
          synced_at?: string
          updated_at?: string
        }
        Update: {
          ad_account_id?: string
          add_to_cart?: number | null
          clicks?: number | null
          conversations_started?: number | null
          conversion_value?: number | null
          created_at?: string
          currency?: string
          date?: string
          entity_id?: string
          entity_type?: string
          frequency?: number | null
          id?: string
          impressions?: number | null
          leads?: number | null
          organization_id?: string
          purchases?: number | null
          reach?: number | null
          spend?: number
          synced_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ad_metrics_daily_ad_account_same_organization"
            columns: ["ad_account_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "ad_accounts"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      sync_log: {
        Row: {
          kind: string
          range_since: string | null
          range_until: string | null
          state: Json | null
          lease_token: string | null
          lease_expires_at: string | null
          heartbeat_at: string | null
          attempts: number
          next_attempt_at: string | null
          last_error: string | null
          diagnostic_id: string
          ad_account_id: string
          chunks_completed: number | null
          chunks_total: number | null
          created_at: string
          error: string | null
          finished_at: string | null
          id: string
          organization_id: string
          started_at: string
          status: string
        }
        Insert: {
          kind?: string
          range_since?: string | null
          range_until?: string | null
          state?: Json | null
          lease_token?: string | null
          lease_expires_at?: string | null
          heartbeat_at?: string | null
          attempts?: number
          next_attempt_at?: string | null
          last_error?: string | null
          diagnostic_id?: string
          ad_account_id: string
          chunks_completed?: number | null
          chunks_total?: number | null
          created_at?: string
          error?: string | null
          finished_at?: string | null
          id?: string
          organization_id: string
          started_at?: string
          status: string
        }
        Update: {
          kind?: string
          range_since?: string | null
          range_until?: string | null
          state?: Json | null
          lease_token?: string | null
          lease_expires_at?: string | null
          heartbeat_at?: string | null
          attempts?: number
          next_attempt_at?: string | null
          last_error?: string | null
          diagnostic_id?: string
          ad_account_id?: string
          chunks_completed?: number | null
          chunks_total?: number | null
          created_at?: string
          error?: string | null
          finished_at?: string | null
          id?: string
          organization_id?: string
          started_at?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "sync_log_ad_account_same_organization"
            columns: ["ad_account_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "ad_accounts"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      report_templates: {
        Row: {
          ad_account_id: string | null
          config: Json
          created_at: string
          id: string
          is_default: boolean
          name: string
          organization_id: string
          updated_at: string
        }
        Insert: {
          ad_account_id?: string | null
          config: Json
          created_at?: string
          id?: string
          is_default?: boolean
          name: string
          organization_id: string
          updated_at?: string
        }
        Update: {
          ad_account_id?: string | null
          config?: Json
          created_at?: string
          id?: string
          is_default?: boolean
          name?: string
          organization_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "report_templates_ad_account_same_organization"
            columns: ["ad_account_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "ad_accounts"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      budget_periods: {
        Row: {
          client_id: string
          created_at: string
          currency: string
          ends_at: string
          extra_adjustments: number
          id: string
          organization_id: string
          planned_amount: number
          starts_at: string
          status: string
          updated_at: string
        }
        Insert: {
          client_id: string
          created_at?: string
          currency?: string
          ends_at: string
          extra_adjustments?: number
          id?: string
          organization_id: string
          planned_amount: number
          starts_at: string
          status?: string
          updated_at?: string
        }
        Update: {
          client_id?: string
          created_at?: string
          currency?: string
          ends_at?: string
          extra_adjustments?: number
          id?: string
          organization_id?: string
          planned_amount?: number
          starts_at?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "budget_periods_client_same_organization"
            columns: ["client_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      budget_period_accounts: {
        Row: {
          ad_account_id: string
          budget_period_id: string
          created_at: string
          organization_id: string
        }
        Insert: {
          ad_account_id: string
          budget_period_id: string
          created_at?: string
          organization_id: string
        }
        Update: {
          ad_account_id?: string
          budget_period_id?: string
          created_at?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "budget_period_accounts_period_same_organization"
            columns: ["budget_period_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "budget_periods"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "budget_period_accounts_ad_account_same_organization"
            columns: ["ad_account_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "ad_accounts"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      meta_marketing_integrations: {
        Row: {
          organization_id: string
          api_version: string
          active: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          organization_id: string
          api_version?: string
          active?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          organization_id?: string
          api_version?: string
          active?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      meta_marketing_secrets: {
        Row: {
          organization_id: string
          access_token_encrypted: string | null
          updated_at: string
        }
        Insert: {
          organization_id: string
          access_token_encrypted?: string | null
          updated_at?: string
        }
        Update: {
          organization_id?: string
          access_token_encrypted?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      optimization_logs: {
        Row: {
          id: string
          organization_id: string
          client_id: string
          campaign_id: string | null
          responsible_profile_id: string
          occurred_at: string
          change_description: string
          reason: string | null
          expected_result: string | null
          notes: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          organization_id: string
          client_id: string
          campaign_id?: string | null
          responsible_profile_id: string
          occurred_at: string
          change_description: string
          reason?: string | null
          expected_result?: string | null
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          organization_id?: string
          client_id?: string
          campaign_id?: string | null
          responsible_profile_id?: string
          occurred_at?: string
          change_description?: string
          reason?: string | null
          expected_result?: string | null
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "optimization_logs_client_same_organization"
            columns: ["client_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "optimization_logs_campaign_same_organization"
            columns: ["campaign_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      meta_marketing_alerts: {
        Row: {
          id: string
          organization_id: string
          client_id: string
          type: string
          context_key: string
          severity: string
          message: string
          first_seen_at: string
          last_seen_at: string
          resolved_at: string | null
        }
        Insert: {
          id?: string
          organization_id: string
          client_id: string
          type: string
          context_key: string
          severity: string
          message: string
          first_seen_at?: string
          last_seen_at?: string
          resolved_at?: string | null
        }
        Update: {
          id?: string
          organization_id?: string
          client_id?: string
          type?: string
          context_key?: string
          severity?: string
          message?: string
          first_seen_at?: string
          last_seen_at?: string
          resolved_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "meta_marketing_alerts_client_same_organization"
            columns: ["client_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      production_stages: {
        Row: {
          id: string
          organization_id: string
          name: string
          position: number
          active: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          organization_id: string
          name: string
          position: number
          active?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          organization_id?: string
          name?: string
          position?: number
          active?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "production_stages_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      production_tasks: {
        Row: {
          id: string
          organization_id: string
          client_id: string
          stage_id: string
          responsible_profile_id: string | null
          title: string
          description: string | null
          script: string | null
          content_type: string | null
          priority: Database["public"]["Enums"]["production_task_priority"]
          production_deadline: string | null
          capture_date: string | null
          publish_date: string | null
          drive_links: string[]
          recurrence_type: Database["public"]["Enums"]["production_task_recurrence"]
          recurrence_source_task_id: string | null
          // Coluna gerada (migration 20261209100000) — coalesce(publish_date,
          // capture_date, production_deadline). Nunca aparece em Insert/Update:
          // o Postgres calcula, nunca aceita valor explícito.
          recurrence_anchor_date: string | null
          archived_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          organization_id: string
          client_id: string
          stage_id: string
          responsible_profile_id?: string | null
          title: string
          description?: string | null
          script?: string | null
          content_type?: string | null
          priority?: Database["public"]["Enums"]["production_task_priority"]
          production_deadline?: string | null
          capture_date?: string | null
          publish_date?: string | null
          drive_links?: string[]
          recurrence_type?: Database["public"]["Enums"]["production_task_recurrence"]
          recurrence_source_task_id?: string | null
          archived_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          organization_id?: string
          client_id?: string
          stage_id?: string
          responsible_profile_id?: string | null
          title?: string
          description?: string | null
          script?: string | null
          content_type?: string | null
          priority?: Database["public"]["Enums"]["production_task_priority"]
          production_deadline?: string | null
          capture_date?: string | null
          publish_date?: string | null
          drive_links?: string[]
          recurrence_type?: Database["public"]["Enums"]["production_task_recurrence"]
          recurrence_source_task_id?: string | null
          archived_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "production_tasks_client_same_organization"
            columns: ["client_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "production_tasks_stage_same_organization"
            columns: ["stage_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "production_stages"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      production_task_comments: {
        Row: {
          id: string
          organization_id: string
          task_id: string
          author_profile_id: string
          body: string
          created_at: string
        }
        Insert: {
          id?: string
          organization_id: string
          task_id: string
          author_profile_id: string
          body: string
          created_at?: string
        }
        Update: {
          id?: string
          organization_id?: string
          task_id?: string
          author_profile_id?: string
          body?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "production_task_comments_task_same_organization"
            columns: ["task_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "production_tasks"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      production_task_stage_history: {
        Row: {
          id: string
          organization_id: string
          task_id: string
          from_stage_id: string | null
          to_stage_id: string
          changed_by: string | null
          changed_at: string
        }
        Insert: {
          id?: string
          organization_id: string
          task_id: string
          from_stage_id?: string | null
          to_stage_id: string
          changed_by?: string | null
          changed_at?: string
        }
        Update: {
          id?: string
          organization_id?: string
          task_id?: string
          from_stage_id?: string | null
          to_stage_id?: string
          changed_by?: string | null
          changed_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "production_task_stage_history_task_same_organization"
            columns: ["task_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "production_tasks"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      form_sessions: {
        Row: {
          answers: Json
          attribution_first: Json | null
          attribution_last: Json | null
          calendar_redirect_at: string | null
          completed_at: string | null
          contact_name: string | null
          contact_whatsapp: string | null
          contactable: boolean
          created_at: string
          crm_status: string
          current_step_index: number
          disqualification_reason: string | null
          form_id: string
          form_version_id: string
          forwarded_at: string | null
          forwarded_by: string | null
          id: string
          last_activity_at: string
          last_client_updated_at: string | null
          last_completed_step_id: string | null
          lead_id: string | null
          organization_id: string
          qualification_status: string
          session_key: string
          started_at: string
          whatsapp_normalized: string | null
        }
        Insert: {
          answers?: Json
          attribution_first?: Json | null
          attribution_last?: Json | null
          calendar_redirect_at?: string | null
          completed_at?: string | null
          contact_name?: string | null
          contact_whatsapp?: string | null
          contactable?: boolean
          created_at?: string
          crm_status?: string
          current_step_index?: number
          disqualification_reason?: string | null
          form_id: string
          form_version_id: string
          forwarded_at?: string | null
          forwarded_by?: string | null
          id?: string
          last_activity_at?: string
          last_client_updated_at?: string | null
          last_completed_step_id?: string | null
          lead_id?: string | null
          organization_id: string
          qualification_status?: string
          session_key: string
          started_at: string
          whatsapp_normalized?: string | null
        }
        Update: {
          answers?: Json
          attribution_first?: Json | null
          attribution_last?: Json | null
          calendar_redirect_at?: string | null
          completed_at?: string | null
          contact_name?: string | null
          contact_whatsapp?: string | null
          contactable?: boolean
          created_at?: string
          crm_status?: string
          current_step_index?: number
          disqualification_reason?: string | null
          form_id?: string
          form_version_id?: string
          forwarded_at?: string | null
          forwarded_by?: string | null
          id?: string
          last_activity_at?: string
          last_client_updated_at?: string | null
          last_completed_step_id?: string | null
          lead_id?: string | null
          organization_id?: string
          qualification_status?: string
          session_key?: string
          started_at?: string
          whatsapp_normalized?: string | null
        }
        Relationships: []
      }
      form_events: {
        Row: {
          applied: boolean
          client_qualification_status: string | null
          client_updated_at: string | null
          content_hash: string
          disqualification_reason: string | null
          event_id: string
          event_type: string
          id: string
          organization_id: string
          qualification_status: string
          received_at: string
          session_id: string
          status_mismatch: boolean
          step_index: number | null
        }
        Insert: {
          applied?: boolean
          client_qualification_status?: string | null
          client_updated_at?: string | null
          content_hash: string
          disqualification_reason?: string | null
          event_id: string
          event_type: string
          id?: string
          organization_id: string
          qualification_status: string
          received_at?: string
          session_id: string
          status_mismatch?: boolean
          step_index?: number | null
        }
        Update: {
          applied?: boolean
          client_qualification_status?: string | null
          client_updated_at?: string | null
          content_hash?: string
          disqualification_reason?: string | null
          event_id?: string
          event_type?: string
          id?: string
          organization_id?: string
          qualification_status?: string
          received_at?: string
          session_id?: string
          status_mismatch?: boolean
          step_index?: number | null
        }
        Relationships: []
      }
      form_meta_events: {
        Row: {
          attempts: number
          created_at: string
          event_id: string
          id: string
          last_error: string | null
          lead_id: string | null
          milestone: string
          organization_id: string
          sent_at: string | null
          status: string
        }
        Insert: {
          attempts?: number
          created_at?: string
          event_id: string
          id?: string
          last_error?: string | null
          lead_id?: string | null
          milestone: string
          organization_id: string
          sent_at?: string | null
          status?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          event_id?: string
          id?: string
          last_error?: string | null
          lead_id?: string | null
          milestone?: string
          organization_id?: string
          sent_at?: string | null
          status?: string
        }
        Relationships: []
      }
      public_form_versions: {
        Row: {
          config: Json
          content_hash: string
          created_at: string
          created_by: string | null
          form_id: string
          id: string
          label: string
          organization_id: string
          published_at: string | null
          status: string
          version_number: number
        }
        Insert: {
          config: Json
          content_hash: string
          created_at?: string
          created_by?: string | null
          form_id: string
          id?: string
          label: string
          organization_id: string
          published_at?: string | null
          status?: string
          version_number: number
        }
        Update: {
          config?: Json
          content_hash?: string
          created_at?: string
          created_by?: string | null
          form_id?: string
          id?: string
          label?: string
          organization_id?: string
          published_at?: string | null
          status?: string
          version_number?: number
        }
        Relationships: []
      }
      public_forms: {
        Row: {
          campaign_class: string | null
          config_key: string
          created_at: string
          default_lead_source_id: string | null
          id: string
          macro_niche: string | null
          name: string
          organization_id: string
          published_version_id: string | null
          slug: string
          specialty_question_id: string | null
          status: string
          sub_niche: string | null
          updated_at: string
        }
        Insert: {
          campaign_class?: string | null
          config_key: string
          created_at?: string
          default_lead_source_id?: string | null
          id?: string
          macro_niche?: string | null
          name: string
          organization_id: string
          published_version_id?: string | null
          slug: string
          specialty_question_id?: string | null
          status?: string
          sub_niche?: string | null
          updated_at?: string
        }
        Update: {
          campaign_class?: string | null
          config_key?: string
          created_at?: string
          default_lead_source_id?: string | null
          id?: string
          macro_niche?: string | null
          name?: string
          organization_id?: string
          published_version_id?: string | null
          slug?: string
          specialty_question_id?: string | null
          status?: string
          sub_niche?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      booking_types: {
        Row: {
          active: boolean
          buffer_after_minutes: number
          buffer_before_minutes: number
          create_meet: boolean
          created_at: string
          daily_limit: number | null
          description: string | null
          duration_minutes: number
          event_title_template: string
          id: string
          location: string | null
          max_days_ahead: number
          min_notice_hours: number
          modality: string
          name: string
          organization_id: string
          owner_profile_id: string
          slot_interval_minutes: number
          slug: string
          timezone: string
          updated_at: string
          weekly_hours: Json
        }
        Insert: {
          active?: boolean
          buffer_after_minutes?: number
          buffer_before_minutes?: number
          create_meet?: boolean
          created_at?: string
          daily_limit?: number | null
          description?: string | null
          duration_minutes?: number
          event_title_template?: string
          id?: string
          location?: string | null
          max_days_ahead?: number
          min_notice_hours?: number
          modality?: string
          name: string
          organization_id: string
          owner_profile_id: string
          slot_interval_minutes?: number
          slug: string
          timezone?: string
          updated_at?: string
          weekly_hours?: Json
        }
        Update: {
          active?: boolean
          buffer_after_minutes?: number
          buffer_before_minutes?: number
          create_meet?: boolean
          created_at?: string
          daily_limit?: number | null
          description?: string | null
          duration_minutes?: number
          event_title_template?: string
          id?: string
          location?: string | null
          max_days_ahead?: number
          min_notice_hours?: number
          modality?: string
          name?: string
          organization_id?: string
          owner_profile_id?: string
          slot_interval_minutes?: number
          slug?: string
          timezone?: string
          updated_at?: string
          weekly_hours?: Json
        }
        Relationships: []
      }
      public_bookings: {
        Row: {
          appointment_id: string
          attribution: Json
          booking_type_id: string
          created_at: string
          form_session_id: string | null
          id: string
          idempotency_key: string
          invitee_email: string
          invitee_name: string
          invitee_phone: string | null
          last_sync_at: string | null
          lead_id: string
          manage_token_hash: string
          organization_id: string
          reschedule_count: number
          rescheduled_at: string | null
          status: string
          sync_attempts: number
          sync_error: string | null
          sync_status: string
          updated_at: string
        }
        Insert: {
          appointment_id: string
          attribution?: Json
          booking_type_id: string
          created_at?: string
          form_session_id?: string | null
          id?: string
          idempotency_key: string
          invitee_email: string
          invitee_name: string
          invitee_phone?: string | null
          last_sync_at?: string | null
          lead_id: string
          manage_token_hash: string
          organization_id: string
          reschedule_count?: number
          rescheduled_at?: string | null
          status?: string
          sync_attempts?: number
          sync_error?: string | null
          sync_status?: string
          updated_at?: string
        }
        Update: {
          appointment_id?: string
          attribution?: Json
          booking_type_id?: string
          created_at?: string
          form_session_id?: string | null
          id?: string
          idempotency_key?: string
          invitee_email?: string
          invitee_name?: string
          invitee_phone?: string | null
          last_sync_at?: string | null
          lead_id?: string
          manage_token_hash?: string
          organization_id?: string
          reschedule_count?: number
          rescheduled_at?: string | null
          status?: string
          sync_attempts?: number
          sync_error?: string | null
          sync_status?: string
          updated_at?: string
        }
        Relationships: []
      }
      ad_budget_api_snapshots: {
        Row: {
          account_status: number | null
          ad_account_id: string
          amount_due: number | null
          amount_spent: number | null
          is_prepay: boolean | null
          organization_id: string
          spend_cap: number | null
          synced_at: string
        }
        Insert: {
          account_status?: number | null
          ad_account_id: string
          amount_due?: number | null
          amount_spent?: number | null
          is_prepay?: boolean | null
          organization_id: string
          spend_cap?: number | null
          synced_at: string
        }
        Update: {
          account_status?: number | null
          ad_account_id?: string
          amount_due?: number | null
          amount_spent?: number | null
          is_prepay?: boolean | null
          organization_id?: string
          spend_cap?: number | null
          synced_at?: string
        }
        Relationships: []
      }

    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      save_commercial_record: {
        Args: { p_lead_id: string; p_kind: string; p_data: Json; p_engine_version: string }
        Returns: Database["public"]["Tables"]["commercial_records"]["Row"]
      }
      current_profile_organization_id: { Args: never; Returns: string }
      get_aggregated_metrics_for_entities: {
        Args: {
          p_organization_id: string
          p_entity_type: string
          p_entity_ids: string[]
          p_since: string
          p_until: string
        }
        Returns: {
          entity_id: string
          spend: number
          impressions: number | null
          clicks: number | null
          leads: number | null
          conversations_started: number | null
          purchases: number | null
          conversion_value: number | null
          add_to_cart: number | null
        }[]
      }
      move_lead_to_stage: {
        Args: { p_lead_id: string; p_target_stage_id: string }
        Returns: Database["public"]["Tables"]["leads"]["Row"]
      }
      move_production_task_to_stage: {
        Args: { p_task_id: string; p_target_stage_id: string }
        Returns: Database["public"]["Tables"]["production_tasks"]["Row"]
      }
      create_production_stage: {
        Args: { p_name: string }
        Returns: Database["public"]["Tables"]["production_stages"]["Row"]
      }
      update_production_stage: {
        Args: { p_stage_id: string; p_name: string | null; p_active: boolean | null }
        Returns: Database["public"]["Tables"]["production_stages"]["Row"]
      }
      reorder_production_stages: {
        Args: { p_stage_ids: string[] }
        Returns: undefined
      }
      delete_production_stage: {
        Args: { p_stage_id: string; p_reassign_to_stage_id: string | null }
        Returns: undefined
      }
      create_lead_with_pipeline: {
        Args: { p_lead: Json }
        Returns: Database["public"]["Tables"]["leads"]["Row"]
      }
      create_lead_from_integration: {
        Args: {
          p_integration_credential_id: string
          p_external_submission_id: string
          p_lead: Json
          p_attribution: Json
          p_raw_payload: Json
        }
        Returns: {
          lead_id: string
          submission_id: string
          is_new_lead: boolean
          duplicate_submission: boolean
        }[]
      }
      create_pipeline_stage: {
        Args: { p_pipeline_id: string; p_name: string }
        Returns: Database["public"]["Tables"]["pipeline_stages"]["Row"]
      }
      update_pipeline_stage: {
        Args: { p_stage_id: string; p_name: string | null; p_active: boolean | null }
        Returns: Database["public"]["Tables"]["pipeline_stages"]["Row"]
      }
      reorder_pipeline_stages: {
        Args: { p_pipeline_id: string; p_stage_ids: string[] }
        Returns: undefined
      }
      delete_pipeline_stage: {
        Args: { p_stage_id: string; p_reassign_to_stage_id: string | null }
        Returns: undefined
      }
      close_lead_won: {
        Args: {
          p_lead_id: string
          p_target_stage_id: string
          p_mrr: number | null
          p_tcv: number | null
          p_note: string | null
        }
        Returns: { lead_id: string; deal_id: string }[]
      }
      close_lead_lost: {
        Args: {
          p_lead_id: string
          p_target_stage_id: string
          p_lost_reason_id: string | null
          p_lost_note: string | null
        }
        Returns: Database["public"]["Tables"]["leads"]["Row"]
      }
      get_meta_integration_settings: {
        Args: never
        Returns: {
          pixel_id: string | null
          conversion_value_mode: Database["public"]["Enums"]["meta_conversion_value_mode"]
          active: boolean
          has_access_token: boolean
        }[]
      }
      get_meta_access_token: {
        Args: { p_organization_id: string; p_encryption_key: string }
        Returns: string | null
      }
      upsert_meta_integration: {
        Args: {
          p_pixel_id: string | null
          p_access_token: string | null
          p_encryption_key: string | null
          p_conversion_value_mode: Database["public"]["Enums"]["meta_conversion_value_mode"] | null
          p_active: boolean | null
        }
        Returns: {
          pixel_id: string | null
          conversion_value_mode: Database["public"]["Enums"]["meta_conversion_value_mode"]
          active: boolean
          has_access_token: boolean
        }[]
      }
      get_meta_marketing_integration_settings: {
        Args: never
        Returns: { api_version: string; active: boolean; has_access_token: boolean }[]
      }
      get_meta_marketing_access_token: {
        Args: { p_organization_id: string; p_encryption_key: string }
        Returns: string | null
      }
      upsert_meta_marketing_integration: {
        Args: {
          p_api_version: string | null
          p_access_token: string | null
          p_encryption_key: string | null
          p_active: boolean | null
        }
        Returns: { api_version: string; active: boolean; has_access_token: boolean }[]
      }
      admin_create_team_member_profile: {
        Args: {
          p_user_id: string
          p_name: string
          p_email: string
          p_role: Database["public"]["Enums"]["user_role"]
        }
        Returns: Database["public"]["Tables"]["profiles"]["Row"]
      }
      admin_update_team_member: {
        Args: {
          p_profile_id: string
          p_name: string
          p_role: Database["public"]["Enums"]["user_role"]
          p_active: boolean
        }
        Returns: Database["public"]["Tables"]["profiles"]["Row"]
      }
      update_organization_settings: {
        Args: {
          p_legal_name: string | null
          p_tax_id: string | null
          p_address: string | null
          p_phone: string | null
          p_email: string | null
          p_logo_url: string | null
          p_timezone: string | null
        }
        Returns: Database["public"]["Tables"]["organizations"]["Row"]
      }
      create_budget_period: {
        Args: {
          p_client_id: string
          p_ad_account_ids: string[]
          p_starts_at: string
          p_ends_at: string
          p_planned_amount: number
        }
        Returns: Database["public"]["Tables"]["budget_periods"]["Row"]
      }
      add_budget_period_adjustment: {
        Args: { p_budget_period_id: string; p_amount: number }
        Returns: Database["public"]["Tables"]["budget_periods"]["Row"]
      }
      close_budget_period: {
        Args: { p_budget_period_id: string }
        Returns: Database["public"]["Tables"]["budget_periods"]["Row"]
      }
      record_meta_marketing_alerts: {
        Args: { p_client_id: string; p_alerts: Json }
        Returns: undefined
      }
    }
    Enums: {
      lead_temperature: "COLD" | "WARM" | "HOT"
      user_role: "ADMIN" | "SALES" | "PRODUCTION"
      pipeline_stage_type: "OPEN" | "WON" | "LOST"
      meta_conversion_value_mode: "MRR" | "TCV" | "FIRST_PAYMENT"
      conversion_event_status: "PENDING" | "SENT" | "FAILED"
      client_status: "ACTIVE" | "PAUSED" | "CHURNED"
      client_service_billing_type: "ONE_TIME" | "RECURRING"
      production_task_priority: "LOW" | "MEDIUM" | "HIGH"
      production_task_recurrence: "NONE" | "WEEKLY" | "BIWEEKLY" | "MONTHLY"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      lead_temperature: ["COLD", "WARM", "HOT"],
      user_role: ["ADMIN", "SALES", "PRODUCTION"],
      pipeline_stage_type: ["OPEN", "WON", "LOST"],
      meta_conversion_value_mode: ["MRR", "TCV"],
      conversion_event_status: ["PENDING", "SENT", "FAILED"],
      client_status: ["ACTIVE", "PAUSED", "CHURNED"],
      client_service_billing_type: ["ONE_TIME", "RECURRING"],
      production_task_priority: ["LOW", "MEDIUM", "HIGH"],
      production_task_recurrence: ["NONE", "WEEKLY", "BIWEEKLY", "MONTHLY"],
    },
  },
} as const
