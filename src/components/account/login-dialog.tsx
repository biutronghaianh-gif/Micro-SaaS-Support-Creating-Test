"use client";

import type { AuthError } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import {
  authErrorMessage,
  type LoginMethods,
  loginMethods,
  sendLoginEmail,
  signInWithGoogle,
  verifyLoginCode,
} from "@/lib/auth/client";

// Hộp này được đóng từ bên ngoài, ngay khi phiên đăng nhập có hiệu lực.
export function LoginDialog({ reason, onClose }: { reason: string; onClose: () => void }) {
  const [methods, setMethods] = useState<LoginMethods | null>(null);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void loginMethods().then(setMethods);
  }, []);

  const run = async (request: () => Promise<{ error: AuthError | null }>, onDone?: () => void) => {
    setBusy(true);
    setError(null);
    const result = await request();
    setBusy(false);
    if (result.error) setError(authErrorMessage(result.error));
    else onDone?.();
  };

  return (
    <Dialog title="Đăng nhập" description={reason} onClose={onClose}>
      {!methods && <p className="text-muted text-sm">Đang tải…</p>}
      {methods?.google && !sent && (
        <button
          type="button"
          disabled={busy}
          onClick={() => run(signInWithGoogle)}
          className="btn btn-outline h-11 w-full text-sm"
        >
          Tiếp tục với Google
        </button>
      )}
      {methods?.google && methods.email && !sent && (
        <p className="text-muted my-3 text-center text-xs">hoặc nhận mã qua email</p>
      )}
      {methods?.email && !sent && (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => sendLoginEmail(email.trim()), () => setSent(true));
          }}
        >
          <label className="block text-xs font-bold">
            Email
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="field mt-1.5 h-11 font-normal"
            />
          </label>
          <button type="submit" disabled={busy} className="btn btn-primary h-11 w-full text-sm">
            {busy ? "Đang gửi…" : "Gửi email đăng nhập"}
          </button>
        </form>
      )}
      {sent && (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => verifyLoginCode(email.trim(), code.trim()));
          }}
        >
          <p className="text-sm">
            Đã gửi email tới <strong className="break-all">{email.trim()}</strong>. Bấm link trong email bằng trình duyệt
            này, hoặc nhập mã nếu email có ghi mã.
          </p>
          <label className="block text-xs font-bold">
            Mã trong email
            <input
              required
              autoFocus
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="field mt-1.5 h-11 font-mono font-normal"
            />
          </label>
          <button type="submit" disabled={busy} className="btn btn-primary h-11 w-full text-sm">
            {busy ? "Đang kiểm tra…" : "Đăng nhập"}
          </button>
          <button
            type="button"
            onClick={() => {
              setSent(false);
              setCode("");
              setError(null);
            }}
            className="btn btn-outline h-10 w-full text-xs"
          >
            Đổi email hoặc gửi lại
          </button>
        </form>
      )}
      <p aria-live="polite" className={error ? "border-warn-300 bg-warn-50 text-warn-800 mt-3 border p-3 text-sm" : ""}>
        {error}
      </p>
      <p className="text-muted mt-4 text-xs">Đọc file dưới 50MB, trộn đề và in đề không cần đăng nhập.</p>
    </Dialog>
  );
}
