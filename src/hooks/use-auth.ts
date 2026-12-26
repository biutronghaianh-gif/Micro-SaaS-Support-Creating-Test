"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/auth/client";

export interface Account {
  id: string;
  email: string;
}

export interface Auth {
  // undefined khi chưa biết đã đăng nhập hay chưa.
  account: Account | null | undefined;
  // true khi vừa quay lại từ Google hoặc link trong email mà không đăng nhập được.
  failed: boolean;
}

export function useAuth(): Auth {
  const [account, setAccount] = useState<Account | null>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    void supabase.auth.initialize().then(({ error }) => {
      if (!error) return;
      setFailed(true);
      // Bỏ thông báo lỗi khỏi địa chỉ, để tải lại trang không báo lỗi lần nữa.
      window.history.replaceState(null, "", window.location.pathname);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const user = session?.user;
      setAccount((previous) => {
        if (!user) return null;
        // Sự kiện làm mới phiên đến liên tục, giữ nguyên object khi vẫn là người đó.
        return previous?.id === user.id ? previous : { id: user.id, email: user.email ?? "" };
      });
    });
    return () => data.subscription.unsubscribe();
  }, []);

  return { account, failed };
}
