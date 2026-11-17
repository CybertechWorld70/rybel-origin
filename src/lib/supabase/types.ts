export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type OrganisationStatus = "active" | "suspended" | "archived";
export type BranchStatus = "active" | "inactive" | "archived";
export type MembershipStatus = "invited" | "active" | "suspended" | "removed";
export type PlatformMembershipStatus = "invited" | "active" | "suspended" | "revoked";

type Table<Row, Insert = Partial<Row>, Update = Partial<Insert>> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

type Function<Args extends Record<string, unknown>, Returns> = { Args: Args; Returns: Returns };

export interface Database {
  public: {
    Tables: {
      organisations: Table<
        {
          id: string;
          name: string;
          slug: string;
          status: OrganisationStatus;
          default_currency: string;
          timezone: string;
          created_at: string;
          updated_at: string;
        },
        {
          id?: string;
          name: string;
          slug: string;
          status?: OrganisationStatus;
          default_currency?: string;
          timezone?: string;
          created_at?: string;
          updated_at?: string;
        }
      >;
      branches: Table<
        {
          id: string;
          organisation_id: string;
          name: string;
          code: string;
          status: BranchStatus;
          address: Json;
          created_at: string;
          updated_at: string;
        },
        {
          id?: string;
          organisation_id: string;
          name: string;
          code: string;
          status?: BranchStatus;
          address?: Json;
          created_at?: string;
          updated_at?: string;
        }
      >;
      users: Table<
        {
          id: string;
          full_name: string | null;
          phone: string | null;
          email_display: string | null;
          avatar_url: string | null;
          /** Compatibility projection only; never an authorization input. */
          is_platform_admin: boolean;
          created_at: string;
          updated_at: string;
        },
        {
          id: string;
          full_name?: string | null;
          phone?: string | null;
          email_display?: string | null;
          avatar_url?: string | null;
          is_platform_admin?: boolean;
          created_at?: string;
          updated_at?: string;
        }
      >;
      roles: Table<
        {
          id: string;
          organisation_id: string | null;
          key: string;
          name: string;
          description: string | null;
          is_system_role: boolean;
          created_at: string;
        },
        {
          id?: string;
          organisation_id?: string | null;
          key: string;
          name: string;
          description?: string | null;
          is_system_role?: boolean;
          created_at?: string;
        }
      >;
      permissions: Table<
        {
          id: string;
          key: string;
          description: string | null;
          created_at: string;
        },
        {
          id?: string;
          key: string;
          description?: string | null;
          created_at?: string;
        }
      >;
      role_permissions: Table<
        {
          role_id: string;
          permission_id: string;
          created_at: string;
        },
        {
          role_id: string;
          permission_id: string;
          created_at?: string;
        }
      >;
      organisation_memberships: Table<
        {
          id: string;
          organisation_id: string;
          user_id: string;
          role_id: string;
          status: MembershipStatus;
          invited_at: string | null;
          joined_at: string | null;
          created_at: string;
          updated_at: string;
        },
        {
          id?: string;
          organisation_id: string;
          user_id: string;
          role_id: string;
          status?: MembershipStatus;
          invited_at?: string | null;
          joined_at?: string | null;
          created_at?: string;
          updated_at?: string;
        }
      >;
      branch_memberships: Table<
        {
          id: string;
          organisation_id: string;
          organisation_membership_id: string;
          branch_id: string;
          role_id: string;
          status: MembershipStatus;
          created_at: string;
          updated_at: string;
        },
        {
          id?: string;
          organisation_id: string;
          organisation_membership_id: string;
          branch_id: string;
          role_id: string;
          status?: MembershipStatus;
          created_at?: string;
          updated_at?: string;
        }
      >;
      platform_roles: Table<
        {
          id: string;
          key: string;
          name: string;
          description: string | null;
          is_system_role: boolean;
          created_at: string;
          updated_at: string;
        },
        {
          id?: string;
          key: string;
          name: string;
          description?: string | null;
          is_system_role?: boolean;
          created_at?: string;
          updated_at?: string;
        }
      >;
      platform_permissions: Table<
        {
          id: string;
          key: string;
          description: string | null;
          created_at: string;
        },
        {
          id?: string;
          key: string;
          description?: string | null;
          created_at?: string;
        }
      >;
      platform_role_permissions: Table<
        {
          platform_role_id: string;
          platform_permission_id: string;
          created_at: string;
        },
        {
          platform_role_id: string;
          platform_permission_id: string;
          created_at?: string;
        }
      >;
      platform_memberships: Table<
        {
          id: string;
          user_id: string;
          platform_role_id: string;
          status: PlatformMembershipStatus;
          invited_at: string;
          joined_at: string | null;
          last_activated_at: string | null;
          revoked_at: string | null;
          revoked_by: string | null;
          /** Verified database session identity when no auth user actor exists. */
          revoked_by_operator: string | null;
          created_at: string;
          updated_at: string;
        },
        {
          id?: string;
          user_id: string;
          platform_role_id: string;
          status?: PlatformMembershipStatus;
          invited_at?: string;
          joined_at?: string | null;
          last_activated_at?: string | null;
          revoked_at?: string | null;
          revoked_by?: string | null;
          revoked_by_operator?: string | null;
          created_at?: string;
          updated_at?: string;
        }
      >;
      platform_audit_logs: Table<
        {
          id: string;
          occurred_at: string;
          /** Plain UUID, intentionally without a foreign key. */
          actor_id: string | null;
          action: string;
          subject_type: string;
          subject_id: string | null;
          target_user_id: string | null;
          metadata: Json;
        },
        {
          id?: string;
          occurred_at?: string;
          actor_id?: string | null;
          action: string;
          subject_type: string;
          subject_id?: string | null;
          target_user_id?: string | null;
          metadata?: Json;
        }
      >;
    };
    Views: Record<string, never>;
    Functions: {
      invite_platform_membership: Function<{ _user_id: string; _role_key: string }, string>;
      activate_platform_membership: Function<{ _membership_id: string }, string>;
      suspend_platform_membership: Function<{ _membership_id: string }, string>;
      change_platform_membership_role: Function<
        { _membership_id: string; _role_key: string },
        string
      >;
      revoke_platform_membership: Function<
        { _membership_id: string; _actor_id?: string | null },
        string
      >;
      bootstrap_platform_super_admin: Function<{ _user_id: string }, string>;
      decommission_platform_account: Function<
        { _user_id: string; _actor_id?: string | null },
        number
      >;
    };
    Enums: {
      organisation_status: OrganisationStatus;
      branch_status: BranchStatus;
      membership_status: MembershipStatus;
      platform_membership_status: PlatformMembershipStatus;
    };
    CompositeTypes: Record<string, never>;
  };
}

export type Tables<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Row"];
export type TablesInsert<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Insert"];
export type TablesUpdate<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Update"];
