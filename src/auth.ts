import NextAuth, { type NextAuthConfig } from "next-auth";
import type { Provider } from "next-auth/providers";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import MicrosoftEntraID from "next-auth/providers/microsoft-entra-id";
import Nodemailer from "next-auth/providers/nodemailer";
import { PrismaAdapter } from "@auth/prisma-adapter";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/server/db";

const credentialsSchema = z.object({ email: z.email(), password: z.string().min(1) });

const providers: Provider[] = [
  Credentials({
    name: "Email and password",
    credentials: { email: {}, password: {} },
    async authorize(raw) {
      const parsed = credentialsSchema.safeParse(raw);
      if (!parsed.success) return null;
      const user = await prisma.user.findUnique({ where: { email: parsed.data.email.toLowerCase() } });
      if (!user?.passwordHash || !user.isActive) return null;
      const ok = await bcrypt.compare(parsed.data.password, user.passwordHash);
      return ok ? { id: user.id, email: user.email, name: user.name, image: user.image } : null;
    },
  }),
];

if (process.env.AUTH_GOOGLE_ID) providers.push(Google({ allowDangerousEmailAccountLinking: true }));
if (process.env.AUTH_MICROSOFT_ENTRA_ID_ID)
  providers.push(MicrosoftEntraID({ allowDangerousEmailAccountLinking: true }));
if (process.env.EMAIL_SERVER)
  providers.push(Nodemailer({ server: process.env.EMAIL_SERVER, from: process.env.EMAIL_FROM }));

export const enabledProviders = {
  google: !!process.env.AUTH_GOOGLE_ID,
  microsoft: !!process.env.AUTH_MICROSOFT_ENTRA_ID_ID,
  email: !!process.env.EMAIL_SERVER,
};

export const authConfig: NextAuthConfig = {
  adapter: PrismaAdapter(prisma) as NextAuthConfig["adapter"],
  session: { strategy: "jwt" },
  pages: { signIn: "/login", verifyRequest: "/verify", error: "/login" },
  providers,
  callbacks: {
    // Invite-only: SSO and magic links work only for users an Admin has created or invited.
    async signIn({ user, account }) {
      if (account?.provider === "credentials") return true;
      const email = user.email?.toLowerCase();
      if (!email) return false;
      const existing = await prisma.user.findUnique({ where: { email } });
      return !!existing?.isActive || "/login?error=NotInvited";
    },
    async jwt({ token, user }) {
      if (user?.email) {
        const db = await prisma.user.findUnique({ where: { email: user.email.toLowerCase() } });
        if (db) token.sub = db.id;
      }
      return token;
    },
    async session({ session, token }) {
      if (token.sub) session.user.id = token.sub;
      return session;
    },
  },
  events: {
    async signIn({ user }) {
      if (!user.email) return;
      const db = await prisma.user.findUnique({ where: { email: user.email.toLowerCase() } });
      if (db)
        await prisma.auditLog.create({
          data: { actorId: db.id, action: "LOGIN", entityType: "User", entityId: db.id, summary: "Signed in" },
        });
    },
  },
};

export const { handlers, auth, signIn, signOut } = NextAuth(authConfig);
