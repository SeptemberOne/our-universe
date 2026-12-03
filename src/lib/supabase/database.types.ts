export type PreferredLanguage = 'en' | 'zh-CN';
export type CoupleMemberRole = 'creator' | 'partner';
export type CoupleInvitationStatus = 'pending' | 'accepted' | 'revoked' | 'expired';
export type LoveLetterType = 'love_letter' | 'open_when' | 'love_note';
export type LoveLetterRewardMode = 'legacy_open' | 'create';

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          display_name: string | null;
          preferred_language: PreferredLanguage;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          display_name?: string | null;
          preferred_language?: PreferredLanguage;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          display_name?: string | null;
          preferred_language?: PreferredLanguage;
          updated_at?: string;
        };
        Relationships: [];
      };
      couples: {
        Row: {
          id: string;
          title: string;
          created_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          title?: string;
          created_by: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          title?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      couple_members: {
        Row: {
          couple_id: string;
          user_id: string;
          member_slot: 1 | 2;
          role: CoupleMemberRole;
          joined_at: string;
        };
        Insert: {
          couple_id: string;
          user_id: string;
          member_slot: 1 | 2;
          role: CoupleMemberRole;
          joined_at?: string;
        };
        Update: {
          couple_id?: string;
          user_id?: string;
          member_slot?: 1 | 2;
          role?: CoupleMemberRole;
          joined_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'couple_members_couple_id_fkey';
            columns: ['couple_id'];
            isOneToOne: false;
            referencedRelation: 'couples';
            referencedColumns: ['id'];
          },
        ];
      };
      couple_invitations: {
        Row: {
          id: string;
          couple_id: string;
          invited_by: string;
          status: CoupleInvitationStatus;
          expires_at: string;
          accepted_by: string | null;
          accepted_at: string | null;
          revoked_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          couple_id: string;
          invited_by: string;
          token_hash: string;
          status?: CoupleInvitationStatus;
          expires_at: string;
          accepted_by?: string | null;
          accepted_at?: string | null;
          revoked_at?: string | null;
          created_at?: string;
        };
        Update: {
          status?: CoupleInvitationStatus;
          accepted_by?: string | null;
          accepted_at?: string | null;
          revoked_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'couple_invitations_couple_id_fkey';
            columns: ['couple_id'];
            isOneToOne: false;
            referencedRelation: 'couples';
            referencedColumns: ['id'];
          },
        ];
      };
      memory_prompts: {
        Row: {
          id: string;
          couple_id: string;
          created_by: string;
          photo_path: string;
          question: string;
          answer: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          couple_id: string;
          created_by: string;
          photo_path: string;
          question: string;
          answer: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          photo_path?: string;
          question?: string;
          answer?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'memory_prompts_couple_id_fkey';
            columns: ['couple_id'];
            isOneToOne: false;
            referencedRelation: 'couples';
            referencedColumns: ['id'];
          },
        ];
      };
      love_letters: {
        Row: {
          id: string;
          couple_id: string;
          author_id: string;
          title: string;
          body: string;
          letter_type: LoveLetterType;
          open_when_category: string | null;
          reward_mode: LoveLetterRewardMode;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          couple_id: string;
          author_id: string;
          title: string;
          body: string;
          letter_type: LoveLetterType;
          open_when_category?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          title?: string;
          body?: string;
          letter_type?: LoveLetterType;
          open_when_category?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'love_letters_couple_id_fkey';
            columns: ['couple_id'];
            isOneToOne: false;
            referencedRelation: 'couples';
            referencedColumns: ['id'];
          },
        ];
      };
      love_letter_translations: {
        Row: {
          id: string;
          letter_id: string;
          couple_id: string;
          target_language: PreferredLanguage;
          translated_title: string;
          translated_body: string;
          translated_custom_occasion: string | null;
          source_hash: string;
          source_updated_at: string;
          provider: string;
          model: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          letter_id: string;
          couple_id: string;
          target_language: PreferredLanguage;
          translated_title: string;
          translated_body: string;
          translated_custom_occasion?: string | null;
          source_hash: string;
          source_updated_at: string;
          provider: string;
          model: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          translated_title?: string;
          translated_body?: string;
          translated_custom_occasion?: string | null;
          source_hash?: string;
          source_updated_at?: string;
          provider?: string;
          model?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'love_letter_translations_letter_id_fkey';
            columns: ['letter_id'];
            isOneToOne: false;
            referencedRelation: 'love_letters';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'love_letter_translations_couple_id_fkey';
            columns: ['couple_id'];
            isOneToOne: false;
            referencedRelation: 'couples';
            referencedColumns: ['id'];
          },
        ];
      };
      garden_decorations: {
        Row: {
          id: string;
          category: 'nature' | 'celestial' | 'garden_features';
          price: number;
          sort_order: number;
        };
        Insert: {
          id: string;
          category: 'nature' | 'celestial' | 'garden_features';
          price: number;
          sort_order: number;
        };
        Update: {
          category?: 'nature' | 'celestial' | 'garden_features';
          price?: number;
          sort_order?: number;
        };
        Relationships: [];
      };
      couple_star_wallets: {
        Row: {
          couple_id: string;
          star_balance: number;
          lifetime_stars: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          couple_id: string;
          star_balance?: number;
          lifetime_stars?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          star_balance?: number;
          lifetime_stars?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'couple_star_wallets_couple_id_fkey';
            columns: ['couple_id'];
            isOneToOne: true;
            referencedRelation: 'couples';
            referencedColumns: ['id'];
          },
        ];
      };
      letter_star_reward_claims: {
        Row: {
          id: string;
          couple_id: string;
          letter_id: string;
          user_id: string;
          reward_type: 'legacy_open' | 'create';
          stars_awarded: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          couple_id: string;
          letter_id: string;
          user_id: string;
          reward_type: 'legacy_open' | 'create';
          stars_awarded: number;
          created_at?: string;
        };
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'letter_star_reward_claims_couple_id_fkey';
            columns: ['couple_id'];
            isOneToOne: false;
            referencedRelation: 'couples';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'letter_star_reward_claims_letter_id_fkey';
            columns: ['letter_id'];
            isOneToOne: false;
            referencedRelation: 'love_letters';
            referencedColumns: ['id'];
          },
        ];
      };
      star_reward_claims: {
        Row: {
          id: string;
          couple_id: string;
          user_id: string;
          game_type: 'memory_match' | 'guess_the_memory' | 'photo_jigsaw' | 'mahjong';
          reward_date: string;
          completion_id: string | null;
          stars_awarded: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          couple_id: string;
          user_id: string;
          game_type: 'memory_match' | 'guess_the_memory' | 'photo_jigsaw' | 'mahjong';
          reward_date?: string;
          completion_id?: string | null;
          stars_awarded: number;
          created_at?: string;
        };
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'star_reward_claims_couple_id_fkey';
            columns: ['couple_id'];
            isOneToOne: false;
            referencedRelation: 'couples';
            referencedColumns: ['id'];
          },
        ];
      };
      mahjong_stats: {
        Row: {
          user_id: string;
          couple_id: string;
          games_played: number;
          games_completed: number;
          wins_vs_spirit: number;
          best_time_seconds: number | null;
          highest_score: number;
          last_difficulty: 'gentle' | 'clever' | 'master';
          last_bot_score: number;
          last_bot_completed: boolean;
          tutorial_completed: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          couple_id: string;
          games_played?: number;
          games_completed?: number;
          wins_vs_spirit?: number;
          best_time_seconds?: number | null;
          highest_score?: number;
          last_difficulty?: 'gentle' | 'clever' | 'master';
          last_bot_score?: number;
          last_bot_completed?: boolean;
          tutorial_completed?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          games_played?: number;
          games_completed?: number;
          wins_vs_spirit?: number;
          best_time_seconds?: number | null;
          highest_score?: number;
          last_difficulty?: 'gentle' | 'clever' | 'master';
          last_bot_score?: number;
          last_bot_completed?: boolean;
          tutorial_completed?: boolean;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'mahjong_stats_couple_id_fkey';
            columns: ['couple_id'];
            isOneToOne: false;
            referencedRelation: 'couples';
            referencedColumns: ['id'];
          },
        ];
      };
      mahjong_leaderboard: {
        Row: {
          id: string;
          couple_id: string;
          user_id: string;
          round_completion_id: string;
          player_name: string;
          score: number;
          difficulty: 'gentle' | 'clever' | 'master';
          time_seconds: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          couple_id: string;
          user_id: string;
          round_completion_id: string;
          player_name: string;
          score: number;
          difficulty?: 'gentle' | 'clever' | 'master';
          time_seconds?: number;
          created_at?: string;
        };
        Update: never;
        Relationships: [];
      };
      garden_inventory: {
        Row: {
          id: string;
          couple_id: string;
          decoration_id: string;
          purchased_by: string;
          price_paid: number;
          purchased_at: string;
        };
        Insert: {
          id?: string;
          couple_id: string;
          decoration_id: string;
          purchased_by: string;
          price_paid: number;
          purchased_at?: string;
        };
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'garden_inventory_couple_id_fkey';
            columns: ['couple_id'];
            isOneToOne: false;
            referencedRelation: 'couples';
            referencedColumns: ['id'];
          },
        ];
      };
      garden_placements: {
        Row: {
          id: string;
          couple_id: string;
          decoration_id: string;
          grid_col: number;
          grid_row: number;
          updated_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          couple_id: string;
          decoration_id: string;
          grid_col: number;
          grid_row: number;
          updated_by: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          grid_col?: number;
          grid_row?: number;
          updated_by?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'garden_placements_couple_id_fkey';
            columns: ['couple_id'];
            isOneToOne: false;
            referencedRelation: 'couples';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Views: Record<string, never>;
    Functions: {
      create_couple_space: {
        Args: {
          p_title?: string;
        };
        Returns: string;
      };
      create_couple_invitation: {
        Args: {
          p_ttl_hours?: number;
        };
        Returns: {
          invitation_id: string;
          invite_token: string;
          expires_at: string;
        }[];
      };
      accept_couple_invitation: {
        Args: {
          p_invite_token: string;
        };
        Returns: string;
      };
      revoke_couple_invitation: {
        Args: {
          p_invitation_id: string;
        };
        Returns: boolean;
      };
      claim_game_star_reward: {
        Args: {
          p_game_type: 'memory_match' | 'photo_jigsaw' | 'mahjong';
          p_completion_id?: string;
        };
        Returns: Record<string, unknown>;
      };
      record_mahjong_result: {
        Args: {
          p_completed: boolean;
          p_beat_spirit: boolean;
          p_time_seconds: number;
          p_score: number;
          p_difficulty: 'gentle' | 'clever' | 'master';
          p_bot_score: number;
          p_bot_completed: boolean;
        };
        Returns: Record<string, unknown>;
      };
      set_mahjong_tutorial_completed: {
        Args: {
          p_completed?: boolean;
        };
        Returns: boolean;
      };
      submit_mahjong_leaderboard_score: {
        Args: {
          p_round_completion_id: string;
          p_player_name: string;
          p_score: number;
          p_difficulty: 'gentle' | 'clever' | 'master';
          p_time_seconds?: number;
        };
        Returns: Record<string, unknown>;
      };
      claim_letter_star_reward: {
        Args: {
          p_letter_id: string;
          p_trigger: 'open' | 'create';
        };
        Returns: Record<string, unknown>;
      };
      purchase_garden_decoration: {
        Args: {
          p_decoration_id: string;
        };
        Returns: Record<string, unknown>;
      };
      save_garden_placements: {
        Args: {
          p_placements: readonly {
            readonly decorationId: string;
            readonly gridCol: number;
            readonly gridRow: number;
          }[];
        };
        Returns: Record<string, unknown>;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
