import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  ServiceUnavailableException,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { APP_CONFIG, AppConfig } from './config';

export const Public = () => SetMetadata('public', true);
export const RequireScopes = (...scopes: string[]) => SetMetadata('scopes', scopes);
export interface Principal {
  subject: string;
  scopes: string[];
  tenant?: string;
}

async function verifier(options: NonNullable<AppConfig['auth']>) {
  const { createRemoteJWKSet, jwtVerify, errors } = await import('jose');
  const keys = createRemoteJWKSet(options.jwks, { timeoutDuration: 2500, cooldownDuration: 30000 });
  return async (token: string): Promise<Principal> => {
    try {
      const { payload } = await jwtVerify(token, keys, {
        issuer: options.issuer,
        audience: options.audience,
        algorithms: ['RS256', 'ES256'],
        requiredClaims: ['exp', 'sub'],
      });
      if (typeof payload.sub !== 'string' || !payload.sub) throw new UnauthorizedException();
      return {
        subject: payload.sub,
        scopes: typeof payload.scope === 'string' ? payload.scope.split(' ') : [],
        tenant: typeof payload.tenant === 'string' ? payload.tenant : undefined,
      };
    } catch (error) {
      if (
        error instanceof errors.JOSEError &&
        !['ERR_JWKS_TIMEOUT', 'ERR_JOSE_GENERIC', 'ERR_JWKS_INVALID'].includes(error.code)
      )
        throw new UnauthorizedException();
      if (error instanceof UnauthorizedException) throw error;
      throw new ServiceUnavailableException('Verificação de credenciais indisponível');
    }
  };
}

@Injectable()
export class AuthGuard implements CanActivate {
  private readonly verify;
  constructor(
    @Inject(APP_CONFIG) config: AppConfig,
    private readonly reflector: Reflector,
  ) {
    this.verify = config.auth ? verifier(config.auth) : undefined;
  }
  async canActivate(context: ExecutionContext) {
    const targets = [context.getHandler(), context.getClass()];
    const scopes = this.reflector.getAllAndOverride<string[]>('scopes', targets) ?? [];
    if (!this.verify) {
      if (scopes.length) throw new ForbiddenException();
      return true;
    }
    if (!scopes.length && this.reflector.getAllAndOverride<boolean>('public', targets)) return true;
    const req = context.switchToHttp().getRequest<Request & { principal: Principal }>();
    const token = /^Bearer ([^\s]+)$/i.exec(req.headers.authorization ?? '')?.[1];
    if (!token) throw new UnauthorizedException();
    req.principal = await (await this.verify)(token);
    if (!scopes.every((scope) => req.principal.scopes.includes(scope))) throw new ForbiddenException();
    return true;
  }
}
