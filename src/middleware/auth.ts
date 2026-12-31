import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { authorizedUsers, verificationLogs } from '../db/schema.ts';
import { ensureSeeded } from '../db/seed.ts';

export interface AuthorizedProfile {
  id: number;
  uid: string | null;
  email: string;
  fullName: string;
  role: string;
  isActive: boolean;
  phoneHint: string;
  totpEnabled: boolean;
}

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  cheironUser?: AuthorizedProfile;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'No autorizado: falta el token de sesión.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'No autorizado: token vacío.' });
    return;
  }

  try {
    req.user = await adminAuth.verifyIdToken(token);
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'No autorizado: sesión inválida o expirada.' });
    return;
  }

  try {
    await ensureSeeded();
    const email = (req.user.email || '').trim().toLowerCase();
    if (!email) {
      res.status(403).json({ error: 'La cuenta no expone un correo electrónico verificado.' });
      return;
    }

    const found = await db
      .select()
      .from(authorizedUsers)
      .where(eq(authorizedUsers.email, email))
      .limit(1);

    if (!found.length || !found[0].isActive) {
      await db.insert(verificationLogs).values({
        eventType: 'auth_denied',
        cpuMatch: false,
        licenseStatusSnapshot: 'denied',
        checkpointName: 'acceso_portal',
        ipAddress: (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.socket.remoteAddress || '',
        details: `Intento de acceso denegado para la cuenta ${email}`,
      }).catch(() => {});

      res.status(403).json({
        error: 'Acceso restringido. Esta cuenta no está autorizada en el repositorio Cheiron.',
        email,
      });
      return;
    }

    const row = found[0];
    if (!row.uid || row.uid !== req.user.uid) {
      await db
        .update(authorizedUsers)
        .set({
          uid: req.user.uid,
          fullName: row.fullName || req.user.name || email.split('@')[0],
          lastLoginAt: new Date(),
        })
        .where(eq(authorizedUsers.id, row.id));
    }

    req.cheironUser = {
      id: row.id,
      uid: req.user.uid,
      email: row.email,
      fullName: row.fullName || req.user.name || email.split('@')[0],
      role: row.role,
      isActive: row.isActive,
      phoneHint: row.phoneHint,
      totpEnabled: row.totpEnabled,
    };

    next();
  } catch (error) {
    console.error('Authorization check failed:', error);
    res.status(500).json({ error: 'Error verificando autorización en la base de datos.' });
  }
};

export const requireRole = (roles: string[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.cheironUser || !roles.includes(req.cheironUser.role)) {
      res.status(403).json({ error: 'No tienes privilegios suficientes para realizar esta acción.' });
      return;
    }
    next();
  };
};
