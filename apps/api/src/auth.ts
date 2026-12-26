import { readPracticeWallet } from './practice-wallet';
import { Prisma } from '@prisma/client';
import { cricketMode } from './data-mode';
import {
  Injectable,
  UnauthorizedException,
  ForbiddenException,
  ConflictException,
  ServiceUnavailableException,
  CanActivate,
  ExecutionContext,
  SetMetadata,
  Controller,
  Get,
  Post,
  Body,
  HttpCode,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { parse, uniqueError } from './security';
import {
  emailSubject,
  isEmailToken,
  issueEmailToken,
  hashEmailPassword,
  checkEmailPassword,
  emailAuthAvailable,
} from './email-auth';
import { Reflector } from '@nestjs/core';
import { Db } from './db';
import type { User } from '@krikbuzz/contracts';
export const userSelect = {
  id: true,
  email: true,
  name: true,
  role: true,
  points: true,
} as const;
export type AdminAccess = {
  email: string;
  subject: string;
  reason:
    | 'EMAIL_ALLOWED'
    | 'SUBJECT_ALLOWED'
    | 'EMAIL_NOT_ALLOWED'
    | 'GOOGLE_EMAIL_NOT_VERIFIED';
  emailAllowed: boolean;
  googleEmailVerified: boolean;
};
export type AuthRequest = {
  user: User & { adminAccess?: AdminAccess };
  headers: Record<string, string | undefined>;
};
export const Roles = (...roles: string[]) => SetMetadata('roles', roles);
@Injectable()
export class AuthService {
  constructor(private db: Db) {}
  async publicProfile(user: User) {
    if (cricketMode() === 'demo') return user;
    const { wallet } = await this.db.$transaction(
      (tx) => readPracticeWallet(tx, user.id),
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    return { ...user, points: wallet.available };
  }
  async provisionAdmin() {
    const email = process.env.AUTH_ADMIN_EMAIL?.trim().toLowerCase(),
      password = process.env.AUTH_ADMIN_PASSWORD;
    if (!email && !password) return;
    if (
      !email ||
      !password ||
      !z.string().email().safeParse(email).success ||
      password.length < 12 ||
      password.length > 128
    )
      throw Error(
        'Configure a valid AUTH_ADMIN_EMAIL and AUTH_ADMIN_PASSWORD (12–128 characters)',
      );
    emailAuthAvailable();
    const existing = await this.db.user.findUnique({ where: { email } });
    if (existing) {
      if (
        existing.authSubject ||
        existing.role !== 'ADMIN' ||
        !(await checkEmailPassword(password, existing.passwordHash))
      )
        throw Error(
          'Local admin email collision or password mismatch; choose a new email or rotate credentials explicitly',
        );
      return;
    }
    try {
      await this.db.user.create({
        data: {
          email,
          name: 'Match administrator',
          role: 'ADMIN',
          passwordHash: await hashEmailPassword(password),
        },
      });
    } catch (e) {
      if ((e as any)?.code !== 'P2002') throw e;
      const other = await this.db.user.findUnique({ where: { email } });
      if (
        !other ||
        other.authSubject ||
        other.role !== 'ADMIN' ||
        !(await checkEmailPassword(password, other.passwordHash))
      )
        throw Error('Admin provisioning collision');
    }
  }
  async signup(p: { email: string; password: string; name: string }) {
    const email = p.email.toLowerCase();
    if (
      email === process.env.AUTH_ADMIN_EMAIL?.trim().toLowerCase() ||
      (process.env.ADMIN_EMAILS || '')
        .split(',')
        .some((x) => x.trim().toLowerCase() === email)
    )
      throw new ConflictException('Use Google sign-in for this account');
    try {
      const user = await this.db.user.create({
        data: {
          email,
          name: p.name,
          passwordHash: await hashEmailPassword(p.password),
          role: 'FAN',
        },
        select: userSelect,
      });
      return { token: issueEmailToken(user.id), user };
    } catch (e) {
      uniqueError(e);
    }
  }
  async login(p: { email: string; password: string }) {
    const row = await this.db.user.findUnique({
      where: { email: p.email.toLowerCase() },
    });
    if (
      !row ||
      row.authSubject ||
      !(await checkEmailPassword(p.password, row.passwordHash))
    )
      throw new UnauthorizedException('Invalid email or password');
    if (row.suspended) throw new ForbiddenException('Account suspended');
    const { id, email, name, role, points } = row;
    return {
      token: issueEmailToken(id),
      user: { id, email, name, role, points },
    };
  }
  async authenticate(auth?: string) {
    if (!auth?.startsWith('Bearer ')) throw new UnauthorizedException('Sign in required');
    const token = auth.slice(7);
    if (isEmailToken(token)) {
      const u = await this.db.user.findUnique({
        where: { id: emailSubject(token) },
        select: { ...userSelect, suspended: true, passwordHash: true, authSubject: true },
      });
      if (!u || u.authSubject || !u.passwordHash.startsWith('scrypt:'))
        throw new UnauthorizedException('Invalid session');
      if (u.suspended) throw new ForbiddenException('Account suspended');
      const { passwordHash, authSubject, suspended, ...user } = u;
      return user;
    }
    const url = process.env.SUPABASE_URL,
      key = process.env.SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) throw new UnauthorizedException('Invalid token');
    let response: Response;
    try {
      response = await fetch(url.replace(/\/$/, '') + '/auth/v1/user', {
        headers: { apikey: key, Authorization: auth },
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      throw new ServiceUnavailableException('Authentication provider unavailable');
    }
    if (response.status === 401 || response.status === 403)
      throw new UnauthorizedException('Session expired or invalid');
    if (!response.ok)
      throw new ServiceUnavailableException('Authentication provider unavailable');
    const identity = (await response.json()) as {
      id: string;
      email?: string;
      email_confirmed_at?: string;
      identities?: {
        provider: string;
        identity_data?: { email?: string; email_verified?: boolean };
      }[];
      user_metadata?: { full_name?: string; name?: string };
    };
    if (
      !identity.id ||
      !identity.email ||
      !identity.email_confirmed_at ||
      !identity.identities?.some((i) => i.provider === 'google')
    )
      throw new UnauthorizedException('Verified Google sign-in required');
    const email = identity.email.toLowerCase();
    const verifiedGoogleEmail = identity.identities?.some(
      (i) =>
        i.provider === 'google' &&
        i.identity_data?.email?.toLowerCase() === email &&
        i.identity_data?.email_verified === true,
    );
    const emailAllowed = (process.env.ADMIN_EMAILS || '')
      .split(',')
      .map((x) => x.trim().toLowerCase())
      .includes(email);
    // An explicitly configured, immutable Supabase Auth user UUID is an alternative
    // to provider email metadata. Only the server operator may configure this list.
    // A valid confirmed account with a linked Google identity is still required above.
    const subjectAllowed =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        identity.id,
      ) &&
      (process.env.ADMIN_USER_IDS || '')
        .split(',')
        .map((x) => x.trim().toLowerCase())
        .includes(identity.id.toLowerCase());
    const role =
      subjectAllowed || (verifiedGoogleEmail && emailAllowed) ? 'ADMIN' : 'FAN';
    const adminAccess: AdminAccess = {
      email,
      subject: identity.id,
      emailAllowed,
      googleEmailVerified: !!verifiedGoogleEmail,
      reason: subjectAllowed
        ? 'SUBJECT_ALLOWED'
        : verifiedGoogleEmail && emailAllowed
          ? 'EMAIL_ALLOWED'
          : emailAllowed
            ? 'GOOGLE_EMAIL_NOT_VERIFIED'
            : 'EMAIL_NOT_ALLOWED',
    };
    const result = (u: User) => ({ ...u, adminAccess });
    const existing = await this.db.user.findUnique({
      where: { authSubject: identity.id },
      select: { ...userSelect, suspended: true },
    });
    if (existing?.suspended) throw new ForbiddenException('Account suspended');
    // Returning users need only one database read, not an unconditional upsert for every API request.
    // Keep provider verification, suspension and allowlist checks on every protected request.
    if (existing && existing.role === role) return result(existing);
    if (existing) {
      const updated = await this.db.user.update({
        where: { id: existing.id },
        data: { role },
        select: { ...userSelect, suspended: true },
      });
      if (updated.suspended) throw new ForbiddenException('Account suspended');
      return result(updated);
    }
    if (!existing) {
      const collision = await this.db.user.findUnique({ where: { email } });
      if (collision && collision.authSubject !== identity.id)
        throw new ConflictException(
          'An existing account uses this email; contact the administrator for migration',
        );
    }
    const name =
      String(
        identity.user_metadata?.full_name ||
          identity.user_metadata?.name ||
          email.split('@')[0],
      )
        .trim()
        .slice(0, 60) || 'Cricket fan';
    const u = await this.db.user.upsert({
      where: { authSubject: identity.id },
      create: {
        authSubject: identity.id,
        email,
        name,
        passwordHash: 'SUPABASE_OAUTH',
        role,
      },
      update: { role },
      select: { ...userSelect, suspended: true },
    });
    if (u.suspended) throw new ForbiddenException('Account suspended');
    return result(u);
  }
}
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private auth: AuthService,
    private reflector: Reflector,
  ) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<AuthRequest>();
    req.user = await this.auth.authenticate(req.headers.authorization);
    const roles = this.reflector.getAllAndOverride<string[]>('roles', [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (roles && !roles.includes(req.user.role))
      throw new ForbiddenException('Administrator access required');
    return true;
  }
}
@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService) {}
  @Post('signup') @Throttle({ default: { limit: 5, ttl: 60000 } }) async signup(
    @Body() body: unknown,
  ) {
    emailAuthAvailable();
    const p = parse(
      z.object({
        email: z.string().email().max(254),
        password: z.string().min(8).max(128),
        name: z.string().trim().min(1).max(60),
      }),
      body,
    );
    return this.auth.signup(p);
  }
  @Post('login')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  async login(@Body() body: unknown) {
    emailAuthAvailable();
    const p = parse(
      z.object({
        email: z.string().email().max(254),
        password: z.string().min(1).max(128),
      }),
      body,
    );
    return this.auth.login(p);
  }
  @Get('me') @UseGuards(AuthGuard) me(@Req() req: AuthRequest) {
    const { adminAccess, ...user } = req.user;
    return this.auth.publicProfile(user);
  }
  @Get('admin-access') @UseGuards(AuthGuard) access(@Req() req: AuthRequest) {
    return { role: req.user.role, ...req.user.adminAccess };
  }
}
