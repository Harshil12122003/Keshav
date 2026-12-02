export interface Session {
  id: number;
  session_name: string;
  description: string | null;
  created_at: string;
}

export interface SessionPayload {
  session_name: string;
  description?: string;
}
