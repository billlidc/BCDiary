export type Entry = {
  id: string;
  title: string;
  content: string;
  is_draft?: boolean;
  memory_date: string;
  created_at: string;
  updated_at?: string;
  author_id: string;
  author_name: string;
  photo_paths?: string[];
};

export type Profile = {
  user_id: string;
  nickname: string;
  avatar_url: string | null;
  avatar_path?: string | null;
  created_at: string;
  updated_at: string;
};

export type Comment = {
  id: string;
  entry_id: string;
  user_id: string;
  author_name: string;
  content: string;
  created_at: string;
  annotation?: DiaryAnnotation | null;
};

export type DiaryAnnotation = {
  kind: "highlight" | "comment";
  field: "title" | "content";
  start: number;
  end: number;
  quote: string;
};
