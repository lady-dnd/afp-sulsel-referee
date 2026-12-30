export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      account_approval_whatsapp_notifications: {
        Row: {
          approved_by: string | null
          created_at: string
          id: string
          sent_at: string | null
          updated_at: string
          user_id: string
          whatsapp_error_code: string | null
          whatsapp_message_id: string | null
          whatsapp_provider: string | null
          whatsapp_request_id: string | null
          whatsapp_status: string
        }
        ComputedFields: never
        Insert: {
          approved_by?: string | null
          created_at?: string
          id?: string
          sent_at?: string | null
          updated_at?: string
          user_id: string
          whatsapp_error_code?: string | null
          whatsapp_message_id?: string | null
          whatsapp_provider?: string | null
          whatsapp_request_id?: string | null
          whatsapp_status?: string
        }
        Update: {
          approved_by?: string | null
          created_at?: string
          id?: string
          sent_at?: string | null
          updated_at?: string
          user_id?: string
          whatsapp_error_code?: string | null
          whatsapp_message_id?: string | null
          whatsapp_provider?: string | null
          whatsapp_request_id?: string | null
          whatsapp_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "account_approval_whatsapp_notifications_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_approval_whatsapp_notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      account_registration_contacts: {
        Row: {
          created_at: string
          updated_at: string
          user_id: string
          whatsapp_number: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          updated_at?: string
          user_id: string
          whatsapp_number: string
        }
        Update: {
          created_at?: string
          updated_at?: string
          user_id?: string
          whatsapp_number?: string
        }
        Relationships: [
          {
            foreignKeyName: "account_registration_contacts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      account_registration_whatsapp_notifications: {
        Row: {
          created_at: string
          sent_at: string | null
          updated_at: string
          user_id: string
          whatsapp_error_code: string | null
          whatsapp_message_id: string | null
          whatsapp_provider: string | null
          whatsapp_status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          sent_at?: string | null
          updated_at?: string
          user_id: string
          whatsapp_error_code?: string | null
          whatsapp_message_id?: string | null
          whatsapp_provider?: string | null
          whatsapp_status?: string
        }
        Update: {
          created_at?: string
          sent_at?: string | null
          updated_at?: string
          user_id?: string
          whatsapp_error_code?: string | null
          whatsapp_message_id?: string | null
          whatsapp_provider?: string | null
          whatsapp_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "account_registration_whatsapp_notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      activity_logs: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string | null
          entity: string
          entity_id: string | null
          id: string
          metadata: Json | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string | null
          entity: string
          entity_id?: string | null
          id?: string
          metadata?: Json | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string | null
          entity?: string
          entity_id?: string | null
          id?: string
          metadata?: Json | null
        }
        Relationships: []
      }
      assignment_notifications: {
        Row: {
          assignment_id: string
          created_at: string
          email_error_code: string | null
          email_sent_at: string | null
          email_status: string
          id: string
          updated_at: string
          whatsapp_error_code: string | null
          whatsapp_message_id: string | null
          whatsapp_provider: string | null
          whatsapp_request_id: number | null
          whatsapp_sent_at: string | null
          whatsapp_status: string
        }
        ComputedFields: never
        Insert: {
          assignment_id: string
          created_at?: string
          email_error_code?: string | null
          email_sent_at?: string | null
          email_status?: string
          id?: string
          updated_at?: string
          whatsapp_error_code?: string | null
          whatsapp_message_id?: string | null
          whatsapp_provider?: string | null
          whatsapp_request_id?: number | null
          whatsapp_sent_at?: string | null
          whatsapp_status?: string
        }
        Update: {
          assignment_id?: string
          created_at?: string
          email_error_code?: string | null
          email_sent_at?: string | null
          email_status?: string
          id?: string
          updated_at?: string
          whatsapp_error_code?: string | null
          whatsapp_message_id?: string | null
          whatsapp_provider?: string | null
          whatsapp_request_id?: number | null
          whatsapp_sent_at?: string | null
          whatsapp_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "assignment_notifications_assignment_fk"
            columns: ["assignment_id"]
            isOneToOne: true
            referencedRelation: "event_assignments"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string | null
          entity_id: string
          entity_type: string
          id: string
          metadata: Json | null
          new_data: Json | null
          old_data: Json | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string | null
          entity_id: string
          entity_type: string
          id?: string
          metadata?: Json | null
          new_data?: Json | null
          old_data?: Json | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string | null
          entity_id?: string
          entity_type?: string
          id?: string
          metadata?: Json | null
          new_data?: Json | null
          old_data?: Json | null
        }
        Relationships: []
      }
      auth_attempts: {
        Row: {
          attempt_type: string
          created_at: string | null
          email: string
          id: string
          ip_address: unknown
          success: boolean
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          attempt_type: string
          created_at?: string | null
          email: string
          id?: string
          ip_address?: unknown
          success: boolean
          user_agent?: string | null
        }
        Update: {
          attempt_type?: string
          created_at?: string | null
          email?: string
          id?: string
          ip_address?: unknown
          success?: boolean
          user_agent?: string | null
        }
        Relationships: []
      }
      auth_event_logs: {
        Row: {
          created_at: string
          event: string
          id: string
          identifier_hash: string | null
          metadata: Json | null
          success: boolean
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event: string
          id?: string
          identifier_hash?: string | null
          metadata?: Json | null
          success: boolean
          user_id?: string | null
        }
        Update: {
          created_at?: string
          event?: string
          id?: string
          identifier_hash?: string | null
          metadata?: Json | null
          success?: boolean
          user_id?: string | null
        }
        Relationships: []
      }
      card_verification_logs: {
        Row: {
          card_id: string
          id: string
          ip_address: string | null
          location: string | null
          user_agent: string | null
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          card_id: string
          id?: string
          ip_address?: string | null
          location?: string | null
          user_agent?: string | null
          verified_at?: string | null
        }
        Update: {
          card_id?: string
          id?: string
          ip_address?: string | null
          location?: string | null
          user_agent?: string | null
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "card_verification_logs_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "referee_cards"
            referencedColumns: ["id"]
          },
        ]
      }
      club_managers: {
        Row: {
          club_id: string
          created_at: string
          is_active: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          created_at?: string
          is_active?: boolean
          user_id: string
        }
        Update: {
          club_id?: string
          created_at?: string
          is_active?: boolean
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_managers_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_managers_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      clubs: {
        Row: {
          address: string | null
          code: string | null
          created_at: string
          email: string | null
          id: string
          is_verified: boolean
          kabupaten_kota_id: string
          legal_doc_url: string | null
          logo_url: string | null
          name: string
          owner_user_id: string | null
          phone: string | null
          updated_at: string
          verification_notes: string | null
          verification_status: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          code?: string | null
          created_at?: string
          email?: string | null
          id?: string
          is_verified?: boolean
          kabupaten_kota_id: string
          legal_doc_url?: string | null
          logo_url?: string | null
          name: string
          owner_user_id?: string | null
          phone?: string | null
          updated_at?: string
          verification_notes?: string | null
          verification_status?: string
        }
        Update: {
          address?: string | null
          code?: string | null
          created_at?: string
          email?: string | null
          id?: string
          is_verified?: boolean
          kabupaten_kota_id?: string
          legal_doc_url?: string | null
          logo_url?: string | null
          name?: string
          owner_user_id?: string | null
          phone?: string | null
          updated_at?: string
          verification_notes?: string | null
          verification_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "clubs_kabupaten_kota_id_fkey"
            columns: ["kabupaten_kota_id"]
            isOneToOne: false
            referencedRelation: "kabupaten_kota"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clubs_owner_user_id_fkey"
            columns: ["owner_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      database_backup_runs: {
        Row: {
          actor_id: string | null
          backup_type: string
          checksum_sha256: string | null
          completed_at: string | null
          created_at: string
          error_code: string | null
          error_message: string | null
          file_name: string | null
          file_size_bytes: number | null
          format: string
          google_drive_file_id: string | null
          google_drive_file_url: string | null
          id: string
          retention_expires_at: string | null
          row_count: number
          started_at: string | null
          status: string
          storage_path: string | null
          table_count: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          backup_type: string
          checksum_sha256?: string | null
          completed_at?: string | null
          created_at?: string
          error_code?: string | null
          error_message?: string | null
          file_name?: string | null
          file_size_bytes?: number | null
          format: string
          google_drive_file_id?: string | null
          google_drive_file_url?: string | null
          id?: string
          retention_expires_at?: string | null
          row_count?: number
          started_at?: string | null
          status?: string
          storage_path?: string | null
          table_count?: number
          updated_at?: string
        }
        Update: {
          actor_id?: string | null
          backup_type?: string
          checksum_sha256?: string | null
          completed_at?: string | null
          created_at?: string
          error_code?: string | null
          error_message?: string | null
          file_name?: string | null
          file_size_bytes?: number | null
          format?: string
          google_drive_file_id?: string | null
          google_drive_file_url?: string | null
          id?: string
          retention_expires_at?: string | null
          row_count?: number
          started_at?: string | null
          status?: string
          storage_path?: string | null
          table_count?: number
          updated_at?: string
        }
        Relationships: []
      }
      database_backup_settings: {
        Row: {
          created_at: string
          enabled: boolean
          format: string
          google_drive_enabled: boolean
          google_drive_folder_id: string | null
          id: number
          retention_count: number
          retention_days: number
          schedule_reference: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          enabled?: boolean
          format?: string
          google_drive_enabled?: boolean
          google_drive_folder_id?: string | null
          id?: number
          retention_count?: number
          retention_days?: number
          schedule_reference?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          enabled?: boolean
          format?: string
          google_drive_enabled?: boolean
          google_drive_folder_id?: string | null
          id?: number
          retention_count?: number
          retention_days?: number
          schedule_reference?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      discussion_replies: {
        Row: {
          author_id: string
          content: string
          created_at: string | null
          id: string
          is_solution: boolean | null
          parent_reply_id: string | null
          topic_id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          author_id: string
          content: string
          created_at?: string | null
          id?: string
          is_solution?: boolean | null
          parent_reply_id?: string | null
          topic_id: string
          updated_at?: string | null
        }
        Update: {
          author_id?: string
          content?: string
          created_at?: string | null
          id?: string
          is_solution?: boolean | null
          parent_reply_id?: string | null
          topic_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "discussion_replies_parent_reply_id_fkey"
            columns: ["parent_reply_id"]
            isOneToOne: false
            referencedRelation: "discussion_replies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "discussion_replies_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "discussion_topics"
            referencedColumns: ["id"]
          },
        ]
      }
      discussion_topics: {
        Row: {
          author_id: string
          category: string
          content: string
          created_at: string | null
          id: string
          is_locked: boolean | null
          is_pinned: boolean | null
          last_activity_at: string | null
          law_reference: string | null
          replies_count: number | null
          title: string
          updated_at: string | null
          views_count: number | null
        }
        ComputedFields: never
        Insert: {
          author_id: string
          category: string
          content: string
          created_at?: string | null
          id?: string
          is_locked?: boolean | null
          is_pinned?: boolean | null
          last_activity_at?: string | null
          law_reference?: string | null
          replies_count?: number | null
          title: string
          updated_at?: string | null
          views_count?: number | null
        }
        Update: {
          author_id?: string
          category?: string
          content?: string
          created_at?: string | null
          id?: string
          is_locked?: boolean | null
          is_pinned?: boolean | null
          last_activity_at?: string | null
          law_reference?: string | null
          replies_count?: number | null
          title?: string
          updated_at?: string | null
          views_count?: number | null
        }
        Relationships: []
      }
      evaluation_criteria: {
        Row: {
          created_at: string | null
          description: string | null
          id: string
          is_active: boolean | null
          name: string
          sort_order: number | null
          updated_at: string | null
          weight: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          description?: string | null
          id?: string
          is_active?: boolean | null
          name: string
          sort_order?: number | null
          updated_at?: string | null
          weight?: number
        }
        Update: {
          created_at?: string | null
          description?: string | null
          id?: string
          is_active?: boolean | null
          name?: string
          sort_order?: number | null
          updated_at?: string | null
          weight?: number
        }
        Relationships: []
      }
      evaluation_scores: {
        Row: {
          created_at: string | null
          criteria_id: string
          evaluation_id: string
          id: string
          notes: string | null
          score: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          criteria_id: string
          evaluation_id: string
          id?: string
          notes?: string | null
          score: number
        }
        Update: {
          created_at?: string | null
          criteria_id?: string
          evaluation_id?: string
          id?: string
          notes?: string | null
          score?: number
        }
        Relationships: [
          {
            foreignKeyName: "evaluation_scores_criteria_id_fkey"
            columns: ["criteria_id"]
            isOneToOne: false
            referencedRelation: "evaluation_criteria"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evaluation_scores_evaluation_id_fkey"
            columns: ["evaluation_id"]
            isOneToOne: false
            referencedRelation: "evaluations"
            referencedColumns: ["id"]
          },
        ]
      }
      evaluations: {
        Row: {
          created_at: string | null
          evaluator_id: string | null
          event_id: string | null
          id: string
          notes: string | null
          referee_id: string
          status: string | null
          submitted_at: string | null
          total_score: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          evaluator_id?: string | null
          event_id?: string | null
          id?: string
          notes?: string | null
          referee_id: string
          status?: string | null
          submitted_at?: string | null
          total_score?: number | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          evaluator_id?: string | null
          event_id?: string | null
          id?: string
          notes?: string | null
          referee_id?: string
          status?: string | null
          submitted_at?: string | null
          total_score?: number | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "evaluations_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "active_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evaluations_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evaluations_referee_id_fkey"
            columns: ["referee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      event_applicant_contacts: {
        Row: {
          applicant_email: string | null
          applicant_phone: string | null
          created_at: string | null
          event_id: string
          id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          applicant_email?: string | null
          applicant_phone?: string | null
          created_at?: string | null
          event_id: string
          id?: string
          updated_at?: string | null
        }
        Update: {
          applicant_email?: string | null
          applicant_phone?: string | null
          created_at?: string | null
          event_id?: string
          id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_applicant_contacts_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: true
            referencedRelation: "active_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_applicant_contacts_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: true
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_approvals: {
        Row: {
          action: string | null
          approved_by: string | null
          approver_id: string | null
          created_at: string | null
          event_id: string
          from_status: string | null
          id: string
          notes: string | null
          status: string
          to_status: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          action?: string | null
          approved_by?: string | null
          approver_id?: string | null
          created_at?: string | null
          event_id: string
          from_status?: string | null
          id?: string
          notes?: string | null
          status?: string
          to_status?: string | null
          updated_at?: string | null
        }
        Update: {
          action?: string | null
          approved_by?: string | null
          approver_id?: string | null
          created_at?: string | null
          event_id?: string
          from_status?: string | null
          id?: string
          notes?: string | null
          status?: string
          to_status?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_approvals_approver_id_fkey"
            columns: ["approver_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_approvals_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "active_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_approvals_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_assignments: {
        Row: {
          cancellation_reason: string | null
          cancelled_by: string | null
          created_at: string | null
          deleted_at: string | null
          event_id: string
          id: string
          referee_id: string
          role: string | null
          status: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          cancellation_reason?: string | null
          cancelled_by?: string | null
          created_at?: string | null
          deleted_at?: string | null
          event_id: string
          id?: string
          referee_id: string
          role?: string | null
          status?: string | null
          updated_at?: string | null
        }
        Update: {
          cancellation_reason?: string | null
          cancelled_by?: string | null
          created_at?: string | null
          deleted_at?: string | null
          event_id?: string
          id?: string
          referee_id?: string
          role?: string | null
          status?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_assignments_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "active_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_assignments_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_assignments_referee_id_fkey"
            columns: ["referee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      event_categories: {
        Row: {
          break_duration_minutes: number
          category_type: Database["public"]["Enums"]["tournament_category_type"]
          created_at: string
          description: string | null
          event_id: string
          extra_time_minutes: number
          gender: string
          id: string
          is_active: boolean
          match_duration_minutes: number
          max_birth_date: string | null
          max_officials: number
          max_players: number
          max_teams: number
          min_birth_date: string | null
          min_players: number
          name: string
          red_card_fine: number
          registration_deadline: string | null
          registration_fee: number
          updated_at: string
          yellow_card_fine: number
        }
        ComputedFields: never
        Insert: {
          break_duration_minutes?: number
          category_type: Database["public"]["Enums"]["tournament_category_type"]
          created_at?: string
          description?: string | null
          event_id: string
          extra_time_minutes?: number
          gender?: string
          id?: string
          is_active?: boolean
          match_duration_minutes?: number
          max_birth_date?: string | null
          max_officials?: number
          max_players?: number
          max_teams?: number
          min_birth_date?: string | null
          min_players?: number
          name: string
          red_card_fine?: number
          registration_deadline?: string | null
          registration_fee?: number
          updated_at?: string
          yellow_card_fine?: number
        }
        Update: {
          break_duration_minutes?: number
          category_type?: Database["public"]["Enums"]["tournament_category_type"]
          created_at?: string
          description?: string | null
          event_id?: string
          extra_time_minutes?: number
          gender?: string
          id?: string
          is_active?: boolean
          match_duration_minutes?: number
          max_birth_date?: string | null
          max_officials?: number
          max_players?: number
          max_teams?: number
          min_birth_date?: string | null
          min_players?: number
          name?: string
          red_card_fine?: number
          registration_deadline?: string | null
          registration_fee?: number
          updated_at?: string
          yellow_card_fine?: number
        }
        Relationships: [
          {
            foreignKeyName: "event_categories_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "active_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_categories_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_completion_notifications: {
        Row: {
          channel: string
          claim_id: string | null
          claimed_at: string | null
          created_at: string
          error_code: string | null
          event_id: string
          expires_at: string | null
          id: string
          provider: string | null
          provider_message_id: string | null
          provider_request_id: string | null
          referee_id: string
          sent_at: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          channel: string
          claim_id?: string | null
          claimed_at?: string | null
          created_at?: string
          error_code?: string | null
          event_id: string
          expires_at?: string | null
          id?: string
          provider?: string | null
          provider_message_id?: string | null
          provider_request_id?: string | null
          referee_id: string
          sent_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          channel?: string
          claim_id?: string | null
          claimed_at?: string | null
          created_at?: string
          error_code?: string | null
          event_id?: string
          expires_at?: string | null
          id?: string
          provider?: string | null
          provider_message_id?: string | null
          provider_request_id?: string | null
          referee_id?: string
          sent_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_completion_notifications_event_fk"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "active_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_completion_notifications_event_fk"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_completion_notifications_referee_fk"
            columns: ["referee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      event_logs: {
        Row: {
          action: string
          created_at: string | null
          event_id: string | null
          from_status: string | null
          id: string
          performed_by: string | null
          to_status: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string | null
          event_id?: string | null
          from_status?: string | null
          id?: string
          performed_by?: string | null
          to_status?: string | null
        }
        Update: {
          action?: string
          created_at?: string | null
          event_id?: string | null
          from_status?: string | null
          id?: string
          performed_by?: string | null
          to_status?: string | null
        }
        Relationships: []
      }
      event_matches: {
        Row: {
          away_placeholder: string | null
          away_team_id: string | null
          category_id: string | null
          court_name: string | null
          created_at: string
          current_period: Database["public"]["Enums"]["match_period"]
          ended_at: string | null
          event_id: string
          finalized_at: string | null
          finalized_by: string | null
          fouls_a_extra_time_1: number
          fouls_a_extra_time_2: number
          fouls_a_half_1: number
          fouls_a_half_2: number
          fouls_b_extra_time_1: number
          fouls_b_extra_time_2: number
          fouls_b_half_1: number
          fouls_b_half_2: number
          group_name: string | null
          home_placeholder: string | null
          home_team_id: string | null
          id: string
          kickoff_time: string
          match_commissioner_id: string | null
          match_date: string
          match_notes: string | null
          match_number: number
          notes: string | null
          referee_1_id: string | null
          referee_2_id: string | null
          referee_3_id: string | null
          round_number: number
          scheduled_kickoff: string
          score_a: number
          score_b: number
          score_team_a: number
          score_team_b: number
          stage_round: string | null
          stage_type: Database["public"]["Enums"]["tournament_stage_type"]
          started_at: string | null
          status: string
          status_code: Database["public"]["Enums"]["match_status"]
          team_a_name: string
          team_b_name: string
          timekeeper_id: string | null
          updated_at: string
          venue_court: string | null
        }
        ComputedFields: never
        Insert: {
          away_placeholder?: string | null
          away_team_id?: string | null
          category_id?: string | null
          court_name?: string | null
          created_at?: string
          current_period?: Database["public"]["Enums"]["match_period"]
          ended_at?: string | null
          event_id: string
          finalized_at?: string | null
          finalized_by?: string | null
          fouls_a_extra_time_1?: number
          fouls_a_extra_time_2?: number
          fouls_a_half_1?: number
          fouls_a_half_2?: number
          fouls_b_extra_time_1?: number
          fouls_b_extra_time_2?: number
          fouls_b_half_1?: number
          fouls_b_half_2?: number
          group_name?: string | null
          home_placeholder?: string | null
          home_team_id?: string | null
          id?: string
          kickoff_time: string
          match_commissioner_id?: string | null
          match_date: string
          match_notes?: string | null
          match_number: number
          notes?: string | null
          referee_1_id?: string | null
          referee_2_id?: string | null
          referee_3_id?: string | null
          round_number?: number
          scheduled_kickoff: string
          score_a?: number
          score_b?: number
          score_team_a?: number
          score_team_b?: number
          stage_round?: string | null
          stage_type?: Database["public"]["Enums"]["tournament_stage_type"]
          started_at?: string | null
          status?: string
          status_code?: Database["public"]["Enums"]["match_status"]
          team_a_name: string
          team_b_name: string
          timekeeper_id?: string | null
          updated_at?: string
          venue_court?: string | null
        }
        Update: {
          away_placeholder?: string | null
          away_team_id?: string | null
          category_id?: string | null
          court_name?: string | null
          created_at?: string
          current_period?: Database["public"]["Enums"]["match_period"]
          ended_at?: string | null
          event_id?: string
          finalized_at?: string | null
          finalized_by?: string | null
          fouls_a_extra_time_1?: number
          fouls_a_extra_time_2?: number
          fouls_a_half_1?: number
          fouls_a_half_2?: number
          fouls_b_extra_time_1?: number
          fouls_b_extra_time_2?: number
          fouls_b_half_1?: number
          fouls_b_half_2?: number
          group_name?: string | null
          home_placeholder?: string | null
          home_team_id?: string | null
          id?: string
          kickoff_time?: string
          match_commissioner_id?: string | null
          match_date?: string
          match_notes?: string | null
          match_number?: number
          notes?: string | null
          referee_1_id?: string | null
          referee_2_id?: string | null
          referee_3_id?: string | null
          round_number?: number
          scheduled_kickoff?: string
          score_a?: number
          score_b?: number
          score_team_a?: number
          score_team_b?: number
          stage_round?: string | null
          stage_type?: Database["public"]["Enums"]["tournament_stage_type"]
          started_at?: string | null
          status?: string
          status_code?: Database["public"]["Enums"]["match_status"]
          team_a_name?: string
          team_b_name?: string
          timekeeper_id?: string | null
          updated_at?: string
          venue_court?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_matches_away_team_id_fkey"
            columns: ["away_team_id"]
            isOneToOne: false
            referencedRelation: "event_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_matches_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "event_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_matches_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "active_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_matches_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_matches_finalized_by_fkey"
            columns: ["finalized_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_matches_home_team_id_fkey"
            columns: ["home_team_id"]
            isOneToOne: false
            referencedRelation: "event_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_matches_match_commissioner_id_fkey"
            columns: ["match_commissioner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_matches_referee_1_id_fkey"
            columns: ["referee_1_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_matches_referee_2_id_fkey"
            columns: ["referee_2_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_matches_referee_3_id_fkey"
            columns: ["referee_3_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_matches_timekeeper_id_fkey"
            columns: ["timekeeper_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      event_player_jersey_locks: {
        Row: {
          event_id: string
          jersey_number: number
          locked_at: string
          player_id: string
          team_id: string
        }
        ComputedFields: never
        Insert: {
          event_id: string
          jersey_number: number
          locked_at?: string
          player_id: string
          team_id: string
        }
        Update: {
          event_id?: string
          jersey_number?: number
          locked_at?: string
          player_id?: string
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_player_jersey_locks_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "active_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_player_jersey_locks_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_player_jersey_locks_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_player_jersey_locks_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "event_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      event_team_deposit_submissions: {
        Row: {
          amount: number
          id: string
          proof_path: string
          review_notes: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          team_id: string
          uploaded_at: string
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          id?: string
          proof_path: string
          review_notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          team_id: string
          uploaded_at?: string
          uploaded_by: string
        }
        Update: {
          amount?: number
          id?: string
          proof_path?: string
          review_notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          team_id?: string
          uploaded_at?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_team_deposit_submissions_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_team_deposit_submissions_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "event_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_team_deposit_submissions_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      event_team_officials: {
        Row: {
          created_at: string
          full_name: string
          id: string
          id_card_number: string | null
          license_number: string | null
          license_type: string | null
          official_id: string | null
          phone: string
          role: string
          team_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          full_name: string
          id?: string
          id_card_number?: string | null
          license_number?: string | null
          license_type?: string | null
          official_id?: string | null
          phone: string
          role: string
          team_id: string
        }
        Update: {
          created_at?: string
          full_name?: string
          id?: string
          id_card_number?: string | null
          license_number?: string | null
          license_type?: string | null
          official_id?: string | null
          phone?: string
          role?: string
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_team_officials_official_id_fkey"
            columns: ["official_id"]
            isOneToOne: false
            referencedRelation: "tournament_official_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_team_officials_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "event_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      event_team_registration_candidates: {
        Row: {
          accepted_team_id: string | null
          category_id: string
          club_id: string | null
          created_at: string
          created_by: string
          decided_at: string | null
          event_id: string
          id: string
          manager_user_id: string
          school_id: string | null
          status: string
          team_name: string
        }
        ComputedFields: never
        Insert: {
          accepted_team_id?: string | null
          category_id: string
          club_id?: string | null
          created_at?: string
          created_by: string
          decided_at?: string | null
          event_id: string
          id?: string
          manager_user_id: string
          school_id?: string | null
          status?: string
          team_name: string
        }
        Update: {
          accepted_team_id?: string | null
          category_id?: string
          club_id?: string | null
          created_at?: string
          created_by?: string
          decided_at?: string | null
          event_id?: string
          id?: string
          manager_user_id?: string
          school_id?: string | null
          status?: string
          team_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_team_registration_candidates_accepted_team_id_fkey"
            columns: ["accepted_team_id"]
            isOneToOne: false
            referencedRelation: "event_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_team_registration_candidates_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "event_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_team_registration_candidates_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_team_registration_candidates_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_team_registration_candidates_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "active_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_team_registration_candidates_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_team_registration_candidates_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      event_team_rosters: {
        Row: {
          created_at: string
          id: string
          is_captain: boolean
          jersey_number: number
          player_id: string
          position: string
          screening_reason: string | null
          screening_status: Database["public"]["Enums"]["roster_player_status"]
          team_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_captain?: boolean
          jersey_number: number
          player_id: string
          position: string
          screening_reason?: string | null
          screening_status?: Database["public"]["Enums"]["roster_player_status"]
          team_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_captain?: boolean
          jersey_number?: number
          player_id?: string
          position?: string
          screening_reason?: string | null
          screening_status?: Database["public"]["Enums"]["roster_player_status"]
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_team_rosters_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_team_rosters_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "event_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      event_team_withdrawal_reviews: {
        Row: {
          amount: number
          id: string
          refund_reference: string | null
          requested_at: string
          resolution_notes: string | null
          resolved_at: string | null
          resolved_by: string | null
          status: string
          team_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          id?: string
          refund_reference?: string | null
          requested_at?: string
          resolution_notes?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          team_id: string
        }
        Update: {
          amount?: number
          id?: string
          refund_reference?: string | null
          requested_at?: string
          resolution_notes?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_team_withdrawal_reviews_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_team_withdrawal_reviews_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: true
            referencedRelation: "event_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      event_teams: {
        Row: {
          afk_regency_id: string | null
          category_id: string
          club_id: string | null
          created_at: string
          cross_region_permit_url: string | null
          deposit_amount_due: number | null
          deposit_due_at: string | null
          deposit_proof_path: string | null
          deposit_status: string
          deposit_verified_at: string | null
          deposit_verified_by: string | null
          event_id: string
          group_name: string | null
          id: string
          manager_name: string
          manager_phone: string
          manager_user_id: string
          official_color_primary: string | null
          official_color_secondary: string | null
          origin_regency_id: string | null
          payment_notes: string | null
          payment_proof_url: string | null
          payment_status: string
          payment_verified_at: string | null
          payment_verified_by: string | null
          pot_number: number
          registered_by: string | null
          registration_deadline_snapshot: string | null
          registration_fee_snapshot: number | null
          registration_origin: string
          registration_state: string
          roster_locked: boolean
          roster_locked_at: string | null
          roster_locked_by: string | null
          school_id: string | null
          screening_notes: string | null
          screening_verified_at: string | null
          screening_verified_by: string | null
          seed_number: number | null
          status: Database["public"]["Enums"]["event_team_status"]
          submitted_at: string | null
          team_name: string
          updated_at: string
          verified_at: string | null
          verified_by: string | null
          withdrawal_reason: string | null
          withdrawn_at: string | null
          withdrawn_by: string | null
        }
        ComputedFields: never
        Insert: {
          afk_regency_id?: string | null
          category_id: string
          club_id?: string | null
          created_at?: string
          cross_region_permit_url?: string | null
          deposit_amount_due?: number | null
          deposit_due_at?: string | null
          deposit_proof_path?: string | null
          deposit_status?: string
          deposit_verified_at?: string | null
          deposit_verified_by?: string | null
          event_id: string
          group_name?: string | null
          id?: string
          manager_name: string
          manager_phone: string
          manager_user_id: string
          official_color_primary?: string | null
          official_color_secondary?: string | null
          origin_regency_id?: string | null
          payment_notes?: string | null
          payment_proof_url?: string | null
          payment_status?: string
          payment_verified_at?: string | null
          payment_verified_by?: string | null
          pot_number?: number
          registered_by?: string | null
          registration_deadline_snapshot?: string | null
          registration_fee_snapshot?: number | null
          registration_origin?: string
          registration_state?: string
          roster_locked?: boolean
          roster_locked_at?: string | null
          roster_locked_by?: string | null
          school_id?: string | null
          screening_notes?: string | null
          screening_verified_at?: string | null
          screening_verified_by?: string | null
          seed_number?: number | null
          status?: Database["public"]["Enums"]["event_team_status"]
          submitted_at?: string | null
          team_name: string
          updated_at?: string
          verified_at?: string | null
          verified_by?: string | null
          withdrawal_reason?: string | null
          withdrawn_at?: string | null
          withdrawn_by?: string | null
        }
        Update: {
          afk_regency_id?: string | null
          category_id?: string
          club_id?: string | null
          created_at?: string
          cross_region_permit_url?: string | null
          deposit_amount_due?: number | null
          deposit_due_at?: string | null
          deposit_proof_path?: string | null
          deposit_status?: string
          deposit_verified_at?: string | null
          deposit_verified_by?: string | null
          event_id?: string
          group_name?: string | null
          id?: string
          manager_name?: string
          manager_phone?: string
          manager_user_id?: string
          official_color_primary?: string | null
          official_color_secondary?: string | null
          origin_regency_id?: string | null
          payment_notes?: string | null
          payment_proof_url?: string | null
          payment_status?: string
          payment_verified_at?: string | null
          payment_verified_by?: string | null
          pot_number?: number
          registered_by?: string | null
          registration_deadline_snapshot?: string | null
          registration_fee_snapshot?: number | null
          registration_origin?: string
          registration_state?: string
          roster_locked?: boolean
          roster_locked_at?: string | null
          roster_locked_by?: string | null
          school_id?: string | null
          screening_notes?: string | null
          screening_verified_at?: string | null
          screening_verified_by?: string | null
          seed_number?: number | null
          status?: Database["public"]["Enums"]["event_team_status"]
          submitted_at?: string | null
          team_name?: string
          updated_at?: string
          verified_at?: string | null
          verified_by?: string | null
          withdrawal_reason?: string | null
          withdrawn_at?: string | null
          withdrawn_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_teams_afk_regency_id_fkey"
            columns: ["afk_regency_id"]
            isOneToOne: false
            referencedRelation: "kabupaten_kota"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_teams_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "event_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_teams_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_teams_deposit_verified_by_fkey"
            columns: ["deposit_verified_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_teams_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "active_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_teams_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_teams_origin_regency_id_fkey"
            columns: ["origin_regency_id"]
            isOneToOne: false
            referencedRelation: "kabupaten_kota"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_teams_payment_verified_by_fkey"
            columns: ["payment_verified_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_teams_registered_by_fkey"
            columns: ["registered_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_teams_roster_locked_by_fkey"
            columns: ["roster_locked_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_teams_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_teams_screening_verified_by_fkey"
            columns: ["screening_verified_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_teams_withdrawn_by_fkey"
            columns: ["withdrawn_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      events: {
        Row: {
          allowed_regency_ids: string[] | null
          applicant_email: string | null
          applicant_name: string | null
          applicant_organization: string | null
          applicant_phone: string | null
          category: string | null
          created_at: string | null
          created_by: string | null
          date: string
          deleted_at: string | null
          description: string | null
          document_path: string | null
          end_date: string | null
          id: string
          kabupaten_kota_id: string | null
          location: string | null
          name: string
          organizer_user_id: string | null
          recommendation_number: string | null
          recommendation_phase: string | null
          recommendation_status: string
          recommendation_token: string | null
          red_card_fine: number
          referee_assignment_completed_at: string | null
          referee_assignment_completed_by: string | null
          referee_assignment_completion_key: string | null
          referee_assignment_finalized_at: string | null
          referee_assignment_finalized_by: string | null
          referee_assignment_letter_number: string | null
          referee_assignment_letter_token: string | null
          request_letter_number: string | null
          start_date: string | null
          status: string | null
          tournament_scope: Database["public"]["Enums"]["tournament_scope"]
          updated_at: string | null
          yellow_card_fine: number
        }
        ComputedFields: never
        Insert: {
          allowed_regency_ids?: string[] | null
          applicant_email?: string | null
          applicant_name?: string | null
          applicant_organization?: string | null
          applicant_phone?: string | null
          category?: string | null
          created_at?: string | null
          created_by?: string | null
          date: string
          deleted_at?: string | null
          description?: string | null
          document_path?: string | null
          end_date?: string | null
          id?: string
          kabupaten_kota_id?: string | null
          location?: string | null
          name: string
          organizer_user_id?: string | null
          recommendation_number?: string | null
          recommendation_phase?: string | null
          recommendation_status?: string
          recommendation_token?: string | null
          red_card_fine?: number
          referee_assignment_completed_at?: string | null
          referee_assignment_completed_by?: string | null
          referee_assignment_completion_key?: string | null
          referee_assignment_finalized_at?: string | null
          referee_assignment_finalized_by?: string | null
          referee_assignment_letter_number?: string | null
          referee_assignment_letter_token?: string | null
          request_letter_number?: string | null
          start_date?: string | null
          status?: string | null
          tournament_scope?: Database["public"]["Enums"]["tournament_scope"]
          updated_at?: string | null
          yellow_card_fine?: number
        }
        Update: {
          allowed_regency_ids?: string[] | null
          applicant_email?: string | null
          applicant_name?: string | null
          applicant_organization?: string | null
          applicant_phone?: string | null
          category?: string | null
          created_at?: string | null
          created_by?: string | null
          date?: string
          deleted_at?: string | null
          description?: string | null
          document_path?: string | null
          end_date?: string | null
          id?: string
          kabupaten_kota_id?: string | null
          location?: string | null
          name?: string
          organizer_user_id?: string | null
          recommendation_number?: string | null
          recommendation_phase?: string | null
          recommendation_status?: string
          recommendation_token?: string | null
          red_card_fine?: number
          referee_assignment_completed_at?: string | null
          referee_assignment_completed_by?: string | null
          referee_assignment_completion_key?: string | null
          referee_assignment_finalized_at?: string | null
          referee_assignment_finalized_by?: string | null
          referee_assignment_letter_number?: string | null
          referee_assignment_letter_token?: string | null
          request_letter_number?: string | null
          start_date?: string | null
          status?: string | null
          tournament_scope?: Database["public"]["Enums"]["tournament_scope"]
          updated_at?: string | null
          yellow_card_fine?: number
        }
        Relationships: [
          {
            foreignKeyName: "events_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_kabupaten_kota_id_fkey"
            columns: ["kabupaten_kota_id"]
            isOneToOne: false
            referencedRelation: "kabupaten_kota"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_organizer_user_id_fkey"
            columns: ["organizer_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_referee_assignment_finalized_by_fkey"
            columns: ["referee_assignment_finalized_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      honor_status_notification_outbox: {
        Row: {
          attempt_count: number
          channel: string
          claim_id: string | null
          claimed_at: string | null
          created_at: string
          delivery_status: string
          error_code: string | null
          expires_at: string | null
          honor_id: string
          honor_status: string
          id: string
          provider_message_id: string | null
          sent_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempt_count?: number
          channel: string
          claim_id?: string | null
          claimed_at?: string | null
          created_at?: string
          delivery_status?: string
          error_code?: string | null
          expires_at?: string | null
          honor_id: string
          honor_status: string
          id?: string
          provider_message_id?: string | null
          sent_at?: string | null
          updated_at?: string
        }
        Update: {
          attempt_count?: number
          channel?: string
          claim_id?: string | null
          claimed_at?: string | null
          created_at?: string
          delivery_status?: string
          error_code?: string | null
          expires_at?: string | null
          honor_id?: string
          honor_status?: string
          id?: string
          provider_message_id?: string | null
          sent_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "honor_status_notification_outbox_honor_id_fkey"
            columns: ["honor_id"]
            isOneToOne: false
            referencedRelation: "active_honors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "honor_status_notification_outbox_honor_id_fkey"
            columns: ["honor_id"]
            isOneToOne: false
            referencedRelation: "honors"
            referencedColumns: ["id"]
          },
        ]
      }
      honors: {
        Row: {
          amount: number
          created_at: string | null
          deleted_at: string | null
          disbursed_at: string | null
          disbursed_by: string | null
          disbursement_notes: string | null
          event_id: string | null
          id: string
          notes: string | null
          payment_reference: string | null
          referee_id: string
          status: string | null
          transfer_date: string | null
          transfer_proof_url: string | null
          transfer_reference: string | null
          updated_at: string | null
          verification_notes: string | null
          verified_at: string | null
          verified_by: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string | null
          deleted_at?: string | null
          disbursed_at?: string | null
          disbursed_by?: string | null
          disbursement_notes?: string | null
          event_id?: string | null
          id?: string
          notes?: string | null
          payment_reference?: string | null
          referee_id: string
          status?: string | null
          transfer_date?: string | null
          transfer_proof_url?: string | null
          transfer_reference?: string | null
          updated_at?: string | null
          verification_notes?: string | null
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          amount?: number
          created_at?: string | null
          deleted_at?: string | null
          disbursed_at?: string | null
          disbursed_by?: string | null
          disbursement_notes?: string | null
          event_id?: string | null
          id?: string
          notes?: string | null
          payment_reference?: string | null
          referee_id?: string
          status?: string | null
          transfer_date?: string | null
          transfer_proof_url?: string | null
          transfer_reference?: string | null
          updated_at?: string | null
          verification_notes?: string | null
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "honors_disbursed_by_fkey"
            columns: ["disbursed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "honors_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "active_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "honors_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "honors_referee_id_fkey"
            columns: ["referee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "honors_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      issued_documents: {
        Row: {
          content_hash: string
          created_at: string
          document_number: string
          document_type: string
          id: string
          issued_at: string
          issued_by: string | null
          revoked_at: string | null
          revoked_by: string | null
          revoked_reason: string | null
          snapshot: NonNullable<Json>
          source_entity_id: string
          source_entity_type: string
          status: string
          updated_at: string
          verification_token: string
        }
        ComputedFields: never
        Insert: {
          content_hash: string
          created_at?: string
          document_number: string
          document_type: string
          id?: string
          issued_at?: string
          issued_by?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          revoked_reason?: string | null
          snapshot?: NonNullable<Json>
          source_entity_id: string
          source_entity_type: string
          status?: string
          updated_at?: string
          verification_token: string
        }
        Update: {
          content_hash?: string
          created_at?: string
          document_number?: string
          document_type?: string
          id?: string
          issued_at?: string
          issued_by?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          revoked_reason?: string | null
          snapshot?: NonNullable<Json>
          source_entity_id?: string
          source_entity_type?: string
          status?: string
          updated_at?: string
          verification_token?: string
        }
        Relationships: []
      }
      kabupaten_kota: {
        Row: {
          code: string | null
          created_at: string | null
          id: string
          name: string
          provinsi_id: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          code?: string | null
          created_at?: string | null
          id?: string
          name: string
          provinsi_id?: string | null
          updated_at?: string | null
        }
        Update: {
          code?: string | null
          created_at?: string | null
          id?: string
          name?: string
          provinsi_id?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "kabupaten_kota_provinsi_id_fkey"
            columns: ["provinsi_id"]
            isOneToOne: false
            referencedRelation: "provinsi"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_course_certificates: {
        Row: {
          certificate_number: string | null
          course_id: string
          id: string
          issued_at: string | null
          issued_document_id: string | null
          user_id: string
          verification_token: string | null
        }
        ComputedFields: never
        Insert: {
          certificate_number?: string | null
          course_id: string
          id?: string
          issued_at?: string | null
          issued_document_id?: string | null
          user_id: string
          verification_token?: string | null
        }
        Update: {
          certificate_number?: string | null
          course_id?: string
          id?: string
          issued_at?: string | null
          issued_document_id?: string | null
          user_id?: string
          verification_token?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "learning_course_certificates_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "learning_courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "learning_course_certificates_issued_document_id_fkey"
            columns: ["issued_document_id"]
            isOneToOne: false
            referencedRelation: "issued_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_course_completions: {
        Row: {
          completed_at: string
          course_id: string
          cpd_entry_id: string | null
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string
          course_id: string
          cpd_entry_id?: string | null
          id?: string
          user_id: string
        }
        Update: {
          completed_at?: string
          course_id?: string
          cpd_entry_id?: string | null
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "learning_course_completions_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "learning_courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "learning_course_completions_cpd_entry_id_fkey"
            columns: ["cpd_entry_id"]
            isOneToOne: false
            referencedRelation: "learning_cpd_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_course_items: {
        Row: {
          course_id: string
          created_at: string
          id: string
          is_required: boolean
          item_type: string
          material_id: string | null
          quiz_id: string | null
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          course_id: string
          created_at?: string
          id?: string
          is_required?: boolean
          item_type: string
          material_id?: string | null
          quiz_id?: string | null
          sort_order?: number
        }
        Update: {
          course_id?: string
          created_at?: string
          id?: string
          is_required?: boolean
          item_type?: string
          material_id?: string | null
          quiz_id?: string | null
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "learning_course_items_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "learning_courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "learning_course_items_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "learning_materials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "learning_course_items_quiz_id_fkey"
            columns: ["quiz_id"]
            isOneToOne: false
            referencedRelation: "learning_quizzes"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_courses: {
        Row: {
          cpd_hours: number
          cpd_points: number
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_published: boolean
          sort_order: number
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cpd_hours?: number
          cpd_points?: number
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_published?: boolean
          sort_order?: number
          title: string
          updated_at?: string
        }
        Update: {
          cpd_hours?: number
          cpd_points?: number
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_published?: boolean
          sort_order?: number
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      learning_cpd_entries: {
        Row: {
          activity_date: string
          activity_type: string
          cpd_hours: number
          cpd_points: number
          created_at: string
          description: string | null
          evidence_url: string | null
          id: string
          recorded_by: string | null
          source_course_id: string | null
          source_quiz_id: string | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          activity_date: string
          activity_type: string
          cpd_hours?: number
          cpd_points?: number
          created_at?: string
          description?: string | null
          evidence_url?: string | null
          id?: string
          recorded_by?: string | null
          source_course_id?: string | null
          source_quiz_id?: string | null
          title: string
          user_id: string
        }
        Update: {
          activity_date?: string
          activity_type?: string
          cpd_hours?: number
          cpd_points?: number
          created_at?: string
          description?: string | null
          evidence_url?: string | null
          id?: string
          recorded_by?: string | null
          source_course_id?: string | null
          source_quiz_id?: string | null
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "learning_cpd_entries_source_course_id_fkey"
            columns: ["source_course_id"]
            isOneToOne: false
            referencedRelation: "learning_courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "learning_cpd_entries_source_quiz_id_fkey"
            columns: ["source_quiz_id"]
            isOneToOne: false
            referencedRelation: "learning_quizzes"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_materials: {
        Row: {
          category: string
          content: string | null
          content_type: string
          content_url: string | null
          created_at: string | null
          created_by: string | null
          description: string | null
          difficulty_level: string | null
          duration_minutes: number | null
          id: string
          is_published: boolean | null
          law_number: string | null
          pdf_url: string | null
          sort_order: number | null
          thumbnail_url: string | null
          title: string
          updated_at: string | null
          video_url: string | null
        }
        ComputedFields: never
        Insert: {
          category: string
          content?: string | null
          content_type?: string
          content_url?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          difficulty_level?: string | null
          duration_minutes?: number | null
          id?: string
          is_published?: boolean | null
          law_number?: string | null
          pdf_url?: string | null
          sort_order?: number | null
          thumbnail_url?: string | null
          title: string
          updated_at?: string | null
          video_url?: string | null
        }
        Update: {
          category?: string
          content?: string | null
          content_type?: string
          content_url?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          difficulty_level?: string | null
          duration_minutes?: number | null
          id?: string
          is_published?: boolean | null
          law_number?: string | null
          pdf_url?: string | null
          sort_order?: number | null
          thumbnail_url?: string | null
          title?: string
          updated_at?: string | null
          video_url?: string | null
        }
        Relationships: []
      }
      learning_progress: {
        Row: {
          completed_at: string | null
          created_at: string | null
          id: string
          is_completed: boolean | null
          last_position_seconds: number
          material_id: string
          updated_at: string
          user_id: string
          video_duration_seconds: number
          watch_percentage: number
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string | null
          id?: string
          is_completed?: boolean | null
          last_position_seconds?: number
          material_id: string
          updated_at?: string
          user_id: string
          video_duration_seconds?: number
          watch_percentage?: number
        }
        Update: {
          completed_at?: string | null
          created_at?: string | null
          id?: string
          is_completed?: boolean | null
          last_position_seconds?: number
          material_id?: string
          updated_at?: string
          user_id?: string
          video_duration_seconds?: number
          watch_percentage?: number
        }
        Relationships: [
          {
            foreignKeyName: "learning_progress_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "learning_materials"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_quiz_attempts: {
        Row: {
          answers: NonNullable<Json>
          created_at: string
          id: string
          passed: boolean
          quiz_id: string
          score: number
          started_at: string
          submitted_at: string | null
          time_taken_seconds: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          answers?: NonNullable<Json>
          created_at?: string
          id?: string
          passed?: boolean
          quiz_id: string
          score?: number
          started_at?: string
          submitted_at?: string | null
          time_taken_seconds?: number
          user_id: string
        }
        Update: {
          answers?: NonNullable<Json>
          created_at?: string
          id?: string
          passed?: boolean
          quiz_id?: string
          score?: number
          started_at?: string
          submitted_at?: string | null
          time_taken_seconds?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "learning_quiz_attempts_quiz_id_fkey"
            columns: ["quiz_id"]
            isOneToOne: false
            referencedRelation: "learning_quizzes"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_quiz_questions: {
        Row: {
          correct_answer: string
          created_at: string
          explanation: string | null
          id: string
          law_reference: string | null
          options: NonNullable<Json>
          prompt: string
          question_type: string
          quiz_id: string
          sort_order: number
          updated_at: string
          video_url: string | null
        }
        ComputedFields: never
        Insert: {
          correct_answer: string
          created_at?: string
          explanation?: string | null
          id?: string
          law_reference?: string | null
          options?: NonNullable<Json>
          prompt: string
          question_type?: string
          quiz_id: string
          sort_order?: number
          updated_at?: string
          video_url?: string | null
        }
        Update: {
          correct_answer?: string
          created_at?: string
          explanation?: string | null
          id?: string
          law_reference?: string | null
          options?: NonNullable<Json>
          prompt?: string
          question_type?: string
          quiz_id?: string
          sort_order?: number
          updated_at?: string
          video_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "learning_quiz_questions_quiz_id_fkey"
            columns: ["quiz_id"]
            isOneToOne: false
            referencedRelation: "learning_quizzes"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_quizzes: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_published: boolean
          material_id: string | null
          max_attempts: number | null
          passing_score: number
          shuffle_answers: boolean
          shuffle_questions: boolean
          time_limit_minutes: number | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_published?: boolean
          material_id?: string | null
          max_attempts?: number | null
          passing_score?: number
          shuffle_answers?: boolean
          shuffle_questions?: boolean
          time_limit_minutes?: number | null
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_published?: boolean
          material_id?: string | null
          max_attempts?: number | null
          passing_score?: number
          shuffle_answers?: boolean
          shuffle_questions?: boolean
          time_limit_minutes?: number | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "learning_quizzes_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "learning_materials"
            referencedColumns: ["id"]
          },
        ]
      }
      match_bracket_slots: {
        Row: {
          match_id: string
          resolved_at: string | null
          slot_side: string
          source_group_name: string | null
          source_match_id: string | null
          source_rank: number | null
          source_type: string
        }
        ComputedFields: never
        Insert: {
          match_id: string
          resolved_at?: string | null
          slot_side: string
          source_group_name?: string | null
          source_match_id?: string | null
          source_rank?: number | null
          source_type: string
        }
        Update: {
          match_id?: string
          resolved_at?: string | null
          slot_side?: string
          source_group_name?: string | null
          source_match_id?: string | null
          source_rank?: number | null
          source_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_bracket_slots_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "event_matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_bracket_slots_source_match_id_fkey"
            columns: ["source_match_id"]
            isOneToOne: false
            referencedRelation: "event_matches"
            referencedColumns: ["id"]
          },
        ]
      }
      match_card_fines: {
        Row: {
          card_type: string
          created_at: string
          event_id: string
          fine_amount: number
          id: string
          incident_id: string | null
          match_id: string
          notes: string | null
          paid_at: string | null
          paid_by: string | null
          paid_to: string | null
          payment_status: Database["public"]["Enums"]["fine_payment_status"]
          player_id: string
          receipt_number: string | null
          team_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          card_type: string
          created_at?: string
          event_id: string
          fine_amount: number
          id?: string
          incident_id?: string | null
          match_id: string
          notes?: string | null
          paid_at?: string | null
          paid_by?: string | null
          paid_to?: string | null
          payment_status?: Database["public"]["Enums"]["fine_payment_status"]
          player_id: string
          receipt_number?: string | null
          team_id: string
          updated_at?: string
        }
        Update: {
          card_type?: string
          created_at?: string
          event_id?: string
          fine_amount?: number
          id?: string
          incident_id?: string | null
          match_id?: string
          notes?: string | null
          paid_at?: string | null
          paid_by?: string | null
          paid_to?: string | null
          payment_status?: Database["public"]["Enums"]["fine_payment_status"]
          player_id?: string
          receipt_number?: string | null
          team_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_card_fines_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "active_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_card_fines_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_card_fines_incident_id_fkey"
            columns: ["incident_id"]
            isOneToOne: true
            referencedRelation: "match_incidents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_card_fines_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "event_matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_card_fines_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_card_fines_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "event_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      match_incidents: {
        Row: {
          assist_player_id: string | null
          created_at: string
          description: string | null
          id: string
          incident_type: string
          incident_type_code: Database["public"]["Enums"]["incident_type"]
          match_id: string
          minute: number
          notes: string | null
          period: Database["public"]["Enums"]["match_period"]
          player_id: string | null
          player_name: string | null
          player_number: string | null
          recorded_by: string | null
          team: string
          team_id: string | null
          team_name: string
        }
        ComputedFields: never
        Insert: {
          assist_player_id?: string | null
          created_at?: string
          description?: string | null
          id?: string
          incident_type: string
          incident_type_code: Database["public"]["Enums"]["incident_type"]
          match_id: string
          minute: number
          notes?: string | null
          period?: Database["public"]["Enums"]["match_period"]
          player_id?: string | null
          player_name?: string | null
          player_number?: string | null
          recorded_by?: string | null
          team: string
          team_id?: string | null
          team_name: string
        }
        Update: {
          assist_player_id?: string | null
          created_at?: string
          description?: string | null
          id?: string
          incident_type?: string
          incident_type_code?: Database["public"]["Enums"]["incident_type"]
          match_id?: string
          minute?: number
          notes?: string | null
          period?: Database["public"]["Enums"]["match_period"]
          player_id?: string | null
          player_name?: string | null
          player_number?: string | null
          recorded_by?: string | null
          team?: string
          team_id?: string | null
          team_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_incidents_assist_player_id_fkey"
            columns: ["assist_player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_incidents_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "event_matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_incidents_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_incidents_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_incidents_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "event_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      match_lineups: {
        Row: {
          created_at: string
          id: string
          is_captain: boolean
          jersey_number: number
          lineup_role: Database["public"]["Enums"]["match_lineup_role"]
          match_id: string
          player_id: string
          position: string
          roster_id: string | null
          team_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_captain?: boolean
          jersey_number: number
          lineup_role?: Database["public"]["Enums"]["match_lineup_role"]
          match_id: string
          player_id: string
          position: string
          roster_id?: string | null
          team_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_captain?: boolean
          jersey_number?: number
          lineup_role?: Database["public"]["Enums"]["match_lineup_role"]
          match_id?: string
          player_id?: string
          position?: string
          roster_id?: string | null
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_lineups_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "event_matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_lineups_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_lineups_roster_id_fkey"
            columns: ["roster_id"]
            isOneToOne: false
            referencedRelation: "event_team_rosters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_lineups_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "event_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      match_player_checkin_audit: {
        Row: {
          action: string
          id: string
          match_id: string
          performed_at: string
          performed_by: string
          player_id: string
          reason: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          id?: string
          match_id: string
          performed_at?: string
          performed_by: string
          player_id: string
          reason?: string | null
        }
        Update: {
          action?: string
          id?: string
          match_id?: string
          performed_at?: string
          performed_by?: string
          player_id?: string
          reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "match_player_checkin_audit_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "event_matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_player_checkin_audit_performed_by_fkey"
            columns: ["performed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_player_checkin_audit_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
        ]
      }
      match_player_checkins: {
        Row: {
          checked_in_at: string
          checked_in_by: string
          checkin_phase: string
          id: string
          late_entry_approved_at: string | null
          late_entry_approved_by: string | null
          late_entry_replaced_player_id: string | null
          match_id: string
          player_id: string
          roster_id: string
          undo_reason: string | null
          undone_at: string | null
          undone_by: string | null
        }
        ComputedFields: never
        Insert: {
          checked_in_at?: string
          checked_in_by: string
          checkin_phase?: string
          id?: string
          late_entry_approved_at?: string | null
          late_entry_approved_by?: string | null
          late_entry_replaced_player_id?: string | null
          match_id: string
          player_id: string
          roster_id: string
          undo_reason?: string | null
          undone_at?: string | null
          undone_by?: string | null
        }
        Update: {
          checked_in_at?: string
          checked_in_by?: string
          checkin_phase?: string
          id?: string
          late_entry_approved_at?: string | null
          late_entry_approved_by?: string | null
          late_entry_replaced_player_id?: string | null
          match_id?: string
          player_id?: string
          roster_id?: string
          undo_reason?: string | null
          undone_at?: string | null
          undone_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "match_player_checkins_checked_in_by_fkey"
            columns: ["checked_in_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_player_checkins_late_entry_approved_by_fkey"
            columns: ["late_entry_approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_player_checkins_late_entry_replaced_player_id_fkey"
            columns: ["late_entry_replaced_player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_player_checkins_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "event_matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_player_checkins_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_player_checkins_roster_id_fkey"
            columns: ["roster_id"]
            isOneToOne: false
            referencedRelation: "event_team_rosters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_player_checkins_undone_by_fkey"
            columns: ["undone_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      match_sheet_referee_approvals: {
        Row: {
          approval_role: string
          approved_at: string
          id: string
          match_id: string
          signer_id: string | null
          signer_license_level: string | null
          signer_name: string
          snapshot_hash: string
        }
        ComputedFields: never
        Insert: {
          approval_role: string
          approved_at?: string
          id?: string
          match_id: string
          signer_id?: string | null
          signer_license_level?: string | null
          signer_name: string
          snapshot_hash: string
        }
        Update: {
          approval_role?: string
          approved_at?: string
          id?: string
          match_id?: string
          signer_id?: string | null
          signer_license_level?: string | null
          signer_name?: string
          snapshot_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_sheet_referee_approvals_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "event_matches"
            referencedColumns: ["id"]
          },
        ]
      }
      message_delivery_ledger: {
        Row: {
          environment: string
          event_type: string
          id: string
          idempotency_key: string
          metadata: Json | null
          normalized_status: string
          payload_hash: string
          processing_time_ms: number | null
          production: boolean
          provider: string
          provider_message_id: string | null
          provider_request_id: number
          provider_send_id: number
          provider_status: string
          received_at: string
        }
        ComputedFields: never
        Insert: {
          environment: string
          event_type: string
          id?: string
          idempotency_key: string
          metadata?: Json | null
          normalized_status: string
          payload_hash: string
          processing_time_ms?: number | null
          production: boolean
          provider: string
          provider_message_id?: string | null
          provider_request_id: number
          provider_send_id: number
          provider_status: string
          received_at?: string
        }
        Update: {
          environment?: string
          event_type?: string
          id?: string
          idempotency_key?: string
          metadata?: Json | null
          normalized_status?: string
          payload_hash?: string
          processing_time_ms?: number | null
          production?: boolean
          provider?: string
          provider_message_id?: string | null
          provider_request_id?: number
          provider_send_id?: number
          provider_status?: string
          received_at?: string
        }
        Relationships: []
      }
      meta_webhook_events: {
        Row: {
          event_key: string
          id: number
          lifecycle_status: string
          payload_hash: string
          phone_number_id: string
          provider: string
          provider_event_timestamp: number | null
          received_at: string
          waba_id: string
          wamid: string
        }
        ComputedFields: never
        Insert: {
          event_key: string
          id?: number
          lifecycle_status: string
          payload_hash: string
          phone_number_id: string
          provider: string
          provider_event_timestamp?: number | null
          received_at?: string
          waba_id: string
          wamid: string
        }
        Update: {
          event_key?: string
          id?: number
          lifecycle_status?: string
          payload_hash?: string
          phone_number_id?: string
          provider?: string
          provider_event_timestamp?: number | null
          received_at?: string
          waba_id?: string
          wamid?: string
        }
        Relationships: []
      }
      notification_channel_claims: {
        Row: {
          assignment_id: string
          channel: string
          claim_id: string
          claimed_at: string
          created_at: string
          expires_at: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assignment_id: string
          channel: string
          claim_id: string
          claimed_at?: string
          created_at?: string
          expires_at: string
          updated_at?: string
        }
        Update: {
          assignment_id?: string
          channel?: string
          claim_id?: string
          claimed_at?: string
          created_at?: string
          expires_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_channel_claims_assignment_fk"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "event_assignments"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_preferences: {
        Row: {
          assignment_enabled: boolean | null
          created_at: string | null
          discussion_enabled: boolean | null
          evaluation_enabled: boolean | null
          event_enabled: boolean | null
          honor_enabled: boolean | null
          id: string
          learning_enabled: boolean | null
          pengurus_enabled: boolean | null
          registration_enabled: boolean | null
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          assignment_enabled?: boolean | null
          created_at?: string | null
          discussion_enabled?: boolean | null
          evaluation_enabled?: boolean | null
          event_enabled?: boolean | null
          honor_enabled?: boolean | null
          id?: string
          learning_enabled?: boolean | null
          pengurus_enabled?: boolean | null
          registration_enabled?: boolean | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          assignment_enabled?: boolean | null
          created_at?: string | null
          discussion_enabled?: boolean | null
          evaluation_enabled?: boolean | null
          event_enabled?: boolean | null
          honor_enabled?: boolean | null
          id?: string
          learning_enabled?: boolean | null
          pengurus_enabled?: boolean | null
          registration_enabled?: boolean | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          action: string
          created_at: string | null
          entity_id: string | null
          entity_type: string | null
          id: string
          is_read: boolean | null
          message: string | null
          read_at: string | null
          title: string
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string | null
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          is_read?: boolean | null
          message?: string | null
          read_at?: string | null
          title: string
          type: string
          user_id: string
        }
        Update: {
          action?: string
          created_at?: string | null
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          is_read?: boolean | null
          message?: string | null
          read_at?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      organization_official_affiliations: {
        Row: {
          club_id: string | null
          created_at: string
          id: string
          is_active: boolean
          official_id: string
          role: string
          school_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          club_id?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          official_id: string
          role: string
          school_id?: string | null
          updated_at?: string
        }
        Update: {
          club_id?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          official_id?: string
          role?: string
          school_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_official_affiliations_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_official_affiliations_official_id_fkey"
            columns: ["official_id"]
            isOneToOne: false
            referencedRelation: "tournament_official_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_official_affiliations_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      pengurus: {
        Row: {
          created_at: string | null
          id: string
          is_active: boolean | null
          jabatan: string
          kabupaten_kota_id: string | null
          level: Database["public"]["Enums"]["pengurus_level"]
          provinsi_id: string | null
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          jabatan: string
          kabupaten_kota_id?: string | null
          level: Database["public"]["Enums"]["pengurus_level"]
          provinsi_id?: string | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          jabatan?: string
          kabupaten_kota_id?: string | null
          level?: Database["public"]["Enums"]["pengurus_level"]
          provinsi_id?: string | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pengurus_kabupaten_kota_id_fkey"
            columns: ["kabupaten_kota_id"]
            isOneToOne: false
            referencedRelation: "kabupaten_kota"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pengurus_provinsi_id_fkey"
            columns: ["provinsi_id"]
            isOneToOne: false
            referencedRelation: "provinsi"
            referencedColumns: ["id"]
          },
        ]
      }
      player_academic_history: {
        Row: {
          created_at: string
          id: string
          institution_name: string
          is_current: boolean
          npsn_or_code: string | null
          player_id: string
          school_id: string | null
          status: string
          student_id_number: string | null
          tier: Database["public"]["Enums"]["player_academic_tier"]
          year_end: number | null
          year_start: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          institution_name: string
          is_current?: boolean
          npsn_or_code?: string | null
          player_id: string
          school_id?: string | null
          status?: string
          student_id_number?: string | null
          tier: Database["public"]["Enums"]["player_academic_tier"]
          year_end?: number | null
          year_start: number
        }
        Update: {
          created_at?: string
          id?: string
          institution_name?: string
          is_current?: boolean
          npsn_or_code?: string | null
          player_id?: string
          school_id?: string | null
          status?: string
          student_id_number?: string | null
          tier?: Database["public"]["Enums"]["player_academic_tier"]
          year_end?: number | null
          year_start?: number
        }
        Relationships: [
          {
            foreignKeyName: "player_academic_history_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_academic_history_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      player_club_affiliations: {
        Row: {
          affiliation_type: string
          club_id: string
          created_at: string
          ended_at: string | null
          id: string
          is_active: boolean
          loan_end_date: string | null
          player_id: string
          started_at: string | null
        }
        ComputedFields: never
        Insert: {
          affiliation_type?: string
          club_id: string
          created_at?: string
          ended_at?: string | null
          id?: string
          is_active?: boolean
          loan_end_date?: string | null
          player_id: string
          started_at?: string | null
        }
        Update: {
          affiliation_type?: string
          club_id?: string
          created_at?: string
          ended_at?: string | null
          id?: string
          is_active?: boolean
          loan_end_date?: string | null
          player_id?: string
          started_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "player_club_affiliations_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_club_affiliations_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
        ]
      }
      player_identity_correction_requests: {
        Row: {
          created_at: string
          entity_id: string
          entity_type: string
          id: string
          player_id: string
          proposed_values: NonNullable<Json>
          reason: string
          requested_by: string
          review_notes: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          supporting_documents: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entity_id: string
          entity_type: string
          id?: string
          player_id: string
          proposed_values?: NonNullable<Json>
          reason: string
          requested_by: string
          review_notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          supporting_documents?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          created_at?: string
          entity_id?: string
          entity_type?: string
          id?: string
          player_id?: string
          proposed_values?: NonNullable<Json>
          reason?: string
          requested_by?: string
          review_notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          supporting_documents?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "player_identity_correction_requests_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_identity_correction_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_identity_correction_requests_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      player_mutation_requests: {
        Row: {
          created_at: string
          direction: string
          id: string
          loan_end_date: string | null
          mutation_type: string
          player_id: string
          provincial_reviewed_by: string | null
          reason: string | null
          requested_by: string
          review_notes: string | null
          reviewed_at: string | null
          source_club_id: string | null
          source_school_id: string | null
          status: string
          target_club_id: string | null
          target_reviewed_by: string | null
          target_school_id: string | null
          target_school_name: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          direction: string
          id?: string
          loan_end_date?: string | null
          mutation_type: string
          player_id: string
          provincial_reviewed_by?: string | null
          reason?: string | null
          requested_by: string
          review_notes?: string | null
          reviewed_at?: string | null
          source_club_id?: string | null
          source_school_id?: string | null
          status?: string
          target_club_id?: string | null
          target_reviewed_by?: string | null
          target_school_id?: string | null
          target_school_name?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          direction?: string
          id?: string
          loan_end_date?: string | null
          mutation_type?: string
          player_id?: string
          provincial_reviewed_by?: string | null
          reason?: string | null
          requested_by?: string
          review_notes?: string | null
          reviewed_at?: string | null
          source_club_id?: string | null
          source_school_id?: string | null
          status?: string
          target_club_id?: string | null
          target_reviewed_by?: string | null
          target_school_id?: string | null
          target_school_name?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "player_mutation_requests_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_mutation_requests_provincial_reviewed_by_fkey"
            columns: ["provincial_reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_mutation_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_mutation_requests_source_club_id_fkey"
            columns: ["source_club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_mutation_requests_source_school_id_fkey"
            columns: ["source_school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_mutation_requests_target_club_id_fkey"
            columns: ["target_club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_mutation_requests_target_reviewed_by_fkey"
            columns: ["target_reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_mutation_requests_target_school_id_fkey"
            columns: ["target_school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      player_verification_audit: {
        Row: {
          action: string
          actor_id: string
          created_at: string
          document_id: string | null
          id: string
          new_status: string | null
          note: string | null
          old_status: string | null
          player_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          created_at?: string
          document_id?: string | null
          id?: string
          new_status?: string | null
          note?: string | null
          old_status?: string | null
          player_id: string
        }
        Update: {
          action?: string
          actor_id?: string
          created_at?: string
          document_id?: string | null
          id?: string
          new_status?: string | null
          note?: string | null
          old_status?: string | null
          player_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "player_verification_audit_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_verification_audit_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "player_verification_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_verification_audit_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
        ]
      }
      player_verification_documents: {
        Row: {
          created_at: string
          document_number: string | null
          document_type: Database["public"]["Enums"]["player_document_type"]
          file_url: string
          id: string
          is_valid: boolean | null
          notes: string | null
          player_id: string
          uploaded_by: string
          verified_at: string | null
          verified_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          document_number?: string | null
          document_type: Database["public"]["Enums"]["player_document_type"]
          file_url: string
          id?: string
          is_valid?: boolean | null
          notes?: string | null
          player_id: string
          uploaded_by: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          created_at?: string
          document_number?: string | null
          document_type?: Database["public"]["Enums"]["player_document_type"]
          file_url?: string
          id?: string
          is_valid?: boolean | null
          notes?: string | null
          player_id?: string
          uploaded_by?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "player_verification_documents_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_verification_documents_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_verification_documents_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      players: {
        Row: {
          barcode_value: string
          birth_place: string
          blood_type: string | null
          created_at: string
          created_by: string
          date_of_birth: string
          dominant_foot: string | null
          full_name: string
          gender: string
          height_cm: number | null
          id: string
          identity_locked_at: string | null
          is_verified: boolean
          kabupaten_kota_id: string
          nickname: string | null
          nik: string
          nisn: string | null
          photo_url: string | null
          player_id_number: string
          primary_position: string | null
          registered_club_id: string | null
          registered_school_id: string | null
          rejection_reason: string | null
          updated_at: string
          verification_status: Database["public"]["Enums"]["player_verification_status"]
          verified_at: string | null
          verified_by: string | null
          weight_kg: number | null
        }
        ComputedFields: never
        Insert: {
          barcode_value: string
          birth_place: string
          blood_type?: string | null
          created_at?: string
          created_by: string
          date_of_birth: string
          dominant_foot?: string | null
          full_name: string
          gender: string
          height_cm?: number | null
          id?: string
          identity_locked_at?: string | null
          is_verified?: boolean
          kabupaten_kota_id: string
          nickname?: string | null
          nik: string
          nisn?: string | null
          photo_url?: string | null
          player_id_number: string
          primary_position?: string | null
          registered_club_id?: string | null
          registered_school_id?: string | null
          rejection_reason?: string | null
          updated_at?: string
          verification_status?: Database["public"]["Enums"]["player_verification_status"]
          verified_at?: string | null
          verified_by?: string | null
          weight_kg?: number | null
        }
        Update: {
          barcode_value?: string
          birth_place?: string
          blood_type?: string | null
          created_at?: string
          created_by?: string
          date_of_birth?: string
          dominant_foot?: string | null
          full_name?: string
          gender?: string
          height_cm?: number | null
          id?: string
          identity_locked_at?: string | null
          is_verified?: boolean
          kabupaten_kota_id?: string
          nickname?: string | null
          nik?: string
          nisn?: string | null
          photo_url?: string | null
          player_id_number?: string
          primary_position?: string | null
          registered_club_id?: string | null
          registered_school_id?: string | null
          rejection_reason?: string | null
          updated_at?: string
          verification_status?: Database["public"]["Enums"]["player_verification_status"]
          verified_at?: string | null
          verified_by?: string | null
          weight_kg?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "players_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "players_kabupaten_kota_id_fkey"
            columns: ["kabupaten_kota_id"]
            isOneToOne: false
            referencedRelation: "kabupaten_kota"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "players_registered_club_id_fkey"
            columns: ["registered_club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "players_registered_school_id_fkey"
            columns: ["registered_school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "players_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      private_whatsapp_settings: {
        Row: {
          api_base_url: string | null
          api_key_ciphertext: string | null
          created_at: string
          enabled: boolean
          id: string
          provider: string
          sender_number: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          api_base_url?: string | null
          api_key_ciphertext?: string | null
          created_at?: string
          enabled?: boolean
          id?: string
          provider?: string
          sender_number?: string | null
          updated_at?: string
        }
        Update: {
          api_base_url?: string | null
          api_key_ciphertext?: string | null
          created_at?: string
          enabled?: boolean
          id?: string
          provider?: string
          sender_number?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          afk_origin: string | null
          approved_at: string | null
          approved_by: string | null
          bank_account_holder: string | null
          bank_account_number: string | null
          bank_name: string | null
          birth_date: string | null
          created_at: string | null
          deleted_at: string | null
          email: string | null
          full_name: string
          id: string
          is_active: boolean | null
          is_profile_complete: boolean | null
          kabupaten_kota_id: string | null
          ktp_photo_url: string | null
          license_expiry: string | null
          license_level: string | null
          license_photo_url: string | null
          occupation: string | null
          profile_photo_url: string | null
          registration_status: string | null
          registration_review_status: string | null
          registration_review_notes: string | null
          rejected_reason: string | null
          requested_role: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          afk_origin?: string | null
          approved_at?: string | null
          approved_by?: string | null
          bank_account_holder?: string | null
          bank_account_number?: string | null
          bank_name?: string | null
          birth_date?: string | null
          created_at?: string | null
          deleted_at?: string | null
          email?: string | null
          full_name: string
          id: string
          is_active?: boolean | null
          is_profile_complete?: boolean | null
          kabupaten_kota_id?: string | null
          ktp_photo_url?: string | null
          license_expiry?: string | null
          license_level?: string | null
          license_photo_url?: string | null
          occupation?: string | null
          profile_photo_url?: string | null
          registration_status?: string | null
          registration_review_status?: string | null
          registration_review_notes?: string | null
          rejected_reason?: string | null
          requested_role?: string | null
          updated_at?: string | null
        }
        Update: {
          afk_origin?: string | null
          approved_at?: string | null
          approved_by?: string | null
          bank_account_holder?: string | null
          bank_account_number?: string | null
          bank_name?: string | null
          birth_date?: string | null
          created_at?: string | null
          deleted_at?: string | null
          email?: string | null
          full_name?: string
          id?: string
          is_active?: boolean | null
          is_profile_complete?: boolean | null
          kabupaten_kota_id?: string | null
          ktp_photo_url?: string | null
          license_expiry?: string | null
          license_level?: string | null
          license_photo_url?: string | null
          occupation?: string | null
          profile_photo_url?: string | null
          registration_status?: string | null
          registration_review_status?: string | null
          registration_review_notes?: string | null
          rejected_reason?: string | null
          requested_role?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_kabupaten_kota_id_fkey"
            columns: ["kabupaten_kota_id"]
            isOneToOne: false
            referencedRelation: "kabupaten_kota"
            referencedColumns: ["id"]
          },
        ]
      }
      provinsi: {
        Row: {
          code: string | null
          created_at: string | null
          id: string
          name: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          code?: string | null
          created_at?: string | null
          id?: string
          name: string
          updated_at?: string | null
        }
        Update: {
          code?: string | null
          created_at?: string | null
          id?: string
          name?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      public_application_settings: {
        Row: {
          created_at: string
          key: string
          updated_at: string
          value: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          key: string
          updated_at?: string
          value?: string | null
        }
        Update: {
          created_at?: string
          key?: string
          updated_at?: string
          value?: string | null
        }
        Relationships: []
      }
      referee_assessments: {
        Row: {
          areas_for_improvement: string | null
          assessor_id: string
          created_at: string
          difficulty_level: string
          final_score: number | null
          id: string
          incident_notes: string | null
          laws_application_score: number
          match_control_score: number
          match_id: string
          positioning_movement_score: number
          positive_points: string | null
          published_at: string | null
          referee_id: string
          status: string
          teamwork_communication_score: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          areas_for_improvement?: string | null
          assessor_id: string
          created_at?: string
          difficulty_level: string
          final_score?: never
          id?: string
          incident_notes?: string | null
          laws_application_score: number
          match_control_score: number
          match_id: string
          positioning_movement_score: number
          positive_points?: string | null
          published_at?: string | null
          referee_id: string
          status?: string
          teamwork_communication_score: number
          updated_at?: string
        }
        Update: {
          areas_for_improvement?: string | null
          assessor_id?: string
          created_at?: string
          difficulty_level?: string
          final_score?: never
          id?: string
          incident_notes?: string | null
          laws_application_score?: number
          match_control_score?: number
          match_id?: string
          positioning_movement_score?: number
          positive_points?: string | null
          published_at?: string | null
          referee_id?: string
          status?: string
          teamwork_communication_score?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "referee_assessments_assessor_id_fkey"
            columns: ["assessor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referee_assessments_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "event_matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referee_assessments_referee_id_fkey"
            columns: ["referee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      referee_cards: {
        Row: {
          card_number: string
          created_at: string | null
          expires_at: string | null
          id: string
          issued_at: string | null
          last_verified_at: string | null
          referee_id: string
          status: string | null
          updated_at: string | null
          verification_code: string
          verification_count: number | null
        }
        ComputedFields: never
        Insert: {
          card_number: string
          created_at?: string | null
          expires_at?: string | null
          id?: string
          issued_at?: string | null
          last_verified_at?: string | null
          referee_id: string
          status?: string | null
          updated_at?: string | null
          verification_code: string
          verification_count?: number | null
        }
        Update: {
          card_number?: string
          created_at?: string | null
          expires_at?: string | null
          id?: string
          issued_at?: string | null
          last_verified_at?: string | null
          referee_id?: string
          status?: string | null
          updated_at?: string | null
          verification_code?: string
          verification_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "referee_cards_referee_id_fkey"
            columns: ["referee_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      referee_contacts: {
        Row: {
          created_at: string
          id: string
          referee_id: string
          updated_at: string
          whatsapp_number: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          referee_id: string
          updated_at?: string
          whatsapp_number: string
        }
        Update: {
          created_at?: string
          id?: string
          referee_id?: string
          updated_at?: string
          whatsapp_number?: string
        }
        Relationships: [
          {
            foreignKeyName: "referee_contacts_referee_fk"
            columns: ["referee_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      referee_fitness_tests: {
        Row: {
          assessor_id: string
          created_at: string
          distance_meters: number | null
          id: string
          level_achieved: number
          notes: string | null
          status: string
          test_date: string
          test_type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          assessor_id: string
          created_at?: string
          distance_meters?: number | null
          id?: string
          level_achieved: number
          notes?: string | null
          status: string
          test_date: string
          test_type: string
          user_id: string
        }
        Update: {
          assessor_id?: string
          created_at?: string
          distance_meters?: number | null
          id?: string
          level_achieved?: number
          notes?: string | null
          status?: string
          test_date?: string
          test_type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "referee_fitness_tests_assessor_id_fkey"
            columns: ["assessor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referee_fitness_tests_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      referee_licenses: {
        Row: {
          certificate_file_url: string | null
          certificate_number: string | null
          created_at: string
          expiry_date: string | null
          id: string
          is_active: boolean
          issued_date: string | null
          license_level: string
          user_id: string
          verified_by: string | null
        }
        ComputedFields: never
        Insert: {
          certificate_file_url?: string | null
          certificate_number?: string | null
          created_at?: string
          expiry_date?: string | null
          id?: string
          is_active?: boolean
          issued_date?: string | null
          license_level: string
          user_id: string
          verified_by?: string | null
        }
        Update: {
          certificate_file_url?: string | null
          certificate_number?: string | null
          created_at?: string
          expiry_date?: string | null
          id?: string
          is_active?: boolean
          issued_date?: string | null
          license_level?: string
          user_id?: string
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "referee_licenses_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referee_licenses_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      referee_reviews: {
        Row: {
          comment: string | null
          created_at: string | null
          id: string
          rating: number
          referee_id: string
          reviewer_name: string | null
        }
        ComputedFields: never
        Insert: {
          comment?: string | null
          created_at?: string | null
          id?: string
          rating: number
          referee_id: string
          reviewer_name?: string | null
        }
        Update: {
          comment?: string | null
          created_at?: string | null
          id?: string
          rating?: number
          referee_id?: string
          reviewer_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "referee_reviews_referee_id_fkey"
            columns: ["referee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      school_managers: {
        Row: {
          created_at: string
          is_active: boolean
          school_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          is_active?: boolean
          school_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          is_active?: boolean
          school_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_managers_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_managers_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      schools: {
        Row: {
          address: string | null
          created_at: string
          email: string | null
          id: string
          is_verified: boolean
          kabupaten_kota_id: string
          logo_url: string | null
          name: string
          npsn: string | null
          owner_user_id: string | null
          phone: string | null
          updated_at: string
          verification_notes: string | null
          verification_status: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          created_at?: string
          email?: string | null
          id?: string
          is_verified?: boolean
          kabupaten_kota_id: string
          logo_url?: string | null
          name: string
          npsn?: string | null
          owner_user_id?: string | null
          phone?: string | null
          updated_at?: string
          verification_notes?: string | null
          verification_status?: string
        }
        Update: {
          address?: string | null
          created_at?: string
          email?: string | null
          id?: string
          is_verified?: boolean
          kabupaten_kota_id?: string
          logo_url?: string | null
          name?: string
          npsn?: string | null
          owner_user_id?: string | null
          phone?: string | null
          updated_at?: string
          verification_notes?: string | null
          verification_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "schools_kabupaten_kota_id_fkey"
            columns: ["kabupaten_kota_id"]
            isOneToOne: false
            referencedRelation: "kabupaten_kota"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schools_owner_user_id_fkey"
            columns: ["owner_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      system_settings: {
        Row: {
          created_at: string
          description: string | null
          id: string
          key: string
          updated_at: string
          updated_by: string | null
          value: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          key: string
          updated_at?: string
          updated_by?: string | null
          value?: string | null
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: string | null
        }
        Relationships: []
      }
      tournament_certificates: {
        Row: {
          achievement_label: string | null
          certificate_number: string
          certificate_type: Database["public"]["Enums"]["tournament_certificate_type"]
          event_id: string
          id: string
          issued_at: string
          metadata: NonNullable<Json>
          player_id: string | null
          recipient_name: string
          recipient_role: string
          team_id: string | null
          team_name: string | null
          verification_code: string
        }
        ComputedFields: never
        Insert: {
          achievement_label?: string | null
          certificate_number: string
          certificate_type: Database["public"]["Enums"]["tournament_certificate_type"]
          event_id: string
          id?: string
          issued_at?: string
          metadata?: NonNullable<Json>
          player_id?: string | null
          recipient_name: string
          recipient_role: string
          team_id?: string | null
          team_name?: string | null
          verification_code: string
        }
        Update: {
          achievement_label?: string | null
          certificate_number?: string
          certificate_type?: Database["public"]["Enums"]["tournament_certificate_type"]
          event_id?: string
          id?: string
          issued_at?: string
          metadata?: NonNullable<Json>
          player_id?: string | null
          recipient_name?: string
          recipient_role?: string
          team_id?: string | null
          team_name?: string | null
          verification_code?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournament_certificates_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "active_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_certificates_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_certificates_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_certificates_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "event_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_official_directory: {
        Row: {
          created_at: string
          created_by: string
          full_name: string
          id: string
          is_active: boolean
          license_number: string | null
          license_type: string | null
          nik: string
          phone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          full_name: string
          id?: string
          is_active?: boolean
          license_number?: string | null
          license_type?: string | null
          nik: string
          phone: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          full_name?: string
          id?: string
          is_active?: boolean
          license_number?: string | null
          license_type?: string | null
          nik?: string
          phone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournament_official_directory_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          email: string | null
          id: string
          role: Database["public"]["Enums"]["app_role"] | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          email?: string | null
          id?: string
          role?: Database["public"]["Enums"]["app_role"] | null
          user_id: string
        }
        Update: {
          email?: string | null
          id?: string
          role?: Database["public"]["Enums"]["app_role"] | null
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      active_events: {
        Row: {
          category: string | null
          created_at: string | null
          created_by: string | null
          date: string | null
          deleted_at: string | null
          description: string | null
          end_date: string | null
          id: string | null
          kabupaten_kota_id: string | null
          location: string | null
          name: string | null
          start_date: string | null
          status: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string | null
          created_by?: string | null
          date?: string | null
          deleted_at?: string | null
          description?: string | null
          end_date?: string | null
          id?: string | null
          kabupaten_kota_id?: string | null
          location?: string | null
          name?: string | null
          start_date?: string | null
          status?: string | null
          updated_at?: string | null
        }
        Update: {
          category?: string | null
          created_at?: string | null
          created_by?: string | null
          date?: string | null
          deleted_at?: string | null
          description?: string | null
          end_date?: string | null
          id?: string | null
          kabupaten_kota_id?: string | null
          location?: string | null
          name?: string | null
          start_date?: string | null
          status?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "events_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_kabupaten_kota_id_fkey"
            columns: ["kabupaten_kota_id"]
            isOneToOne: false
            referencedRelation: "kabupaten_kota"
            referencedColumns: ["id"]
          },
        ]
      }
      active_honors: {
        Row: {
          amount: number | null
          created_at: string | null
          deleted_at: string | null
          event_id: string | null
          id: string | null
          notes: string | null
          referee_id: string | null
          status: string | null
          updated_at: string | null
          verified_at: string | null
          verified_by: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          created_at?: string | null
          deleted_at?: string | null
          event_id?: string | null
          id?: string | null
          notes?: string | null
          referee_id?: string | null
          status?: string | null
          updated_at?: string | null
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          amount?: number | null
          created_at?: string | null
          deleted_at?: string | null
          event_id?: string | null
          id?: string | null
          notes?: string | null
          referee_id?: string | null
          status?: string | null
          updated_at?: string | null
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "honors_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "active_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "honors_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "honors_referee_id_fkey"
            columns: ["referee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "honors_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      public_system_settings: {
        Row: {
          created_at: string | null
          description: string | null
          id: string | null
          key: string | null
          updated_at: string | null
          updated_by: string | null
          value: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          description?: string | null
          id?: string | null
          key?: string | null
          updated_at?: string | null
          updated_by?: string | null
          value?: string | null
        }
        Update: {
          created_at?: string | null
          description?: string | null
          id?: string | null
          key?: string | null
          updated_at?: string | null
          updated_by?: string | null
          value?: string | null
        }
        Relationships: []
      }
      public_whatsapp_settings: {
        Row: {
          api_base_url: string | null
          created_at: string | null
          enabled: boolean | null
          id: string | null
          provider: string | null
          sender_number: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          api_base_url?: string | null
          created_at?: string | null
          enabled?: boolean | null
          id?: string | null
          provider?: string | null
          sender_number?: string | null
          updated_at?: string | null
        }
        Update: {
          api_base_url?: string | null
          created_at?: string | null
          enabled?: boolean | null
          id?: string | null
          provider?: string | null
          sender_number?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      referee_performance_index: {
        Row: {
          assessment_count: number | null
          avg_final_score: number | null
          avg_laws_application_score: number | null
          avg_match_control_score: number | null
          avg_positioning_movement_score: number | null
          avg_teamwork_communication_score: number | null
          full_name: string | null
          license_level: string | null
          referee_id: string | null
          region_id: string | null
          season_year: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "events_kabupaten_kota_id_fkey"
            columns: ["region_id"]
            isOneToOne: false
            referencedRelation: "kabupaten_kota"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referee_assessments_referee_id_fkey"
            columns: ["referee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      referee_review_stats: {
        Row: {
          avg_rating: number | null
          referee_id: string | null
          total_reviews: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "referee_reviews_referee_id_fkey"
            columns: ["referee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      add_offline_cpd_rpc: {
        Args: {
          p_activity_date: string
          p_activity_type: string
          p_cpd_hours: number
          p_cpd_points: number
          p_description: string
          p_evidence_url?: string
          p_title: string
          p_user_id: string
        }
        Returns: Json
      }
      add_regional_advisory_note_rpc: {
        Args: { p_event_id: string; p_note: string }
        Returns: Json
      }
      affiliate_player_to_club_rpc: {
        Args: { p_club_id: string; p_player_id: string; p_started_at: string }
        Returns: string
      }
      approve_event_transactional_rpc: {
        Args: { p_event_id: string; p_notes?: string }
        Returns: Json
      }
      approve_late_match_player_entry_rpc: {
        Args: {
          p_match_id: string
          p_player_id: string
          p_replaced_player_id: string
        }
        Returns: Json
      }
      approve_match_sheet: { Args: { p_match_id: string }; Returns: Json }
      approve_registration: {
        Args: { _role: string; _user_id: string }
        Returns: undefined
      }
      assign_match_officials_rpc: {
        Args: {
          p_match_commissioner_id?: string
          p_match_id: string
          p_referee_1_id?: string
          p_referee_2_id?: string
          p_referee_3_id?: string
          p_timekeeper_id?: string
        }
        Returns: Json
      }
      auto_mark_expired_cards: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      build_match_sheet_public_snapshot: {
        Args: { _match_id: string }
        Returns: Json
      }
      can_access_region: {
        Args: { _kabupaten_kota_id: string; _user_id: string }
        Returns: boolean
      }
      can_approve_registration: {
        Args: { _admin_id: string; _user_id: string }
        Returns: boolean
      }
      can_operate_match_checkin: {
        Args: { p_actor: string; p_match_id: string }
        Returns: boolean
      }
      can_read_assigned_event: { Args: { _event_id: string }; Returns: boolean }
      can_review_tournament_player: {
        Args: { p_player_id: string }
        Returns: boolean
      }
      cancel_tournament_schedule_rpc: {
        Args: { p_category_id: string; p_event_id: string }
        Returns: Json
      }
      check_duplicate_event: {
        Args: { p_kota_id: string; p_location: string; p_name: string }
        Returns: boolean
      }
      check_event_schedule_conflict: {
        Args: {
          p_end_date: string
          p_exclude_event_id?: string
          p_kabupaten_kota_id: string
          p_start_date: string
        }
        Returns: {
          conflict_end_date: string
          conflict_event_id: string
          conflict_event_name: string
          conflict_start_date: string
          conflict_status: string
        }[]
      }
      check_event_schedule_conflict_by_category: {
        Args: {
          p_category: string
          p_end_date: string
          p_exclude_event_id?: string
          p_kabupaten_kota_id: string
          p_start_date: string
        }
        Returns: {
          conflict_end_date: string
          conflict_event_id: string
          conflict_event_name: string
          conflict_start_date: string
          conflict_status: string
        }[]
      }
      check_in_match_player_rpc: {
        Args: { p_barcode: string; p_match_id: string }
        Returns: Json
      }
      check_player_match_eligibility: {
        Args: { p_match_id: string; p_player_id: string }
        Returns: Json
      }
      claim_event_completion_notification: {
        Args: { p_channel: string; p_event_id: string; p_referee_id: string }
        Returns: {
          channel: string
          claim_id: string | null
          claimed_at: string | null
          created_at: string
          error_code: string | null
          event_id: string
          expires_at: string | null
          id: string
          provider: string | null
          provider_message_id: string | null
          provider_request_id: string | null
          referee_id: string
          sent_at: string | null
          status: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "event_completion_notifications"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_notification_channel: {
        Args: { p_assignment_id: string; p_channel: string; p_claim_id: string }
        Returns: string
      }
      complete_learning_course_rpc: {
        Args: { p_course_id: string }
        Returns: Json
      }
      count_referee_cards: {
        Args: { p_search?: string; p_status?: string }
        Returns: number
      }
      count_referees: {
        Args: {
          _is_active?: boolean
          _kabupaten_kota_id?: string
          _license_level?: string
          _search?: string
        }
        Returns: number
      }
      create_tournament_registration_candidate_rpc: {
        Args: {
          p_category_id: string
          p_club_id: string
          p_event_id: string
          p_school_id: string
          p_team_name: string
        }
        Returns: Json
      }
      finalize_digital_match_sheet: {
        Args: { _actor_id: string; _match_id: string; _notes?: string }
        Returns: {
          away_placeholder: string | null
          away_team_id: string | null
          category_id: string | null
          court_name: string | null
          created_at: string
          current_period: Database["public"]["Enums"]["match_period"]
          ended_at: string | null
          event_id: string
          finalized_at: string | null
          finalized_by: string | null
          fouls_a_extra_time_1: number
          fouls_a_extra_time_2: number
          fouls_a_half_1: number
          fouls_a_half_2: number
          fouls_b_extra_time_1: number
          fouls_b_extra_time_2: number
          fouls_b_half_1: number
          fouls_b_half_2: number
          group_name: string | null
          home_placeholder: string | null
          home_team_id: string | null
          id: string
          kickoff_time: string
          match_commissioner_id: string | null
          match_date: string
          match_notes: string | null
          match_number: number
          notes: string | null
          referee_1_id: string | null
          referee_2_id: string | null
          referee_3_id: string | null
          round_number: number
          scheduled_kickoff: string
          score_a: number
          score_b: number
          score_team_a: number
          score_team_b: number
          stage_round: string | null
          stage_type: Database["public"]["Enums"]["tournament_stage_type"]
          started_at: string | null
          status: string
          status_code: Database["public"]["Enums"]["match_status"]
          team_a_name: string
          team_b_name: string
          timekeeper_id: string | null
          updated_at: string
          venue_court: string | null
        }
        SetofOptions: {
          from: "*"
          to: "event_matches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      finalize_event_completion_notification: {
        Args: {
          p_channel: string
          p_claim_id: string
          p_error_code?: string
          p_event_id: string
          p_provider?: string
          p_provider_message_id?: string
          p_provider_request_id?: string
          p_referee_id: string
          p_status: string
        }
        Returns: number
      }
      finalize_event_referee_assignments_rpc: {
        Args: {
          p_completion_key?: string
          p_document_hash: string
          p_event_id: string
        }
        Returns: Json
      }
      finalize_notification_channel: {
        Args: {
          p_assignment_id: string
          p_channel: string
          p_claim_id: string
          p_error_code?: string
          p_provider?: string
          p_request_id?: number
          p_status: string
        }
        Returns: number
      }
      generate_card_number: { Args: { p_referee_id: string }; Returns: string }
      generate_group_knockout_schedule_with_constraints_rpc: {
        Args: {
          p_bracket_schedule: Json
          p_category_id: string
          p_courts: string[]
          p_daily_start_time: string
          p_end_time: string
          p_event_id: string
          p_format: string
          p_group_count: number
          p_match_duration_minutes: number
          p_matches_per_day_limit: number
          p_minimum_rest_minutes: number
          p_schedule: Json
          p_start_date: string
        }
        Returns: Json
      }
      generate_official_document_number: {
        Args: { p_document_type: string; p_year?: number }
        Returns: string
      }
      generate_tournament_schedule_from_groups_rpc: {
        Args: {
          p_break_minutes: number
          p_category_id: string
          p_courts: string[]
          p_daily_start_time: string
          p_end_time: string
          p_event_id: string
          p_format: string
          p_group_count: number
          p_match_duration_minutes: number
          p_matches_per_day_limit: number
          p_start_date: string
        }
        Returns: Json
      }
      generate_tournament_schedule_rpc: {
        Args: {
          p_break_minutes: number
          p_category_id: string
          p_courts: string[]
          p_daily_start_time: string
          p_event_id: string
          p_format: string
          p_group_count?: number
          p_match_duration_minutes: number
          p_matches_per_day_limit: number
          p_start_date: string
        }
        Returns: Json
      }
      generate_tournament_schedule_with_constraints_rpc: {
        Args: {
          p_category_id: string
          p_courts: string[]
          p_daily_start_time: string
          p_end_time: string
          p_event_id: string
          p_format: string
          p_group_count: number
          p_match_duration_minutes: number
          p_matches_per_day_limit: number
          p_minimum_rest_minutes: number
          p_schedule: Json
          p_start_date: string
        }
        Returns: Json
      }
      get_accessible_regions: { Args: { _user_id: string }; Returns: string[] }
      get_admin_coach_directory_rpc: {
        Args: {
          p_limit?: number
          p_offset?: number
          p_region_id?: string
          p_search?: string
          p_status?: string
        }
        Returns: Json
      }
      get_admin_dashboard_summary: {
        Args: {
          _end_date?: string
          _kabupaten_kota_id?: string
          _start_date?: string
        }
        Returns: {
          active_referees: number
          avg_income_per_referee: number
          completed_events: number
          total_events: number
          total_pending_income: number
          total_referees: number
          total_verified_income: number
        }[]
      }
      get_audit_logs: {
        Args: {
          _action?: string
          _actor_id?: string
          _end_date?: string
          _entity_id?: string
          _entity_type?: string
          _limit?: number
          _offset?: number
          _start_date?: string
        }
        Returns: {
          action: string
          actor_id: string
          actor_name: string
          created_at: string
          entity_id: string
          entity_type: string
          id: string
          metadata: Json
          new_data: Json
          old_data: Json
        }[]
      }
      get_booked_event_dates: {
        Args: { p_exclude_event_id?: string; p_kabupaten_kota_id: string }
        Returns: {
          end_date: string
          event_id: string
          event_name: string
          start_date: string
          status: string
        }[]
      }
      get_booked_event_dates_by_category: {
        Args: { p_exclude_event_id?: string; p_kabupaten_kota_id: string }
        Returns: {
          category: string
          end_date: string
          event_id: string
          event_name: string
          start_date: string
          status: string
        }[]
      }
      get_event_categories_with_stats_rpc: {
        Args: { p_event_id: string }
        Returns: {
          approved_teams: number
          break_duration_minutes: number
          category_type: Database["public"]["Enums"]["tournament_category_type"]
          description: string
          event_id: string
          extra_time_minutes: number
          gender: string
          id: string
          is_active: boolean
          is_registration_open: boolean
          match_duration_minutes: number
          max_birth_date: string
          max_officials: number
          max_players: number
          max_teams: number
          min_birth_date: string
          min_players: number
          name: string
          pending_screening_teams: number
          red_card_fine: number
          registration_deadline: string
          registration_fee: number
          slots_remaining: number
          team_records_count: number
          total_registered_teams: number
          yellow_card_fine: number
        }[]
      }
      get_event_registration_entities_rpc: {
        Args: { p_category_id: string; p_event_id: string; p_search?: string }
        Returns: {
          entity_id: string
          entity_type: string
          kabupaten_kota_id: string
          name: string
        }[]
      }
      get_event_registration_roster_rpc: {
        Args: {
          p_category_id: string
          p_entity_id: string
          p_entity_type: string
          p_event_id: string
          p_search?: string
        }
        Returns: {
          age_eligible: boolean
          full_name: string
          id: string
          primary_position: string
        }[]
      }
      get_event_screening_stats_rpc: {
        Args: { p_event_id: string }
        Returns: Json
      }
      get_event_tournament_registration_context_rpc: {
        Args: { p_event_id: string }
        Returns: {
          allowed_regency_ids: string[]
          categories: Json
          category: string
          date: string
          end_date: string
          id: string
          kabupaten_kota_id: string
          kabupaten_kota_name: string
          location: string
          name: string
          organization_region_id: string
          organization_region_name: string
          region_eligibility: string
          region_eligibility_reason: string
          requires_cross_region_letter: boolean
          start_date: string
          status: string
          tournament_scope: string
        }[]
      }
      get_honor_statistics: {
        Args: { _referee_id?: string }
        Returns: {
          pending_amount: number
          referee_id: string
          total_earned: number
          total_pending: number
          total_rejected: number
          total_verified: number
        }[]
      }
      get_learning_quiz_rpc: { Args: { p_quiz_id: string }; Returns: Json }
      get_manager_team_roster_candidates_rpc: {
        Args: { p_search?: string; p_team_id: string }
        Returns: {
          age_eligible: boolean
          full_name: string
          id: string
          primary_position: string
        }[]
      }
      get_manager_tournament_roster_rpc: {
        Args: { p_team_id: string }
        Returns: {
          full_name: string
          is_captain: boolean
          jersey_number: number
          player_id: string
          player_position: string
          primary_position: string
          roster_id: string
        }[]
      }
      get_manager_tournament_team_rpc: {
        Args: { p_team_id: string }
        Returns: Json
      }
      get_match_dsp_official_document_rpc: {
        Args: { p_match_id: string }
        Returns: Json
      }
      get_match_player_checkin_roster_details_rpc: {
        Args: { p_match_id: string }
        Returns: Json
      }
      get_match_player_checkin_roster_rpc: {
        Args: { p_match_id: string }
        Returns: {
          checked_in_at: string
          checked_in_by_name: string
          jersey_number: number
          player_id: string
          player_id_number: string
          player_name: string
          roster_id: string
          team_id: string
          team_name: string
        }[]
      }
      get_match_sheet_approval_status: {
        Args: { p_match_id: string }
        Returns: Json
      }
      get_match_team_lineup_editor_rpc: {
        Args: { p_match_id: string; p_team_id: string }
        Returns: Json
      }
      get_my_managed_entities_rpc: {
        Args: Record<PropertyKey, never>
        Returns: {
          entity_id: string
          entity_type: string
          is_verified: boolean
          kabupaten_kota_id: string
          name: string
        }[]
      }
      get_my_organization_matches_rpc: {
        Args: { p_entity_id: string; p_entity_type: string }
        Returns: Json
      }
      get_my_organization_summary_rpc: {
        Args: Record<PropertyKey, never>
        Returns: {
          address: string
          code: string
          email: string
          entity_id: string
          entity_type: string
          is_verified: boolean
          kabupaten_kota_id: string
          legal_doc_url: string
          logo_url: string
          name: string
          npsn: string
          phone: string
          region_name: string
          total_players: number
          verification_notes: string
          verified_players: number
        }[]
      }
      get_my_organization_teams_rpc: {
        Args: { p_entity_id: string; p_entity_type: string }
        Returns: {
          category_id: string
          category_name: string
          category_type: string
          created_at: string
          end_date: string
          event_id: string
          event_name: string
          event_status: string
          group_name: string
          is_approved: boolean
          registration_state: string
          roster_count: number
          screening_notes: string
          start_date: string
          team_id: string
          team_name: string
          team_status: string
        }[]
      }
      get_my_player_mutations_rpc: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          direction: string
          id: string
          loan_end_date: string | null
          mutation_type: string
          player_id: string
          provincial_reviewed_by: string | null
          reason: string | null
          requested_by: string
          review_notes: string | null
          reviewed_at: string | null
          source_club_id: string | null
          source_school_id: string | null
          status: string
          target_club_id: string | null
          target_reviewed_by: string | null
          target_school_id: string | null
          target_school_name: string | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "player_mutation_requests"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      get_my_referee_event_count: {
        Args: { _end_date?: string; _start_date?: string }
        Returns: {
          cancelled_events: number
          completed_events: number
          pending_events: number
          referee_id: string
          referee_name: string
          total_events: number
        }[]
      }
      get_my_tournament_registration_candidates_rpc: {
        Args: { p_entity_id: string; p_entity_type: string }
        Returns: {
          candidate_id: string
          candidate_status: string
          category_id: string
          category_name: string
          category_type: string
          created_at: string
          deposit_amount_due: number
          end_date: string
          event_date: string
          event_id: string
          event_name: string
          location: string
          max_teams: number
          registered_teams: number
          registration_deadline: string
          registration_fee: number
          requires_cross_region_letter: boolean
          slots_remaining: number
          start_date: string
          team_name: string
        }[]
      }
      get_my_tournament_registration_teams_rpc: {
        Args: { p_entity_id: string; p_entity_type: string }
        Returns: {
          category_id: string
          category_name: string
          deposit_amount_due: number
          deposit_due_at: string
          deposit_proof_path: string
          deposit_status: string
          end_date: string
          event_date: string
          event_id: string
          event_name: string
          event_status: string
          group_name: string
          is_approved: boolean
          registration_state: string
          roster_count: number
          screening_notes: string
          start_date: string
          team_id: string
          team_name: string
          team_status: string
          withdrawal_review_status: string
        }[]
      }
      get_organization_competition_detail_rpc: {
        Args: { p_event_id: string }
        Returns: {
          allowed_regency_ids: string[]
          categories: Json
          category: string
          date: string
          end_date: string
          id: string
          kabupaten_kota_id: string
          kabupaten_kota_name: string
          location: string
          name: string
          organization_region_id: string
          organization_region_name: string
          region_eligibility: string
          region_eligibility_reason: string
          requires_cross_region_letter: boolean
          start_date: string
          status: string
          tournament_scope: string
        }[]
      }
      get_organization_competitions_rpc: {
        Args: { p_entity_id?: string; p_entity_type: string }
        Returns: {
          allowed_regency_ids: string[]
          categories: Json
          category: string
          date: string
          end_date: string
          id: string
          is_registered: boolean
          kabupaten_kota_id: string
          kabupaten_kota_name: string
          location: string
          name: string
          organization_region_id: string
          organization_region_name: string
          region_eligibility: string
          region_eligibility_reason: string
          registered_team_id: string
          registration_state: string
          requires_cross_region_letter: boolean
          start_date: string
          status: string
          tournament_scope: string
        }[]
      }
      get_organization_match_detail_rpc: {
        Args: { p_match_id: string }
        Returns: Json
      }
      get_organization_officials_rpc: {
        Args: { p_entity_id: string; p_entity_type: string }
        Returns: {
          full_name: string
          id: string
          is_active: boolean
          license_number: string
          license_type: string
          nik: string
          phone: string
          roles: string[]
        }[]
      }
      get_organization_verifications: {
        Args: {
          p_entity_type: string
          p_kabupaten_kota_id?: string
          p_status: string
        }
        Returns: {
          address: string
          code: string
          created_at: string
          email: string
          id: string
          kabupaten_kota_id: string
          name: string
          npsn: string
          phone: string
          verification_notes: string
          verification_status: string
        }[]
      }
      get_pending_organization_verifications: {
        Args: { p_entity_type: string; p_kabupaten_kota_id?: string }
        Returns: {
          address: string
          code: string
          created_at: string
          email: string
          id: string
          kabupaten_kota_id: string
          name: string
          npsn: string
          phone: string
          verification_notes: string
        }[]
      }
      get_pending_player_verifications: {
        Args: {
          p_kabupaten_kota_id?: string
          p_status?: string
          p_tier?: string
        }
        Returns: {
          created_at: string
          date_of_birth: string
          full_name: string
          id: string
          is_verified: boolean
          kabupaten_kota_id: string
          nik: string
          photo_url: string
          player_id_number: string
          verification_status: string
        }[]
      }
      get_pending_registrations: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          email: string
          full_name: string
          id: string
          kabupaten_kota_id: string
          kabupaten_kota_name: string
          registration_status: string
          requested_role: string
        }[]
      }
      get_pending_registrations_count: {
        Args: { _role?: string; _search?: string }
        Returns: number
      }
      get_pending_registrations_page: {
        Args: {
          _limit?: number
          _offset?: number
          _role?: string
          _search?: string
        }
        Returns: {
          birth_date: string
          created_at: string
          email: string
          full_name: string
          id: string
          is_profile_complete: boolean
          kabupaten_kota_id: string
          kabupaten_kota_name: string
          occupation: string
          registration_status: string
          requested_role: string
        }[]
      }
      get_player_admin_directory_rpc: {
        Args: {
          p_limit?: number
          p_offset?: number
          p_region_id?: string
          p_search?: string
          p_status?: string
          p_tier?: string
        }
        Returns: Json
      }
      get_player_career_stats_rpc: {
        Args: { p_barcode?: string; p_player_id?: string }
        Returns: Json
      }
      get_public_events: {
        Args: Record<PropertyKey, never>
        Returns: {
          category: string
          date: string
          end_date: string
          id: string
          kabupaten_kota_id: string
          kabupaten_kota_name: string
          location: string
          name: string
          start_date: string
          status: string
        }[]
      }
      get_public_referee: {
        Args: { _referee_id: string }
        Returns: {
          afk_origin: string
          full_name: string
          id: string
          is_active: boolean
          kabupaten_kota_name: string
          license_level: string
          profile_photo_url: string
        }[]
      }
      get_public_referees: {
        Args: { _is_active?: boolean; _search?: string }
        Returns: {
          afk_origin: string
          full_name: string
          id: string
          is_active: boolean
          kabupaten_kota_name: string
          license_level: string
          profile_photo_url: string
        }[]
      }
      get_referee_dispatcher_readiness: {
        Args: { p_event_id: string; p_kabupaten_kota_id: string }
        Returns: {
          fitness_clearance_status: string
          full_name: string
          has_schedule_conflict: boolean
          is_license_active: boolean
          kabupaten_kota_id: string
          kabupaten_kota_name: string
          latest_fitness_date: string
          latest_fitness_status: string
          latest_fitness_type: string
          license_level: string
          referee_id: string
        }[]
      }
      get_referee_event_count: {
        Args: {
          _end_date?: string
          _kabupaten_kota_id?: string
          _start_date?: string
        }
        Returns: {
          cancelled_events: number
          completed_events: number
          kabupaten_kota_id: string
          kabupaten_kota_name: string
          pending_events: number
          referee_id: string
          referee_name: string
          total_events: number
        }[]
      }
      get_referee_income_summary: {
        Args: {
          _end_date?: string
          _kabupaten_kota_id?: string
          _start_date?: string
        }
        Returns: {
          kabupaten_kota_id: string
          kabupaten_kota_name: string
          pending_count: number
          referee_id: string
          referee_name: string
          rejected_count: number
          total_pending_income: number
          total_verified_income: number
          verified_count: number
        }[]
      }
      get_referee_leaderboard: {
        Args: { p_license_level?: string; p_region_id?: string }
        Returns: {
          assessment_count: number
          avg_final_score: number
          full_name: string
          license_level: string
          rank: number
          referee_id: string
          region_id: string
          region_name: string
          season_year: number
        }[]
      }
      get_referees: {
        Args: {
          _is_active?: boolean
          _kabupaten_kota_id?: string
          _license_level?: string
          _limit?: number
          _offset?: number
          _search?: string
        }
        Returns: {
          afk_origin: string
          birth_date: string
          created_at: string
          full_name: string
          id: string
          is_active: boolean
          is_profile_complete: boolean
          kabupaten_kota_id: string
          kabupaten_kota_name: string
          license_expiry: string
          license_level: string
          profile_photo_url: string
        }[]
      }
      get_registration_history: {
        Args: Record<PropertyKey, never>
        Returns: {
          approved_at: string
          approved_by: string
          approver_name: string
          created_at: string
          full_name: string
          id: string
          kabupaten_kota_id: string
          kabupaten_kota_name: string
          registration_status: string
          rejected_reason: string
          requested_role: string
        }[]
      }
      get_team_jersey_locks_rpc: {
        Args: { p_team_id: string }
        Returns: {
          jersey_number: number
          locked_at: string
          player_id: string
        }[]
      }
      get_team_screening_details_rpc: {
        Args: { p_team_id: string }
        Returns: Json
      }
      get_tournament_fairplay_rpc: {
        Args: { p_category_id?: string; p_event_id: string }
        Returns: Json
      }
      get_tournament_standings_rpc: {
        Args: {
          p_category_id?: string
          p_event_id: string
          p_group_name?: string
        }
        Returns: Json
      }
      get_tournament_top_scorers_rpc: {
        Args: { p_category_id?: string; p_event_id: string; p_limit?: number }
        Returns: Json
      }
      get_user_kabupaten_kota: { Args: { _user_id: string }; Returns: string }
      get_user_kabupaten_kota_id: {
        Args: { _user_id: string }
        Returns: string
      }
      has_any_app_role: { Args: { _user_id: string }; Returns: boolean }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      has_schedule_conflict: {
        Args: { _event_id: string; _referee_id: string }
        Returns: boolean
      }
      increment_view_count: { Args: { topic_id: string }; Returns: undefined }
      is_admin: { Args: { _user_id: string }; Returns: boolean }
      is_admin_kab_kota: { Args: { _user_id: string }; Returns: boolean }
      is_admin_provinsi: { Args: { _user_id: string }; Returns: boolean }
      is_club_manager: { Args: { _club_id: string }; Returns: boolean }
      is_club_owner_or_admin: { Args: { _club_id: string }; Returns: boolean }
      is_event_approved: { Args: { _event_id: string }; Returns: boolean }
      is_organization_official_manager: {
        Args: { p_entity_id: string; p_entity_type: string }
        Returns: boolean
      }
      is_referee_active: { Args: { _referee_id: string }; Returns: boolean }
      is_same_region: {
        Args: { _kabupaten_kota_id: string; _user_id: string }
        Returns: boolean
      }
      is_school_manager: { Args: { _school_id: string }; Returns: boolean }
      is_school_owner_or_admin: {
        Args: { _school_id: string }
        Returns: boolean
      }
      issue_learning_course_certificate_rpc: {
        Args: { p_content_hash?: string; p_course_id: string }
        Returns: Json
      }
      issue_my_referee_card: {
        Args: Record<PropertyKey, never>
        Returns: {
          card_number: string
          created_at: string | null
          expires_at: string | null
          id: string
          issued_at: string | null
          last_verified_at: string | null
          referee_id: string
          status: string | null
          updated_at: string | null
          verification_code: string
          verification_count: number | null
        }
        SetofOptions: {
          from: "*"
          to: "referee_cards"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      issue_official_document: {
        Args: {
          p_content_hash?: string
          p_document_type: string
          p_issued_by?: string
          p_snapshot?: Json
          p_source_entity_id: string
          p_source_entity_type: string
        }
        Returns: {
          content_hash: string
          created_at: string
          document_number: string
          document_type: string
          id: string
          issued_at: string
          issued_by: string | null
          revoked_at: string | null
          revoked_by: string | null
          revoked_reason: string | null
          snapshot: NonNullable<Json>
          source_entity_id: string
          source_entity_type: string
          status: string
          updated_at: string
          verification_token: string
        }
        SetofOptions: {
          from: "*"
          to: "issued_documents"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      issue_referee_assignment_letter_rpc: {
        Args: { p_content_hash: string; p_event_id: string; p_snapshot: Json }
        Returns: Json
      }
      learning_cpd_compliance_rpc: {
        Args: { p_kabupaten_kota_id?: string }
        Returns: Json
      }
      lock_team_roster_rpc: {
        Args: { p_locked: boolean; p_team_id: string }
        Returns: Json
      }
      mark_event_completed: {
        Args: { p_event_id: string; p_notes?: string }
        Returns: {
          allowed_regency_ids: string[] | null
          applicant_email: string | null
          applicant_name: string | null
          applicant_organization: string | null
          applicant_phone: string | null
          category: string | null
          created_at: string | null
          created_by: string | null
          date: string
          deleted_at: string | null
          description: string | null
          document_path: string | null
          end_date: string | null
          id: string
          kabupaten_kota_id: string | null
          location: string | null
          name: string
          organizer_user_id: string | null
          recommendation_number: string | null
          recommendation_phase: string | null
          recommendation_status: string
          recommendation_token: string | null
          red_card_fine: number
          referee_assignment_completed_at: string | null
          referee_assignment_completed_by: string | null
          referee_assignment_completion_key: string | null
          referee_assignment_finalized_at: string | null
          referee_assignment_finalized_by: string | null
          referee_assignment_letter_number: string | null
          referee_assignment_letter_token: string | null
          request_letter_number: string | null
          start_date: string | null
          status: string | null
          tournament_scope: Database["public"]["Enums"]["tournament_scope"]
          updated_at: string | null
          yellow_card_fine: number
        }
        SetofOptions: {
          from: "*"
          to: "events"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      mark_player_graduated_rpc: {
        Args: { p_player_id: string; p_reason?: string; p_school_id: string }
        Returns: boolean
      }
      match_player_ineligibility_reason: {
        Args: { p_match_id: string; p_player_id: string }
        Returns: Json
      }
      reconcile_accumulated_red_card_for: {
        Args: {
          target_match_id: string
          target_player_name: string
          target_player_number: string
          target_team: string
        }
        Returns: undefined
      }
      regenerate_my_referee_card: {
        Args: Record<PropertyKey, never>
        Returns: {
          card_number: string
          created_at: string | null
          expires_at: string | null
          id: string
          issued_at: string | null
          last_verified_at: string | null
          referee_id: string
          status: string | null
          updated_at: string | null
          verification_code: string
          verification_count: number | null
        }
        SetofOptions: {
          from: "*"
          to: "referee_cards"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      register_club_rpc: {
        Args: {
          p_address: string
          p_code: string
          p_email: string
          p_kabupaten_kota_id: string
          p_name: string
          p_phone: string
        }
        Returns: string
      }
      register_player_for_organization_rpc: {
        Args: {
          p_birth_place: string
          p_blood_type: string
          p_date_of_birth: string
          p_dominant_foot: string
          p_entity_id: string
          p_entity_type: string
          p_full_name: string
          p_gender: string
          p_height_cm: number
          p_nickname: string
          p_nik: string
          p_nisn: string
          p_primary_position: string
          p_weight_kg: number
        }
        Returns: string
      }
      register_school_rpc: {
        Args: {
          p_address: string
          p_email: string
          p_kabupaten_kota_id: string
          p_name: string
          p_npsn: string
          p_phone: string
        }
        Returns: string
      }
      reissue_event_recommendation_rpc: {
        Args: {
          p_event_id: string
          p_new_document_hash: string
          p_new_metadata: Json
        }
        Returns: Json
      }
      reject_event_transactional_rpc: {
        Args: { p_event_id: string; p_reason: string }
        Returns: Json
      }
      reject_registration: {
        Args: { _reason: string; _user_id: string }
        Returns: undefined
      }
      resolve_tournament_withdrawal_deposit_rpc: {
        Args: {
          p_decision: string
          p_notes?: string
          p_refund_reference?: string
          p_team_id: string
        }
        Returns: Json
      }
      respond_tournament_registration_candidate_rpc: {
        Args: {
          p_accept: boolean
          p_candidate_id: string
          p_cross_region_permit_url?: string
          p_manager_name?: string
          p_manager_phone?: string
          p_official_color_primary?: string
          p_official_color_secondary?: string
        }
        Returns: Json
      }
      review_player_identity_correction_rpc: {
        Args: {
          p_request_id: string
          p_review_notes?: string
          p_status: string
        }
        Returns: boolean
      }
      review_player_mutation_rpc: {
        Args: {
          p_request_id: string
          p_review_notes?: string
          p_status: string
        }
        Returns: boolean
      }
      review_team_deposit_rpc: {
        Args: {
          p_approved: boolean
          p_notes?: string
          p_submission_id: string
          p_team_id: string
        }
        Returns: Json
      }
      revoke_official_document: {
        Args: { p_reason?: string; p_verification_token: string }
        Returns: {
          content_hash: string
          created_at: string
          document_number: string
          document_type: string
          id: string
          issued_at: string
          issued_by: string | null
          revoked_at: string | null
          revoked_by: string | null
          revoked_reason: string | null
          snapshot: NonNullable<Json>
          source_entity_id: string
          source_entity_type: string
          status: string
          updated_at: string
          verification_token: string
        }
        SetofOptions: {
          from: "*"
          to: "issued_documents"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      save_manager_tournament_official_assignments_rpc: {
        Args: { p_officials: Json; p_team_id: string }
        Returns: Json
      }
      save_manager_tournament_officials_rpc: {
        Args: { p_officials: Json; p_team_id: string }
        Returns: Json
      }
      save_manager_tournament_roster_rpc: {
        Args: { p_roster: Json; p_team_id: string }
        Returns: Json
      }
      save_match_team_lineup_rpc: {
        Args: { p_match_id: string; p_players: Json; p_team_id: string }
        Returns: Json
      }
      save_tournament_groups_rpc: {
        Args: {
          p_assignments: Json
          p_category_id: string
          p_event_id: string
          p_group_count: number
        }
        Returns: Json
      }
      screen_event_player_barcode_rpc: {
        Args: { p_barcode: string; p_event_id: string }
        Returns: Json
      }
      search_event_organizers: {
        Args: { p_search?: string }
        Returns: {
          email: string
          full_name: string
          id: string
          kabupaten_kota_id: string
          kabupaten_kota_name: string
        }[]
      }
      search_referee_cards:
        | {
            Args: {
              p_limit?: number
              p_offset?: number
              p_search?: string
              p_status?: string
            }
            Returns: {
              afk_origin: string
              card_number: string
              created_at: string
              expires_at: string
              full_name: string
              id: string
              is_active: boolean
              issued_at: string
              kabupaten_kota_name: string
              last_verified_at: string
              license_expiry: string
              license_level: string
              profile_photo_url: string
              referee_id: string
              status: string
              updated_at: string
              verification_count: number
            }[]
          }
        | {
            Args: {
              is_active?: boolean
              license_level?: string
              page?: number
              page_size?: number
              search?: string
            }
            Returns: {
              created_at: string
              full_name: string
              id: string
              is_active: boolean
              license_level: string
              total_count: number
            }[]
          }
      set_entity_verification_status: {
        Args: {
          p_entity_id: string
          p_entity_type: string
          p_notes: string
          p_status: string
        }
        Returns: boolean
      }
      submit_event_with_details_rpc:
        | {
            Args: {
              p_allowed_regency_ids?: string[]
              p_applicant_email?: string
              p_applicant_name?: string
              p_applicant_organization?: string
              p_applicant_phone?: string
              p_category?: string
              p_description?: string
              p_document_path?: string
              p_end_date: string
              p_kabupaten_kota_id?: string
              p_location?: string
              p_name: string
              p_organizer_user_id?: string
              p_start_date: string
              p_tournament_scope?: string
            }
            Returns: Json
          }
        | {
            Args: {
              p_allowed_regency_ids?: string[]
              p_applicant_email?: string
              p_applicant_name?: string
              p_applicant_organization?: string
              p_applicant_phone?: string
              p_category?: string
              p_description?: string
              p_document_path?: string
              p_end_date: string
              p_kabupaten_kota_id?: string
              p_location?: string
              p_name: string
              p_organizer_user_id?: string
              p_request_letter_number?: string
              p_start_date: string
              p_tournament_scope?: string
            }
            Returns: Json
          }
      submit_learning_quiz_rpc: {
        Args: {
          p_answers: Json
          p_quiz_id: string
          p_time_taken_seconds?: number
        }
        Returns: Json
      }
      submit_player_identity_correction_rpc: {
        Args: {
          p_entity_id: string
          p_entity_type: string
          p_player_id: string
          p_proposed_values: Json
          p_reason: string
          p_supporting_documents?: Json
        }
        Returns: string
      }
      submit_player_mutation_rpc: {
        Args: {
          p_loan_end_date?: string
          p_mutation_type: string
          p_player_id: string
          p_reason?: string
          p_source_club_id?: string
          p_source_school_id?: string
          p_target_club_id?: string
          p_target_school_id?: string
          p_target_school_name?: string
        }
        Returns: string
      }
      submit_team_deposit_proof_rpc: {
        Args: { p_amount: number; p_proof_path: string; p_team_id: string }
        Returns: Json
      }
      submit_tournament_entry_rpc:
        | {
            Args: {
              p_afk_regency_id?: string
              p_category_id: string
              p_club_id?: string
              p_event_id: string
              p_manager_name?: string
              p_manager_phone?: string
              p_official_color_primary?: string
              p_official_color_secondary?: string
              p_officials?: Json
              p_roster?: Json
              p_school_id?: string
              p_team_name?: string
            }
            Returns: Json
          }
        | {
            Args: {
              p_afk_regency_id?: string
              p_category_id: string
              p_club_id?: string
              p_cross_region_permit_url?: string
              p_event_id: string
              p_manager_name?: string
              p_manager_phone?: string
              p_official_color_primary?: string
              p_official_color_secondary?: string
              p_officials?: Json
              p_roster?: Json
              p_school_id?: string
              p_team_name?: string
            }
            Returns: Json
          }
      transition_event_assignment_status: {
        Args: {
          p_assignment_id: string
          p_reason?: string
          p_target_status: string
        }
        Returns: {
          cancellation_reason: string | null
          cancelled_by: string | null
          created_at: string | null
          deleted_at: string | null
          event_id: string
          id: string
          referee_id: string
          role: string | null
          status: string | null
          updated_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "event_assignments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      undo_match_player_checkin_rpc: {
        Args: { p_match_id: string; p_player_id: string; p_reason: string }
        Returns: Json
      }
      upsert_organization_official_rpc: {
        Args: {
          p_entity_id: string
          p_entity_type: string
          p_full_name: string
          p_license_number?: string
          p_license_type?: string
          p_nik: string
          p_phone: string
          p_roles: string[]
        }
        Returns: string
      }
      validate_team_roster_screening: {
        Args: { p_team_id: string }
        Returns: Json
      }
      verify_entity_rpc: {
        Args: {
          p_entity_id: string
          p_entity_type: string
          p_is_verified: boolean
          p_notes: string
        }
        Returns: boolean
      }
      verify_match_sheet_document: {
        Args: { p_verification_token: string }
        Returns: Json
      }
      verify_official_document: {
        Args: { p_verification_token: string }
        Returns: Json
      }
      verify_player_passport: {
        Args: { p_barcode: string }
        Returns: {
          academic_history: Json
          age_years: number
          category: string
          current_institution: string
          current_tier: Database["public"]["Enums"]["player_academic_tier"]
          full_name: string
          kabupaten_kota_name: string
          nickname: string
          photo_url: string
          player_id_number: string
          verification_label: string
        }[]
      }
      verify_referee_card: { Args: { p_code: string }; Returns: Json }
      verify_team_payment_rpc: {
        Args: { p_notes?: string; p_payment_status: string; p_team_id: string }
        Returns: Json
      }
      verify_team_screening_rpc: {
        Args: {
          p_notes?: string
          p_player_verdicts?: Json
          p_status: string
          p_team_id: string
        }
        Returns: Json
      }
      verify_tournament_certificate_rpc: {
        Args: { p_verification_code: string }
        Returns: Json
      }
      withdraw_tournament_team_rpc: {
        Args: { p_reason: string; p_team_id: string }
        Returns: Json
      }
    }
    Enums: {
      app_role:
        | "super_admin"
        | "admin_provinsi"
        | "admin_kab_kota"
        | "panitia"
        | "wasit"
        | "evaluator"
        | "manajer_klub"
        | "official_sekolah"
      event_team_status:
        | "DRAFT"
        | "SUBMITTED"
        | "NEEDS_REVISION"
        | "SCREENING_PASSED"
        | "OFFICIALLY_APPROVED"
        | "REJECTED"
      fine_payment_status: "UNPAID" | "PAID" | "WAIVED"
      incident_type:
        | "goal"
        | "own_goal"
        | "penalty_goal"
        | "yellow_card"
        | "red_card"
        | "foul"
        | "timeout"
      match_lineup_role: "STARTER" | "SUBSTITUTE"
      match_period:
        | "half_1"
        | "half_2"
        | "extra_time_1"
        | "extra_time_2"
        | "penalty_shootout"
      match_status:
        | "scheduled"
        | "in_progress"
        | "completed"
        | "postponed"
        | "cancelled"
      pengurus_level: "PROVINSI" | "KAB_KOTA"
      player_academic_tier: "SD" | "SMP" | "SMA" | "MAHASISWA"
      player_document_type:
        | "akta_kelahiran"
        | "kartu_keluarga"
        | "kia"
        | "ijazah_sd"
        | "ijazah_smp"
        | "rapor"
        | "ktm"
      player_verification_status:
        | "pending"
        | "verified"
        | "rejected"
        | "suspended"
      roster_player_status:
        | "ELIGIBLE"
        | "AGE_INVALID"
        | "AFFILIATION_INVALID"
        | "DUAL_REPRESENTATION"
        | "DOCUMENT_UNVERIFIED"
        | "SUSPENDED"
      tournament_category_type:
        | "SEKOLAH_SD"
        | "SEKOLAH_SMP"
        | "SEKOLAH_SMA"
        | "MAHASISWA"
        | "AKADEMI_USIA_DINI"
        | "KLUB_UMUM"
        | "KEJURDA_AFK"
      tournament_certificate_type:
        | "PARTICIPATION_PLAYER"
        | "PARTICIPATION_OFFICIAL"
        | "CHAMPION_1"
        | "CHAMPION_2"
        | "CHAMPION_3"
        | "TOP_SCORER"
        | "BEST_PLAYER"
        | "BEST_GOALKEEPER"
        | "FAIR_PLAY"
      tournament_scope:
        | "LOKAL_KABUPATEN"
        | "LINTAS_WILAYAH"
        | "PROVINSI"
        | "NASIONAL_OPEN"
      tournament_stage_type:
        | "GROUP_STAGE"
        | "ROUND_OF_32"
        | "ROUND_OF_16"
        | "QUARTER_FINAL"
        | "SEMI_FINAL"
        | "THIRD_PLACE"
        | "FINAL"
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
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
      app_role: [
        "admin_provinsi",
        "admin_kab_kota",
        "panitia",
        "wasit",
        "evaluator",
        "manajer_klub",
        "official_sekolah",
      ],
      event_team_status: [
        "DRAFT",
        "SUBMITTED",
        "NEEDS_REVISION",
        "SCREENING_PASSED",
        "OFFICIALLY_APPROVED",
        "REJECTED",
      ],
      fine_payment_status: ["UNPAID", "PAID", "WAIVED"],
      incident_type: [
        "goal",
        "own_goal",
        "penalty_goal",
        "yellow_card",
        "red_card",
        "foul",
        "timeout",
      ],
      match_lineup_role: ["STARTER", "SUBSTITUTE"],
      match_period: [
        "half_1",
        "half_2",
        "extra_time_1",
        "extra_time_2",
        "penalty_shootout",
      ],
      match_status: [
        "scheduled",
        "in_progress",
        "completed",
        "postponed",
        "cancelled",
      ],
      pengurus_level: ["PROVINSI", "KAB_KOTA"],
      player_academic_tier: ["SD", "SMP", "SMA", "MAHASISWA"],
      player_document_type: [
        "akta_kelahiran",
        "kartu_keluarga",
        "kia",
        "ijazah_sd",
        "ijazah_smp",
        "rapor",
        "ktm",
      ],
      player_verification_status: [
        "pending",
        "verified",
        "rejected",
        "suspended",
      ],
      roster_player_status: [
        "ELIGIBLE",
        "AGE_INVALID",
        "AFFILIATION_INVALID",
        "DUAL_REPRESENTATION",
        "DOCUMENT_UNVERIFIED",
        "SUSPENDED",
      ],
      tournament_category_type: [
        "SEKOLAH_SD",
        "SEKOLAH_SMP",
        "SEKOLAH_SMA",
        "MAHASISWA",
        "AKADEMI_USIA_DINI",
        "KLUB_UMUM",
        "KEJURDA_AFK",
      ],
      tournament_certificate_type: [
        "PARTICIPATION_PLAYER",
        "PARTICIPATION_OFFICIAL",
        "CHAMPION_1",
        "CHAMPION_2",
        "CHAMPION_3",
        "TOP_SCORER",
        "BEST_PLAYER",
        "BEST_GOALKEEPER",
        "FAIR_PLAY",
      ],
      tournament_scope: [
        "LOKAL_KABUPATEN",
        "LINTAS_WILAYAH",
        "PROVINSI",
        "NASIONAL_OPEN",
      ],
      tournament_stage_type: [
        "GROUP_STAGE",
        "ROUND_OF_32",
        "ROUND_OF_16",
        "QUARTER_FINAL",
        "SEMI_FINAL",
        "THIRD_PLACE",
        "FINAL",
      ],
    },
  },
} as const
