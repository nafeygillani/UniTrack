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
      academic_courses: {
        Row: {
          category: Database["public"]["Enums"]["course_category"]
          category_confirmed: boolean
          code: string | null
          credits: number | null
          grade: string | null
          grade_points: number | null
          id: string
          lab_credits: number | null
          name: string
          position: number
          profile_id: string
          term: string | null
          theory_credits: number | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          category?: Database["public"]["Enums"]["course_category"]
          category_confirmed?: boolean
          code?: string | null
          credits?: number | null
          grade?: string | null
          grade_points?: number | null
          id?: string
          lab_credits?: number | null
          name: string
          position: number
          profile_id: string
          term?: string | null
          theory_credits?: number | null
          user_id: string
        }
        Update: {
          category?: Database["public"]["Enums"]["course_category"]
          category_confirmed?: boolean
          code?: string | null
          credits?: number | null
          grade?: string | null
          grade_points?: number | null
          id?: string
          lab_credits?: number | null
          name?: string
          position?: number
          profile_id?: string
          term?: string | null
          theory_credits?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "academic_courses_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "academic_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "academic_courses_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      academic_profiles: {
        Row: {
          cgpa: number | null
          completed_credit_hours: number | null
          created_at: string
          degree_duration_years: number | null
          degree_name: string | null
          ects_stated: number | null
          ects_stated_source: string | null
          grading_scale: number | null
          graduation_date: string | null
          graduation_status: string | null
          id: string
          is_current: boolean
          notes: string | null
          source_document_ids: string[]
          total_credit_hours: number | null
          university_country: string | null
          university_name: string | null
          user_id: string
          version: number
        }
        ComputedFields: never
        Insert: {
          cgpa?: number | null
          completed_credit_hours?: number | null
          created_at?: string
          degree_duration_years?: number | null
          degree_name?: string | null
          ects_stated?: number | null
          ects_stated_source?: string | null
          grading_scale?: number | null
          graduation_date?: string | null
          graduation_status?: string | null
          id?: string
          is_current?: boolean
          notes?: string | null
          source_document_ids?: string[]
          total_credit_hours?: number | null
          university_country?: string | null
          university_name?: string | null
          user_id: string
          version: number
        }
        Update: {
          cgpa?: number | null
          completed_credit_hours?: number | null
          created_at?: string
          degree_duration_years?: number | null
          degree_name?: string | null
          ects_stated?: number | null
          ects_stated_source?: string | null
          grading_scale?: number | null
          graduation_date?: string | null
          graduation_status?: string | null
          id?: string
          is_current?: boolean
          notes?: string | null
          source_document_ids?: string[]
          total_credit_hours?: number | null
          university_country?: string | null
          university_name?: string | null
          user_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "academic_profiles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admission_cycles: {
        Row: {
          academic_year: string
          applicant_category: string
          created_at: string
          id: string
          intake_label: string
          is_current: boolean
          programme_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academic_year: string
          applicant_category?: string
          created_at?: string
          id?: string
          intake_label: string
          is_current?: boolean
          programme_id: string
          updated_at?: string
        }
        Update: {
          academic_year?: string
          applicant_category?: string
          created_at?: string
          id?: string
          intake_label?: string
          is_current?: boolean
          programme_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "admission_cycles_programme_id_fkey"
            columns: ["programme_id"]
            isOneToOne: false
            referencedRelation: "programmes"
            referencedColumns: ["id"]
          },
        ]
      }
      admission_facts: {
        Row: {
          admission_cycle_id: string
          created_at: string
          created_by: string | null
          display_value: string | null
          evidence_quote: string | null
          field_key: string
          id: string
          note: string | null
          retrieved_at: string | null
          snapshot_id: string | null
          source_id: string | null
          status: Database["public"]["Enums"]["verification_status"]
          superseded_at: string | null
          superseded_by: string | null
          value: Json | null
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          admission_cycle_id: string
          created_at?: string
          created_by?: string | null
          display_value?: string | null
          evidence_quote?: string | null
          field_key: string
          id?: string
          note?: string | null
          retrieved_at?: string | null
          snapshot_id?: string | null
          source_id?: string | null
          status: Database["public"]["Enums"]["verification_status"]
          superseded_at?: string | null
          superseded_by?: string | null
          value?: Json | null
          verified_at?: string | null
        }
        Update: {
          admission_cycle_id?: string
          created_at?: string
          created_by?: string | null
          display_value?: string | null
          evidence_quote?: string | null
          field_key?: string
          id?: string
          note?: string | null
          retrieved_at?: string | null
          snapshot_id?: string | null
          source_id?: string | null
          status?: Database["public"]["Enums"]["verification_status"]
          superseded_at?: string | null
          superseded_by?: string | null
          value?: Json | null
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "admission_facts_admission_cycle_id_fkey"
            columns: ["admission_cycle_id"]
            isOneToOne: false
            referencedRelation: "admission_cycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admission_facts_snapshot_id_fkey"
            columns: ["snapshot_id"]
            isOneToOne: false
            referencedRelation: "source_snapshots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admission_facts_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admission_facts_superseded_by_fkey"
            columns: ["superseded_by"]
            isOneToOne: false
            referencedRelation: "admission_facts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admission_facts_superseded_by_fkey"
            columns: ["superseded_by"]
            isOneToOne: false
            referencedRelation: "current_admission_facts"
            referencedColumns: ["id"]
          },
        ]
      }
      change_history: {
        Row: {
          admission_cycle_id: string
          detected_at: string
          field_key: string
          id: string
          is_significant: boolean
          new_fact_id: string | null
          new_status: Database["public"]["Enums"]["verification_status"] | null
          new_value: string | null
          previous_fact_id: string | null
          previous_status:
            | Database["public"]["Enums"]["verification_status"]
            | null
          previous_value: string | null
          source_id: string | null
        }
        ComputedFields: never
        Insert: {
          admission_cycle_id: string
          detected_at?: string
          field_key: string
          id?: string
          is_significant?: boolean
          new_fact_id?: string | null
          new_status?: Database["public"]["Enums"]["verification_status"] | null
          new_value?: string | null
          previous_fact_id?: string | null
          previous_status?:
            | Database["public"]["Enums"]["verification_status"]
            | null
          previous_value?: string | null
          source_id?: string | null
        }
        Update: {
          admission_cycle_id?: string
          detected_at?: string
          field_key?: string
          id?: string
          is_significant?: boolean
          new_fact_id?: string | null
          new_status?: Database["public"]["Enums"]["verification_status"] | null
          new_value?: string | null
          previous_fact_id?: string | null
          previous_status?:
            | Database["public"]["Enums"]["verification_status"]
            | null
          previous_value?: string | null
          source_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "change_history_admission_cycle_id_fkey"
            columns: ["admission_cycle_id"]
            isOneToOne: false
            referencedRelation: "admission_cycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "change_history_new_fact_id_fkey"
            columns: ["new_fact_id"]
            isOneToOne: false
            referencedRelation: "admission_facts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "change_history_new_fact_id_fkey"
            columns: ["new_fact_id"]
            isOneToOne: false
            referencedRelation: "current_admission_facts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "change_history_previous_fact_id_fkey"
            columns: ["previous_fact_id"]
            isOneToOne: false
            referencedRelation: "admission_facts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "change_history_previous_fact_id_fkey"
            columns: ["previous_fact_id"]
            isOneToOne: false
            referencedRelation: "current_admission_facts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "change_history_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
        ]
      }
      countries: {
        Row: {
          created_at: string
          id: string
          is_verified: boolean
          iso_code: string
          name: string
          submitted_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_verified?: boolean
          iso_code: string
          name: string
          submitted_by?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          is_verified?: boolean
          iso_code?: string
          name?: string
          submitted_by?: string | null
        }
        Relationships: []
      }
      eligibility_evaluations: {
        Row: {
          engine_version: string | null
          error: string | null
          evaluated_at: string | null
          id: string
          overall: Database["public"]["Enums"]["eligibility_status"] | null
          profile_id: string | null
          programme_id: string
          requested_at: string
          results: NonNullable<Json>
          rules_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          engine_version?: string | null
          error?: string | null
          evaluated_at?: string | null
          id?: string
          overall?: Database["public"]["Enums"]["eligibility_status"] | null
          profile_id?: string | null
          programme_id: string
          requested_at?: string
          results?: NonNullable<Json>
          rules_id?: string | null
          user_id: string
        }
        Update: {
          engine_version?: string | null
          error?: string | null
          evaluated_at?: string | null
          id?: string
          overall?: Database["public"]["Enums"]["eligibility_status"] | null
          profile_id?: string | null
          programme_id?: string
          requested_at?: string
          results?: NonNullable<Json>
          rules_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "eligibility_evaluations_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "academic_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "eligibility_evaluations_programme_id_fkey"
            columns: ["programme_id"]
            isOneToOne: false
            referencedRelation: "programmes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "eligibility_evaluations_rules_id_fkey"
            columns: ["rules_id"]
            isOneToOne: false
            referencedRelation: "requirement_rules"
            referencedColumns: ["id"]
          },
        ]
      }
      english_tests: {
        Row: {
          id: string
          listening: number | null
          overall: number | null
          profile_id: string
          reading: number | null
          reference: string | null
          source_document_id: string | null
          speaking: number | null
          test_date: string | null
          test_type: Database["public"]["Enums"]["english_test_type"]
          user_id: string
          writing: number | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          listening?: number | null
          overall?: number | null
          profile_id: string
          reading?: number | null
          reference?: string | null
          source_document_id?: string | null
          speaking?: number | null
          test_date?: string | null
          test_type: Database["public"]["Enums"]["english_test_type"]
          user_id: string
          writing?: number | null
        }
        Update: {
          id?: string
          listening?: number | null
          overall?: number | null
          profile_id?: string
          reading?: number | null
          reference?: string | null
          source_document_id?: string | null
          speaking?: number | null
          test_date?: string | null
          test_type?: Database["public"]["Enums"]["english_test_type"]
          user_id?: string
          writing?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "english_tests_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "academic_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "english_tests_source_document_id_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "user_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "english_tests_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      monitoring_runs: {
        Row: {
          changes_detected: number
          completed_at: string | null
          completion_tokens: number
          content_changed: boolean | null
          created_at: string
          error_details: string | null
          fetch_method: string | null
          id: string
          programme_id: string
          prompt_tokens: number
          source_id: string
          started_at: string | null
          status: Database["public"]["Enums"]["run_status"]
          summary: Json | null
          trigger: string
        }
        ComputedFields: never
        Insert: {
          changes_detected?: number
          completed_at?: string | null
          completion_tokens?: number
          content_changed?: boolean | null
          created_at?: string
          error_details?: string | null
          fetch_method?: string | null
          id?: string
          programme_id: string
          prompt_tokens?: number
          source_id: string
          started_at?: string | null
          status?: Database["public"]["Enums"]["run_status"]
          summary?: Json | null
          trigger?: string
        }
        Update: {
          changes_detected?: number
          completed_at?: string | null
          completion_tokens?: number
          content_changed?: boolean | null
          created_at?: string
          error_details?: string | null
          fetch_method?: string | null
          id?: string
          programme_id?: string
          prompt_tokens?: number
          source_id?: string
          started_at?: string | null
          status?: Database["public"]["Enums"]["run_status"]
          summary?: Json | null
          trigger?: string
        }
        Relationships: [
          {
            foreignKeyName: "monitoring_runs_programme_id_fkey"
            columns: ["programme_id"]
            isOneToOne: false
            referencedRelation: "programmes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "monitoring_runs_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          dedupe_key: string
          email_error: string | null
          emailed_at: string | null
          href: string | null
          id: string
          kind: Database["public"]["Enums"]["notification_kind"]
          programme_id: string | null
          read_at: string | null
          report_id: string | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          dedupe_key: string
          email_error?: string | null
          emailed_at?: string | null
          href?: string | null
          id?: string
          kind: Database["public"]["Enums"]["notification_kind"]
          programme_id?: string | null
          read_at?: string | null
          report_id?: string | null
          title: string
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          dedupe_key?: string
          email_error?: string | null
          emailed_at?: string | null
          href?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["notification_kind"]
          programme_id?: string | null
          read_at?: string | null
          report_id?: string | null
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_programme_id_fkey"
            columns: ["programme_id"]
            isOneToOne: false
            referencedRelation: "programmes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "reports"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          email: string | null
          email_notifications: boolean
          full_name: string | null
          id: string
          nationality: string | null
          residence_country: string | null
          role: Database["public"]["Enums"]["user_role"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          email_notifications?: boolean
          full_name?: string | null
          id: string
          nationality?: string | null
          residence_country?: string | null
          role?: Database["public"]["Enums"]["user_role"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string | null
          email_notifications?: boolean
          full_name?: string | null
          id?: string
          nationality?: string | null
          residence_country?: string | null
          role?: Database["public"]["Enums"]["user_role"]
          updated_at?: string
        }
        Relationships: []
      }
      programmes: {
        Row: {
          campus: string | null
          created_at: string
          curriculum: string | null
          degree_class: string | null
          degree_level: string
          degree_type: Database["public"]["Enums"]["degree_type"]
          duration_text: string | null
          ects_total: number | null
          fields: string[]
          id: string
          is_fully_english: boolean | null
          language: string
          name: string
          national_code: string | null
          notes: string | null
          official_url: string | null
          slug: string
          status: Database["public"]["Enums"]["programme_status"]
          submitted_by: string | null
          university_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          campus?: string | null
          created_at?: string
          curriculum?: string | null
          degree_class?: string | null
          degree_level?: string
          degree_type?: Database["public"]["Enums"]["degree_type"]
          duration_text?: string | null
          ects_total?: number | null
          fields?: string[]
          id?: string
          is_fully_english?: boolean | null
          language?: string
          name: string
          national_code?: string | null
          notes?: string | null
          official_url?: string | null
          slug: string
          status?: Database["public"]["Enums"]["programme_status"]
          submitted_by?: string | null
          university_id: string
          updated_at?: string
        }
        Update: {
          campus?: string | null
          created_at?: string
          curriculum?: string | null
          degree_class?: string | null
          degree_level?: string
          degree_type?: Database["public"]["Enums"]["degree_type"]
          duration_text?: string | null
          ects_total?: number | null
          fields?: string[]
          id?: string
          is_fully_english?: boolean | null
          language?: string
          name?: string
          national_code?: string | null
          notes?: string | null
          official_url?: string | null
          slug?: string
          status?: Database["public"]["Enums"]["programme_status"]
          submitted_by?: string | null
          university_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "programmes_university_id_fkey"
            columns: ["university_id"]
            isOneToOne: false
            referencedRelation: "universities"
            referencedColumns: ["id"]
          },
        ]
      }
      reports: {
        Row: {
          completed_at: string | null
          content: Json | null
          created_at: string
          error: string | null
          id: string
          kind: Database["public"]["Enums"]["report_kind"]
          period_end: string | null
          period_start: string | null
          report_date: string | null
          scope_id: string | null
          started_at: string | null
          status: Database["public"]["Enums"]["job_status"]
          summary: string | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          content?: Json | null
          created_at?: string
          error?: string | null
          id?: string
          kind: Database["public"]["Enums"]["report_kind"]
          period_end?: string | null
          period_start?: string | null
          report_date?: string | null
          scope_id?: string | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["job_status"]
          summary?: string | null
          title: string
          user_id?: string
        }
        Update: {
          completed_at?: string | null
          content?: Json | null
          created_at?: string
          error?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["report_kind"]
          period_end?: string | null
          period_start?: string | null
          report_date?: string | null
          scope_id?: string | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["job_status"]
          summary?: string | null
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      requirement_rules: {
        Row: {
          created_at: string
          fact_ids: string[]
          id: string
          input_hash: string
          parser_version: string
          programme_id: string
          rules: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          fact_ids: string[]
          id?: string
          input_hash: string
          parser_version: string
          programme_id: string
          rules: NonNullable<Json>
        }
        Update: {
          created_at?: string
          fact_ids?: string[]
          id?: string
          input_hash?: string
          parser_version?: string
          programme_id?: string
          rules?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "requirement_rules_programme_id_fkey"
            columns: ["programme_id"]
            isOneToOne: false
            referencedRelation: "programmes"
            referencedColumns: ["id"]
          },
        ]
      }
      sign_in_events: {
        Row: {
          created_at: string
          id: string
          ip: string | null
          method: string | null
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          ip?: string | null
          method?: string | null
          user_agent?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          ip?: string | null
          method?: string | null
          user_agent?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sign_in_events_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      source_snapshots: {
        Row: {
          content_hash: string
          content_text: string
          fetch_method: string
          fetched_at: string
          http_status: number | null
          id: string
          source_id: string
        }
        ComputedFields: never
        Insert: {
          content_hash: string
          content_text: string
          fetch_method?: string
          fetched_at?: string
          http_status?: number | null
          id?: string
          source_id: string
        }
        Update: {
          content_hash?: string
          content_text?: string
          fetch_method?: string
          fetched_at?: string
          http_status?: number | null
          id?: string
          source_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "source_snapshots_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
        ]
      }
      sources: {
        Row: {
          content_hash: string | null
          created_at: string
          discovered_from: string | null
          extractor_version: string | null
          id: string
          is_active: boolean
          label: string | null
          last_check_status: Database["public"]["Enums"]["check_status"]
          last_checked_at: string | null
          last_error: string | null
          last_successful_check_at: string | null
          origin: string
          programme_id: string
          source_type: Database["public"]["Enums"]["source_type"]
          url: string
        }
        ComputedFields: never
        Insert: {
          content_hash?: string | null
          created_at?: string
          discovered_from?: string | null
          extractor_version?: string | null
          id?: string
          is_active?: boolean
          label?: string | null
          last_check_status?: Database["public"]["Enums"]["check_status"]
          last_checked_at?: string | null
          last_error?: string | null
          last_successful_check_at?: string | null
          origin?: string
          programme_id: string
          source_type?: Database["public"]["Enums"]["source_type"]
          url: string
        }
        Update: {
          content_hash?: string | null
          created_at?: string
          discovered_from?: string | null
          extractor_version?: string | null
          id?: string
          is_active?: boolean
          label?: string | null
          last_check_status?: Database["public"]["Enums"]["check_status"]
          last_checked_at?: string | null
          last_error?: string | null
          last_successful_check_at?: string | null
          origin?: string
          programme_id?: string
          source_type?: Database["public"]["Enums"]["source_type"]
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "sources_discovered_from_fkey"
            columns: ["discovered_from"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sources_programme_id_fkey"
            columns: ["programme_id"]
            isOneToOne: false
            referencedRelation: "programmes"
            referencedColumns: ["id"]
          },
        ]
      }
      universities: {
        Row: {
          city: string | null
          country_id: string
          created_at: string
          description: string | null
          id: string
          is_verified: boolean
          name: string
          official_website: string | null
          short_name: string | null
          slug: string
          submitted_by: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          city?: string | null
          country_id: string
          created_at?: string
          description?: string | null
          id?: string
          is_verified?: boolean
          name: string
          official_website?: string | null
          short_name?: string | null
          slug: string
          submitted_by?: string | null
          updated_at?: string
        }
        Update: {
          city?: string | null
          country_id?: string
          created_at?: string
          description?: string | null
          id?: string
          is_verified?: boolean
          name?: string
          official_website?: string | null
          short_name?: string | null
          slug?: string
          submitted_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "universities_country_id_fkey"
            columns: ["country_id"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["id"]
          },
        ]
      }
      user_documents: {
        Row: {
          extracted: Json | null
          extracted_at: string | null
          extraction_error: string | null
          extraction_status: Database["public"]["Enums"]["extraction_status"]
          file_name: string
          id: string
          kind: Database["public"]["Enums"]["document_kind"]
          mime_type: string
          reviewed_at: string | null
          size_bytes: number
          storage_path: string
          uploaded_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          extracted?: Json | null
          extracted_at?: string | null
          extraction_error?: string | null
          extraction_status?: Database["public"]["Enums"]["extraction_status"]
          file_name: string
          id?: string
          kind: Database["public"]["Enums"]["document_kind"]
          mime_type: string
          reviewed_at?: string | null
          size_bytes: number
          storage_path: string
          uploaded_at?: string
          user_id?: string
        }
        Update: {
          extracted?: Json | null
          extracted_at?: string | null
          extraction_error?: string | null
          extraction_status?: Database["public"]["Enums"]["extraction_status"]
          file_name?: string
          id?: string
          kind?: Database["public"]["Enums"]["document_kind"]
          mime_type?: string
          reviewed_at?: string | null
          size_bytes?: number
          storage_path?: string
          uploaded_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_documents_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_programmes: {
        Row: {
          added_at: string
          id: string
          notes: string | null
          programme_id: string
          tracking_status: Database["public"]["Enums"]["tracking_status"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          id?: string
          notes?: string | null
          programme_id: string
          tracking_status?: Database["public"]["Enums"]["tracking_status"]
          user_id: string
        }
        Update: {
          added_at?: string
          id?: string
          notes?: string | null
          programme_id?: string
          tracking_status?: Database["public"]["Enums"]["tracking_status"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_programmes_programme_id_fkey"
            columns: ["programme_id"]
            isOneToOne: false
            referencedRelation: "programmes"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      current_admission_facts: {
        Row: {
          admission_cycle_id: string | null
          created_at: string | null
          created_by: string | null
          display_value: string | null
          evidence_quote: string | null
          field_key: string | null
          id: string | null
          note: string | null
          retrieved_at: string | null
          snapshot_id: string | null
          source_id: string | null
          status: Database["public"]["Enums"]["verification_status"] | null
          superseded_at: string | null
          superseded_by: string | null
          value: Json | null
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          admission_cycle_id?: string | null
          created_at?: string | null
          created_by?: string | null
          display_value?: string | null
          evidence_quote?: string | null
          field_key?: string | null
          id?: string | null
          note?: string | null
          retrieved_at?: string | null
          snapshot_id?: string | null
          source_id?: string | null
          status?: Database["public"]["Enums"]["verification_status"] | null
          superseded_at?: string | null
          superseded_by?: string | null
          value?: Json | null
          verified_at?: string | null
        }
        Update: {
          admission_cycle_id?: string | null
          created_at?: string | null
          created_by?: string | null
          display_value?: string | null
          evidence_quote?: string | null
          field_key?: string | null
          id?: string | null
          note?: string | null
          retrieved_at?: string | null
          snapshot_id?: string | null
          source_id?: string | null
          status?: Database["public"]["Enums"]["verification_status"] | null
          superseded_at?: string | null
          superseded_by?: string | null
          value?: Json | null
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "admission_facts_admission_cycle_id_fkey"
            columns: ["admission_cycle_id"]
            isOneToOne: false
            referencedRelation: "admission_cycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admission_facts_snapshot_id_fkey"
            columns: ["snapshot_id"]
            isOneToOne: false
            referencedRelation: "source_snapshots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admission_facts_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admission_facts_superseded_by_fkey"
            columns: ["superseded_by"]
            isOneToOne: false
            referencedRelation: "admission_facts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admission_facts_superseded_by_fkey"
            columns: ["superseded_by"]
            isOneToOne: false
            referencedRelation: "current_admission_facts"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      add_submitted_programme: { Args: { p: Json }; Returns: string }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      save_academic_profile: { Args: { p: Json }; Returns: string }
      supersede_fact: {
        Args: { p_fact: Json; p_old_id: string }
        Returns: string
      }
    }
    Enums: {
      check_status: "PENDING" | "SUCCESS" | "FAILED"
      course_category:
        | "MATHEMATICS"
        | "STATISTICS"
        | "COMPUTER_SCIENCE"
        | "PROGRAMMING"
        | "DATA_SCIENCE_AI"
        | "ELECTRICAL_ENGINEERING"
        | "OTHER_ENGINEERING"
        | "PHYSICS"
        | "NATURAL_SCIENCES"
        | "ECONOMICS_BUSINESS"
        | "SOCIAL_SCIENCES_HUMANITIES"
        | "LANGUAGES_COMMUNICATION"
        | "PROJECT_THESIS"
        | "OTHER"
      degree_type:
        | "MASTER_TWO_YEAR"
        | "MASTER_ONE_YEAR"
        | "PROFESSIONAL_MASTER"
        | "OTHER"
      document_kind:
        | "TRANSCRIPT"
        | "DEGREE_CERTIFICATE"
        | "ENGLISH_TEST"
        | "MATRIC"
        | "INTERMEDIATE"
        | "CV"
        | "RECOMMENDATION"
        | "OTHER"
      eligibility_status:
        | "MEETS"
        | "LIKELY_MEETS"
        | "REQUIRES_VERIFICATION"
        | "INFORMATION_UNAVAILABLE"
        | "NEEDS_YOUR_INFO"
        | "LIKELY_DOES_NOT_MEET"
        | "DOES_NOT_MEET"
      english_test_type:
        | "IELTS"
        | "TOEFL_IBT"
        | "PTE"
        | "DUOLINGO"
        | "CAMBRIDGE"
        | "MOI"
        | "OTHER"
      extraction_status:
        | "NONE"
        | "QUEUED"
        | "RUNNING"
        | "READY"
        | "CONFIRMED"
        | "DISMISSED"
        | "FAILED"
      job_status: "QUEUED" | "RUNNING" | "COMPLETED" | "FAILED"
      notification_kind: "CHANGE" | "DEADLINE" | "REPORT"
      programme_status: "UNVERIFIED" | "ACTIVE" | "NOT_OFFERED" | "DISCONTINUED"
      report_kind: "DAILY" | "TRACKER" | "COUNTRY" | "UNIVERSITY" | "PROGRAMME"
      run_status: "QUEUED" | "RUNNING" | "SUCCEEDED" | "FAILED"
      source_type:
        | "PROGRAMME_PAGE"
        | "ADMISSIONS_PAGE"
        | "ADMISSION_CALL"
        | "APPLICATION_PORTAL"
        | "INTERNATIONAL_PAGE"
        | "FEES_PAGE"
        | "FAQ"
        | "OTHER"
      tracking_status: "TRACKING" | "APPLIED" | "ARCHIVED"
      user_role: "user" | "admin"
      verification_status:
        | "CONFIRMED"
        | "ESTIMATED"
        | "UNANNOUNCED"
        | "UNVERIFIED"
        | "FAILED_CHECK"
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
      check_status: ["PENDING", "SUCCESS", "FAILED"],
      course_category: [
        "MATHEMATICS",
        "STATISTICS",
        "COMPUTER_SCIENCE",
        "PROGRAMMING",
        "DATA_SCIENCE_AI",
        "ELECTRICAL_ENGINEERING",
        "OTHER_ENGINEERING",
        "PHYSICS",
        "NATURAL_SCIENCES",
        "ECONOMICS_BUSINESS",
        "SOCIAL_SCIENCES_HUMANITIES",
        "LANGUAGES_COMMUNICATION",
        "PROJECT_THESIS",
        "OTHER",
      ],
      degree_type: [
        "MASTER_TWO_YEAR",
        "MASTER_ONE_YEAR",
        "PROFESSIONAL_MASTER",
        "OTHER",
      ],
      document_kind: [
        "TRANSCRIPT",
        "DEGREE_CERTIFICATE",
        "ENGLISH_TEST",
        "MATRIC",
        "INTERMEDIATE",
        "CV",
        "RECOMMENDATION",
        "OTHER",
      ],
      eligibility_status: [
        "MEETS",
        "LIKELY_MEETS",
        "REQUIRES_VERIFICATION",
        "INFORMATION_UNAVAILABLE",
        "NEEDS_YOUR_INFO",
        "LIKELY_DOES_NOT_MEET",
        "DOES_NOT_MEET",
      ],
      english_test_type: [
        "IELTS",
        "TOEFL_IBT",
        "PTE",
        "DUOLINGO",
        "CAMBRIDGE",
        "MOI",
        "OTHER",
      ],
      extraction_status: [
        "NONE",
        "QUEUED",
        "RUNNING",
        "READY",
        "CONFIRMED",
        "DISMISSED",
        "FAILED",
      ],
      job_status: ["QUEUED", "RUNNING", "COMPLETED", "FAILED"],
      notification_kind: ["CHANGE", "DEADLINE", "REPORT"],
      programme_status: ["UNVERIFIED", "ACTIVE", "NOT_OFFERED", "DISCONTINUED"],
      report_kind: ["DAILY", "TRACKER", "COUNTRY", "UNIVERSITY", "PROGRAMME"],
      run_status: ["QUEUED", "RUNNING", "SUCCEEDED", "FAILED"],
      source_type: [
        "PROGRAMME_PAGE",
        "ADMISSIONS_PAGE",
        "ADMISSION_CALL",
        "APPLICATION_PORTAL",
        "INTERNATIONAL_PAGE",
        "FEES_PAGE",
        "FAQ",
        "OTHER",
      ],
      tracking_status: ["TRACKING", "APPLIED", "ARCHIVED"],
      user_role: ["user", "admin"],
      verification_status: [
        "CONFIRMED",
        "ESTIMATED",
        "UNANNOUNCED",
        "UNVERIFIED",
        "FAILED_CHECK",
      ],
    },
  },
} as const
