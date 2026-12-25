import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

// Chỉ dùng ở server: kết nối này bỏ qua RLS, nên code phải tự lọc theo người dùng.
// `prepare: false` để chạy được với transaction pooler của Supabase.
export const db = drizzle(postgres(url, { prepare: false }), { schema });
