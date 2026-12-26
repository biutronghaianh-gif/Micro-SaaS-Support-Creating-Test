import { createClient, type AuthError } from "@supabase/supabase-js";

// Địa chỉ và publishable key được phép công khai: quyền đọc ghi do RLS trong database quyết định.
// Không bao giờ đặt secret key hay mật khẩu database ở đây.
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://qbnpjcvxnbemhxwsxgsv.supabase.co";
const SUPABASE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "sb_publishable_i0w4A370Y_90vFPAHxGueg_6nBavbMI";

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { flowType: "pkce" } });

export interface LoginMethods {
  google: boolean;
  email: boolean;
}

// Cách đăng nhập nào được bật là do cài đặt trên Supabase, không cần sửa code.
export async function loginMethods(): Promise<LoginMethods> {
  try {
    const response = await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_KEY } });
    const { external } = await response.json();
    return { google: external.google === true, email: external.email === true };
  } catch {
    return { google: true, email: true };
  }
}

const returnUrl = () => `${window.location.origin}${window.location.pathname}`;

export const signInWithGoogle = () =>
  supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: returnUrl() } });

export const sendLoginEmail = (email: string) =>
  supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: returnUrl() } });

export const verifyLoginCode = (email: string, token: string) =>
  supabase.auth.verifyOtp({ email, token, type: "email" });

const MESSAGES: Record<string, string> = {
  over_email_send_rate_limit: "Vừa gửi nhiều email quá. Hãy đợi vài phút rồi thử lại.",
  over_request_rate_limit: "Thử quá nhiều lần. Hãy đợi vài phút rồi thử lại.",
  email_address_not_authorized: "Trang chưa gửi được email tới địa chỉ này. Hãy đăng nhập bằng cách khác.",
  email_address_invalid: "Địa chỉ email này không dùng được.",
  otp_expired: "Mã không đúng hoặc đã hết hạn. Hãy kiểm tra lại hoặc gửi mã mới.",
  signup_disabled: "Trang đang tạm ngưng nhận tài khoản mới.",
};

export const authErrorMessage = (error: AuthError) =>
  MESSAGES[error.code ?? ""] ?? "Chưa đăng nhập được. Hãy kiểm tra mạng rồi thử lại.";
