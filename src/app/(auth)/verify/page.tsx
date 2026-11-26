import { MailCheck } from "lucide-react";
export const metadata = { title: "Check your email" };
export default function VerifyPage() {
  return (
    <div className="text-center">
      <MailCheck className="mx-auto size-8 text-brand" />
      <h2 className="mt-3 text-base font-semibold">Check your email</h2>
      <p className="mt-1 text-sm text-fg-muted">We sent you a sign-in link. It expires in 24 hours.</p>
    </div>
  );
}
